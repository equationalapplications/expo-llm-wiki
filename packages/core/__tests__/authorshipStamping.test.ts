import { describe, it, expect, vi, afterEach } from 'vitest';
import { WikiMemory } from '../src/WikiMemory';
import { openTestDatabase } from './helpers/sqliteAdapter';
import { makeDiagnosticWiki, HASH_A, HASH_B } from './helpers/diagnosticsHarness';
import { LEGACY_AUTO } from './helpers/legacyAutoConfig';
import type { SQLiteAdapter, WikiDiagnostic } from '../src/types';

const ENGINE = 'process:llm-wiki';

// The stamping tests read raw columns: hydration derives the tier from
// generated_at + current events, which is asserted separately where it matters.
async function entryRows(db: SQLiteAdapter, entityId = 'e1'): Promise<Array<{ id: string; title: string; generated_by: string | null; lifecycle_status: string }>> {
  return db.getAllAsync(
    `SELECT id, title, generated_by, lifecycle_status FROM llm_wiki_entries WHERE entity_id = ? AND deleted_at IS NULL ORDER BY title`,
    [entityId],
  );
}

async function taskDescriptionsStamped(db: SQLiteAdapter, entityId = 'e1'): Promise<Array<{ description: string; generated_by: string | null }>> {
  return db.getAllAsync(
    `SELECT description, generated_by FROM llm_wiki_tasks WHERE entity_id = ? AND deleted_at IS NULL ORDER BY description`,
    [entityId],
  );
}

describe('§C1 engine authorship stamping (specs/okf-v03)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('ingestDocument full-path rows carry the engine actor', async () => {
    const h = await makeDiagnosticWiki({
      generateText: async () => JSON.stringify({ facts: [{ title: 'Ingested fact', body: 'Body', tags: [], confidence: 'certain' }] }),
    });
    await h.wiki.ingestDocument('e1', { sourceRef: 'doc.md', sourceHash: HASH_A, documentChunk: 'Some document text.' });
    const rows = await entryRows(h.db);
    expect(rows.map((r) => r.title)).toEqual(['Ingested fact']);
    expect(rows.every((r) => r.generated_by === ENGINE)).toBe(true);
  });

  it('ingestDocument partial-path rows carry the engine actor', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = await makeDiagnosticWiki({
      generateText: vi.fn()
        .mockResolvedValueOnce(JSON.stringify({ facts: [{ title: 'Partial fact', body: 'Body', tags: [], confidence: 'certain' }] }))
        .mockRejectedValueOnce(new Error('provider outage')),
    });
    const result = await h.wiki.ingestDocument('e1', {
      sourceRef: 'doc.md',
      sourceHash: HASH_A,
      documentChunk: 'first chunk text. second chunk text.',
      maxChunkLength: 20,
      chunkOverlap: 0,
    });
    expect(result.failedChunks).toBe(1);
    const rows = await entryRows(h.db);
    expect(rows.map((r) => r.title)).toEqual(['Partial fact']);
    expect(rows[0]!.generated_by).toBe(ENGINE);
  });

  it('host upsertGraph rows carry no actor', async () => {
    const h = await makeDiagnosticWiki();
    await h.db.withTransactionAsync((tx) =>
      h.wiki.upsertGraph('e1', {
        sourceRef: 'host.md',
        sourceHash: HASH_B,
        nodes: [{ id: 'n1', type: '', title: 'Host node', body: 'Host body' }],
        edges: [],
      }, tx),
    );
    const rows = await entryRows(h.db);
    expect(rows.map((r) => r.title)).toEqual(['Host node']);
    expect(rows[0]!.generated_by).toBeNull();
  });

  it('legacy librarian facts and tasks are stamped', async () => {
    const h = await makeDiagnosticWiki({
      config: { ...LEGACY_AUTO },
      generateText: async () => JSON.stringify({
        facts: [{ title: 'Legacy fact', body: 'Body', tags: [], confidence: 'inferred' }],
        tasks: [{ description: 'Legacy task', priority: 3 }],
      }),
    });
    await h.wiki.write('e1', { event_type: 'observation', summary: 'Something happened that the pass reads.' });
    await h.wiki.runLibrarian('e1');
    expect((await entryRows(h.db)).every((r) => r.generated_by === ENGINE)).toBe(true);
    expect(await taskDescriptionsStamped(h.db)).toEqual([{ description: 'Legacy task', generated_by: ENGINE }]);
  });
});

describe('§C1 ops-apply stamping', () => {
  // Mirrors the derivedEvents.test.ts ops harness: two LLM calls (extract, resolve).
  type Resp = (p: { systemPrompt: string; userPrompt: string }) => unknown | Promise<unknown>;
  const embedFn = async (t: string) => [/acme/i.test(t) ? 1 : 0, 0, /engineer/i.test(t) ? 1 : 0, 0.5];
  function mkOps(responses: Resp[]) {
    const db = openTestDatabase();
    const diagnostics: WikiDiagnostic[] = [];
    let i = 0;
    const generateText = vi.fn(async (p: { systemPrompt: string; userPrompt: string }) => JSON.stringify(await responses[i++](p)));
    const wiki = new WikiMemory(db, {
      llmProvider: { generateText, embed: embedFn },
      config: { autoLibrarianThreshold: 1000, librarian: { strategy: 'ops' } },
      onDiagnostic: (d: WikiDiagnostic) => diagnostics.push(d),
    });
    return { db, wiki, generateText, diagnostics };
  }
  const CAND = (source_event?: string) => ({
    title: 'User is a senior engineer at Acme', body: 'Staff engineer since 2020', tags: [], confidence: 'certain',
    ...(source_event === undefined ? {} : { source_event }),
  });
  const UPD = { ops: [{ item: 0, op: 'UPDATE', target: 'n1', title: 'User is a principal engineer at Acme', body: 'Principal engineer since 2020' }] };
  const SUP = { ops: [{ item: 0, op: 'SUPERSEDE', target: 'n1' }] };

  async function seedTarget(
    t: ReturnType<typeof mkOps>,
    opts: { source_type?: string; generated_by?: string | null } = {},
  ) {
    await t.wiki.setup();
    await t.db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, source_type, confidence, created_at, updated_at, generated_by)
       VALUES ('acme','u','User works at Acme','Engineer since 2020',?, 'certain',1,1,?)`,
      [opts.source_type ?? 'librarian_inferred', opts.generated_by ?? null],
    );
    await t.wiki.runReembed();
    await t.db.runAsync(`INSERT INTO llm_wiki_events (id, entity_id, event_type, summary, created_at) VALUES ('evt_1','u','observation','promoted',100)`);
  }
  const rowOf = (db: SQLiteAdapter, id: string) =>
    db.getFirstAsync<{ id: string; title: string; generated_by: string | null; lifecycle_status: string; superseded_by: string | null }>(
      `SELECT id, title, generated_by, lifecycle_status, superseded_by FROM llm_wiki_entries WHERE id = ?`, [id],
    ) as Promise<{ id: string; title: string; generated_by: string | null; lifecycle_status: string; superseded_by: string | null }>;

  it('ADD facts and task inserts are stamped', async () => {
    const t = mkOps([
      () => ({ facts: [CAND('e1')], tasks: [{ description: 'Ops task', priority: 2 }] }),
      () => ({ ops: [{ item: 0, op: 'ADD' }] }),
    ]);
    await t.wiki.setup();
    await t.db.runAsync(`INSERT INTO llm_wiki_events (id, entity_id, event_type, summary, created_at) VALUES ('evt_1','u','observation','x',100)`);
    await t.wiki.runLibrarian('u');
    const rows = await entryRows(t.db, 'u');
    expect(rows.map((r) => r.title)).toEqual(['User is a senior engineer at Acme']);
    expect(rows[0]!.generated_by).toBe(ENGINE);
    expect(await taskDescriptionsStamped(t.db, 'u')).toEqual([{ description: 'Ops task', generated_by: ENGINE }]);
  });

  it('the in-place UPDATE fills a NULL actor and never overwrites a foreign actor', async () => {
    const t = mkOps([() => ({ facts: [CAND('e1')], tasks: [] }), () => UPD]);
    await seedTarget(t);
    await t.wiki.runLibrarian('u');
    const row = await rowOf(t.db, 'acme');
    expect(row.title).toBe('User is a principal engineer at Acme');
    expect(row.generated_by).toBe(ENGINE);

    const f = mkOps([() => ({ facts: [CAND('e1')], tasks: [] }), () => UPD]);
    await seedTarget(f, { generated_by: 'reference_agent/gemini-2.5-pro' });
    await f.wiki.runLibrarian('u');
    const foreign = await rowOf(f.db, 'acme');
    expect(foreign.title).toBe('User is a principal engineer at Acme');
    expect(foreign.generated_by).toBe('reference_agent/gemini-2.5-pro');
  });

  it('the engine-authored SUPERSEDE replacement is stamped; the replaced row keeps its own actor', async () => {
    const t = mkOps([() => ({ facts: [CAND('e1')], tasks: [] }), () => SUP]);
    await seedTarget(t, { source_type: 'user_stated', generated_by: 'human:kurt' });
    await t.wiki.runLibrarian('u');
    const old = await rowOf(t.db, 'acme');
    expect(old.superseded_by).not.toBeNull();
    const repl = await rowOf(t.db, old.superseded_by!);
    expect(repl.title).toBe('User is a senior engineer at Acme');
    expect(repl.generated_by).toBe(ENGINE);
    expect(old.generated_by).toBe('human:kurt');
  });

  it('the contradicts-document draft is stamped', async () => {
    const t = mkOps([() => ({ facts: [CAND('e1')], tasks: [] }), () => UPD]);
    await seedTarget(t, { source_type: 'immutable_document' });
    await t.wiki.runLibrarian('u');
    const d = t.diagnostics.filter((x) => x.code === 'contradicts_document');
    expect(d).toHaveLength(1);
    const rows = await entryRows(t.db, 'u');
    const draft = rows.find((r) => r.title === 'User is a principal engineer at Acme');
    expect(draft).toBeDefined();
    expect(draft!.lifecycle_status).toBe('draft');
    expect(draft!.generated_by).toBe(ENGINE);
  });
});

describe('§C1 refinement 18 — actor-less host facts', () => {
  async function rememberedWiki() {
    const h = await makeDiagnosticWiki();
    const fact = await h.wiki.remember('e1', { title: 'Kurt prefers tea', body: 'Stated in passing.' });
    await h.wiki.writeOkfTrust(fact.id, 'e1', [{ by: 'human:alice', at: new Date(Date.now()).toISOString() }]);
    return { h, fact };
  }

  it('a human-verified remember() fact rewritten by the host stays human-reviewed', async () => {
    const { h, fact } = await rememberedWiki();
    expect((await h.wiki.__testAccess.entryRepo.findByIds([fact.id]))[0]!.trustTier).toBe('human-reviewed');

    // Host rewrite: same id, changed content, no actor supplied.
    await h.db.withTransactionAsync(async (tx) => {
      await h.wiki.__testAccess.entryRepo.upsert({ ...fact, title: 'Kurt prefers coffee' }, tx);
    });
    const row = await h.db.getFirstAsync<{ generated_by: string | null }>(
      `SELECT generated_by FROM llm_wiki_entries WHERE id = ?`, [fact.id],
    );
    expect(row!.generated_by).toBeNull();
    expect((await h.wiki.__testAccess.entryRepo.findByIds([fact.id]))[0]!.trustTier).toBe('human-reviewed');
  });

  it('setGeneratedBy leaves updated_at alone and the tier follows the currency rule; a later host rewrite de-currents the verification', async () => {
    const { h, fact } = await rememberedWiki();
    const before = await h.db.getFirstAsync<{ updated_at: number }>(`SELECT updated_at FROM llm_wiki_entries WHERE id = ?`, [fact.id]);
    await h.wiki.setGeneratedBy(fact.id, 'e1', 'human:kurt');
    const after = await h.db.getFirstAsync<{ updated_at: number }>(`SELECT updated_at FROM llm_wiki_entries WHERE id = ?`, [fact.id]);
    expect(Number(after!.updated_at)).toBe(Number(before!.updated_at));
    // The verification was recorded after the write, so it is still current.
    expect((await h.wiki.__testAccess.entryRepo.findByIds([fact.id]))[0]!.trustTier).toBe('human-reviewed');

    // A later host rewrite: real content change at a strictly later instant
    // (the repo's `at` binds updated_at), so the verification is no longer
    // current — generatedAt = updated_at > the event's `at`.
    await h.db.withTransactionAsync(async (tx) => {
      await h.wiki.__testAccess.entryRepo.upsert({ ...fact, title: 'Kurt prefers coffee' }, tx, Date.now() + 60_000);
    });
    expect((await h.wiki.__testAccess.entryRepo.findByIds([fact.id]))[0]!.trustTier).toBe('unverified');
  });
});

describe('§C5 shared write instant', () => {
  it('a grounded librarian fact reads machine-confirmed and survives export → import', async () => {
    const ON = { grounding: { mode: 'draft' as const, writers: ['librarian' as const] } };
    const h = await makeDiagnosticWiki({
      config: { ...LEGACY_AUTO, ...ON },
      generateText: async () => JSON.stringify({
        facts: [{ title: 'Grounded', body: 'Body', tags: [], confidence: 'inferred', evidence: ['the engine weaves algebraic patterns'] }],
        tasks: [],
      }),
    });
    await h.wiki.write('e1', { event_type: 'observation', summary: 'Ada said the engine weaves algebraic patterns nightly.' });
    await h.wiki.runLibrarian('e1');

    const row = await h.db.getFirstAsync<{ id: string; updated_at: number; last_verified_at: number | null; generated_by: string | null }>(
      `SELECT id, updated_at, last_verified_at, generated_by FROM llm_wiki_entries WHERE title = 'Grounded'`,
    );
    expect(row!.generated_by).toBe(ENGINE);
    expect(row!.last_verified_at).not.toBeNull();
    // The write and its verification share one instant (the write's).
    expect(Number(row!.updated_at)).toBe(Number(row!.last_verified_at));
    expect((await h.wiki.__testAccess.entryRepo.findByIds([row!.id]))[0]!.trustTier).toBe('machine-confirmed');

    const dump = await h.wiki.exportDump(['e1']);
    const db2 = openTestDatabase();
    const wiki2 = new WikiMemory(db2, { llmProvider: { generateText: async () => '{}' } });
    await wiki2.setup();
    await wiki2.importDump(dump);
    const imported = await db2.getFirstAsync<{ generated_by: string | null; updated_at: number; last_verified_at: number | null }>(
      `SELECT generated_by, updated_at, last_verified_at FROM llm_wiki_entries`,
    );
    expect(imported!.generated_by).toBe(ENGINE);
    expect(Number(imported!.updated_at)).toBe(Number(imported!.last_verified_at));
    expect((await wiki2.__testAccess.entryRepo.findByIds([(await db2.getFirstAsync<{ id: string }>(`SELECT id FROM llm_wiki_entries`))!.id]))[0]!.trustTier).toBe('machine-confirmed');
    await db2.closeAsync();
  });

  it('a grounded ingest fact shares the write instant and reads machine-confirmed', async () => {
    const ON = { grounding: { mode: 'draft' as const, writers: ['ingest' as const] } };
    const h = await makeDiagnosticWiki({
      config: ON,
      generateText: async () => JSON.stringify({
        facts: [{ title: 'Grounded ingest', body: 'Body', tags: [], confidence: 'inferred', evidence: ['algebraic patterns for the differential analyser'] }],
      }),
    });
    await h.wiki.ingestDocument('e1', {
      sourceRef: 'doc.md',
      sourceHash: HASH_A,
      documentChunk: 'The engine weaves algebraic patterns for the differential analyser.',
    });
    const row = await h.db.getFirstAsync<{ id: string; updated_at: number; last_verified_at: number | null; generated_by: string | null }>(
      `SELECT id, updated_at, last_verified_at, generated_by FROM llm_wiki_entries`,
    );
    expect(row!.generated_by).toBe(ENGINE);
    expect(Number(row!.updated_at)).toBe(Number(row!.last_verified_at));
    expect((await h.wiki.__testAccess.entryRepo.findByIds([row!.id]))[0]!.trustTier).toBe('machine-confirmed');
  });
});
