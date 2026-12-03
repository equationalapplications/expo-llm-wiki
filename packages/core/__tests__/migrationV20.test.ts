import { describe, it, expect } from 'vitest';
import { WikiMemory } from '../src/WikiMemory';
import { CURRENT_SCHEMA_VERSION, MIGRATIONS } from '../src/db/migrations';
import { openTestDatabase } from './helpers/sqliteAdapter';
import type { SQLiteAdapter, WikiOptions } from '../src/types';

const stubOptions: WikiOptions = { llmProvider: { generateText: async () => '{}' } };
const P = 'llm_wiki_';

async function version(db: SQLiteAdapter): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(`SELECT value FROM ${P}meta WHERE key = 'schema_version'`);
  return row?.value ?? null;
}
async function tableCols(db: SQLiteAdapter, table: string): Promise<string[]> {
  return (await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${P}${table})`)).map((c) => c.name);
}
async function fresh(): Promise<SQLiteAdapter> {
  const db = openTestDatabase();
  await new WikiMemory(db, stubOptions).setup();
  return db;
}
async function rollBackTo19(db: SQLiteAdapter): Promise<void> {
  for (const table of ['entries', 'tasks']) {
    await db.execAsync(`ALTER TABLE ${P}${table} DROP COLUMN stale_after_raw`);
    await db.execAsync(`ALTER TABLE ${P}${table} DROP COLUMN okf_extra`);
  }
  await db.runAsync(`UPDATE ${P}meta SET value = '19' WHERE key = 'schema_version'`);
}

describe('migration v20: stale_after_raw and okf_extra on entries and tasks (specs/okf-v03 §F)', () => {
  it('is registered; a fresh store has the columns on both tables and the stamp', async () => {
    expect(MIGRATIONS.some((m) => m.version === 20)).toBe(true);
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(20);
    const db = await fresh();
    expect(await version(db)).toBe(String(CURRENT_SCHEMA_VERSION));
    expect(await tableCols(db, 'entries')).toEqual(expect.arrayContaining(['stale_after_raw', 'okf_extra']));
    expect(await tableCols(db, 'tasks')).toEqual(expect.arrayContaining(['stale_after_raw', 'okf_extra']));
  });

  it('upgrades a v19 store, preserves rows, and a second setup() is a no-op', async () => {
    const db = await fresh();
    // Seed rows before the rollback so the upgrade path must keep them.
    await db.runAsync(
      `INSERT INTO ${P}entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count)
       VALUES ('f20', 'e20', 'T', 'B', '[]', 'certain', 'user_stated', 1, 1, 0)`,
    );
    await db.runAsync(
      `INSERT INTO ${P}tasks (id, entity_id, description, created_at, updated_at)
       VALUES ('t20', 'e20', 'D', 1, 1)`,
    );
    await rollBackTo19(db);
    await new WikiMemory(db, stubOptions).setup();
    expect(await tableCols(db, 'entries')).toEqual(expect.arrayContaining(['stale_after_raw', 'okf_extra']));
    expect(await tableCols(db, 'tasks')).toEqual(expect.arrayContaining(['stale_after_raw', 'okf_extra']));
    expect(await version(db)).toBe(String(CURRENT_SCHEMA_VERSION));
    expect((await db.getFirstAsync<{ id: string }>(`SELECT id FROM ${P}entries WHERE id = 'f20'`))?.id).toBe('f20');
    expect((await db.getFirstAsync<{ id: string }>(`SELECT id FROM ${P}tasks WHERE id = 't20'`))?.id).toBe('t20');
    await expect(new WikiMemory(db, stubOptions).setup()).resolves.toBeUndefined();
  });

  it('the v20 body is idempotent on a store that already has the columns', async () => {
    const db = await fresh();
    const v20 = MIGRATIONS.find((m) => m.version === 20);
    expect(v20).toBeDefined();
    await expect(v20!.run(db, P)).resolves.toBeUndefined();
    expect((await tableCols(db, 'entries')).filter((c) => c === 'okf_extra')).toHaveLength(1);
    expect((await tableCols(db, 'tasks')).filter((c) => c === 'stale_after_raw')).toHaveLength(1);
  });

  it('adds no indexes (spec §F: verbatim/JSON columns; no filter queries)', async () => {
    const db = await fresh();
    const idx = await db.getAllAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND (name LIKE '%stale_after_raw%' OR name LIKE '%okf_extra%')`,
    );
    expect(idx).toHaveLength(0);
  });
});
