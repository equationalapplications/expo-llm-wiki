import { describe, it, expect, vi } from 'vitest';
import { openTestDatabase } from './helpers/sqliteAdapter';
import { WikiMemory } from '../src/WikiMemory';
import { VectorRemovalRepository } from '../src/repositories/VectorRemovalRepository';
import type { SQLiteAdapter } from '../src/types';

const P = 'llm_wiki_';

async function make() {
  const raw = openTestDatabase() as any;
  await new WikiMemory(raw, { llmProvider: { generateText: async () => '{}' } } as any).setup();
  return raw;
}

async function seed(raw: any, entityId: string, n: number, prefix = 'f') {
  await raw.runAsync(
    `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ?)
     INSERT INTO ${P}vector_removals (entity_id, fact_id, enqueued_at)
     SELECT ?, ? || '-' || i, 1 FROM s`,
    [n, entityId, `${prefix}-${entityId}`],
  );
}

const pending = async (raw: any, entityId: string) =>
  (await new VectorRemovalRepository(raw, P).pendingStats(entityId)).count;

type Seen = { sql: string; args: any[] };

function makeSpy(raw: any, seen: Seen[], txCalls?: { n: number }): SQLiteAdapter {
  const spy: any = { ...raw };
  for (const m of ['getAllAsync', 'getFirstAsync', 'runAsync'] as const) {
    spy[m] = (sql: string, args?: any) => {
      seen.push({ sql, args: args ?? [] });
      return raw[m](sql, args);
    };
  }
  spy.withTransactionAsync = (fn: (tx: SQLiteAdapter) => Promise<any>) => {
    if (txCalls) txCalls.n++;
    return raw.withTransactionAsync(async () => fn(spy));
  };
  return spy as SQLiteAdapter;
}

describe('VectorRemovalRepository.trimPendingOverflow', () => {
  it('12,000 rows, cap 10,000, chunk 5,000 → deletes 2,000 (cap binds)', async () => {
    const raw = await make();
    await seed(raw, 'e1', 12000);
    const repo = new VectorRemovalRepository(raw, P);
    expect(await repo.trimPendingOverflow('e1', 10000, 5000)).toBe(2000);
    expect(await pending(raw, 'e1')).toBe(10000);
  });

  it('15,001 rows → 5,000 then 1 then 0, converging at the 10,000 newest', async () => {
    const raw = await make();
    await seed(raw, 'e1', 15001);
    const repo = new VectorRemovalRepository(raw, P);
    expect(await repo.trimPendingOverflow('e1', 10000, 5000)).toBe(5000);
    expect(await repo.trimPendingOverflow('e1', 10000, 5000)).toBe(1);
    expect(await repo.trimPendingOverflow('e1', 10000, 5000)).toBe(0);
    expect(await pending(raw, 'e1')).toBe(10000);
    const oldest = await raw.getFirstAsync(
      `SELECT MIN(seq) AS m, MAX(seq) AS x FROM ${P}vector_removals WHERE entity_id = 'e1'`,
    );
    expect(oldest.x - oldest.m).toBe(9999);
    expect(oldest.x).toBe(15001);
  });

  it('at or under cap deletes nothing', async () => {
    const raw = await make();
    await seed(raw, 'e1', 100);
    const repo = new VectorRemovalRepository(raw, P);
    expect(await repo.trimPendingOverflow('e1', 100, 50)).toBe(0);
    expect(await pending(raw, 'e1')).toBe(100);
  });

  it('never touches another entity', async () => {
    const raw = await make();
    await seed(raw, 'e1', 300);
    await seed(raw, 'e2', 300);
    const repo = new VectorRemovalRepository(raw, P);
    expect(await repo.trimPendingOverflow('e1', 100, 100)).toBe(100);
    expect(await pending(raw, 'e2')).toBe(300);
  });

  it('throws when chunk > cap', async () => {
    const raw = await make();
    const repo = new VectorRemovalRepository(raw, P);
    await expect(repo.trimPendingOverflow('e1', 10, 11)).rejects.toThrow();
  });

  it('skips the delete when the external_index_in_use marker is set', async () => {
    const raw = await make();
    await seed(raw, 'e1', 300);
    await raw.runAsync(`INSERT OR REPLACE INTO ${P}meta (key, value) VALUES ('external_index_in_use', '1')`);
    const repo = new VectorRemovalRepository(raw, P);
    expect(await repo.trimPendingOverflow('e1', 100, 100)).toBe(0);
    expect(await pending(raw, 'e1')).toBe(300);
  });

  it('emits no DELETE … LIMIT and carries the atomic marker guard', async () => {
    const raw = await make();
    await seed(raw, 'e1', 300);
    const seen: Seen[] = [];
    const spy = makeSpy(raw, seen);
    await new VectorRemovalRepository(raw, P).trimPendingOverflow('e1', 100, 100, spy);
    expect(seen.length).toBe(3);
    for (const q of seen) expect(q.sql).not.toMatch(/DELETE[\s\S]*LIMIT/i);
    const del = seen.find((q) => /^\s*DELETE/i.test(q.sql))!;
    expect(del.sql).toMatch(/NOT EXISTS[\s\S]*external_index_in_use/);
  });

  it('plan honesty: three queries, EQP-pinned', async () => {
    const raw = await make();
    await seed(raw, 'e1', 15001);
    await seed(raw, 'e2', 2000);
    const seen: Seen[] = [];
    const spy = makeSpy(raw, seen);
    await new VectorRemovalRepository(raw, P).trimPendingOverflow('e1', 10000, 5000, spy);
    expect(seen.length).toBe(3);
    const plans: string[] = [];
    for (const q of seen) {
      const rows = await raw.getAllAsync(`EXPLAIN QUERY PLAN ${q.sql}`, q.args);
      plans.push(rows.map((r: any) => r.detail).join('\n'));
    }
    const idx = /USING INDEX llm_wiki_vector_removals_pending \(entity_id=\?\)/;
    for (let i = 0; i < 3; i++) expect(plans[i]).toMatch(idx);
    const selects = seen.map((q, i) => ({ q, i })).filter(({ q }) => /^\s*SELECT/i.test(q.sql));
    expect(selects.length).toBe(2);
    for (const { i } of selects) expect(plans[i]).toMatch(/TEMP B-TREE FOR ORDER BY/);
    const di = seen.findIndex((q) => /^\s*DELETE/i.test(q.sql));
    expect(plans[di]).toMatch(/SEARCH llm_wiki_meta USING INDEX sqlite_autoindex_llm_wiki_meta_1 \(key=\?\)/);
  });

  it('no-tx form opens exactly one transaction and runs all statements through its tx', async () => {
    const raw = await make();
    await seed(raw, 'e1', 300);
    const seen: Seen[] = [];
    let inside = false;
    let txCalls = 0;
    // Outer handle rejects any query issued while the callback is active, so
    // only statements routed through the callback's tx handle can succeed.
    const outer: any = { ...raw };
    for (const m of ['getAllAsync', 'getFirstAsync', 'runAsync'] as const) {
      outer[m] = (sql: string, args?: any) => {
        if (inside) throw new Error(`statement escaped the transaction: ${sql}`);
        return raw[m](sql, args);
      };
    }
    outer.withTransactionAsync = (fn: (tx: SQLiteAdapter) => Promise<any>) => {
      txCalls++;
      return raw.withTransactionAsync(async () => {
        inside = true;
        try {
          const tx: any = { ...raw };
          for (const m of ['getAllAsync', 'getFirstAsync', 'runAsync'] as const) {
            tx[m] = (sql: string, args?: any) => {
              seen.push({ sql, args: args ?? [] });
              return raw[m](sql, args);
            };
          }
          return await fn(tx as SQLiteAdapter);
        } finally {
          inside = false;
        }
      });
    };
    await new VectorRemovalRepository(outer as SQLiteAdapter, P).trimPendingOverflow('e1', 100, 100);
    expect(txCalls).toBe(1);
    expect(seen.length).toBe(3);
  });
});

describe('runPrune vector-removal valve', () => {
  const setMarker = (raw: any, v: string) =>
    raw.runAsync(`INSERT OR REPLACE INTO ${P}meta (key, value) VALUES ('external_index_in_use', ?)`, [v]);

  async function makeWiki(extra: any = {}) {
    const raw = openTestDatabase() as any;
    const diags: any[] = [];
    const wiki = new WikiMemory(raw, {
      llmProvider: { generateText: async () => '{}' },
      onDiagnostic: (d: any) => diags.push(d),
      ...extra,
    } as any);
    await wiki.setup();
    diags.length = 0;
    return { raw, wiki, diags };
  }
  const opts = { retainSoftDeletedFor: null, retainEventsFor: null } as any;
  const codes = (diags: any[], code: string) => diags.filter((d) => d.code === code);
  const hookRanker = { rankBySimilarity: async () => [], onEmbeddingPersisted: async () => {} };

  it('UNSET trim: 5,000 then 1 then 0; newest 10,000 retained; no backlog diagnostic', async () => {
    const { raw, wiki, diags } = await makeWiki();
    await seed(raw, 'e1', 15001);
    await wiki.runPrune('e1', opts);
    expect(await pending(raw, 'e1')).toBe(10001);
    await wiki.runPrune('e1', opts);
    expect(await pending(raw, 'e1')).toBe(10000);
    await wiki.runPrune('e1', opts);
    expect(await pending(raw, 'e1')).toBe(10000);
    const r = await raw.getFirstAsync(`SELECT MIN(seq) AS m, MAX(seq) AS x FROM ${P}vector_removals WHERE entity_id = 'e1'`);
    expect(r.x).toBe(15001);
    expect(r.x - r.m).toBe(9999);
    // Pins the recorded #487 valve ruling (msgs 1576078199958405121 /
    // 1576081158758998158): a successful UNSET trim emits no
    // vector_removals_* diagnostic at all (neither backlog nor trim_failed).
    expect(diags.filter((d: { code: string }) => d.code.startsWith('vector_removals_'))).toEqual([]);
  });

  it('cap-faithful: 12,000 rows delete exactly 2,000 in one pass', async () => {
    const { raw, wiki } = await makeWiki();
    await seed(raw, 'e1', 12000);
    await wiki.runPrune('e1', opts);
    expect(await pending(raw, 'e1')).toBe(10000);
  });

  it('SET: loud above 500 (rows kept), silent at or below', async () => {
    const a = await makeWiki();
    await setMarker(a.raw, '1');
    await seed(a.raw, 'e1', 600);
    await a.wiki.runPrune('e1', opts);
    const b = codes(a.diags, 'vector_removals_backlog');
    expect(b.length).toBe(1);
    expect(b[0].detail.count).toBe(600);
    expect(await pending(a.raw, 'e1')).toBe(600);

    const q = await makeWiki();
    await setMarker(q.raw, '1');
    await seed(q.raw, 'e1', 400);
    await q.wiki.runPrune('e1', opts);
    expect(codes(q.diags, 'vector_removals_backlog')).toEqual([]);
    expect(await pending(q.raw, 'e1')).toBe(400);
  });

  it('entity scoping', async () => {
    const { raw, wiki, diags } = await makeWiki();
    await setMarker(raw, '1');
    await seed(raw, 'repo:a', 700);
    await seed(raw, 'user:u', 10);
    await wiki.runPrune('user:u', opts);
    expect(diags.filter((d) => d.code === 'vector_removals_backlog')).toEqual([]);
    expect(await pending(raw, 'repo:a')).toBe(700);
    await wiki.runPrune('repo:a', opts);
    const b = codes(diags, 'vector_removals_backlog');
    expect(b.length).toBe(1);
    expect(b[0].entityId).toBe('repo:a');
    expect(b[0].detail.count).toBe(700);
  });

  it('gate predicate: hook gate never trims; force never trims or warns; none with zero prunable still warns', async () => {
    const h = await makeWiki({ vectorRanker: hookRanker });
    // setup() sets the store-wide marker; delete it so this case exercises the
    // stated hazard (hook configured, marker UNSET, >10,000 rows → trims nothing).
    await h.raw.runAsync(`DELETE FROM ${P}meta WHERE key = 'external_index_in_use'`);
    await seed(h.raw, 'e1', 10500);
    await h.wiki.runPrune('e1', opts);
    expect(await pending(h.raw, 'e1')).toBe(10500);
    expect(codes(h.diags, 'vector_removals_backlog')).toEqual([]);

    const f = await makeWiki({ vectorRanker: hookRanker, forceDeleteIgnoreRankerHook: true });
    await setMarker(f.raw, '1');
    await seed(f.raw, 'e1', 600);
    await f.wiki.runPrune('e1', opts);
    expect(codes(f.diags, 'vector_removals_backlog')).toEqual([]);
    const f2 = await makeWiki({ forceDeleteIgnoreRankerHook: true });
    await seed(f2.raw, 'e1', 10500);
    await f2.wiki.runPrune('e1', opts);
    expect(await pending(f2.raw, 'e1')).toBe(10500);

    const n = await makeWiki();
    await setMarker(n.raw, '1');
    await seed(n.raw, 'e1', 600);
    await n.wiki.runPrune('e1', { retainEventsFor: null } as any);
    expect(codes(n.diags, 'vector_removals_backlog').length).toBe(1);
  });

  it('erase-owned prune reaches the valve: SET keeps silently; UNSET trims silently', async () => {
    // Erase wipes its own evidence, so the shared prune body (owner: 'erase')
    // is the only seam; the options here differ from erase's real call.
    // (a) marker SET + 12,000 rows + erase owner: 12,000 makes a wrong trim
    // visible — the valve warns nothing here (the backlog warn is
    // host-owned only), keeping every row.
    const a = await makeWiki();
    await setMarker(a.raw, '1');
    await seed(a.raw, 'e1', 12000);
    await (a.wiki as any).maintenanceService._runPrune('e1', opts, 'erase');
    expect(a.diags.filter((d: { code: string }) => d.code.startsWith('vector_removals_'))).toEqual([]);
    expect(await pending(a.raw, 'e1')).toBe(12000);

    // (b) marker UNSET + 12,000 rows + erase owner: the valve trims to the
    // cap, silently — a successful trim emits no vector_removals_* diagnostic.
    const b = await makeWiki();
    await seed(b.raw, 'e1', 12000);
    await (b.wiki as any).maintenanceService._runPrune('e1', opts, 'erase');
    expect(await pending(b.raw, 'e1')).toBe(10000);
    expect(b.diags.filter((d: { code: string }) => d.code.startsWith('vector_removals_'))).toEqual([]);
  });

  it('best-effort: a trim failure is isolated, hand-off still happens, one trim_failed', async () => {
    const { raw, wiki, diags } = await makeWiki();
    await seed(raw, 'e1', 100);
    const spy = vi
      .spyOn(VectorRemovalRepository.prototype, 'trimPendingOverflow')
      .mockRejectedValueOnce(Object.assign(new Error('SELECT secret FROM x'), { code: 'SQLITE_BUSY' }));
    const syncedIds: string[] = [];
    const sync = vi.spyOn((wiki as any).searchService, 'syncEntries');
    try {
      await raw.runAsync(
        `INSERT INTO ${P}entries (id, entity_id, title, body, source_ref, created_at, updated_at, deleted_at) VALUES ('d', 'e1', 't', 'b', 'doc', 1, 1, 1)`,
      );
      const res = await wiki.runPrune('e1', { retainEventsFor: null, syncedIds } as any);
      expect(res.entries).toBe(1);
      expect(syncedIds).toEqual(['d']);
      expect(sync).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      sync.mockRestore();
    }
    const f = codes(diags, 'vector_removals_trim_failed');
    expect(f.length).toBe(1);
    expect(f[0].detail).toEqual({ reason: 'SQLITE_BUSY' });
  });

  it('co-emission: SET + prunable facts + >500 backlog emits both diagnostics', async () => {
    const { raw, wiki, diags } = await makeWiki();
    await setMarker(raw, '1');
    await seed(raw, 'e1', 600);
    await raw.runAsync(
      `INSERT INTO ${P}entries (id, entity_id, title, body, source_ref, created_at, updated_at) VALUES ('d', 'e1', 't', 'b', 'doc', 1, 1)`,
    );
    await raw.runAsync(`UPDATE ${P}entries SET deleted_at = 1 WHERE id = 'd'`);
    await wiki.runPrune('e1', { retainEventsFor: null } as any);
    expect(codes(diags, 'external_deletion_pending').length).toBeGreaterThan(0);
    expect(codes(diags, 'vector_removals_backlog').length).toBe(1);
  });

  it('marker semantics: only "1" keeps and warns; "0"/absent take the trim path', async () => {
    for (const [v, warns] of [['1', true], ['0', false], [null, false]] as const) {
      const { raw, wiki, diags } = await makeWiki();
      if (v !== null) await setMarker(raw, v);
      await seed(raw, 'e1', 12000);
      await wiki.runPrune('e1', opts);
      expect(codes(diags, 'vector_removals_backlog').length).toBe(warns ? 1 : 0);
      // Above the 10,000 cap: non-"1" markers must take the trim path (rows
      // drop to the cap), proving the branch split — not just silent warns.
      expect(await pending(raw, 'e1')).toBe(warns ? 12000 : 10000);
    }
  });
});
