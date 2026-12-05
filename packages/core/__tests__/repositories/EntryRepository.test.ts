import { describe, it, expect, beforeEach, vi } from 'vitest';
import { openTestDatabase } from '../helpers/sqliteAdapter';
import { setupDatabase } from '../../src/db/schema';
import { MIGRATIONS } from '../../src/db/migrations';
import { EntryRepository } from '../../src/repositories/EntryRepository';
import { OutboxRepository } from '../../src/repositories/OutboxRepository';
import type { SQLiteAdapter, WikiFact } from '../../src/types';

async function setupWithOutbox(db: SQLiteAdapter, prefix: string): Promise<void> {
  await setupDatabase(db, prefix);
  const migration = MIGRATIONS.find(m => m.version === 4);
  if (migration) {
    await migration.run(db, prefix);
  }
}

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
    created_at: Date.now(),
    updated_at: Date.now(),
    last_accessed_at: null,
    deleted_at: null,
    access_count: 0,
    ...overrides,
  };
}

describe('EntryRepository', () => {
  let db: ReturnType<typeof openTestDatabase>;
  let repo: EntryRepository;
  let outbox: OutboxRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupDatabase(db, 'llm_wiki_');
    // Create outbox for all tests since it's now required
    const migration = MIGRATIONS.find(m => m.version === 4);
    if (migration) {
      await migration.run(db, 'llm_wiki_');
    }
    outbox = new OutboxRepository(db, 'llm_wiki_', true);
    repo = new EntryRepository(db, 'llm_wiki_', outbox);
  });

  it('mapRowToFact handles missing/null tags', async () => {
    await db.execAsync(`INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count)
      VALUES ('f1', 'e1', 'T', 'B', 'not-json', 'certain', 'user_stated', 1, 1, 0)`);
    const facts = await repo.findByIds(['f1']);
    expect(facts.length).toBe(1);
    expect(Array.isArray(facts[0].tags)).toBe(true);
  });

  it('findByIds chunks at 501st ID', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 501; i++) {
      const f = makeFact({ id: `f${i}`, title: `Fact ${i}` });
      await db.withTransactionAsync(async () => {
        await repo.upsert(f, db);
      });
      ids.push(f.id);
    }
    const facts = await repo.findByIds(ids);
    expect(facts.length).toBe(501);
  });

  it('upsert overwrites existing record (LWW)', async () => {
    const fact = makeFact({ title: 'V1' });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    fact.title = 'V2';
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const facts = await repo.findByIds([fact.id]);
    expect(facts[0].title).toBe('V2');
  });

  it('upsert sets updated_at to now (timestamp authority in repo)', async () => {
    const before = Date.now();
    const fact = makeFact();
    const result = await db.withTransactionAsync(async () => {
      return repo.upsert(fact, db);
    });
    expect(result.changes).toBe(1);
    const rows = await db.getAllAsync(`SELECT updated_at FROM llm_wiki_entries WHERE id = ?`, [fact.id]);
    expect(Number(rows[0].updated_at)).toBeGreaterThanOrEqual(before);
  });

  it('upsert binds the internal at as updated_at in place of its own clock read (§C5 shared write instant)', async () => {
    const T = 1_700_000_000_000;
    const fact = makeFact({
      generated_by: 'process:llm-wiki',
      okf_verified: [{ by: 'machine:grounding', at: new Date(T).toISOString() }],
      last_verified_at: T,
      last_verified_by: 'machine:grounding',
    });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db, T);
    });
    const rows = await db.getAllAsync(`SELECT updated_at FROM llm_wiki_entries WHERE id = ?`, [fact.id]);
    expect(Number(rows[0].updated_at)).toBe(T);
  });

  it('softDelete sets deleted_at and updated_at', async () => {
    const fact = makeFact();
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const result = await db.withTransactionAsync(async () => {
      return repo.softDelete(fact.id, fact.entity_id, db);
    });
    expect(result.changes).toBe(1);
    const rows = await db.getAllAsync(`SELECT deleted_at, updated_at FROM llm_wiki_entries WHERE id = ?`, [fact.id]);
    expect(Number(rows[0].deleted_at)).toBeGreaterThan(0);
    expect(Number(rows[0].updated_at)).toBeGreaterThan(0);
  });

  it('getPrunableMetadata returns only old soft-deleted rows', async () => {
    const oldFact = makeFact({ id: 'old1' });
    await db.withTransactionAsync(async () => {
      await repo.upsert(oldFact, db);
    });
    await db.withTransactionAsync(async () => {
      await repo.softDelete(oldFact.id, oldFact.entity_id, db);
    });
    // Manually set old deleted_at
    await db.execAsync(`UPDATE llm_wiki_entries SET deleted_at = ${Date.now() - 10 * 86400000} WHERE id = 'old1'`);
    const recentFact = makeFact({ id: 'recent1' });
    await db.withTransactionAsync(async () => {
      await repo.upsert(recentFact, db);
    });
    await db.withTransactionAsync(async () => {
      await repo.softDelete(recentFact.id, recentFact.entity_id, db);
    });
    const cutoff = Date.now() - 5 * 86400000;
    const rows = await repo.getPrunableMetadata('entity1', cutoff);
    expect(rows.length).toBe(1);
    expect(rows[0].id).toBe('old1');
  });

  it('findRecentByEntityId with excludeSourceRef keeps NULL source_ref rows in the index', async () => {
    // Regression for the cross-sourceRef title index used by
    // IngestionService.ts:167. NULL source_ref rows exist in production
    // (librarian_inferred facts — see MaintenanceService.ts:518, 744) and
    // do not belong to the excluded sourceRef, so they must remain available
    // for edges to resolve against.
    const excluded = makeFact({ id: 'excluded', source_ref: 'a.ts' });
    const otherRef = makeFact({ id: 'otherRef', source_ref: 'b.ts' });
    const nullRef = makeFact({ id: 'nullRef', source_ref: null });
    for (const f of [excluded, otherRef, nullRef]) {
      await db.withTransactionAsync(async () => {
        await repo.upsert(f, db);
      });
    }

    const rows = await repo.findRecentByEntityId('entity1', 500, db, 'a.ts');
    const ids = rows.map(r => r.id).sort();
    expect(ids).toEqual(['nullRef', 'otherRef']);
  });
});

describe('EntryRepository with OutboxRepository', () => {
  let db: ReturnType<typeof openTestDatabase>;
  let repo: EntryRepository;
  let outbox: OutboxRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupWithOutbox(db, 'llm_wiki_');
    outbox = new OutboxRepository(db, 'llm_wiki_', true);
    repo = new EntryRepository(db, 'llm_wiki_', outbox);
  });

  it('upsert() with tx stages outbox entry with operation=INSERT for new records', async () => {
    const fact = makeFact();
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const pending = await outbox.fetchPending();
    expect(pending.length).toBe(1);
    expect(pending[0].operation).toBe('INSERT');
    expect(pending[0].record_id).toBe(fact.id);
    expect(pending[0].table_name).toBe('entries');
    expect(pending[0].entity_id).toBe(fact.entity_id);
  });

  it('upsert() with tx stages outbox entry with operation=UPDATE for existing records', async () => {
    const fact = makeFact();
    // First insert
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    // Clear outbox to simulate fresh state
    await db.runAsync('DELETE FROM llm_wiki_outbox');
    // Now update
    fact.title = 'Updated';
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const pending = await outbox.fetchPending();
    expect(pending.length).toBe(1);
    expect(pending[0].operation).toBe('UPDATE');
  });

  it('upsert() with deleted_at stages outbox entry with operation=DELETE', async () => {
    const fact = makeFact({ deleted_at: Date.now() });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const pending = await outbox.fetchPending();
    expect(pending.length).toBe(1);
    expect(pending[0].operation).toBe('DELETE');
  });

  it('softDelete() with tx stages outbox entry with operation=DELETE', async () => {
    const fact = makeFact();
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    await db.withTransactionAsync(async () => {
      await repo.softDelete(fact.id, fact.entity_id, db);
    });
    const pending = await outbox.fetchPending();
    // Should have 2 entries: INSERT + DELETE
    expect(pending.length).toBe(2);
    expect(pending[1].operation).toBe('DELETE');
    expect(pending[1].record_id).toBe(fact.id);
  });

  it('upsert() requires tx and always stages outbox entry', async () => {
    const fact = makeFact();
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const pending = await outbox.fetchPending();
    expect(pending.length).toBe(1);
  });

  it('rollback of tx removes both entry and outbox row', async () => {
    const fact = makeFact();
    await expect(
      db.withTransactionAsync(async () => {
        await repo.upsert(fact, db);
        throw new Error('simulated rollback');
      }),
    ).rejects.toThrow('simulated rollback');

    const entries = await db.getAllAsync('SELECT * FROM llm_wiki_entries WHERE id = ?', [fact.id]);
    expect(entries.length).toBe(0);
    const pending = await outbox.fetchPending();
    expect(pending.length).toBe(0);
  });

  it('upsertForImport persists and round-trips okf_type', async () => {
    const fact = makeFact({ id: 'fact_okf', okf_type: 'meeting_note' });
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(fact, tx);
    });

    const [found] = await repo.findAllByEntityId('entity1');
    expect(found.okf_type).toBe('meeting_note');
  });

  it('upsertForImport defaults okf_type to null when absent', async () => {
    const fact = makeFact({ id: 'fact_no_okf' });
    delete (fact as any).okf_type;
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(fact, tx);
    });

    const [found] = await repo.findAllByEntityId('entity1');
    expect(found.okf_type).toBeNull();
  });

  describe('findMiniSearchRowsByIds', () => {
    const insert = (id: string, entityId: string, title: string, deletedAt: number | null = null) =>
      db.runAsync(
        `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count, deleted_at)
         VALUES (?, ?, ?, 'B', '["t"]', 'certain', 'user_stated', 1, 1, 0, ?)`,
        [id, entityId, title, deletedAt],
      );

    it('returns only live rows of the entity among the requested ids', async () => {
      await insert('a', 'e1', 'A');
      await insert('b', 'e1', 'B', 5); // soft-deleted
      await insert('c', 'e2', 'C'); // other entity
      await insert('d', 'e1', 'D'); // live but not requested

      const rows = await repo.findMiniSearchRowsByIds('e1', ['a', 'b', 'c', 'missing']);

      expect(rows).toEqual([{ id: 'a', entity_id: 'e1', title: 'A', body: 'B', tags: '["t"]' }]);
    });

    it('returns the same columns as findMiniSearchRows', async () => {
      await insert('a', 'e1', 'A');
      const byId = await repo.findMiniSearchRowsByIds('e1', ['a']);
      const full = (await repo.findMiniSearchRows('e1')).filter((r) => r.id === 'a');
      expect(byId).toEqual(full);
    });

    it('chunks id lists longer than 500', async () => {
      const ids = Array.from({ length: 1200 }, (_, i) => `f${i}`);
      for (const id of ids) await insert(id, 'e1', id);
      const spy = vi.spyOn(db, 'getAllAsync');

      const rows = await repo.findMiniSearchRowsByIds('e1', [...ids, 'missing']);

      expect(rows).toHaveLength(1200);
      expect(spy).toHaveBeenCalledTimes(3);
      spy.mockRestore();
    });

    it('returns [] for no ids without querying', async () => {
      const spy = vi.spyOn(db, 'getAllAsync');
      expect(await repo.findMiniSearchRowsByIds('e1', [])).toEqual([]);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });
});

describe('EntryRepository OKF v0.3 columns (specs/okf-v03 §F, §B11)', () => {
  let db: ReturnType<typeof openTestDatabase>;
  let repo: EntryRepository;
  let outbox: OutboxRepository;

  beforeEach(async () => {
    db = openTestDatabase();
    await setupDatabase(db, 'llm_wiki_');
    const migration = MIGRATIONS.find(m => m.version === 4);
    if (migration) {
      await migration.run(db, 'llm_wiki_');
    }
    outbox = new OutboxRepository(db, 'llm_wiki_', true);
    repo = new EntryRepository(db, 'llm_wiki_', outbox);
  });

  it('upsert binds stale_after_raw and okf_extra on INSERT; hydration round-trips both', async () => {
    const fact = makeFact({
      id: 'f_v03',
      stale_after_raw: 'not-a-date',
      okf_extra: { 'x-custom': 'keep me', nested: { a: 1 } },
    });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });

    const stored = await db.getFirstAsync<{ stale_after_raw: string | null; okf_extra: string | null }>(
      `SELECT stale_after_raw, okf_extra FROM llm_wiki_entries WHERE id = 'f_v03'`,
    );
    expect(stored?.stale_after_raw).toBe('not-a-date');
    expect(JSON.parse(stored?.okf_extra ?? 'null')).toEqual({ 'x-custom': 'keep me', nested: { a: 1 } });

    const [found] = await repo.findByIds(['f_v03']);
    expect(found.stale_after_raw).toBe('not-a-date');
    expect(found.okf_extra).toEqual({ 'x-custom': 'keep me', nested: { a: 1 } });
  });

  it('a content-write upsert (conflict path) leaves the stored v0.3 columns untouched', async () => {
    const fact = makeFact({ id: 'f_keep', stale_after_raw: 'someday', okf_extra: { a: 1 } });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    fact.title = 'Rewritten';
    delete (fact as Partial<WikiFact>).stale_after_raw;
    delete (fact as Partial<WikiFact>).okf_extra;
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });

    const stored = await db.getFirstAsync<{ stale_after_raw: string | null; okf_extra: string | null }>(
      `SELECT stale_after_raw, okf_extra FROM llm_wiki_entries WHERE id = 'f_keep'`,
    );
    expect(stored?.stale_after_raw).toBe('someday');
    expect(JSON.parse(stored?.okf_extra ?? 'null')).toEqual({ a: 1 });
  });

  it('the UPDATE outbox payload carries the stored v0.3 columns, not the caller-supplied ones', async () => {
    const fact = makeFact({ id: 'f_outbox', okf_extra: { original: true } });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    await db.runAsync('DELETE FROM llm_wiki_outbox');
    await db.withTransactionAsync(async () => {
      await repo.upsert({ ...fact, title: 'Rewritten', okf_extra: { caller: true } }, db);
    });

    const pending = await outbox.fetchPending();
    expect(pending).toHaveLength(1);
    const payload = JSON.parse(pending[0].payload) as WikiFact;
    expect(payload.okf_extra).toEqual({ original: true });
  });

  it('upsertForImport binds the two new columns on INSERT', async () => {
    const fact = makeFact({ id: 'f_import', stale_after_raw: '2026-13-45', okf_extra: { k: 'v' } });
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(fact, tx);
    });

    const [found] = await repo.findByIds(['f_import']);
    expect(found.stale_after_raw).toBe('2026-13-45');
    expect(found.okf_extra).toEqual({ k: 'v' });
  });

  it('upsertForImport overwrites stale_after_raw and okf_extra on conflict (dump is authoritative)', async () => {
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(makeFact({ id: 'f_imp_set', stale_after_raw: 'old-raw', okf_extra: { old: true } }), tx);
    });
    await db.withTransactionAsync(async (tx) => {
      await repo.upsertForImport(makeFact({ id: 'f_imp_set', stale_after_raw: null, okf_extra: { fresh: 1 } }), tx);
    });

    const stored = await db.getFirstAsync<{ stale_after_raw: string | null; okf_extra: string | null }>(
      `SELECT stale_after_raw, okf_extra FROM llm_wiki_entries WHERE id = 'f_imp_set'`,
    );
    expect(stored?.stale_after_raw).toBeNull();
    expect(JSON.parse(stored?.okf_extra ?? 'null')).toEqual({ fresh: 1 });
  });

  it('§B3 read rule: a non-null stale_after_raw hydrates isStale true (never fresh, §5.5)', async () => {
    // The importer stores a raw value only when the wire value never parsed,
    // so the read rule is unconditional: raw non-null ⇒ stale — even beside a
    // future epoch column (a pair the writers never produce together, but the
    // read side must not depend on that discipline).
    const future = Date.now() + 86_400_000;
    const past = Date.now() - 86_400_000;
    const base = `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count, stale_after, stale_after_raw)
      VALUES (?, 'e_r', 'T', 'B', '[]', 'certain', 'user_stated', 1, 1, 0, ?, ?)`;
    await db.runAsync(base, ['r_raw', future, '2026-13-45']);
    await db.runAsync(base, ['r_future', future, null]);
    await db.runAsync(base, ['r_past', past, null]);

    const byId = new Map(
      (await repo.findByIds(['r_raw', 'r_future', 'r_past'])).map((f) => [f.id, f]),
    );
    expect(byId.get('r_raw')?.isStale).toBe(true);
    expect(byId.get('r_future')?.isStale).toBe(false);
    expect(byId.get('r_past')?.isStale).toBe(true);
  });

  it('absent v0.3 columns read as absent keys (NULL = nothing to preserve)', async () => {
    const fact = makeFact({ id: 'f_null' });
    await db.withTransactionAsync(async () => {
      await repo.upsert(fact, db);
    });
    const [found] = await repo.findByIds(['f_null']);
    expect('stale_after_raw' in found).toBe(false);
    expect('okf_extra' in found).toBe(false);
  });

  it('hydration passes generatedAt = generated_by != null ? updated_at : null to deriveTrustTier (§B11)', async () => {
    // updated_at = 2000 (epoch ms) on every row. With generated_by set, a human
    // verification strictly before that instant is no longer current, so the
    // tier reads unverified; one at the instant stays current (human-reviewed).
    // Without generated_by every event counts (v0.2 sticky rule, R2), so the
    // same early human verification still reads human-reviewed.
    const base = `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count, generated_by, okf_verified)
      VALUES (?, 'e_g', 'T', 'B', '[]', 'certain', 'user_stated', 1000, 2000, 0, ?, ?)`;
    await db.runAsync(base, ['g_old', 'librarian/1.0', JSON.stringify([{ by: 'human:alice', at: '1970-01-01T00:00:01.999Z' }])]);
    await db.runAsync(base, ['g_cur', 'librarian/1.0', JSON.stringify([{ by: 'human:bob', at: '1970-01-01T00:00:02.000Z' }])]);
    await db.runAsync(base, ['g_sticky', null, JSON.stringify([{ by: 'human:carol', at: '1970-01-01T00:00:01.999Z' }])]);

    const facts = await repo.findByIds(['g_old', 'g_cur', 'g_sticky']);
    const byId = new Map(facts.map((f) => [f.id, f]));
    expect(byId.get('g_old')?.trustTier).toBe('unverified');
    expect(byId.get('g_cur')?.trustTier).toBe('human-reviewed');
    expect(byId.get('g_sticky')?.trustTier).toBe('human-reviewed');
  });

  it('#510: a corrupt okf_verified element reads without throwing and contributes nothing', async () => {
    // Issue scenario: a host SQL row holds a null element in okf_verified and
    // an actor. mapRowToFact passed generatedAt into deriveTrustTier, whose
    // currency filter read v.at with no guard — a TypeError. Post-guard the
    // corrupt element is absent: corrupt-only reads unverified, a valid event
    // beside it still tiers, and the actor-less branch no longer misreads a
    // scalar element as machine-confirmed.
    const base = `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count, generated_by, okf_verified)
      VALUES (?, 'e_g', 'T', 'B', '[]', 'certain', 'user_stated', 1000, 2000, 0, ?, ?)`;
    await db.runAsync(base, ['c_null', 'librarian/1.0', '[null]']);
    await db.runAsync(base, ['c_mix', 'librarian/1.0', JSON.stringify([null, { by: 'human:bob', at: '1970-01-01T00:00:02.000Z' }])]);
    await db.runAsync(base, ['c_arr', 'librarian/1.0', '[[]]']);
    await db.runAsync(base, ['c_scalar', null, '[42]']);

    const facts = await repo.findByIds(['c_null', 'c_mix', 'c_arr', 'c_scalar']);
    const byId = new Map(facts.map((f) => [f.id, f]));
    expect(byId.get('c_null')?.trustTier).toBe('unverified');
    expect(byId.get('c_mix')?.trustTier).toBe('human-reviewed');
    expect(byId.get('c_arr')?.trustTier).toBe('unverified');
    expect(byId.get('c_scalar')?.trustTier).toBe('unverified');
  });

  it('#513: a corrupt okf_verified element reads back RAW on the DTO (keep-raw contract)', async () => {
    // Owner ruling 2026-12-05 (specs/okf-verified-read-surface §2.2): reads
    // return the stored list verbatim — no read-time stripping. The corrupt
    // element rides the DTO typed as OkfVerifiedEntry; consumers filter with
    // the #510 plain-object rule (v !== null && typeof v === 'object' &&
    // !Array.isArray(v)). Stripping here would silently drop the element on
    // every bundle export (INTENT rule 6).
    const stored = [null, { by: 'human:bob', at: '1970-01-01T00:00:02.000Z' }];
    const base = `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, access_count, okf_verified)
      VALUES (?, 'e_g', 'T', 'B', '[]', 'certain', 'user_stated', 1000, 2000, 0, ?)`;
    await db.runAsync(base, ['raw_mix', JSON.stringify(stored)]);
    // Fable cycle 1 m6: scalar and nested-array element shapes ride raw too.
    const storedShapes = [42, [[]], { by: 'human:alice', at: '1970-01-01T00:00:03.000Z' }];
    await db.runAsync(base, ['raw_shapes', JSON.stringify(storedShapes)]);

    const facts = await repo.findByIds(['raw_mix', 'raw_shapes']);
    const byId = new Map(facts.map((f) => [f.id, f]));
    expect(byId.get('raw_mix')?.okf_verified).toEqual(stored);
    expect(byId.get('raw_mix')?.okf_verified?.[0]).toBeNull();
    expect(byId.get('raw_shapes')?.okf_verified).toEqual(storedShapes);
  });
});
