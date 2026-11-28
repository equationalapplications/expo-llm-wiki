import { describe, it, expect } from 'vitest';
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
    const txCalls = { n: 0 };
    const spy = makeSpy(raw, seen, txCalls);
    await new VectorRemovalRepository(spy, P).trimPendingOverflow('e1', 100, 100);
    expect(txCalls.n).toBe(1);
    expect(seen.length).toBe(3);
  });
});
