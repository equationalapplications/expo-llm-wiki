import { describe, it, expect, beforeEach } from 'vitest';
import { openTestDatabase } from './helpers/sqliteAdapter';
import { setupDatabase } from '../src/db/schema';
import { MIGRATIONS } from '../src/db/migrations';
import { EntryRepository } from '../src/repositories/EntryRepository';
import { TaskRepository } from '../src/repositories/TaskRepository';
import { OutboxRepository } from '../src/repositories/OutboxRepository';
import type { SQLiteAdapter, WikiFact, WikiTask } from '../src/types';

const PREFIX = 'llm_wiki_';

// Fixed instants so the gate's "kept the prior instant" branch is assertable.
const T0 = 1_700_000_000_000; // 2023-11-14, far in the past relative to any clock read
const T1 = 1_700_086_400_000;
const T2 = 1_700_172_800_000;
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function makeFact(overrides?: Partial<WikiFact>): WikiFact {
  return {
    id: 'fact_' + Math.random().toString(36).slice(2),
    entity_id: 'entity1',
    title: 'Test Fact',
    body: 'Body here',
    tags: ['tag1'],
    confidence: 'certain',
    source_type: 'user_stated',
    source_hash: null,
    source_ref: null,
    created_at: T0,
    updated_at: T0,
    last_accessed_at: null,
    deleted_at: null,
    access_count: 0,
    ...overrides,
  };
}

function makeTask(overrides?: Partial<WikiTask>): WikiTask {
  return {
    id: 'task_' + Math.random().toString(36).slice(2),
    entity_id: 'entity1',
    description: 'Test task',
    status: 'pending',
    priority: 0,
    created_at: T0,
    updated_at: T0,
    resolved_at: null,
    deleted_at: null,
    ...overrides,
  };
}

async function entryRow(db: SQLiteAdapter, id: string): Promise<any> {
  return db.getFirstAsync<any>(
    `SELECT updated_at, generated_by, source_ref, source_hash, source_type FROM ${PREFIX}entries WHERE id = ?`,
    [id],
  );
}

async function taskRow(db: SQLiteAdapter, id: string): Promise<any> {
  return db.getFirstAsync<any>(
    `SELECT updated_at, generated_by FROM ${PREFIX}tasks WHERE id = ?`,
    [id],
  );
}

async function lastOutboxPayload(db: SQLiteAdapter): Promise<any> {
  const row = await db.getFirstAsync<any>(
    `SELECT payload FROM ${PREFIX}outbox ORDER BY created_at DESC, rowid DESC LIMIT 1`,
  );
  return JSON.parse(row.payload);
}

describe('§C2 gated upserts — byte-identical re-upsert is a true no-op for the instant', () => {
  let db: ReturnType<typeof openTestDatabase>;
  let outbox: OutboxRepository;
  let entries: EntryRepository;
  let tasks: TaskRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupDatabase(db, PREFIX);
    const migration = MIGRATIONS.find(m => m.version === 4);
    if (migration) {
      await migration.run(db, PREFIX);
    }
    outbox = new OutboxRepository(db, PREFIX, true);
    entries = new EntryRepository(db, PREFIX, outbox);
    tasks = new TaskRepository(db, PREFIX, outbox);
  });

  it('entries: identical replay leaves updated_at and generated_by untouched and does not de-current trustTier', async () => {
    const fact = makeFact({
      generated_by: 'process:llm-wiki',
      okf_verified: [{ by: 'human:alice', at: new Date(T0).toISOString() }],
    });
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0);
    });

    await db.withTransactionAsync(async () => {
      await entries.upsert({ ...fact }, db); // byte-identical; repo reads its own clock
    });

    const row = await entryRow(db, fact.id);
    expect(Number(row.updated_at)).toBe(T0);
    expect(row.generated_by).toBe('process:llm-wiki');

    const hydrated = await entries.findByIds([fact.id]);
    expect(hydrated[0].trustTier).toBe('human-reviewed');
  });

  it('tasks: identical replay leaves updated_at and generated_by untouched and does not de-current trustTier', async () => {
    const task = makeTask({
      generated_by: 'process:llm-wiki',
      okf_verified: [{ by: 'human:alice', at: new Date(T0).toISOString() }],
    });
    await db.withTransactionAsync(async () => {
      await tasks.upsert(task, db, T0);
    });

    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task }, db);
    });

    const row = await taskRow(db, task.id);
    expect(Number(row.updated_at)).toBe(T0);
    expect(row.generated_by).toBe('process:llm-wiki');

    const hydrated = await tasks.findById(task.id);
    expect(hydrated!.trustTier).toBe('human-reviewed');
  });

  it('entries: confidence-only change bumps updated_at and fills generated_by from NULL (COALESCE)', async () => {
    const fact = makeFact(); // no actor on the row
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0);
    });

    await db.withTransactionAsync(async () => {
      await entries.upsert({ ...fact, confidence: 'inferred', generated_by: 'process:llm-wiki' }, db, T1);
    });

    const row = await entryRow(db, fact.id);
    expect(Number(row.updated_at)).toBe(T1);
    expect(row.generated_by).toBe('process:llm-wiki');
  });

  it('entries: source-only change writes the source columns but leaves updated_at and generated_by (refinement 9)', async () => {
    const fact = makeFact({ source_ref: 'docs/a.md', source_hash: HASH_A, source_type: 'user_stated' });
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0);
    });

    await db.withTransactionAsync(async () => {
      await entries.upsert(
        { ...fact, source_ref: 'docs/b.md', source_hash: HASH_B, source_type: 'librarian_inferred' },
        db,
        T1,
      );
    });

    const row = await entryRow(db, fact.id);
    expect(row.source_ref).toBe('docs/b.md');
    expect(row.source_hash).toBe(HASH_B);
    expect(row.source_type).toBe('librarian_inferred');
    expect(Number(row.updated_at)).toBe(T0);
    expect(row.generated_by).toBeNull();
  });

  it('tasks: pending → done advances updated_at (tuple change)', async () => {
    const task = makeTask({ status: 'pending' });
    await db.withTransactionAsync(async () => {
      await tasks.upsert(task, db, T0);
    });

    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task, status: 'done' }, db, T1);
    });

    const row = await taskRow(db, task.id);
    expect(Number(row.updated_at)).toBe(T1);
  });

  it('§C5: a write carrying a same-pass verification (at == event at) stays current (>=)', async () => {
    const fact = makeFact({
      generated_by: 'process:llm-wiki',
      okf_verified: [{ by: 'machine:grounding', at: new Date(T0).toISOString() }],
      last_verified_at: T0,
      last_verified_by: 'machine:grounding',
    });
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0); // shared instant: write and event at T0
    });

    const row = await entryRow(db, fact.id);
    expect(Number(row.updated_at)).toBe(T0);

    // Equal instants are current (§A2 `>=`): the row carries an actor, so the
    // mapper restricts events to generatedAt == updated_at == T0 — the event
    // at exactly T0 must still count, giving machine-confirmed.
    const hydrated = await entries.findByIds([fact.id]);
    expect(hydrated[0].trustTier).toBe('machine-confirmed');
  });

  it('outbox payload carries the persisted updated_at and generated_by', async () => {
    // INSERT path: persisted = the bound instant and the caller's actor.
    const fact = makeFact({ generated_by: 'process:llm-wiki' });
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0);
    });
    let payload = await lastOutboxPayload(db);
    expect(payload.updated_at).toBe(T0);
    expect(payload.generated_by).toBe('process:llm-wiki');

    // UPDATE, unchanged: payload reports the KEPT instant, not the new clock read.
    await db.runAsync(`DELETE FROM ${PREFIX}outbox`);
    await db.withTransactionAsync(async () => {
      await entries.upsert({ ...fact }, db, T1);
    });
    payload = await lastOutboxPayload(db);
    expect(payload.updated_at).toBe(T0);
    expect(payload.generated_by).toBe('process:llm-wiki');

    // UPDATE, changed: payload reports the new instant and the COALESCE result.
    await db.runAsync(`DELETE FROM ${PREFIX}outbox`);
    await db.withTransactionAsync(async () => {
      await entries.upsert({ ...fact, title: 'Changed' }, db, T2); // actor absent -> COALESCE keeps stored
    });
    payload = await lastOutboxPayload(db);
    expect(payload.updated_at).toBe(T2);
    expect(payload.generated_by).toBe('process:llm-wiki');

    // Task variant: identical replay keeps the persisted instant in the payload.
    const task = makeTask({ generated_by: 'process:llm-wiki' });
    await db.withTransactionAsync(async () => {
      await tasks.upsert(task, db, T0);
    });
    await db.runAsync(`DELETE FROM ${PREFIX}outbox`);
    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task }, db, T1);
    });
    payload = await lastOutboxPayload(db);
    expect(payload.updated_at).toBe(T0);
    expect(payload.generated_by).toBe('process:llm-wiki');
  });

  it('null-safe IS: a NULL in the task tuple on either side causes no phantom bump and no missed change', async () => {
    // The entries tuple columns are all NOT NULL in the live schema, so the
    // nullable member of a compared tuple is the task's `resolved_at`.
    // Stored NULL + incoming NULL: `IS` reads unchanged (an `=` would read
    // falsy and phantom-bump).
    const task = makeTask({ resolved_at: null });
    await db.withTransactionAsync(async () => {
      await tasks.upsert(task, db, T0);
    });
    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task }, db, T1);
    });
    const row = await taskRow(db, task.id);
    expect(Number(row.updated_at)).toBe(T0);

    // Stored NULL + incoming value: a real tuple change -> advances.
    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task, resolved_at: T1 }, db, T2);
    });
    expect(Number((await taskRow(db, task.id)).updated_at)).toBe(T2);

    // And back to NULL: again a real change -> advances.
    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task, resolved_at: null }, db, 1_700_259_200_000);
    });
    expect(Number((await taskRow(db, task.id)).updated_at)).toBe(1_700_259_200_000);
  });
});
