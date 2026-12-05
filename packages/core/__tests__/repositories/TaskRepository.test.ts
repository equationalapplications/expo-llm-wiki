import { describe, it, expect, beforeEach } from 'vitest';
import { openTestDatabase } from '../helpers/sqliteAdapter';
import { setupDatabase } from '../../src/db/schema';
import { MIGRATIONS } from '../../src/db/migrations';
import { OutboxRepository } from '../../src/repositories/OutboxRepository';
import { TaskRepository } from '../../src/repositories/TaskRepository';
import type { SQLiteAdapter, WikiTask } from '../../src/types';

const PREFIX = 'llm_wiki_';

async function setupTaskDatabase(db: SQLiteAdapter): Promise<void> {
  await setupDatabase(db, PREFIX);
  // Run the outbox migration (v4) to create the outbox table.
  const migration = MIGRATIONS.find(m => m.version === 4);
  if (migration) {
    await migration.run(db, PREFIX);
  }
}

function makeTask(overrides?: Partial<WikiTask>): WikiTask {
  return {
    id: 'task_' + Math.random().toString(36).slice(2),
    entity_id: 'entity1',
    description: 'Test task',
    status: 'pending',
    priority: 0,
    created_at: Date.now(),
    updated_at: Date.now(),
    resolved_at: null,
    deleted_at: null,
    ...overrides,
  };
}

describe('TaskRepository', () => {
  let db: ReturnType<typeof openTestDatabase>;
  let outbox: OutboxRepository;
  let repo: TaskRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupTaskDatabase(db);
    outbox = new OutboxRepository(db, PREFIX, true);
    repo = new TaskRepository(db, PREFIX, outbox);
  });

  describe('findById', () => {
    it('returns a task when it exists and is not deleted', async () => {
      const task = makeTask();
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });
      const found = await repo.findById(task.id);
      expect(found).not.toBeNull();
      expect(found!.id).toBe(task.id);
      expect(found!.description).toBe(task.description);
    });

    it('returns null for unknown id', async () => {
      const found = await repo.findById('nonexistent_id');
      expect(found).toBeNull();
    });

    it('returns null for soft-deleted task', async () => {
      const task = makeTask();
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });
      await db.withTransactionAsync(async () => {
        await repo.softDelete(task.id, task.entity_id, db);
      });
      const found = await repo.findById(task.id);
      expect(found).toBeNull();
    });
  });

  describe('findAllPending', () => {
    it('returns empty array when entityIds is empty', async () => {
      const result = await repo.findAllPending([]);
      expect(result).toEqual([]);
    });

    it('returns only pending and in_progress tasks', async () => {
      const pending = makeTask({ id: 'task_pending', status: 'pending' });
      const inProgress = makeTask({ id: 'task_in_progress', status: 'in_progress' });
      const done = makeTask({ id: 'task_done', status: 'done' });
      const abandoned = makeTask({ id: 'task_abandoned', status: 'abandoned' });

      for (const task of [pending, inProgress, done, abandoned]) {
        await db.withTransactionAsync(async () => {
          await repo.upsert(task, db);
        });
      }

      const result = await repo.findAllPending(['entity1']);
      const ids = result.map(t => t.id);
      expect(ids).toContain('task_pending');
      expect(ids).toContain('task_in_progress');
      expect(ids).not.toContain('task_done');
      expect(ids).not.toContain('task_abandoned');
    });

    it('excludes soft-deleted tasks', async () => {
      const task = makeTask({ id: 'task_to_delete', status: 'pending' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });
      await db.withTransactionAsync(async () => {
        await repo.softDelete(task.id, task.entity_id, db);
      });
      const result = await repo.findAllPending(['entity1']);
      expect(result.map(t => t.id)).not.toContain('task_to_delete');
    });

    it('orders by priority DESC then created_at ASC', async () => {
      const base = Date.now();
      const low = makeTask({ id: 'task_low', priority: 1, created_at: base });
      const high = makeTask({ id: 'task_high', priority: 10, created_at: base + 1000 });
      const mid = makeTask({ id: 'task_mid', priority: 5, created_at: base + 500 });

      for (const task of [low, high, mid]) {
        await db.withTransactionAsync(async () => {
          await repo.upsert(task, db);
        });
      }

      const result = await repo.findAllPending(['entity1']);
      const ids = result.map(t => t.id);
      expect(ids[0]).toBe('task_high');
      expect(ids[1]).toBe('task_mid');
      expect(ids[2]).toBe('task_low');
    });

    it('filters by entityIds', async () => {
      const task1 = makeTask({ id: 'task_e1', entity_id: 'entity1' });
      const task2 = makeTask({ id: 'task_e2', entity_id: 'entity2' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task1, db);
      });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task2, db);
      });

      const result = await repo.findAllPending(['entity1']);
      expect(result.map(t => t.id)).toContain('task_e1');
      expect(result.map(t => t.id)).not.toContain('task_e2');
    });
  });

  describe('upsert', () => {
    it('inserts a new task and stages an outbox entry with operation=INSERT in the same tx', async () => {
      const task = makeTask({ id: 'task_new' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      const found = await repo.findById(task.id);
      expect(found).not.toBeNull();
      expect(found!.id).toBe(task.id);

      const outboxRows = await db.getAllAsync<any>(`SELECT * FROM ${PREFIX}outbox`);
      expect(outboxRows.length).toBe(1);
      expect(outboxRows[0].record_id).toBe(task.id);
      expect(outboxRows[0].table_name).toBe('tasks');
      expect(outboxRows[0].operation).toBe('INSERT');
    });

    it('updates existing task and stages an outbox entry with operation=UPDATE', async () => {
      const task = makeTask({ id: 'task_existing', description: 'Original' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      // Clear outbox to get fresh state
      await db.runAsync(`DELETE FROM ${PREFIX}outbox`);

      // Now update
      task.description = 'Updated';
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      const outboxRows = await db.getAllAsync<any>(`SELECT * FROM ${PREFIX}outbox`);
      expect(outboxRows.length).toBe(1);
      expect(outboxRows[0].operation).toBe('UPDATE');
    });

    it('an existing-row update reports the stored (NULL) okf metadata in the payload, never caller values (review 2026-12-04)', async () => {
      const task = makeTask({ id: 'task_meta' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });
      await db.runAsync(`DELETE FROM ${PREFIX}outbox`);

      // The caller claims okf metadata the stored row does not carry (NULL columns).
      const claimed = { ...task, description: 'Updated', okf_extra: { spoof: 'x' }, stale_after_raw: 'spoof' } as any;
      await db.withTransactionAsync(async () => {
        await repo.upsert(claimed, db);
      });

      const row = await db.getFirstAsync<any>(`SELECT payload FROM ${PREFIX}outbox WHERE operation = 'UPDATE'`);
      const payload = JSON.parse(row!.payload) as Record<string, unknown>;
      expect(payload.okf_extra).toBeNull();
      expect(payload.stale_after_raw).toBeNull();
    });

    it('upsert binds the updatedAt param as updated_at in place of its own clock read (§C5 shared write instant)', async () => {
      const T = 1_700_000_000_000;
      const task = makeTask({ id: 'task_shared_instant' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db, T);
      });
      const rows = await db.getAllAsync(`SELECT updated_at FROM ${PREFIX}tasks WHERE id = ?`, [task.id]);
      expect(Number(rows[0].updated_at)).toBe(T);
    });

    it('updates existing task using ON CONFLICT without changing created_at', async () => {
      const task = makeTask({ id: 'task_conflict', description: 'Original' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      // Verify original created_at
      const original = await db.getFirstAsync<any>(
        `SELECT rowid, created_at FROM ${PREFIX}tasks WHERE id = ?`, [task.id]
      );
      const originalRowId = original!.rowid;
      const originalCreatedAt = Number(original!.created_at);

      // Update description
      const updated = { ...task, description: 'Updated' };
      await db.withTransactionAsync(async () => {
        await repo.upsert(updated, db);
      });

      const after = await db.getFirstAsync<any>(
        `SELECT rowid, created_at, description FROM ${PREFIX}tasks WHERE id = ?`, [task.id]
      );
      // ON CONFLICT DO UPDATE preserves rowid (unlike INSERT OR REPLACE)
      expect(after!.rowid).toBe(originalRowId);
      // created_at should be unchanged (not in the UPDATE SET clause)
      expect(Number(after!.created_at)).toBe(originalCreatedAt);
      expect(after!.description).toBe('Updated');
    });

    it('stages DELETE outbox operation when task has deleted_at set', async () => {
      const task = makeTask({ id: 'task_soft', deleted_at: Date.now() });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      const outboxRows = await db.getAllAsync<any>(`SELECT * FROM ${PREFIX}outbox`);
      expect(outboxRows.length).toBe(1);
      expect(outboxRows[0].operation).toBe('DELETE');
    });
  });

  describe('softDelete', () => {
    it('sets deleted_at and updated_at on the task', async () => {
      const task = makeTask({ id: 'task_sd' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      // Clear outbox for cleaner assertion
      await db.runAsync(`DELETE FROM ${PREFIX}outbox`, []);

      const before = Date.now();
      await db.withTransactionAsync(async () => {
        await repo.softDelete(task.id, task.entity_id, db);
      });

      const row = await db.getFirstAsync<any>(
        `SELECT deleted_at, updated_at FROM ${PREFIX}tasks WHERE id = ?`, [task.id]
      );
      expect(Number(row!.deleted_at)).toBeGreaterThanOrEqual(before);
      expect(Number(row!.updated_at)).toBeGreaterThanOrEqual(before);
    });

    it('stages a DELETE outbox entry', async () => {
      const task = makeTask({ id: 'task_sd_outbox' });
      await db.withTransactionAsync(async () => {
        await repo.upsert(task, db);
      });

      await db.runAsync(`DELETE FROM ${PREFIX}outbox`, []);

      await db.withTransactionAsync(async () => {
        await repo.softDelete(task.id, task.entity_id, db);
      });

      const outboxRows = await db.getAllAsync<any>(`SELECT * FROM ${PREFIX}outbox`);
      expect(outboxRows.length).toBe(1);
      expect(outboxRows[0].operation).toBe('DELETE');
      expect(outboxRows[0].record_id).toBe(task.id);
      expect(outboxRows[0].entity_id).toBe(task.entity_id);
    });
  });

  describe('bulkDeletePruned', () => {
    it('deletes soft-deleted tasks and stages DELETE outbox entries in the same transaction', async () => {
      const taskA = makeTask({ id: 'task_prune_a' });
      const taskB = makeTask({ id: 'task_prune_b' });

      await db.withTransactionAsync(async () => {
        await repo.upsert(taskA, db);
        await repo.upsert(taskB, db);
      });

      await db.withTransactionAsync(async () => {
        await repo.softDelete(taskA.id, taskA.entity_id, db);
        await repo.softDelete(taskB.id, taskB.entity_id, db);
      });

      await db.runAsync(`DELETE FROM ${PREFIX}outbox`, []);

      const cutoff = Date.now();
      await db.withTransactionAsync(async () => {
        const deleted = await repo.bulkDeletePruned(taskA.entity_id, cutoff, db);
        expect(deleted).toBe(2);
      });

      const remainingTasks = await db.getAllAsync<any>(`SELECT * FROM ${PREFIX}tasks`);
      expect(remainingTasks.length).toBe(0);

      const outboxRows = await db.getAllAsync<any>(`SELECT * FROM ${PREFIX}outbox ORDER BY record_id`);
      expect(outboxRows.length).toBe(2);
      expect(outboxRows[0].operation).toBe('DELETE');
      expect(outboxRows[1].operation).toBe('DELETE');
      expect(outboxRows.map((row: any) => row.record_id).sort()).toEqual(['task_prune_a', 'task_prune_b']);
    });
  });

  describe('transaction isolation', () => {
    it('upsert + rollback leaves no row in tasks or outbox', async () => {
      const task = makeTask({ id: 'task_rollback' });
      const sentinel = new Error('intentional rollback');

      await expect(
        db.withTransactionAsync(async () => {
          await repo.upsert(task, db);
          // Verify visible inside tx
          const inTxTask = await db.getFirstAsync<any>(
            `SELECT id FROM ${PREFIX}tasks WHERE id = ?`, [task.id]
          );
          expect(inTxTask).not.toBeNull();
          const inTxOutbox = await db.getAllAsync<any>(`SELECT id FROM ${PREFIX}outbox`);
          expect(inTxOutbox.length).toBe(1);
          throw sentinel;
        }),
      ).rejects.toThrow('intentional rollback');

      // After rollback: nothing persisted
      const taskRow = await db.getFirstAsync<any>(
        `SELECT id FROM ${PREFIX}tasks WHERE id = ?`, [task.id]
      );
      expect(taskRow).toBeNull();

      const outboxRows = await db.getAllAsync<any>(`SELECT id FROM ${PREFIX}outbox`);
      expect(outboxRows.length).toBe(0);
    });
  });

  describe('upsertForImport', () => {
    it('persists and round-trips okf_type', async () => {
      const task = makeTask({ id: 'task_okf', okf_type: 'todo_item' });
      await db.withTransactionAsync(async (tx) => {
        await repo.upsertForImport(task, tx);
      });

      const found = await repo.findById('task_okf');
      expect(found?.okf_type).toBe('todo_item');
    });

    it('defaults okf_type to null when absent', async () => {
      const task = makeTask({ id: 'task_no_okf' });
      delete (task as any).okf_type;
      await db.withTransactionAsync(async (tx) => {
        await repo.upsertForImport(task, tx);
      });

      const found = await repo.findById('task_no_okf');
      expect(found?.okf_type).toBeNull();
    });
  });
});

// T8 added the v20 columns and the INSERT bindings; T15 owns the SET-clause
// policy and wires the §B3 read rule into hydration. These tests pin the
// task-side round-trip (T8 review carry-over) and the import/engine split:
// import replaces both columns (dump authoritative), the engine's in-place
// `upsert` preserves them (§C3).
describe('TaskRepository OKF v0.3 columns (specs/okf-v03 §B8, §B3, §C3)', () => {
  let db: ReturnType<typeof openTestDatabase>;
  let outbox: OutboxRepository;
  let repo: TaskRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupTaskDatabase(db);
    outbox = new OutboxRepository(db, PREFIX, true);
    repo = new TaskRepository(db, PREFIX, outbox);
  });

  it('upsertForImport round-trips stale_after_raw and okf_extra', async () => {
    const task = makeTask({ id: 'task_v03', stale_after_raw: 'garbage', okf_extra: { 'x-note': 'keep' } });
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(task, tx);
    });

    const [found] = await repo.findAllByEntityId('entity1');
    expect(found.stale_after_raw).toBe('garbage');
    expect(found.okf_extra).toEqual({ 'x-note': 'keep' });
  });

  it('upsertForImport overwrites both columns on conflict; engine upsert preserves them', async () => {
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(makeTask({ id: 'task_set', stale_after_raw: 'old-raw', okf_extra: { old: 1 } }), tx);
    });
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(makeTask({ id: 'task_set', stale_after_raw: null, okf_extra: { fresh: 2 } }), tx);
    });

    let stored = await db.getFirstAsync<{ stale_after_raw: string | null; okf_extra: string | null }>(
      `SELECT stale_after_raw, okf_extra FROM ${PREFIX}tasks WHERE id = 'task_set'`,
    );
    expect(stored?.stale_after_raw).toBeNull();
    expect(JSON.parse(stored?.okf_extra ?? 'null')).toEqual({ fresh: 2 });

    // §C3: an in-place engine write that carries neither column leaves both
    // as import stored them.
    await db.withTransactionAsync(async () => {
      await repo.upsert({ ...makeTask({ id: 'task_set', description: 'Rewritten' }) }, db);
    });
    stored = await db.getFirstAsync<{ stale_after_raw: string | null; okf_extra: string | null }>(
      `SELECT stale_after_raw, okf_extra FROM ${PREFIX}tasks WHERE id = 'task_set'`,
    );
    expect(stored?.stale_after_raw).toBeNull();
    expect(JSON.parse(stored?.okf_extra ?? 'null')).toEqual({ fresh: 2 });
  });

  it('§B3 read rule: a non-null stale_after_raw hydrates isStale true (never fresh, §5.5)', async () => {
    await db.withTransactionAsync(async () => {
      await repo.upsert(makeTask({ id: 'task_raw', stale_after_raw: 'unreadable' }), db);
    });

    const found = await repo.findById('task_raw');
    expect(found?.isStale).toBe(true);
  });

  it('#513: a corrupt okf_verified element reads back RAW on the DTO (keep-raw contract)', async () => {
    // Owner ruling 2026-12-05 (specs/okf-verified-read-surface §2.2): reads
    // return the stored list verbatim — no read-time stripping. The corrupt
    // element rides the DTO typed as OkfVerifiedEntry; consumers filter with
    // the #510 plain-object rule (v !== null && typeof v === 'object' &&
    // !Array.isArray(v)). Stripping here would silently drop the element on
    // every bundle export (INTENT rule 6).
    const stored = [null, { by: 'human:bob', at: '1970-01-01T00:00:02.000Z' }];
    await db.runAsync(
      `INSERT INTO ${PREFIX}tasks (id, entity_id, description, status, priority, created_at, updated_at, okf_verified)
       VALUES (?, 'entity1', 'Raw read pin', 'pending', 0, 1000, 2000, ?)`,
      ['task_raw_mix', JSON.stringify(stored)],
    );
    // T3 delta cycle 3 minor 3: scalar and nested-array element shapes ride
    // raw on the task side too, mirroring the fact pin.
    const storedShapes = [42, [[]], { by: 'human:alice', at: '1970-01-01T00:00:03.000Z' }];
    await db.runAsync(
      `INSERT INTO ${PREFIX}tasks (id, entity_id, description, status, priority, created_at, updated_at, okf_verified)
       VALUES (?, 'entity1', 'Raw read pin shapes', 'pending', 0, 1000, 2000, ?)`,
      ['task_raw_shapes', JSON.stringify(storedShapes)],
    );

    expect((await repo.findById('task_raw_mix'))?.okf_verified).toEqual(stored);
    expect((await repo.findById('task_raw_mix'))?.okf_verified?.[0]).toBeNull();
    expect((await repo.findById('task_raw_shapes'))?.okf_verified).toEqual(storedShapes);
  });
});
