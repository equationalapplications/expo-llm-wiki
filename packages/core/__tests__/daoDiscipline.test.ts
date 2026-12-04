import { describe, it, expect, beforeEach } from 'vitest';
import { WikiMemory } from '../src/WikiMemory';
import { openTestDatabase } from './helpers/sqliteAdapter';
import { setupDatabase } from '../src/db/schema';
import { MIGRATIONS } from '../src/db/migrations';
import { EntryRepository } from '../src/repositories/EntryRepository';
import { TaskRepository } from '../src/repositories/TaskRepository';
import { OutboxRepository } from '../src/repositories/OutboxRepository';
import type { SQLiteAdapter, WikiFact, WikiTask } from '../src/types';

const stubOptions = { llmProvider: { generateText: async () => '{}' } } as const;
const PREFIX = 'llm_wiki_';

type Recorded = { sql: string; params: unknown[] };

function wrapWithRecorderInto(target: SQLiteAdapter, recorded: Recorded[]): SQLiteAdapter {
  return {
    execAsync: (sql: string) => {
      recorded.push({ sql, params: [] });
      return target.execAsync(sql);
    },
    runAsync: async (sql, params = []) => {
      recorded.push({ sql, params });
      return target.runAsync(sql, params);
    },
    getAllAsync: <T>(sql: string, params?: unknown[]) => target.getAllAsync<T>(sql, params),
    getFirstAsync: <T>(sql: string, params?: unknown[]) => target.getFirstAsync<T>(sql, params),
    // Wrap the tx handle the underlying adapter hands us — the recorder has to
    // mirror the real call graph so a regression that distinguishes the
    // transaction handle from the base connection is caught instead of
    // silently executing outside the transaction.
    withTransactionAsync: <T>(fn: (tx: SQLiteAdapter) => Promise<T>) =>
      target.withTransactionAsync((tx) => fn(wrapWithRecorderInto(tx, recorded))),
    closeAsync: () => target.closeAsync(),
  };
}

function wrapWithRecorder(db: SQLiteAdapter): { db: SQLiteAdapter; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  return { db: wrapWithRecorderInto(db, recorded), recorded };
}

async function makeWikiWithRecorder(): Promise<{ wiki: WikiMemory; db: SQLiteAdapter; recorded: Recorded[] }> {
  const real = openTestDatabase();
  const { db, recorded } = wrapWithRecorder(real);
  const wiki = new WikiMemory(db, stubOptions);
  await wiki.setup();
  return { wiki, db, recorded };
}

function setClause(sql: string): string {
  const m = /SET\s+(.+?)\s+WHERE/i.exec(sql);
  return m ? m[1] : '';
}

function updatedAtInSet(sql: string): boolean {
  const set = setClause(sql);
  return /\bupdated_at\b/.test(set);
}

describe('DAO discipline: non-content writes MUST NOT touch updated_at', () => {
  it('writeOkfTrust has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO ${PREFIX}entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at) VALUES ('p1', 'e', 'T', 'B', 'certain', 'user_stated', ?, ?)`,
      [t, t],
    );
    recorded.length = 0;
    await wiki.writeOkfTrust('p1', 'e', [{ by: 'human:a', at: '2026-01-01T00:00:00Z' }]);
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql), `unexpected updated_at in: ${u.sql}`).toBe(false);
  });

  it('writeOkfSources has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO ${PREFIX}entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at) VALUES ('p2', 'e', 'T', 'B', 'certain', 'user_stated', ?, ?)`,
      [t, t],
    );
    recorded.length = 0;
    await wiki.writeOkfSources('p2', 'e', [{ resource: 'https://a' }]);
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('setLifecycleStatus has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO ${PREFIX}entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at) VALUES ('p3', 'e', 'T', 'B', 'certain', 'user_stated', ?, ?)`,
      [t, t],
    );
    recorded.length = 0;
    await wiki.setLifecycleStatus('p3', 'e', 'deprecated');
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('setStaleAfter has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO ${PREFIX}entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at) VALUES ('p4', 'e', 'T', 'B', 'certain', 'user_stated', ?, ?)`,
      [t, t],
    );
    recorded.length = 0;
    await wiki.setStaleAfter('p4', 'e', null);
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('setGeneratedBy has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO ${PREFIX}entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at) VALUES ('p5', 'e', 'T', 'B', 'certain', 'user_stated', ?, ?)`,
      [t, t],
    );
    recorded.length = 0;
    await wiki.setGeneratedBy('p5', 'e', 'process:cron');
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('positive control: a content-mutating write DOES touch updated_at', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    // Force a content write by importing a fact (which runs upsertForImport).
    await wiki.importDump({
      generatedAt: 1_700_000_000_000,
      entities: { e: { facts: [{
        id: 'p7', entity_id: 'e', title: 'T', body: 'B', tags: [],
        confidence: 'certain', source_type: 'user_stated',
        source_hash: null, source_ref: null,
        created_at: 1_700_000_000_000, updated_at: 1_700_000_000_000,
        last_accessed_at: null, access_count: 0, deleted_at: null, okf_type: 'fact',
      }], tasks: [], events: [], edges: [], summary: '' } },
    });
    const updates = recorded.filter((r) => /INSERT/i.test(r.sql) && /\bupdated_at\b/.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
  });
});

describe('DAO discipline: task variants must mirror the entry variants (spec §2.5 symmetry)', () => {
  async function insertProbeTask(db: SQLiteAdapter, updatedAt: number, id: string): Promise<void> {
    await db.runAsync(
      `INSERT INTO ${PREFIX}tasks (id, entity_id, description, status, priority, created_at, updated_at) VALUES (?, 'e', 'T', 'pending', 0, ?, ?)`,
      [id, updatedAt, updatedAt],
    );
  }

  it('writeOkfTrustTask has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await insertProbeTask(db, t, 'tp1');
    recorded.length = 0;
    await wiki.writeOkfTrustTask('tp1', 'e', [{ by: 'human:a', at: '2026-01-01T00:00:00Z' }]);
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql), `unexpected updated_at in: ${u.sql}`).toBe(false);
  });

  it('writeOkfSourcesTask has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await insertProbeTask(db, t, 'tp2');
    recorded.length = 0;
    await wiki.writeOkfSourcesTask('tp2', 'e', [{ resource: 'https://a' }]);
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('setLifecycleStatusTask has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await insertProbeTask(db, t, 'tp3');
    recorded.length = 0;
    await wiki.setLifecycleStatusTask('tp3', 'e', 'deprecated');
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('setStaleAfterTask has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await insertProbeTask(db, t, 'tp4');
    recorded.length = 0;
    await wiki.setStaleAfterTask('tp4', 'e', null);
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });

  it('setGeneratedByTask has no updated_at in SET clause', async () => {
    const { wiki, db, recorded } = await makeWikiWithRecorder();
    const t = 1_700_000_000_000;
    await insertProbeTask(db, t, 'tp5');
    recorded.length = 0;
    await wiki.setGeneratedByTask('tp5', 'e', 'process:cron');
    const updates = recorded.filter((r) => /UPDATE/i.test(r.sql));
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(updatedAtInSet(u.sql)).toBe(false);
  });
});

describe('DAO discipline: content-write upserts gate the instant and stamp only on a real change (spec okf-v03 §C2)', () => {
  const PREFIX = 'llm_wiki_';
  const T0 = 1_700_000_000_000;
  const T1 = 1_700_086_400_000;

  let db: ReturnType<typeof openTestDatabase>;
  let entries: EntryRepository;
  let tasks: TaskRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupDatabase(db, PREFIX);
    const migration = MIGRATIONS.find(m => m.version === 4);
    if (migration) {
      await migration.run(db, PREFIX);
    }
    const outbox = new OutboxRepository(db, PREFIX, true);
    entries = new EntryRepository(db, PREFIX, outbox);
    tasks = new TaskRepository(db, PREFIX, outbox);
  });

  function makeFact(overrides?: Partial<WikiFact>): WikiFact {
    return {
      id: 'fact_' + Math.random().toString(36).slice(2),
      entity_id: 'e',
      title: 'T',
      body: 'B',
      tags: [],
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
      entity_id: 'e',
      description: 'D',
      status: 'pending',
      priority: 0,
      created_at: T0,
      updated_at: T0,
      resolved_at: null,
      deleted_at: null,
      ...overrides,
    };
  }

  it('entries: byte-identical re-upsert leaves updated_at and generated_by untouched and does not de-current trustTier', async () => {
    const fact = makeFact({
      generated_by: 'human:alice',
      okf_verified: [{ by: 'human:alice', at: new Date(T0).toISOString() }],
    });
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0);
    });
    await db.withTransactionAsync(async () => {
      await entries.upsert({ ...fact }, db);
    });
    const row = await db.getFirstAsync<any>(
      `SELECT updated_at, generated_by FROM ${PREFIX}entries WHERE id = ?`,
      [fact.id],
    );
    expect(Number(row.updated_at)).toBe(T0);
    expect(row.generated_by).toBe('human:alice');
    const hydrated = await entries.findByIds([fact.id]);
    expect(hydrated[0].trustTier).toBe('human-reviewed');
  });

  it('tasks: byte-identical re-upsert leaves updated_at and generated_by untouched', async () => {
    const task = makeTask({
      generated_by: 'human:alice',
      okf_verified: [{ by: 'human:alice', at: new Date(T0).toISOString() }],
    });
    await db.withTransactionAsync(async () => {
      await tasks.upsert(task, db, T0);
    });
    await db.withTransactionAsync(async () => {
      await tasks.upsert({ ...task }, db);
    });
    const row = await db.getFirstAsync<any>(
      `SELECT updated_at, generated_by FROM ${PREFIX}tasks WHERE id = ?`,
      [task.id],
    );
    expect(Number(row.updated_at)).toBe(T0);
    expect(row.generated_by).toBe('human:alice');
  });

  it('entries: stamp lands only from NULL and only on a real content change — a foreign actor is never overwritten', async () => {
    const fact = makeFact({ generated_by: 'reference_agent/gemini-2.5-pro' }); // row already carries an actor
    await db.withTransactionAsync(async () => {
      await entries.upsert(fact, db, T0);
    });
    // Real content change with an incoming stamp: COALESCE keeps the stored actor.
    await db.withTransactionAsync(async () => {
      await entries.upsert({ ...fact, body: 'Changed body', generated_by: 'process:llm-wiki' }, db, T1);
    });
    const row = await db.getFirstAsync<any>(`SELECT generated_by FROM ${PREFIX}entries WHERE id = ?`, [fact.id]);
    expect(row.generated_by).toBe('reference_agent/gemini-2.5-pro');
  });

  it('the upsert SET clause gates updated_at/generated_by behind the unchanged IS predicate (null-safe)', async () => {
    const { wiki, recorded } = await makeWikiWithRecorder();
    await wiki.remember('e', { title: 'T', body: 'B' });
    const upserts = recorded.filter((r) => /INSERT INTO\s+\S*entries/.test(r.sql) && /ON CONFLICT/.test(r.sql));
    expect(upserts.length).toBeGreaterThan(0);
    const sql = upserts[upserts.length - 1].sql;
    // Gated forms present…
    expect(sql).toMatch(/updated_at\s*=\s*CASE WHEN/);
    expect(sql).toMatch(/generated_by\s*=\s*CASE WHEN/);
    // …null-safe predicate (§C2: never `=`, so a NULL column cannot phantom-bump)…
    expect(sql).toMatch(/title\s+IS\s+excluded\.title/);
    // …and no ungated forms.
    expect(sql).not.toMatch(/updated_at\s*=\s*excluded\.updated_at/);
    expect(sql).not.toMatch(/generated_by\s*=\s*excluded\.generated_by/);
  });
});
