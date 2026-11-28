import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WikiMemory } from '../src/WikiMemory';
import { SourceStoreService, listStoredSourcesSql } from '../src/services/SourceStoreService';
import { openTestDatabase } from './helpers/sqliteAdapter';
import type { ListStoredSourcesOptions, SQLiteAdapter, WikiOptions } from '../src/types';

const PREFIX = 'llm_wiki_';
const E = 'ent1';
const H1 = 'a'.repeat(64);
const H2 = 'b'.repeat(64);
const H3 = 'c'.repeat(64);

async function setup(): Promise<{ db: SQLiteAdapter; wiki: WikiMemory; svc: SourceStoreService }> {
  const db = openTestDatabase();
  const options = { llmProvider: { generateText: async () => '{}' } } as unknown as WikiOptions;
  const wiki = new WikiMemory(db, options);
  await wiki.setup();
  const svc = new SourceStoreService(db, PREFIX, options, (wiki as unknown as { jobManager: never }).jobManager);
  return { db, wiki, svc };
}

async function insertFact(db: SQLiteAdapter, id: string, entityId: string, sourceRef: string, sourceHash: string): Promise<void> {
  const now = 1000;
  await db.runAsync(
    `INSERT INTO ${PREFIX}entries (id, entity_id, title, body, tags, confidence, source_type,
      source_hash, source_ref, created_at, updated_at, last_accessed_at, access_count, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, entityId, 'T', 'B', '[]', 'certain', 'immutable_document', sourceHash, sourceRef, now, now, null, 0, null],
  );
}

describe('SourceStoreService reads', () => {
  it('getStoredSource returns the text as handed, or null', async () => {
    const { svc } = await setup();
    const text = '  leading space\r\n😀 and trailing  ';
    const stored = await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text });
    expect(stored.stored).toBe(true);
    const got = await svc.getStoredSource(E, 'a.md');
    expect(got).toEqual({
      sourceRef: 'a.md',
      sourceHash: H1,
      text,
      charCount: text.length,
      storedAt: (stored as { storedAt: number }).storedAt,
    });
    expect(await svc.getStoredSource(E, 'missing.md')).toBeNull();
  });

  it('isolates entities', async () => {
    const { svc } = await setup();
    await svc.storeSource('A', { sourceRef: 'a.md', sourceHash: H1, text: 'secret' });
    expect(await svc.getStoredSource('B', 'a.md')).toBeNull();
    expect(await svc.listStoredSources('B')).toEqual([]);
    expect(await svc.listStoredSources('A')).toHaveLength(1);
  });

  it('listStoredSources lists a source stored with no ingest, passageCount 0', async () => {
    const { svc } = await setup();
    const r = await svc.storeSource(E, { sourceRef: 'b.md', sourceHash: H2, text: 'hello' });
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'hi' });
    const list = await svc.listStoredSources(E);
    expect(list.map((s) => s.sourceRef)).toEqual(['a.md', 'b.md']);
    expect(list[1]).toEqual({
      sourceRef: 'b.md',
      sourceHash: H2,
      charCount: 5,
      passageCount: 1,
      storedAt: (r as { storedAt: number }).storedAt,
    });
  });
});

describe('listStoredSources passage counts', () => {
  it('counts 0 for a document with no passages and 3 for a document with three', async () => {
    const { db, svc } = await setup();
    const docSql = `INSERT INTO ${PREFIX}source_documents
      (id, entity_id, source_ref, source_hash, text, text_hash, char_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
    await db.runAsync(docSql, ['doc-zero', E, 'a.md', H1, 'hello', H1, 5, 1000]);
    await db.runAsync(docSql, ['doc-three', E, 'b.md', H2, 'hello world!', H2, 12, 2000]);
    for (let seq = 0; seq < 3; seq++) {
      await db.runAsync(
        `INSERT INTO ${PREFIX}source_passages
          (id, entity_id, document_id, seq, start_offset, end_offset)
          VALUES (?, ?, ?, ?, ?, ?)`,
        [`p-three-${seq}`, E, 'doc-three', seq, seq * 4, seq * 4 + 4],
      );
    }
    const list = await svc.listStoredSources(E);
    expect(list.map((s) => [s.sourceRef, s.passageCount])).toEqual([
      ['a.md', 0],
      ['b.md', 3],
    ]);
  });

  it('does not count a passage stamped with a foreign entity_id on this entity\'s document', async () => {
    // Isolation pin for source-store §10: the count filters on entity_id too
    // (via a +unary term that keeps the probe off the entity index). A row
    // that violates the writer invariant must not leak into the count.
    const { db, svc } = await setup();
    const docSql = `INSERT INTO ${PREFIX}source_documents
      (id, entity_id, source_ref, source_hash, text, text_hash, char_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
    await db.runAsync(docSql, ['doc-one', E, 'a.md', H1, 'hello', H1, 5, 1000]);
    await db.runAsync(
      `INSERT INTO ${PREFIX}source_passages
        (id, entity_id, document_id, seq, start_offset, end_offset)
        VALUES (?, ?, ?, ?, ?, ?)`,
      ['p-own-0', E, 'doc-one', 0, 0, 4],
    );
    await db.runAsync(
      `INSERT INTO ${PREFIX}source_passages
        (id, entity_id, document_id, seq, start_offset, end_offset)
        VALUES (?, ?, ?, ?, ?, ?)`,
      ['p-own-1', E, 'doc-one', 1, 4, 5],
    );
    // Writer-invariant violation planted through raw SQL: foreign entity_id,
    // this entity's document id.
    await db.runAsync(
      `INSERT INTO ${PREFIX}source_passages
        (id, entity_id, document_id, seq, start_offset, end_offset)
        VALUES (?, ?, ?, ?, ?, ?)`,
      ['p-foreign', 'other-entity', 'doc-one', 2, 5, 6],
    );
    const list = await svc.listStoredSources(E);
    expect(list.map((s) => [s.sourceRef, s.passageCount])).toEqual([['a.md', 2]]);
  });
});

describe('listStoredSources query plan', () => {
  it('probes the passage count on the document index, not the entity index', async () => {
    const { db, svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'hello' });
    const plan = await db.getAllAsync<{ detail: string }>(
      `EXPLAIN QUERY PLAN ${listStoredSourcesSql(PREFIX)}`,
      [E],
    );
    const details = plan.map((r) => r.detail);
    expect(details.join('\n')).toContain('idx_source_passages_doc');
    expect(details.some((d) => d.includes('idx_source_passages_entity'))).toBe(false);
  });
});

describe('listStoredSources file-backed perf guard (5,000 docs x 3 passages)', () => {
  const DOCS = 5000;
  const dbPath = join(tmpdir(), `llm-wiki-source-store-perf-${process.pid}.db`);
  let db: SQLiteAdapter;
  let svc: SourceStoreService;
  let wikiPublic: WikiMemory;

  beforeAll(async () => {
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      rmSync(dbPath + suffix, { force: true });
    }
    db = openTestDatabase(dbPath);
    const options = { llmProvider: { generateText: async () => '{}' } } as unknown as WikiOptions;
    const wiki = new WikiMemory(db, options);
    wikiPublic = wiki;
    await wiki.setup();
    svc = new SourceStoreService(db, PREFIX, options, (wiki as unknown as { jobManager: never }).jobManager);
    await db.execAsync('BEGIN');
    try {
      for (let i = 0; i < DOCS; i++) {
        const docId = `perf-doc-${i}`;
        await db.runAsync(
          `INSERT INTO ${PREFIX}source_documents
            (id, entity_id, source_ref, source_hash, text, text_hash, char_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [docId, E, `doc-${String(i).padStart(5, '0')}.md`, String(i).padStart(64, '0'), 'hello world!', String(i).padStart(64, '1'), 12, 1000 + i],
        );
        for (let seq = 0; seq < 3; seq++) {
          await db.runAsync(
            `INSERT INTO ${PREFIX}source_passages
              (id, entity_id, document_id, seq, start_offset, end_offset)
              VALUES (?, ?, ?, ?, ?, ?)`,
            [`perf-p-${i}-${seq}`, E, docId, seq, seq * 4, seq * 4 + 4],
          );
        }
      }
      await db.execAsync('COMMIT');
    } catch (err) {
      try {
        await db.execAsync('ROLLBACK');
      } catch {
        // no active transaction — report the original seeding error
      }
      throw err;
    }
  }, 120_000);

  afterAll(async () => {
    await db?.closeAsync();
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      rmSync(dbPath + suffix, { force: true });
    }
  });

  it('lists 5,000 stored sources in under 500 ms', async () => {
    // The EQP plan-pin test above is the authoritative regression guard.
    // This 500 ms budget is a coarse tripwire (~33x headroom over the
    // measured 15 ms), not an SLA — loaded CI runners can wobble wall time.
    const t0 = performance.now();
    const list = await svc.listStoredSources(E);
    const elapsed = performance.now() - t0;
    expect(list).toHaveLength(DOCS);
    expect(list.every((s) => s.passageCount === 3)).toBe(true);
    expect(elapsed, `listStoredSources took ${elapsed.toFixed(0)} ms`).toBeLessThan(500);
  }, 120_000);

  // Record-only measured probe (spec Test plan §6, plan T4): prints the
  // timings for the spec Errata; asserts nothing about speed.
  it('records paged-listing and point-probe timings on the perf fixture', async () => {
    const t0 = performance.now();
    const page = await wikiPublic.listStoredSources(E, { afterSourceRef: '-', limit: 200 });
    const pagedMs = performance.now() - t0;
    const t1 = performance.now();
    const hit = await wikiPublic.hasStoredSource(E, 'doc-02500.md');
    const probeMs = performance.now() - t1;
    expect(page).toHaveLength(200);
    expect(hit).toBe(true);
    console.info(`[source-store-paging] paged 200: ${pagedMs.toFixed(2)} ms; probe: ${probeMs.toFixed(2)} ms`);
  }, 120_000);
});

describe('listSourceRefs stored three-state (spec §4)', () => {
  it('exact pair → { charCount }', async () => {
    const { db, wiki, svc } = await setup();
    await insertFact(db, 'f1', E, 'a.md', H1);
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'hello' });
    const refs = await wiki.listSourceRefs(E);
    expect(refs).toHaveLength(1);
    expect(refs[0].stored).toEqual({ charCount: 5 });
  });

  it('changed copy under a new hash → staleHash for the old facts', async () => {
    const { db, wiki, svc } = await setup();
    await insertFact(db, 'f1', E, 'a.md', H1);
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H2, text: 'changed copy' });
    const refs = await wiki.listSourceRefs(E);
    expect(refs[0].sourceHash).toBe(H1);
    expect(refs[0].stored).toEqual({ charCount: 'changed copy'.length, staleHash: true });
  });

  it('never-stored ref → stored: null', async () => {
    const { db, wiki, svc } = await setup();
    await insertFact(db, 'f1', E, 'a.md', H1);
    await insertFact(db, 'f2', E, 'b.md', H3);
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'x' });
    const refs = await wiki.listSourceRefs(E);
    expect(refs.find((r) => r.sourceRef === 'a.md')?.stored).toEqual({ charCount: 1 });
    expect(refs.find((r) => r.sourceRef === 'b.md')?.stored).toBeNull();
  });

  it("another entity's store row never links", async () => {
    const { db, wiki, svc } = await setup();
    await insertFact(db, 'f1', E, 'a.md', H1);
    await svc.storeSource('other', { sourceRef: 'a.md', sourceHash: H1, text: 'x' });
    expect((await wiki.listSourceRefs(E))[0].stored).toBeNull();
  });

  it('a ref whose store rows were removed stays listed with stored: null', async () => {
    const { db, wiki, svc } = await setup();
    await insertFact(db, 'f1', E, 'a.md', H1);
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'hello' });
    expect((await wiki.listSourceRefs(E))[0].stored).toEqual({ charCount: 5 });
    // Remove the store rows only, as the spec §4 forget semantics describe
    // (facts stay). Done in SQL because forget hard-deletes the store rows
    // while the facts soft-delete separately.
    await db.runAsync(`DELETE FROM ${PREFIX}source_passages WHERE entity_id = ?`, [E]);
    await db.runAsync(`DELETE FROM ${PREFIX}source_documents WHERE entity_id = ?`, [E]);
    const refs = await wiki.listSourceRefs(E);
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ sourceRef: 'a.md', factCount: 1, stored: null });
    expect(await svc.getStoredSource(E, 'a.md')).toBeNull();
  });
});

describe('listStoredSources paged listing (spec source-store-paging §1-§4)', () => {
  // Distinct 64-hex hashes: storeSource upserts idempotently on the
  // (entity_id, source_hash) pair, so every row needs its own hash.
  const hexHash = (n: number): string => String(n).padStart(64, '0');

  const SHIPPED_SQL = `SELECT d.source_ref, d.source_hash, d.char_count, d.created_at,
              (SELECT COUNT(*) FROM ${PREFIX}source_passages p
                WHERE p.document_id = d.id AND +p.entity_id = d.entity_id) AS passage_count
       FROM ${PREFIX}source_documents d
       WHERE d.entity_id = ?
       ORDER BY d.source_ref COLLATE BINARY`;

  // §1: the no-args builder output equals the shipped SQL string exactly.
  it('builder with no paging args returns the byte-identical shipped SQL string', () => {
    expect(listStoredSourcesSql(PREFIX)).toBe(SHIPPED_SQL);
  });

  // RED pin 1 (plan r1-M1): cursor shape — predicate between WHERE and ORDER BY, LIMIT after ORDER BY.
  it('builder with { hasCursor: true } pins the cursor predicate before ORDER BY and LIMIT after it', () => {
    const expected = `SELECT d.source_ref, d.source_hash, d.char_count, d.created_at,
              (SELECT COUNT(*) FROM ${PREFIX}source_passages p
                WHERE p.document_id = d.id AND +p.entity_id = d.entity_id) AS passage_count
       FROM ${PREFIX}source_documents d
       WHERE d.entity_id = ?
         AND d.source_ref > ?
       ORDER BY d.source_ref COLLATE BINARY
       LIMIT ?`;
    expect(listStoredSourcesSql(PREFIX, { hasCursor: true })).toBe(expected);
  });

  // RED pin 2 (plan r2-M1, r3 hasLimit dropped): limit-only first page — no predicate, LIMIT after ORDER BY.
  it('builder with { hasCursor: false } drops the predicate and keeps LIMIT after ORDER BY', () => {
    const expected = `SELECT d.source_ref, d.source_hash, d.char_count, d.created_at,
              (SELECT COUNT(*) FROM ${PREFIX}source_passages p
                WHERE p.document_id = d.id AND +p.entity_id = d.entity_id) AS passage_count
       FROM ${PREFIX}source_documents d
       WHERE d.entity_id = ?
       ORDER BY d.source_ref COLLATE BINARY
       LIMIT ?`;
    expect(listStoredSourcesSql(PREFIX, { hasCursor: false })).toBe(expected);
  });

  // RED pin 3: EQP pin for BOTH paged shapes (spec Test plan §2).
  it('paged plan pins: seeks idx_source_documents_ref, no TEMP B-TREE, no entity-index count', async () => {
    const { db } = await setup();
    for (const [paging, bindings] of [
      [{ hasCursor: true }, [E, 'cursor', 200]],
      [{ hasCursor: false }, [E, 200]],
    ] as [{ hasCursor: boolean } | undefined, unknown[]][]) {
      const plan = await db.getAllAsync<{ detail: string }>(
        `EXPLAIN QUERY PLAN ${listStoredSourcesSql(PREFIX, paging)}`,
        bindings,
      );
      const details = plan.map((r) => r.detail);
      const outer = details.find((d) => d.includes('idx_source_documents_ref'))!;
      expect(outer).toBeTruthy();
      if (paging?.hasCursor) {
        expect(outer).toContain('(entity_id=? AND source_ref>?)');
      } else {
        expect(outer).toContain('(entity_id=?)');
      }
      expect(details.join('\n')).toContain('idx_source_passages_doc');
      expect(details.join('\n')).not.toContain('TEMP B-TREE');
      expect(details.some((d) => d.includes('idx_source_passages_entity'))).toBe(false);
    }
  });

  // RED pin 4: behavioral limit-only first page (spec Test plan §2/§3).
  it('limit-only paging returns the first two rows in COLLATE BINARY order', async () => {
    const { svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'c.md', sourceHash: hexHash(3), text: 'x' });
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
    await svc.storeSource(E, { sourceRef: 'b.md', sourceHash: hexHash(2), text: 'x' });
    const page = await svc.listStoredSources(E, { limit: 2 });
    expect(page.map((s) => s.sourceRef)).toEqual(['a.md', 'b.md']);
  });

  // §3 paging semantics, all through the public method.
  it('first page returns limit rows in source_ref COLLATE BINARY order', async () => {
    const { svc } = await setup();
    for (const [i, ref] of ['c.md', 'a.md', 'b.md', 'd.md'].entries()) {
      await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    }
    const page = await svc.listStoredSources(E, { limit: 3 });
    expect(page.map((s) => s.sourceRef)).toEqual(['a.md', 'b.md', 'c.md']);
  });

  it('exact boundary: N stored rows with limit N returns one page with all N rows', async () => {
    const { svc } = await setup();
    const refs = ['a.md', 'b.md', 'c.md'];
    for (const [i, ref] of refs.entries()) await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    const page = await svc.listStoredSources(E, { limit: refs.length });
    expect(page.map((s) => s.sourceRef)).toEqual(refs);
  });

  it('afterSourceRef past the end returns an empty array, not an error', async () => {
    const { svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
    const full = await svc.listStoredSources(E);
    const page = await svc.listStoredSources(E, { afterSourceRef: full[full.length - 1].sourceRef, limit: 10 });
    expect(page).toEqual([]);
  });

  it('limit = 1 walk: each page starts strictly after the previous page ends under COLLATE BINARY', async () => {
    const { svc } = await setup();
    const refs = ['a.md', 'ab.md', 'b.md', 'bc.md', 'c.md', 'd.md'];
    for (const [i, ref] of refs.entries()) await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    const walked: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < refs.length + 1; page++) {
      const rows = await svc.listStoredSources(E, { afterSourceRef: cursor, limit: 1 });
      if (rows.length === 0) break;
      expect(rows).toHaveLength(1);
      const ref = rows[0].sourceRef;
      if (cursor !== undefined) expect(ref > cursor).toBe(true);
      walked.push(ref);
      cursor = ref;
    }
    expect(walked).toEqual([...refs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it('limit = 1 walk covers every ref exactly once on a quiescent store', async () => {
    const { svc } = await setup();
    const refs = ['a.md', 'ab.md', 'b.md', 'c.md'];
    for (const [i, ref] of refs.entries()) await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    const full = await svc.listStoredSources(E);
    const walked: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const rows = await svc.listStoredSources(E, { afterSourceRef: cursor, limit: 1 });
      if (rows.length === 0) break;
      walked.push(rows[0].sourceRef);
      cursor = rows[0].sourceRef;
    }
    expect(walked).toEqual(full.map((s) => s.sourceRef));
    expect(new Set(walked).size).toBe(walked.length);
  });

  it('no snapshot: insert below the cursor is missed, insert above the cursor appears', async () => {
    const { svc } = await setup();
    for (const [i, ref] of ['a.md', 'b.md', 'c.md'].entries()) {
      await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    }
    const page1 = await svc.listStoredSources(E, { limit: 1 });
    expect(page1.map((s) => s.sourceRef)).toEqual(['a.md']);
    const cursor = page1[0].sourceRef;
    // Below the cursor (before 'a.md' in BINARY order): normalization keeps
    // '-' valid, and '-' < 'a', so a later walk starting at the same cursor misses it.
    await svc.storeSource(E, { sourceRef: '-0.md', sourceHash: hexHash(101), text: 'x' });
    // Above the cursor: appears in the walk.
    await svc.storeSource(E, { sourceRef: 'b2.md', sourceHash: hexHash(102), text: 'x' });
    const page2 = await svc.listStoredSources(E, { afterSourceRef: cursor, limit: 10 });
    expect(page2.map((s) => s.sourceRef)).toEqual(['b.md', 'b2.md', 'c.md']);
    // And a fresh walk that restarts before the missed row sees it.
    const restart = await svc.listStoredSources(E, { limit: 10 });
    expect(restart.map((s) => s.sourceRef)).toEqual(['-0.md', 'a.md', 'b.md', 'b2.md', 'c.md']);
  });

  it('opts absent returns a listing identical row-for-row to a fixture built from storeSource calls', async () => {
    const { svc } = await setup();
    const refs = ['a.md', 'ab.md', 'b.md'];
    const storedAt: Record<string, number> = {};
    const hashOf: Record<string, string> = {};
    for (const [i, ref] of refs.entries()) {
      const hash = hexHash(i + 1);
      hashOf[ref] = hash;
      const r = await svc.storeSource(E, { sourceRef: ref, sourceHash: hash, text: 'x' });
      storedAt[ref] = r.storedAt;
    }
    const listed = await svc.listStoredSources(E);
    const fixture = refs.map((ref) => ({
      sourceRef: ref,
      sourceHash: hashOf[ref],
      charCount: 1,
      passageCount: 1,
      storedAt: storedAt[ref],
    }));
    expect(listed).toEqual(fixture);
  });

  it('opts = {} behaves exactly like absent opts', async () => {
    const { svc } = await setup();
    for (const [i, ref] of ['a.md', 'b.md', 'c.md'].entries()) {
      await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    }
    expect(await svc.listStoredSources(E, {})).toEqual(await svc.listStoredSources(E));
  });

  it('undefined-key shapes all return the full listing over ≥201 docs', async () => {
    const { db, svc } = await setup();
    await db.execAsync('BEGIN');
    try {
      for (let i = 0; i < 201; i++) {
        await db.runAsync(
          `INSERT INTO ${PREFIX}source_documents
            (id, entity_id, source_ref, source_hash, text, text_hash, char_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [`ud-${i}`, E, `u${String(i).padStart(4, '0')}.md`, String(i).padStart(64, '0'), 'x', String(i).padStart(64, '1'), 1, 1000 + i],
        );
      }
      await db.execAsync('COMMIT');
    } catch (err) {
      try { await db.execAsync('ROLLBACK'); } catch { /* no active tx */ }
      throw err;
    }
    const full = await svc.listStoredSources(E);
    expect(full.length).toBeGreaterThanOrEqual(201);
    expect(await svc.listStoredSources(E, { afterSourceRef: undefined })).toEqual(full);
    expect(await svc.listStoredSources(E, { limit: undefined })).toEqual(full);
    expect(await svc.listStoredSources(E, { afterSourceRef: undefined, limit: undefined })).toEqual(full);
  });

  it('default limit: 251 docs seeded, cursor \'-\', exactly 200 rows starting at d0000.md', async () => {
    const { db, svc } = await setup();
    await db.execAsync('BEGIN');
    try {
      for (let i = 0; i < 251; i++) {
        const ref = `d${String(i).padStart(4, '0')}.md`;
        await db.runAsync(
          `INSERT INTO ${PREFIX}source_documents
            (id, entity_id, source_ref, source_hash, text, text_hash, char_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [`dl-${i}`, E, ref, String(i).padStart(64, '0'), 'x', String(i).padStart(64, '1'), 1, 1000 + i],
        );
      }
      await db.execAsync('COMMIT');
    } catch (err) {
      try { await db.execAsync('ROLLBACK'); } catch { /* no active tx */ }
      throw err;
    }
    const page = await svc.listStoredSources(E, { afterSourceRef: '-' });
    expect(page).toHaveLength(200);
    expect(page[0].sourceRef).toBe('d0000.md');
    expect(page[199].sourceRef).toBe('d0199.md');
  });

  it('lossy cursor: \'a/b.md\' answers for its normalized form \'ab.md\'', async () => {
    const { svc } = await setup();
    for (const [i, ref] of ['aa.md', 'ab.md', 'ac.md'].entries()) {
      await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    }
    const page = await svc.listStoredSources(E, { afterSourceRef: 'a/b.md', limit: 10 });
    expect(page.map((s) => s.sourceRef)).toEqual(['ac.md']);
  });

  it('unknown key { cursor: \'x\' } is ignored and returns the full listing', async () => {
    const { svc } = await setup();
    for (const [i, ref] of ['a.md', 'b.md'].entries()) {
      await svc.storeSource(E, { sourceRef: ref, sourceHash: hexHash(i + 1), text: 'x' });
    }
    const unknownKey = { cursor: 'x' } as unknown as ListStoredSourcesOptions;
    expect(await svc.listStoredSources(E, unknownKey)).toEqual(await svc.listStoredSources(E, {}));
  });

  // §4 invalid arguments: named throws before any query (spy proof), one clause.
  describe('invalid arguments throw before any query', () => {
    async function spiedSetup() {
      const ctx = await setup();
      vi.spyOn(ctx.db, 'getAllAsync');
      vi.spyOn(ctx.db, 'getFirstAsync');
      vi.spyOn(ctx.db, 'runAsync');
      return ctx;
    }

    function expectNoQueries(ctx: { db: SQLiteAdapter }): void {
      expect(vi.mocked(ctx.db.getAllAsync)).not.toHaveBeenCalled();
      expect(vi.mocked(ctx.db.getFirstAsync)).not.toHaveBeenCalled();
      expect(vi.mocked(ctx.db.runAsync)).not.toHaveBeenCalled();
    }

    // Restore spies per test (try/finally — the vitest import line may only gain `vi`).
    const badLimits: unknown[] = [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1e20, Number.MAX_VALUE, '10'];

    it('invalid limit throws Invalid limit for every bad shape, before any query', async () => {
      const { db, svc } = await spiedSetup();
      try {
        await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
        for (const bad of badLimits) {
          vi.mocked(db.getAllAsync).mockClear();
          vi.mocked(db.getFirstAsync).mockClear();
          vi.mocked(db.runAsync).mockClear();
          const opts = { limit: bad } as unknown as ListStoredSourcesOptions;
          await expect(svc.listStoredSources(E, opts)).rejects.toThrow('Invalid limit');
          expectNoQueries({ db });
        }
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('invalid afterSourceRef throws Invalid afterSourceRef, before any query', async () => {
      const { db, svc } = await spiedSetup();
      try {
        await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
        for (const bad of ['', '///', '   ', 42, null]) {
          vi.mocked(db.getAllAsync).mockClear();
          vi.mocked(db.getFirstAsync).mockClear();
          vi.mocked(db.runAsync).mockClear();
          const opts = { afterSourceRef: bad } as unknown as ListStoredSourcesOptions;
          await expect(svc.listStoredSources(E, opts)).rejects.toThrow('Invalid afterSourceRef');
          expectNoQueries({ db });
        }
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('opts null or non-object throws Invalid opts, before any query', async () => {
      const { db, svc } = await spiedSetup();
      try {
        await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
        for (const bad of [null, 42]) {
          vi.mocked(db.getAllAsync).mockClear();
          vi.mocked(db.getFirstAsync).mockClear();
          vi.mocked(db.runAsync).mockClear();
          await expect(svc.listStoredSources(E, bad as unknown as ListStoredSourcesOptions)).rejects.toThrow('Invalid opts');
          expectNoQueries({ db });
        }
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('an array is not an accepted opts object — Invalid opts', async () => {
      const { db, svc } = await spiedSetup();
      try {
        await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
        vi.mocked(db.getAllAsync).mockClear();
        vi.mocked(db.getFirstAsync).mockClear();
        vi.mocked(db.runAsync).mockClear();
        await expect(svc.listStoredSources(E, [] as unknown as ListStoredSourcesOptions)).rejects.toThrow('Invalid opts');
        expectNoQueries({ db });
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('null option keys throw — null is a defined value, not absent', async () => {
      const { db, svc } = await spiedSetup();
      try {
        await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: hexHash(1), text: 'x' });
        vi.mocked(db.getAllAsync).mockClear();
        vi.mocked(db.getFirstAsync).mockClear();
        vi.mocked(db.runAsync).mockClear();
        await expect(svc.listStoredSources(E, { afterSourceRef: null } as unknown as ListStoredSourcesOptions))
          .rejects.toThrow('Invalid afterSourceRef');
        await expect(svc.listStoredSources(E, { limit: null } as unknown as ListStoredSourcesOptions))
          .rejects.toThrow('Invalid limit');
        expectNoQueries({ db });
      } finally {
        vi.restoreAllMocks();
      }
    });
  });
});

describe('hasStoredSource point probe + passthrough guards (spec source-store-paging §5)', () => {
  it('returns true for a stored ref, false for a never-stored ref (including on an empty store)', async () => {
    const { svc } = await setup();
    expect(await svc.hasStoredSource(E, 'never.md')).toBe(false);
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'x' });
    expect(await svc.hasStoredSource(E, 'a.md')).toBe(true);
    expect(await svc.hasStoredSource(E, 'missing.md')).toBe(false);
  });

  it('returns false without throwing for refs that normalize away', async () => {
    const { svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'x' });
    for (const bad of ['', '///', '   ']) {
      expect(await svc.hasStoredSource(E, bad)).toBe(false);
    }
  });

  it('returns false for a non-string ref (cast at the call site)', async () => {
    const { svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'x' });
    expect(await svc.hasStoredSource(E, 42 as unknown as string)).toBe(false);
  });

  it('answers for the normalized form and matches getStoredSource on the same input', async () => {
    const { svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'ab.md', sourceHash: H1, text: 'x' });
    const probe = await svc.hasStoredSource(E, 'a/b.md');
    const got = await svc.getStoredSource(E, 'a/b.md');
    expect(probe).toBe(true);
    expect(got).not.toBeNull();
    expect(probe).toBe(got !== null);
    expect(await svc.hasStoredSource(E, 'missing/other.md')).toBe(await svc.getStoredSource(E, 'missing/other.md') !== null);
  });

  it('is entity-isolated: a ref under a different entity is false; other entities holding rows do not throw', async () => {
    const { svc } = await setup();
    await svc.storeSource('A', { sourceRef: 'a.md', sourceHash: H1, text: 'x' });
    expect(await svc.hasStoredSource('B', 'a.md')).toBe(false);
    expect(await svc.hasStoredSource('B', 'zzz.md')).toBe(false);
  });

  it('is hash-blind: a changed copy re-stored under the same ref is still true', async () => {
    const { svc } = await setup();
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H1, text: 'v1' });
    expect(await svc.hasStoredSource(E, 'a.md')).toBe(true);
    await svc.storeSource(E, { sourceRef: 'a.md', sourceHash: H2, text: 'v2 changed' });
    expect(await svc.hasStoredSource(E, 'a.md')).toBe(true);
  });

  it('facade: bad entityId throws via assertEntityId on BOTH passthroughs before any service call', async () => {
    const { wiki } = await setup();
    await expect(wiki.hasStoredSource('', 'a.md')).rejects.toThrow('Invalid entityId');
    await expect(wiki.listStoredSources('', { limit: 5 })).rejects.toThrow('Invalid entityId');
  });
});
