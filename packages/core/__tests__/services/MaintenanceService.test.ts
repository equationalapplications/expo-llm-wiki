import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRootIndexMd, type OkfFile } from '@equationalapplications/core-okf';
import { MaintenanceService } from '../../src/services/MaintenanceService';
import { PromptService } from '../../src/services/PromptService';
import { OntologyService } from '../../src/services/OntologyService';
import { MetadataRepository } from '../../src/repositories/MetadataRepository';
import { EdgeRepository } from '../../src/repositories/EdgeRepository';
import { EntryRepository } from '../../src/repositories/EntryRepository';
import { OutboxRepository } from '../../src/repositories/OutboxRepository';
import { MIGRATIONS } from '../../src/db/migrations';
import { openTestDatabase } from '../helpers/sqliteAdapter';
import { setupDatabase } from '../../src/db/schema';
import { LIBRARIAN_SYSTEM_PROMPT, HEAL_SYSTEM_PROMPT } from '../../src/prompts';
import { LEGACY_AUTO } from '../helpers/legacyAutoConfig';
import { WikiMemory } from '../../src/WikiMemory';
import { formatOkfBundle } from '../../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../../src/utils/parseOkfBundle';
import { makeDiagnosticWiki } from '../helpers/groundingHarness';
import type { MemoryDump, WikiDiagnostic } from '../../src/types';

describe('MaintenanceService — PromptService injection', () => {
  let mockDb: any;
  let mockOptions: any;
  let mockEntryRepo: any;
  let mockTaskRepo: any;
  let mockEventRepo: any;
  let mockMetadataRepo: any;
  let mockSearchService: any;
  let mockJobManager: any;
  let mockEmbeddingService: any;

  const librarianResponse = JSON.stringify({ facts: [], tasks: [] });
  const healResponse = JSON.stringify({ downgraded: [], deleted: [], newFacts: [] });

  beforeEach(() => {
    mockDb = {
      withTransactionAsync: vi.fn(async (fn: (tx: any) => Promise<void>) => fn(mockDb)),
      runAsync: vi.fn().mockResolvedValue({ changes: 0, lastInsertRowId: 0 }),
    };
    mockOptions = { llmProvider: { generateText: vi.fn() }, config: LEGACY_AUTO };
    mockEntryRepo = {
      findRecentByEntityId: vi.fn().mockResolvedValue([]),
      findAllByEntityId: vi.fn().mockResolvedValue([]),
      // At least one heal candidate so runHeal/doRunHeal issue a generateText
      // call — these tests exercise prompt routing, not heal semantics.
      findHealCandidatesByEntityId: vi.fn().mockResolvedValue([{
        id: 'fact1', entity_id: 'entity1', title: 'title fact1', body: 'body fact1', tags: '[]',
        confidence: 'inferred', source_type: 'librarian_inferred', source_hash: null, source_ref: null,
        created_at: 1, updated_at: 1, last_accessed_at: null, access_count: 0, deleted_at: null,
      }]),
      findAnchorRowsByIds: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue(undefined),
      markOrphaned: vi.fn().mockResolvedValue([]),
      downgradeStaleInferred: vi.fn().mockResolvedValue([]),
      downgradeByIds: vi.fn().mockResolvedValue(undefined),
      softDeleteByIds: vi.fn().mockResolvedValue(undefined),
      countHealCandidatesByEntityId: vi.fn().mockResolvedValue({ eligible: 0, deferred: 0 }),
      markHealChecked: vi.fn().mockResolvedValue(undefined),
      findInferredTitlesByEntityId: vi.fn().mockResolvedValue([]),
    };
    mockTaskRepo = {
      findAllPending: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue(undefined),
    };
    mockEventRepo = {
      getRecent: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    };
    mockMetadataRepo = {};
    mockSearchService = {
      sync: vi.fn().mockResolvedValue(undefined),
      syncEntries: vi.fn().mockResolvedValue(undefined),
      isKeywordAvailable: vi.fn().mockReturnValue(true),
      evictCache: vi.fn(),
      searchKeyword: vi.fn().mockResolvedValue([]),
    };
    mockJobManager = {
      acquireLock: vi.fn(),
      releaseLock: vi.fn(),
    };
    mockEmbeddingService = {
      embedFact: vi.fn().mockResolvedValue(true),
      notifyEmbeddingPersisted: vi.fn().mockResolvedValue(undefined),
    };
  });

  function makeService(promptService: PromptService, ontologyService?: OntologyService) {
    return new MaintenanceService(
      mockDb, 'llm_wiki_', mockOptions,
      mockEntryRepo, { softDeleteByEntityAndSourceRef: vi.fn().mockResolvedValue(0) } as any,
      mockTaskRepo, mockEventRepo, mockMetadataRepo,
      mockSearchService, mockJobManager, mockEmbeddingService,
      promptService,
      ontologyService,
    );
  }

  describe('runLibrarian', () => {
    it('uses base LIBRARIAN_SYSTEM_PROMPT by default', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(librarianResponse);
      const svc = makeService(new PromptService());
      await svc.runLibrarian('entity1');
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: LIBRARIAN_SYSTEM_PROMPT })
      );
    });

    it('ignores the removed librarianSystemPrompt config key', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(librarianResponse);
      // @ts-expect-error librarianSystemPrompt was removed in 9.0.0
      const svc = makeService(new PromptService({ librarianSystemPrompt: 'global lib' }));
      await svc.runLibrarian('entity1');
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: LIBRARIAN_SYSTEM_PROMPT })
      );
    });

    it('uses runtime promptOverride', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(librarianResponse);
      const svc = makeService(new PromptService());
      await svc.runLibrarian('entity1', { promptOverride: 'runtime lib' });
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: 'runtime lib' })
      );
    });
  });

  describe('runHeal', () => {
    it('uses base HEAL_SYSTEM_PROMPT by default', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(healResponse);
      const svc = makeService(new PromptService());
      await svc.runHeal('entity1');
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: HEAL_SYSTEM_PROMPT })
      );
    });

    it('uses global healSystemPrompt override', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(healResponse);
      const svc = makeService(new PromptService({ healSystemPrompt: 'global heal' }));
      await svc.runHeal('entity1');
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: 'global heal' })
      );
    });

    it('uses runtime promptOverride over global', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(healResponse);
      const svc = makeService(new PromptService({ healSystemPrompt: 'global heal' }));
      await svc.runHeal('entity1', { promptOverride: 'runtime heal' });
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: 'runtime heal' })
      );
    });
  });

  describe('doRunLibrarian', () => {
    it('accepts promptOverride and passes it to PromptService', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(librarianResponse);
      const svc = makeService(new PromptService());
      await svc.doRunLibrarian('entity1', 'custom lib override');
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: 'custom lib override' })
      );
    });
  });

  describe('doRunHeal', () => {
    it('accepts promptOverride and passes it to PromptService', async () => {
      mockOptions.llmProvider.generateText.mockResolvedValue(healResponse);
      const svc = makeService(new PromptService());
      await svc.doRunHeal('entity1', { promptOverride: 'custom heal override' });
      expect(mockOptions.llmProvider.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ systemPrompt: 'custom heal override' })
      );
    });
  });
});

describe('MaintenanceService — ontology integration', () => {
  const PREFIX = 'llm_wiki_';

  it('persists normalized okf_type from LLM response under strict manifest', async () => {
    const db = openTestDatabase();
    await setupDatabase(db, PREFIX);
    const outboxMigration = MIGRATIONS.find(m => m.version === 4);
    if (outboxMigration) await outboxMigration.run(db, PREFIX);
    const metadataRepo = new MetadataRepository(db, PREFIX);
    const edgeRepo = new EdgeRepository(db, PREFIX);
    const outboxRepo = new OutboxRepository(db, PREFIX, true);
    const entryRepo = new EntryRepository(db, PREFIX, outboxRepo);
    const ontologyService = new OntologyService(metadataRepo, edgeRepo, { mode: 'strict' });

    await db.withTransactionAsync(async (tx) => {
      await metadataRepo.setManifest('entity1', {
        mode: 'strict',
        manifest: {
          node_types: [{ type: 'person', description: 'An individual.' }],
          edge_types: [],
        },
      }, tx);
    });

    const librarianResponse = JSON.stringify({
      facts: [{
        title: 'Jane leads team',
        body: 'Jane is the team lead.',
        tags: [],
        confidence: 'inferred',
        okf_type: 'Person',
        edges: [],
      }],
      tasks: [],
    });

    const mockTaskRepo = { upsert: vi.fn().mockResolvedValue(undefined) };
    const mockEventRepo = { getRecent: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) };
    const mockSearchService = { sync: vi.fn(), syncEntries: vi.fn(), evictCache: vi.fn(), isKeywordAvailable: vi.fn().mockReturnValue(true) };
    const mockJobManager = { acquireLock: vi.fn(), releaseLock: vi.fn() };
    const mockEmbeddingService = { embedFact: vi.fn().mockResolvedValue(true) };

    const svc = new MaintenanceService(
      db, PREFIX,
      { llmProvider: { generateText: vi.fn().mockResolvedValue(librarianResponse) }, config: LEGACY_AUTO },
      entryRepo,
      { softDeleteByEntityAndSourceRef: vi.fn().mockResolvedValue(0) } as any,
      mockTaskRepo as any,
      mockEventRepo as any,
      metadataRepo,
      mockSearchService as any,
      mockJobManager as any,
      mockEmbeddingService as any,
      new PromptService(),
      ontologyService,
    );

    await svc.doRunLibrarian('entity1');

    const facts = await entryRepo.findRecentByEntityId('entity1', 10);
    expect(facts).toHaveLength(1);
    expect(facts[0].okf_type).toBe('person');
  });
});

describe('MaintenanceService — bundle-metadata persistence + wipe (§B7, §D)', () => {
  const META = { team: 'alpha', 'x-generator': 'hand' };
  const RAW_HOSTILE = { evil: 'evil: 1\nstatus: deprecated' };

  /** A programmatic dump for one entity, with an optional entity-level bundleMetadata record. */
  const dump = (entityId: string, meta?: Record<string, unknown>, topLevel?: Record<string, unknown>): MemoryDump =>
    ({
      generatedAt: Date.now(),
      ...(topLevel !== undefined ? { bundleMetadata: topLevel } : {}),
      entities: {
        [entityId]: {
          facts: [],
          tasks: [],
          events: [],
          edges: [],
          ...(meta !== undefined ? { bundleMetadata: meta } : {}),
        },
      },
    }) as unknown as MemoryDump;

  /** A parseable single-entity OKF bundle whose root index carries META when withMeta. */
  const bundleFiles = (entityId: string, withMeta: boolean): OkfFile[] => [
    {
      path: 'index.md',
      content: [
        '---',
        'okf_version: 0.2',
        'profile: llm-wiki/2',
        ...(withMeta ? ['team: alpha', 'x-generator: hand'] : []),
        '---',
        '',
        '## Entities',
        '',
        `* [${entityId}](entities/${entityId}/index.md)`,
        '',
      ].join('\n'),
    },
    { path: `entities/${entityId}/index.md`, content: 'Summary prose.\n' },
  ];

  async function mkFileWiki() {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-meta-'));
    const db = openTestDatabase(join(dir, 'w.db'));
    const diagnostics: WikiDiagnostic[] = [];
    const wiki = new WikiMemory(db, {
      llmProvider: { generateText: async () => '{}' },
      onDiagnostic: (d) => diagnostics.push(d),
    });
    await wiki.setup();
    const cleanup = async () => {
      await db.closeAsync();
      rmSync(dir, { recursive: true, force: true });
    };
    const storedMeta = (entityId: string) =>
      new MetadataRepository(db, 'llm_wiki_').getMeta(`okf_bundle_metadata:${entityId}`);
    return { dir, db, wiki, diagnostics, cleanup, storedMeta };
  }

  it('import → reopen → exportDump re-emits the root-index frontmatter (§B7)', async () => {
    const { dir, db, wiki } = await mkFileWiki();
    try {
      await wiki.importDump(parseOkfBundle('e1', bundleFiles('e1', true)));
      await db.closeAsync();

      const db2 = openTestDatabase(join(dir, 'w.db'));
      const wiki2 = new WikiMemory(db2, { llmProvider: { generateText: async () => '{}' } });
      await wiki2.setup();
      const exported = await wiki2.exportDump(['e1']);
      expect(exported.entities.e1.bundleMetadata).toEqual(META);
      // The re-emitted bundle-root index carries the stored record verbatim.
      const { files } = formatOkfBundle(exported, { profile: 'llm-wiki/2' });
      const root = parseRootIndexMd(files.find((f) => f.path === 'index.md')!.content);
      expect(root.metadata).toEqual(META);
      await db2.closeAsync();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('follows the summary rule exactly: set on carry, keep on merge-absent, delete on replace-absent', async () => {
    const { db, wiki, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(dump('e1', META), { merge: true });
    expect(await storedMeta('e1')).toBe(JSON.stringify(META));

    await wiki.importDump(dump('e1'), { merge: true });
    expect(await storedMeta('e1')).toBe(JSON.stringify(META));

    await wiki.importDump(dump('e1'), { merge: false });
    expect(await storedMeta('e1')).toBeNull();
    await cleanup();
  });

  it('re-import overwrites: the latest bundle wins', async () => {
    const { db, wiki, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(dump('e1', META), { merge: true });
    await wiki.importDump(dump('e1', { team: 'beta' }), { merge: true });
    expect(await storedMeta('e1')).toBe(JSON.stringify({ team: 'beta' }));
    await cleanup();
  });

  it('an empty record is carried deliberately: replace-import stores {} instead of deleting', async () => {
    const { db, wiki, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(dump('e1', META));
    await wiki.importDump(dump('e1', {}), { merge: false });
    expect(await storedMeta('e1')).toBe('{}');
    const exported = await wiki.exportDump(['e1']);
    expect(exported.entities.e1.bundleMetadata).toEqual({});
    // Emission of a carried {} adds no frontmatter keys.
    const { files } = formatOkfBundle(exported, { profile: 'llm-wiki/2' });
    expect(parseRootIndexMd(files.find((f) => f.path === 'index.md')!.content).metadata).toEqual({});
    await cleanup();
  });

  it('a record emptied by raw-slot sanitizing is carried as {} with raw_block_invalid diagnostics', async () => {
    const { wiki, diagnostics, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(dump('e1', { 'x-llm-wiki-raw': RAW_HOSTILE }), { merge: false });
    expect(await storedMeta('e1')).toBe('{}');
    const drops = diagnostics.filter(
      (d) => d.code === 'okf_bundle_metadata_invalid' && d.detail?.reason === 'raw_block_invalid',
    );
    expect(drops).toHaveLength(1);
    await cleanup();
  });

  it('a frozen host bundle still persists the sanitized record (no in-place reliance)', async () => {
    const { wiki, diagnostics, cleanup, storedMeta } = await mkFileWiki();
    const entity = Object.freeze({
      facts: [],
      tasks: [],
      events: [],
      edges: [],
      bundleMetadata: { ...META, 'x-llm-wiki-raw': RAW_HOSTILE },
    });
    await wiki.importDump({ generatedAt: Date.now(), entities: { e1: entity } } as unknown as MemoryDump);

    // The stored record is the SANITIZED one — the frozen object's original
    // (hostile) record never reaches the meta table.
    expect(JSON.parse((await storedMeta('e1'))!)).toEqual(META);
    const drops = diagnostics.filter(
      (d) => d.code === 'okf_bundle_metadata_invalid' && d.detail?.reason === 'raw_block_invalid',
    );
    expect(drops).toHaveLength(1);
    await cleanup();
  });

  it('a frozen bundle with a refused record is treated as absent: replace-import deletes the stored key', async () => {
    const { wiki, diagnostics, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(dump('e1', META));
    const entity = Object.freeze({
      facts: [],
      tasks: [],
      events: [],
      edges: [],
      bundleMetadata: 'HOSTILE_META_MARKER',
    });
    await wiki.importDump(
      { generatedAt: Date.now(), entities: { e1: entity } } as unknown as MemoryDump,
      { merge: false },
    );
    expect(await storedMeta('e1')).toBeNull();
    expect(diagnostics.some((d) => d.code === 'okf_bundle_metadata_invalid')).toBe(true);
    expect(JSON.stringify(diagnostics)).not.toContain('HOSTILE');
    await cleanup();
  });

  it('a top-level dump.bundleMetadata is ignored on import (entity-level only)', async () => {
    const { wiki, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(dump('e1', META));
    // The entity carries no record; the top-level override must not rescue the key.
    await wiki.importDump(dump('e1', undefined, { override: 'yes' }), { merge: false });
    expect(await storedMeta('e1')).toBeNull();
    await cleanup();
  });

  it('forget({ clearAll: true }) removes the key (§D) and stays scoped to the entity', async () => {
    const { wiki, cleanup, storedMeta } = await mkFileWiki();
    await wiki.importDump(
      {
        generatedAt: Date.now(),
        entities: {
          e1: { facts: [], tasks: [], events: [], edges: [], bundleMetadata: META },
          e2: { facts: [], tasks: [], events: [], edges: [], bundleMetadata: { team: 'e2' } },
        },
      } as unknown as MemoryDump,
    );
    expect(await storedMeta('e1')).not.toBeNull();
    await wiki.forget('e1', { clearAll: true });
    expect(await storedMeta('e1')).toBeNull();
    expect(await storedMeta('e2')).toBe(JSON.stringify({ team: 'e2' }));
    await cleanup();
  });
});

describe('MaintenanceService — heal §C1 stamping + §C5 shared write instant (specs/okf-v03)', () => {
  const ANCHOR_BODY = 'Babbage designed the difference engine to tabulate polynomial functions.';
  const HEAL_ON = { grounding: { mode: 'draft' as const, writers: ['heal' as const] } };
  const respond = (...facts: object[]) => JSON.stringify({ downgraded: [], deleted: [], newFacts: facts });

  const isHeal = (p: { userPrompt: string }) => p.userPrompt.startsWith('Heal Candidates') || p.userPrompt === 'Please heal the memory graph.';

  /** Grounded-heal harness, mirroring groundingHeal.test.ts: two ingested anchors, one live candidate. */
  async function healWiki(config: object, healFacts: object[]) {
    let healCalls = 0;
    const generateText = async (p: { systemPrompt: string; userPrompt: string }) => {
      if (isHeal(p)) {
        healCalls++;
        return respond(...healFacts);
      }
      const body = p.userPrompt.includes('drawings') ? 'The drawings were archived in London for decades.' : ANCHOR_BODY;
      const title = p.userPrompt.includes('drawings') ? 'Engine design archive' : 'Engine design history';
      return JSON.stringify({ facts: [{ title, body, tags: [], confidence: 'certain' }] });
    };
    const h = await makeDiagnosticWiki({ config, generateText });
    await h.wiki.ingestDocument('e1', { sourceRef: 'history.md', sourceHash: 'a'.repeat(64), documentChunk: 'history' });
    await h.wiki.ingestDocument('e1', { sourceRef: 'archive.md', sourceHash: 'b'.repeat(64), documentChunk: 'drawings' });
    const now = Date.now();
    await h.db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at)
       VALUES ('cand', 'e1', 'Engine design notes', ?, '[]', 'inferred', 'librarian_inferred', ?, ?)`,
      ['Candidate claims the engine used steam power throughout.', now, now],
    );
    return h;
  }

  const healRow = async (db: ReturnType<typeof openTestDatabase>, title: string) => {
    const row = await db.getFirstAsync<{ id: string; generated_by: string | null; updated_at: number; last_verified_at: number | null; okf_verified: string | null }>(
      `SELECT id, generated_by, updated_at, last_verified_at, okf_verified FROM llm_wiki_entries WHERE title = ? AND deleted_at IS NULL`,
      [title],
    );
    expect(row).toBeDefined();
    return row!;
  };

  it('heal-created facts carry the engine actor', async () => {
    const h = await healWiki({}, [{ title: 'Restated design', body: 'The design used steam power throughout.', tags: [], confidence: 'inferred' }]);
    await h.wiki.runHeal('e1');
    const row = await healRow(h.db, 'Restated design');
    expect(row.generated_by).toBe('process:llm-wiki');
  });

  it('a grounded heal fact shares the write instant and reads machine-confirmed', async () => {
    const h = await healWiki(HEAL_ON, [
      { title: 'Grounded heal', body: 'Grounded heal body', tags: [], confidence: 'inferred', evidence: ['to tabulate polynomial functions'] },
    ]);
    await h.wiki.runHeal('e1');
    const row = await healRow(h.db, 'Grounded heal');
    expect(row.generated_by).toBe('process:llm-wiki');
    expect(row.last_verified_at).not.toBeNull();
    expect(JSON.parse(row.okf_verified!)).toEqual([{ by: 'process:grounding-check', at: expect.any(String) }]);
    // The write and its verification share one instant (the write's, §C5).
    expect(Number(row.updated_at)).toBe(Number(row.last_verified_at));
    expect((await h.wiki.__testAccess.entryRepo.findByIds([row.id]))[0]!.trustTier).toBe('machine-confirmed');
  });
});

describe('MaintenanceService — §C4 outbox mirror completeness + export metadata tolerance (review 2026-12-04)', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const isHeal = (p: { userPrompt: string }) => p.userPrompt.startsWith('Heal Candidates') || p.userPrompt === 'Please heal the memory graph.';

  /** Heal harness with a fully custom heal reply (the §C1 describe's harness pins a fixed shape). */
  async function healWithReply(config: object, healReply: string, seed: { created_at?: number; confidence?: string; generated_by?: string | null } = {}) {
    const generateText = async (p: { systemPrompt: string; userPrompt: string }) => {
      if (isHeal(p)) return healReply;
      return JSON.stringify({ facts: [] });
    };
    const h = await makeDiagnosticWiki({ config: { enableOutbox: true, ...config }, generateText });
    const now = Date.now();
    await h.db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, generated_by, last_accessed_at)
       VALUES ('cand', 'e1', 'Engine design notes', ?, '[]', ?, 'librarian_inferred', ?, ?, ?, NULL)`,
      ['x'.repeat(4000), seed.confidence ?? 'inferred', seed.created_at ?? now, now, seed.generated_by ?? null],
    );
    return h;
  }

  const outboxPayload = async (db: ReturnType<typeof openTestDatabase>, recordId = 'cand') => {
    const row = await db.getFirstAsync<{ payload: string }>(
      `SELECT payload FROM llm_wiki_outbox WHERE operation = 'UPDATE' AND table_name = 'entries' AND record_id = ?`,
      [recordId],
    );
    expect(row).toBeDefined();
    return JSON.parse(row!.payload) as Record<string, unknown>;
  };

  it('downgradeByIds: the outbox payload reports the COALESCEd actor the row gained (§C4 mirror)', async () => {
    const h = await healWithReply(
      { orphanAfterDays: null, staleInferredAfterDays: null },
      JSON.stringify({ downgraded: ['cand'], deleted: [], newFacts: [] }),
    );
    try {
      await h.wiki.runHeal('e1');
      const payload = await outboxPayload(h.db);
      expect(payload.confidence).toBe('tentative');
      expect(payload.generated_by).toBe('process:llm-wiki');
    } finally {
      await h.db.closeAsync();
    }
  });

  it('downgradeByIds: a row that already carried an actor reports that actor, not the engine stamp', async () => {
    const h = await healWithReply(
      { orphanAfterDays: null, staleInferredAfterDays: null },
      JSON.stringify({ downgraded: ['cand'], deleted: [], newFacts: [] }),
      { generated_by: 'reference_agent/gemini-2.5-pro' },
    );
    try {
      await h.wiki.runHeal('e1');
      const payload = await outboxPayload(h.db);
      expect(payload.generated_by).toBe('reference_agent/gemini-2.5-pro');
    } finally {
      await h.db.closeAsync();
    }
  });

  it('downgradeStaleInferred: the stale sweep payload reports the actor too (§C4 mirror)', async () => {
    const h = await healWithReply(
      { orphanAfterDays: null, staleInferredAfterDays: 1 },
      JSON.stringify({ downgraded: [], deleted: [], newFacts: [] }),
      { created_at: Date.now() - 3 * DAY },
    );
    try {
      await h.wiki.runHeal('e1');
      const payload = await outboxPayload(h.db);
      expect(payload.confidence).toBe('tentative');
      expect(payload.generated_by).toBe('process:llm-wiki');
    } finally {
      await h.db.closeAsync();
    }
  });

  it('T3-tail4 M1: heal prompts carry no okf_extra/stale_after_raw from rows or tasks', async () => {
    const prompts: string[] = [];
    const generateText = async (p: { systemPrompt: string; userPrompt: string }) => {
      prompts.push(p.userPrompt);
      if (isHeal(p)) return JSON.stringify({ downgraded: [], deleted: [], newFacts: [] });
      return JSON.stringify({ facts: [] });
    };
    const h = await makeDiagnosticWiki({ config: { enableOutbox: true, orphanAfterDays: null, staleInferredAfterDays: null }, generateText });
    const now = Date.now();
    await h.db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, okf_extra, stale_after_raw, last_accessed_at)
       VALUES ('cand', 'e1', 'Engine design notes', ?, '[]', 'inferred', 'librarian_inferred', ?, ?, ?, ?, NULL)`,
      ['x'.repeat(4000), now, now, JSON.stringify({ 'x-marker': 'HEALMARKER123' }), 'HEALSTALEMARKER'],
    );
    await h.db.runAsync(
      `INSERT INTO llm_wiki_tasks (id, entity_id, description, status, priority, created_at, updated_at, okf_extra, stale_after_raw)
       VALUES ('task_m', 'e1', 'Marker task', 'pending', 1, ?, ?, ?, ?)`,
      [now, now, JSON.stringify({ 'x-marker': 'TASKMARKER456' }), 'TASKSTALEMARKER'],
    );
    try {
      await h.wiki.runHeal('e1');
      const joined = prompts.join('\n');
      // Positive presence first: the prompt must actually contain the
      // fixture rows, or the omission asserts below are vacuous (review
      // CodeRabbit round 2).
      expect(joined).toContain('Engine design notes');
      expect(joined).toContain('Marker task');
      expect(joined).not.toContain('HEALMARKER123');
      expect(joined).not.toContain('TASKMARKER456');
      expect(joined).not.toContain('HEALSTALEMARKER');
      expect(joined).not.toContain('TASKSTALEMARKER');
      expect(joined).not.toContain('okf_extra');
      expect(joined).not.toContain('stale_after_raw');
    } finally {
      await h.db.closeAsync();
    }
  });

  it('a corrupt stored bundle-metadata record degrades to absent on export, never throws, and reports okf_bundle_metadata_invalid', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-meta-corrupt-'));
    const db = openTestDatabase(join(dir, 'w.db'));
    const diagnostics: WikiDiagnostic[] = [];
    const wiki = new WikiMemory(db, {
      llmProvider: { generateText: async () => '{}' },
      onDiagnostic: (d) => diagnostics.push(d),
    });
    await wiki.setup();
    try {
      await new MetadataRepository(db, 'llm_wiki_').setMeta('okf_bundle_metadata:e1', '{not json');
      const dump = await wiki.exportDump(['e1']);
      expect(dump.entities['e1']?.bundleMetadata).toBeUndefined();
      const hits = diagnostics.filter((d) => d.code === 'okf_bundle_metadata_invalid');
      expect(hits).toHaveLength(1);
      expect(hits[0].operation).toBe('exportDump');
    } finally {
      await db.closeAsync();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T4-R3 F8: a stored non-object bundle metadata record degrades to absent with the diagnostic', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-meta-shape-'));
    const db = openTestDatabase(join(dir, 'w.db'));
    const diagnostics: WikiDiagnostic[] = [];
    const wiki = new WikiMemory(db, {
      llmProvider: { generateText: async () => '{}' },
      onDiagnostic: (d) => diagnostics.push(d),
    });
    await wiki.setup();
    try {
      await new MetadataRepository(db, 'llm_wiki_').setMeta('okf_bundle_metadata:e1', '[1,2]');
      const dump = await wiki.exportDump(['e1']);
      expect(dump.entities['e1']?.bundleMetadata).toBeUndefined();
      const hits = diagnostics.filter((d) => d.code === 'okf_bundle_metadata_invalid');
      expect(hits).toHaveLength(1);
      expect(hits[0].operation).toBe('exportDump');
    } finally {
      await db.closeAsync();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
