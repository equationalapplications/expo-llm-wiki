import { describe, it, expect } from 'vitest';
import { deriveTrustTier } from '@equationalapplications/core-okf';
import { WikiMemory } from '../src/WikiMemory';
import { openTestDatabase } from './helpers/sqliteAdapter';
import type { SQLiteAdapter } from '../src/types';

const stubOptions = { llmProvider: { generateText: async () => '{}' } } as const;

async function makeWiki(
  onDiagnostic?: (d: unknown) => void,
): Promise<{ wiki: WikiMemory; db: SQLiteAdapter }> {
  const db = openTestDatabase();
  const wiki = new WikiMemory(db, {
    llmProvider: { generateText: async () => '{}' },
    ...(onDiagnostic ? { onDiagnostic } : {}),
  } as typeof stubOptions);
  await wiki.setup();
  return { wiki, db };
}

async function insertProbeFact(db: SQLiteAdapter, updatedAt: number): Promise<void> {
  await db.runAsync(
    `INSERT INTO llm_wiki_entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at) VALUES ('probe', 'e1', 'T', 'B', 'certain', 'user_stated', ?, ?)`,
    [updatedAt, updatedAt],
  );
}

describe('OkfTrustWritesRepository', () => {
  it('writeOkfTrust does not change updated_at', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await insertProbeFact(db, t);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:ahormati', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ updated_at: number; okf_verified: string; last_verified_by: string }>(
      `SELECT updated_at, okf_verified, last_verified_by FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(Number(row?.updated_at)).toBe(t);
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:ahormati', at: '2026-01-01T00:00:00Z' }]);
    expect(row?.last_verified_by).toBe('human:ahormati');
  });

  it('#510: appending to a row holding corrupt elements drops them — no fake events', async () => {
    // The append SQL keeps only stored elements whose json_each `type`
    // column is 'object' (#510 review M2; type column per T1.5 r2):
    // merge-patch would otherwise rewrite a stored scalar into `{}` — a
    // fake event the unrestricted branch would count as machine-confirmed.
    // Corrupt elements are absent, not laundered.
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[42,null]' WHERE id = 'probe'`);

    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:ahormati', at: '2026-01-01T00:00:00Z' }]);

    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([
      { by: 'human:ahormati', at: '2026-01-01T00:00:00Z' },
    ]);
    expect(deriveTrustTier(JSON.parse(row?.okf_verified ?? '[]'))).toBe('human-reviewed');
  });

  it('#510: a stored plain object without by/at survives an append (object element kept)', async () => {
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[{}]' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'process:x', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    const parsed = JSON.parse(row?.okf_verified ?? '[]');
    expect(parsed).toEqual([{}, { by: 'process:x', at: '2026-01-01T00:00:00Z' }]);
    expect(deriveTrustTier(parsed)).toBe('machine-confirmed'); // {} still counts; no human event
  });

  it('#510 r3 M1 (amended T1.5 r1): a stored bare-mapping okf_verified drops on append (array-gated)', async () => {
    // json_each accepts a top-level object (it iterates its VALUES), so the
    // r2-era "json_each rejects it" pin was mechanism-wrong: the throw came
    // from json_type(value) parsing non-JSON TEXT values, and an
    // object-VALUED bare mapping sailed through the json_type(value)='object'
    // filter and laundered its inner objects into events (probe-verified
    // 2026-12-05). The history arm is now array-gated: a non-array stored
    // value contributes nothing, exactly like the stored-row readers
    // (parseJsonArray / parse_json_array both return [] on a bare mapping).
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(
      `UPDATE llm_wiki_entries SET okf_verified = '{"by":"human:x","at":"2026-01-01T00:00:00Z"}' WHERE id = 'probe'`,
    );
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'process:y', at: '2026-02-01T00:00:00Z' }]);
    // The bare mapping is dropped (healed to a list), not resurrected.
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([
      { by: 'process:y', at: '2026-02-01T00:00:00Z' },
    ]);
  });

  it('#510 T1.5 r1: an object-VALUED bare mapping is NOT laundered into events', async () => {
    // The laundering shape: a bare mapping whose values are event-shaped
    // objects used to pass the json_type(value)='object' filter (json_each
    // iterates the mapping's values) and merge into the stored history as
    // fake events. Array-gating closes it: nothing but the caller's batch
    // lands.
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(
      `UPDATE llm_wiki_entries SET okf_verified = '{"backfill":{"by":"ghost","at":"2025-01-01T00:00:00Z"}}' WHERE id = 'probe'`,
    );
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:real', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    const parsed = JSON.parse(row?.okf_verified ?? '[]');
    expect(parsed).toEqual([{ by: 'human:real', at: '2026-01-01T00:00:00Z' }]);
    expect(parsed.some((e: { by?: string }) => e.by === 'ghost')).toBe(false);
  });

  it('#510 T1.5 r2: a corrupt STRING element inside a stored list is DROPPED on append', async () => {
    // json_each's `type` column reports each element's ACTUAL type — unlike
    // json_type(value), which RE-PARSES the element text (probe-verified
    // 2026-12-05: json_type('{"by":"x"}') = 'object'). The r1-era
    // loud-throw pin rested on that re-parse; the type-column filter
    // removes both the throw and the laundering it hid: string elements
    // drop, exactly like the stored-row readers read them (absent).
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '["human:x"]' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'process:y', at: '2026-02-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([
      { by: 'process:y', at: '2026-02-01T00:00:00Z' },
    ]);
  });

  it('#510 T1.5 r2: a DOUBLE-ENCODED element is not laundered into an event', async () => {
    // The laundering shape json_type(value) missed: a stored string holding
    // JSON re-parses as 'object' through json_type(value) and json_patch
    // then turns it into a REAL event (probe: ghost event incorporated).
    // With the type-column filter the string drops instead.
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(
      `UPDATE llm_wiki_entries SET okf_verified = '["{\\"by\\":\\"human:ghost\\",\\"at\\":\\"2025-01-01T00:00:00Z\\"}"]' WHERE id = 'probe'`,
    );
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:real', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    const parsed = JSON.parse(row?.okf_verified ?? '[]');
    expect(parsed).toEqual([{ by: 'human:real', at: '2026-01-01T00:00:00Z' }]);
    expect(parsed.some((e: { by?: string }) => e.by === 'human:ghost')).toBe(false);
  });

  it('#510 T1.5 r2: corrupt elements in the INCOMING batch are filtered before the write', async () => {
    // Engine write paths never persist a corrupt element from the caller's
    // batch either: json_patch would rewrite a scalar 42 into {} (a fake
    // machine-confirmed event) and null would ride into storage verbatim
    // (probe-verified 2026-12-05). Same plain-object rule as the import
    // sanitizer and the readers.
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await wiki.writeOkfTrust('probe', 'e1', [
      42,
      null,
      { by: 'human:real', at: '2026-01-01T00:00:00Z' },
    ] as unknown as Parameters<WikiMemory['writeOkfTrust']>[2]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([
      { by: 'human:real', at: '2026-01-01T00:00:00Z' },
    ]);
  });

  it('#510 T1.5 r2: a corrupt-only batch is a no-op — no write, mirrors untouched', async () => {
    const { wiki, db } = await makeWiki();
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(
      `UPDATE llm_wiki_entries SET okf_verified = '[]', last_verified_by = 'prior', last_verified_at = 1700000000000 WHERE id = 'probe'`,
    );
    await wiki.writeOkfTrust('probe', 'e1', [42] as unknown as Parameters<
      WikiMemory['writeOkfTrust']
    >[2]);
    const row = await db.getFirstAsync<{
      okf_verified: string;
      last_verified_by: string | null;
      last_verified_at: number | null;
    }>(`SELECT okf_verified, last_verified_by, last_verified_at FROM llm_wiki_entries WHERE id = 'probe'`);
    expect(row?.okf_verified).toBe('[]');
    expect(row?.last_verified_by).toBe('prior');
    expect(row?.last_verified_at).toBe(1_700_000_000_000);
  });

  it('#510 T4-R1 M1: append drops are REPORTED — corrupt stored history + corrupt batch emit one diagnostic', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[42,null,"{\\"by\\":\\"ghost\\"}"]' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [7, { by: 'human:real', at: '2026-01-01T00:00:00Z' }] as unknown as Parameters<
      WikiMemory['writeOkfTrust']
    >[2]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:real', at: '2026-01-01T00:00:00Z' }]);
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 4 }); // 2 stored scalars + 1 stored string + 1 batch scalar
  });

  it('#510 T4-R1 M1: a corrupt-only batch reports its drops even though nothing is written', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(
      `UPDATE llm_wiki_entries SET okf_verified = '[]', last_verified_by = 'prior' WHERE id = 'probe'`,
    );
    await wiki.writeOkfTrust('probe', 'e1', [42] as unknown as Parameters<WikiMemory['writeOkfTrust']>[2]);
    const row = await db.getFirstAsync<{ okf_verified: string; last_verified_by: string }>(
      `SELECT okf_verified, last_verified_by FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(row?.okf_verified).toBe('[]');
    expect(row?.last_verified_by).toBe('prior');
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 });
  });

  it('#510 T4-R1 m1: a non-JSON stored value no longer throws — it drops whole (reader parity)', async () => {
    // json_valid gating (T4-R1 m1): the append previously raised on 'not
    // json' / '' via json_type; the readers return [] for both. The append
    // now heals the row the same way, and the drop is counted.
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = 'not json' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 });
  });

  it('#510 T4-R1 M1: no diagnostic on a clean append', async () => {
    const diagnostics: Array<{ code: string }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(0);
  });

  it('#510 T4-R1 nit: the tasks arm reports drops the same way (SQL parity)', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, created_at, updated_at) VALUES ('probe_t', 'e1', 'T', 1700000000000, 1700000000000)`,
    );
    await db.runAsync(
      `UPDATE llm_wiki_tasks SET okf_verified = '["{\\"by\\":\\"ghost\\"}"]' WHERE id = 'probe_t'`,
    );
    await wiki.writeOkfTrustTask('probe_t', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_tasks WHERE id = 'probe_t'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ taskId: 'probe_t', count: 1 });
  });

  it('#510 T4-D1 M1: a corrupt-only batch does NOT report stored drops that never happen', async () => {
    // The no-op path leaves the stored history untouched, so its diagnostic
    // counts ONLY the batch drops — stored `[42,null]` stays stored and is
    // not claimed as healed.
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[42,null]' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [7] as unknown as Parameters<WikiMemory['writeOkfTrust']>[2]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(row?.okf_verified).toBe('[42,null]'); // untouched — nothing "healed"
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 }); // batch only, NOT 3
  });

  it('#510 T4-D1 m6: a stored bare mapping counts as one whole-value drop', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(
      `UPDATE llm_wiki_entries SET okf_verified = '{"by":"human:x","at":"2026-01-01T00:00:00Z"}' WHERE id = 'probe'`,
    );
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'process:y', at: '2026-02-01T00:00:00Z' }]);
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 });
  });

  it('#510 T4-D1 m6: a stored empty-string okf_verified counts as one whole-value drop', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 });
  });

  it('#510 T4-D1 m2 (hardened T4-D2 M2): a COMMIT FAILURE after the append delivers no diagnostic', async () => {
    // The real property: the append RUNS inside the transaction, the commit
    // then fails — the buffered drops fall out of scope and nothing is
    // delivered. (The d1 version of this test threw before the append ran,
    // so it could not fail against the old inline-emit code — exactly how
    // the shared-instance leak got through.)
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET lifecycle_status = 'draft' WHERE id = 'probe'`);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[42]' WHERE id = 'probe'`);
    const orig = db.withTransactionAsync.bind(db);
    db.withTransactionAsync = async (fn: (tx: SQLiteAdapter) => Promise<unknown>) => {
      await db.runAsync('BEGIN');
      try {
        await fn(db); // the append runs for real inside the "transaction"
      } catch (e) {
        await db.runAsync('ROLLBACK');
        throw e;
      }
      await db.runAsync('ROLLBACK'); // simulate a COMMIT that fails → rollback
      throw new Error('simulated COMMIT failure');
    };
    await expect(wiki.promoteDraft('probe', 'e1', { by: 'human:kurt' })).rejects.toThrow(/COMMIT failure/);
    db.withTransactionAsync = orig; // restore before the follow-up write
    // Rolled back => the buffered diagnostic is discarded, not delivered.
    expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(0);

    // The leak shape (shared instance buffer): the NEXT successful write
    // delivers only its own drops, never the rolled-back row's.
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:clean', at: '2026-03-01T00:00:00Z' }]);
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 }); // its own stored [42] drop, nothing from the failed tx
  });

  it('#510 T4-D2 m2: an unwired host pays no extra count read', async () => {
    const { wiki, db } = await makeWiki(); // no onDiagnostic wired
    await insertProbeFact(db, 1_700_000_000_000);
    const sql: string[] = [];
    const origRun = db.runAsync.bind(db);
    const origGet = db.getFirstAsync.bind(db);
    db.runAsync = ((statement: string, ...rest: unknown[]) => {
      sql.push(String(statement));
      return origRun(statement, ...rest);
    }) as typeof db.runAsync;
    db.getFirstAsync = ((statement: string, ...rest: unknown[]) => {
      sql.push(String(statement));
      return origGet(statement, ...rest);
    }) as typeof db.getFirstAsync;
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    // The rewrite itself must be the only statement — no COUNT read
    // (T4-D5 #5: pinned on the actual property, not the driver method).
    expect(sql.filter((statement) => statement.includes('COUNT('))).toHaveLength(0);
  });

  it('#510 T4-D2 m3: the tasks no-op arm counts only batch drops (copy-paste-twin guard)', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, created_at, updated_at) VALUES ('probe_t', 'e1', 'T', 1700000000000, 1700000000000)`,
    );
    await db.runAsync(`UPDATE llm_wiki_tasks SET okf_verified = '[42,null]' WHERE id = 'probe_t'`);
    await wiki.writeOkfTrustTask('probe_t', 'e1', [7] as unknown as Parameters<
      WikiMemory['writeOkfTrustTask']
    >[2]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_tasks WHERE id = 'probe_t'`,
    );
    expect(row?.okf_verified).toBe('[42,null]');
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ taskId: 'probe_t', count: 1 }); // batch only
  });

  it('#510 T4-D3 M1: an append works inside a host-owned transaction (no nested BEGIN)', async () => {
    // The append never opens an internal transaction (the T4-D2 m1 wrap was
    // removed in T4-D3 M1): a host holding its own transaction on the same
    // connection can call it — an internal BEGIN here would fail with
    // "cannot start a transaction within a transaction" and the adapter's
    // ROLLBACK path would tear down the HOST's transaction.
    const { wiki, db } = await makeWiki(); // unwired — and no drops work runs
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync('BEGIN');
    try {
      await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
      await db.runAsync('COMMIT');
    } catch (e) {
      try { await db.runAsync('ROLLBACK'); } catch { /* no tx active — a nested-BEGIN regression already rolled it back */ }
      throw e;
    }
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
  });

  it('#510 T4-D3 M1: a wired host inside a host-owned transaction still reports its drops', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[42]' WHERE id = 'probe'`);
    await db.runAsync('BEGIN');
    try {
      await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
      await db.runAsync('COMMIT');
    } catch (e) {
      try { await db.runAsync('ROLLBACK'); } catch { /* no tx active — a nested-BEGIN regression already rolled it back */ }
      throw e;
    }
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 });
  });

  it('#510 T4-D4 M1: a host ROLLBACK after the append leaves the diagnostic delivered (accepted bound 2)', async () => {
    // The engine cannot see a HOST-owned rollback: the diagnostic was
    // already flushed when the append resolved inside the host's
    // transaction. This pins the KNOWN behaviour documented as accepted
    // bound 2 (okf-trust-writes.ts header / diagnostics guide) — the next
    // append will re-report the still-stored corrupt element.
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '[42]' WHERE id = 'probe'`);
    await db.runAsync('BEGIN');
    try {
      await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
      await db.runAsync('ROLLBACK'); // host decides the transaction was a mistake
    } catch (e) {
      try { await db.runAsync('ROLLBACK'); } catch { /* already rolled back */ }
      throw e;
    }
    // KNOWN behaviour (accepted bound 2): the diagnostic was delivered even
    // though the drop never persisted. Not a leak — a documented bound.
    const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'probe', count: 1 });
    // And the row still holds the corrupt element, as the delivered
    // diagnostic implied a drop that was later undone by the host.
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(row?.okf_verified).toBe('[42]');
  });

  it('#510 T4-D4 m3: the tasks twin works inside a host-owned transaction too', async () => {
    const { wiki, db } = await makeWiki(); // unwired
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, created_at, updated_at) VALUES ('probe_t', 'e1', 'T', 1700000000000, 1700000000000)`,
    );
    await db.runAsync('BEGIN');
    try {
      await wiki.writeOkfTrustTask('probe_t', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
      await db.runAsync('COMMIT');
    } catch (e) {
      try { await db.runAsync('ROLLBACK'); } catch { /* already rolled back */ }
      throw e;
    }
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_tasks WHERE id = 'probe_t'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
  });

  it('#510 T4-D5 #3: an append against a MISSING row persists and reports nothing', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    // no-op arm against a missing row: batch corrupt, row absent
    await wiki.writeOkfTrust('no-such-id', 'e1', [7] as unknown as Parameters<
      WikiMemory['writeOkfTrust']
    >[2]);
    // normal arm against a missing row
    await wiki.writeOkfTrust('also-missing', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(0);
  });

  it('#510 T4-D5 #6: a stored JSON scalar counts one drop; stored JSON null counts zero', async () => {
    const diagnostics: Array<{ code: string; detail?: Record<string, unknown> }> = [];
    const onDiagnostic = (d: unknown) => diagnostics.push(d as { code: string; detail?: Record<string, unknown> });
    const { wiki, db } = await makeWiki(onDiagnostic);
    await insertProbeFact(db, 1_700_000_000_000);
    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = '5' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(1);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);

    await db.runAsync(`UPDATE llm_wiki_entries SET okf_verified = 'null' WHERE id = 'probe'`);
    await wiki.writeOkfTrust('probe', 'e1', [{ by: 'human:y', at: '2026-02-01T00:00:00Z' }]);
    // JSON null is ABSENT (sanitizer parity), not a drop — no new diagnostic.
    expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(1);
    const row2 = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(JSON.parse(row2?.okf_verified ?? '[]')).toEqual([{ by: 'human:y', at: '2026-02-01T00:00:00Z' }]);
  });

  it('#510: the tasks append arm drops corrupt elements the same way (SQL parity)', async () => {
    const { wiki, db } = await makeWiki();
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, created_at, updated_at) VALUES ('probe_t', 'e1', 'T', 1700000000000, 1700000000000)`,
    );
    await db.runAsync(`UPDATE llm_wiki_tasks SET okf_verified = '[42,null]' WHERE id = 'probe_t'`);
    await wiki.writeOkfTrustTask('probe_t', 'e1', [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{ okf_verified: string }>(
      `SELECT okf_verified FROM llm_wiki_tasks WHERE id = 'probe_t'`,
    );
    expect(JSON.parse(row?.okf_verified ?? '[]')).toEqual([
      { by: 'human:x', at: '2026-01-01T00:00:00Z' },
    ]);
  });

  it('setLifecycleStatus does not change updated_at', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await insertProbeFact(db, t);
    await wiki.setLifecycleStatus('probe', 'e1', 'deprecated');
    const probe = await db.getFirstAsync<{ updated_at: number; lifecycle_status: string }>(
      `SELECT updated_at, lifecycle_status FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(Number(probe?.updated_at)).toBe(t);
    expect(probe?.lifecycle_status).toBe('deprecated');
  });

  it('setStaleAfter(null) clears the column without touching updated_at', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at, stale_after) VALUES ('probe2', 'e1', 'T', 'B', 'certain', 'user_stated', ?, ?, 12345)`,
      [t, t],
    );
    await wiki.setStaleAfter('probe2', 'e1', null);
    const row = await db.getFirstAsync<{ updated_at: number; stale_after: number | null }>(
      `SELECT updated_at, stale_after FROM llm_wiki_entries WHERE id = 'probe2'`,
    );
    expect(Number(row?.updated_at)).toBe(t);
    expect(row?.stale_after).toBeNull();
  });

  it('writeOkfSources does not change updated_at', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await insertProbeFact(db, t);
    await wiki.writeOkfSources('probe', 'e1', [{ resource: 'https://example.com', id: 'a' }]);
    const row = await db.getFirstAsync<{ updated_at: number; okf_sources: string }>(
      `SELECT updated_at, okf_sources FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(Number(row?.updated_at)).toBe(t);
    expect(JSON.parse(row?.okf_sources ?? '[]')).toEqual([{ resource: 'https://example.com', id: 'a' }]);
  });

  it('setGeneratedBy does not change updated_at', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await insertProbeFact(db, t);
    await wiki.setGeneratedBy('probe', 'e1', 'process:cron-nightly');
    const row = await db.getFirstAsync<{ updated_at: number; generated_by: string }>(
      `SELECT updated_at, generated_by FROM llm_wiki_entries WHERE id = 'probe'`,
    );
    expect(Number(row?.updated_at)).toBe(t);
    expect(row?.generated_by).toBe('process:cron-nightly');
  });

  // §B3 pair exclusivity (owner fix 5): a valid cutoff clears a prior raw
  // value — an old unparseable `stale_after_raw` must never survive a later
  // valid write and pin isStale true forever — and clearing NULLs both.
  it('setStaleAfter with a valid cutoff clears a prior stale_after_raw without touching updated_at', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at, stale_after_raw) VALUES ('probe3', 'e1', 'T', 'B', 'certain', 'user_stated', ?, ?, 'garbage')`,
      [t, t],
    );
    await wiki.setStaleAfter('probe3', 'e1', 1_234_567_890);
    const row = await db.getFirstAsync<{ updated_at: number; stale_after: number | null; stale_after_raw: string | null }>(
      `SELECT updated_at, stale_after, stale_after_raw FROM llm_wiki_entries WHERE id = 'probe3'`,
    );
    expect(Number(row?.updated_at)).toBe(t);
    expect(Number(row?.stale_after)).toBe(1_234_567_890);
    expect(row?.stale_after_raw).toBeNull();
  });

  it('setStaleAfter(null) NULLs both columns', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at, stale_after, stale_after_raw) VALUES ('probe4', 'e1', 'T', 'B', 'certain', 'user_stated', ?, ?, 555, 'garbage')`,
      [t, t],
    );
    await wiki.setStaleAfter('probe4', 'e1', null);
    const row = await db.getFirstAsync<{ stale_after: number | null; stale_after_raw: string | null }>(
      `SELECT stale_after, stale_after_raw FROM llm_wiki_entries WHERE id = 'probe4'`,
    );
    expect(row?.stale_after).toBeNull();
    expect(row?.stale_after_raw).toBeNull();
  });

  it('setStaleAfterTask mirrors the pair exclusivity (valid cutoff clears raw; clearing NULLs both)', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, status, priority, created_at, updated_at, stale_after_raw) VALUES ('tprobe1', 'e1', 'T', 'pending', 0, ?, ?, 'garbage')`,
      [t, t],
    );
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, status, priority, created_at, updated_at, stale_after, stale_after_raw) VALUES ('tprobe2', 'e1', 'T', 'pending', 0, ?, ?, 555, 'garbage')`,
      [t, t],
    );
    await wiki.setStaleAfterTask('tprobe1', 'e1', 1_234_567_890);
    await wiki.setStaleAfterTask('tprobe2', 'e1', null);
    const rows = await db.getAllAsync<{ id: string; stale_after: number | null; stale_after_raw: string | null }>(
      `SELECT id, stale_after, stale_after_raw FROM llm_wiki_tasks WHERE entity_id = 'e1' ORDER BY id`,
    );
    expect(rows).toEqual([
      { id: 'tprobe1', stale_after: 1_234_567_890, stale_after_raw: null },
      { id: 'tprobe2', stale_after: null, stale_after_raw: null },
    ]);
  });

  // spec okf-v03 §C landmine: the old json_object('by', …, 'at', …)
  // projection rebuilt every stored entry with only its by/at, stripping any
  // other per-entry key on every append. The per-element
  // json_patch(old_entry, json_object('by', …, 'at', …)) keeps the x- extras.
  it('writeOkfTrust appends to a history carrying x- extras and preserves them', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    const existing = JSON.stringify([
      { by: 'human:bob', at: '2025-06-01T00:00:00Z', 'x-note': 'older pass' },
      {
        by: 'human:alice',
        at: '2026-01-01T00:00:00Z',
        'x-note': 'checked against the primary source',
        'x-refs': ['a', 'b'],
      },
    ]);
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, confidence, source_type, created_at, updated_at, okf_verified) VALUES ('probe5', 'e1', 'T', 'B', 'certain', 'user_stated', ?, ?, ?)`,
      [t, t, existing],
    );
    await wiki.writeOkfTrust('probe5', 'e1', [{ by: 'human:carol', at: '2026-12-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{
      updated_at: number;
      okf_verified: string;
      last_verified_by: string | null;
      last_verified_at: number | null;
    }>(
      `SELECT updated_at, okf_verified, last_verified_by, last_verified_at FROM llm_wiki_entries WHERE id = 'probe5'`,
    );
    // Sort by `at` so the assertion pins exact per-entry content (extras in,
    // appended by/at as given) without pinning the DAO's array order.
    const history = JSON.parse(row?.okf_verified ?? '[]') as Array<Record<string, unknown>>;
    history.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    expect(history).toEqual([
      { by: 'human:bob', at: '2025-06-01T00:00:00Z', 'x-note': 'older pass' },
      {
        by: 'human:alice',
        at: '2026-01-01T00:00:00Z',
        'x-note': 'checked against the primary source',
        'x-refs': ['a', 'b'],
      },
      { by: 'human:carol', at: '2026-12-01T00:00:00Z' },
    ]);
    expect(row?.last_verified_by).toBe('human:carol');
    expect(Number(row?.last_verified_at)).toBe(new Date('2026-12-01T00:00:00Z').getTime());
    expect(Number(row?.updated_at)).toBe(t);
  });

  it('writeOkfTrustTask mirrors the extras-preserving append on tasks', async () => {
    const { wiki, db } = await makeWiki();
    const t = 1_700_000_000_000;
    const existing = JSON.stringify([
      { by: 'human:bob', at: '2025-06-01T00:00:00Z', 'x-note': 'older pass' },
    ]);
    await db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, status, priority, created_at, updated_at, okf_verified) VALUES ('tprobe3', 'e1', 'T', 'pending', 0, ?, ?, ?)`,
      [t, t, existing],
    );
    await wiki.writeOkfTrustTask('tprobe3', 'e1', [{ by: 'human:carol', at: '2026-12-01T00:00:00Z' }]);
    const row = await db.getFirstAsync<{
      updated_at: number;
      okf_verified: string;
      last_verified_by: string | null;
      last_verified_at: number | null;
    }>(
      `SELECT updated_at, okf_verified, last_verified_by, last_verified_at FROM llm_wiki_tasks WHERE id = 'tprobe3'`,
    );
    const history = JSON.parse(row?.okf_verified ?? '[]') as Array<Record<string, unknown>>;
    history.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    expect(history).toEqual([
      { by: 'human:bob', at: '2025-06-01T00:00:00Z', 'x-note': 'older pass' },
      { by: 'human:carol', at: '2026-12-01T00:00:00Z' },
    ]);
    expect(row?.last_verified_by).toBe('human:carol');
    expect(Number(row?.last_verified_at)).toBe(new Date('2026-12-01T00:00:00Z').getTime());
    expect(Number(row?.updated_at)).toBe(t);
  });
});
