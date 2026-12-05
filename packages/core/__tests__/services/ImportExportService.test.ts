import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { deriveTrustTier } from '@equationalapplications/core-okf';
import { ImportExportService } from '../../src/services/ImportExportService';
import type { MemoryDump, WikiFact } from '../../src/types';

describe('ImportExportService', () => {
  let mockDb: any;
  let mockEntryRepo: any;
  let mockTaskRepo: any;
  let mockEventRepo: any;
  let mockEdgeRepo: any;
  let mockMetadataRepo: any;
  let mockSearchService: any;
  let mockJobManager: any;
  let mockEmbeddingService: any;

  let importExportService: ImportExportService;

  beforeEach(() => {
    mockDb = {
      withTransactionAsync: vi.fn(async (cb) => await cb(mockDb)),
    };

    mockEntryRepo = {
      findAllByEntityId: vi.fn().mockResolvedValue([]),
      findAllByEntityIdWithBlobs: vi.fn().mockResolvedValue([]),
      findIdsBySource: vi.fn().mockResolvedValue([]),
      bulkSoftDeleteByEntityId: vi.fn().mockResolvedValue(undefined),
      findExistingMetadataByIds: vi.fn().mockResolvedValue([]),
      upsertForImport: vi.fn().mockResolvedValue(undefined),
      setTemporal: vi.fn().mockResolvedValue(1),
      hasLegacySourceTypes: vi.fn().mockResolvedValue(false),
      countLegacySourceTypes: vi.fn().mockResolvedValue(0),
    };

    mockTaskRepo = {
      findAllByEntityId: vi.fn().mockResolvedValue([]),
      bulkSoftDeleteByEntityId: vi.fn().mockResolvedValue(undefined),
      findExistingMetadataByIds: vi.fn().mockResolvedValue([]),
      upsertForImport: vi.fn().mockResolvedValue(undefined),
    };

    mockEventRepo = {
      getByEntityId: vi.fn().mockResolvedValue([]),
      addIgnoreDuplicate: vi.fn().mockResolvedValue(undefined),
    };

    mockEdgeRepo = {
      getByEntityId: vi.fn().mockResolvedValue([]),
      addIgnoreDuplicate: vi.fn().mockResolvedValue(undefined),
      bulkDeleteByEntityId: vi.fn().mockResolvedValue(undefined),
    };

    mockMetadataRepo = {
      getDistinctEntityIds: vi.fn().mockResolvedValue(['user_1', 'user_2']),
      deleteCheckpoint: vi.fn().mockResolvedValue(undefined),
      getLibrarianWatermark: vi.fn().mockResolvedValue(null),
      getCheckpoint: vi.fn().mockResolvedValue({}),
      getMeta: vi.fn().mockResolvedValue(null),
      setMeta: vi.fn().mockResolvedValue(undefined),
      deleteMeta: vi.fn().mockResolvedValue(undefined),
    };

    mockSearchService = {
      sync: vi.fn().mockResolvedValue(undefined),
      syncEntries: vi.fn().mockResolvedValue(undefined),
      evictCache: vi.fn(),
    };

    mockJobManager = {
      acquireImportLocks: vi.fn(),
      releaseImportLocks: vi.fn(),
      isAnyReembedActive: vi.fn().mockReturnValue(false),
    };

    mockEmbeddingService = {
      embedFact: vi.fn().mockResolvedValue(true),
      notifyEmbeddingPersisted: vi.fn().mockResolvedValue(undefined),
      hasVectorHook: vi.fn().mockReturnValue(false),
      settleAfterVectorCall: vi.fn().mockResolvedValue(undefined),
      storeEmbeddingDimension: vi.fn().mockResolvedValue(undefined),
      reconcileEmbeddingDimension: vi.fn().mockResolvedValue(undefined),
    };

    importExportService = new ImportExportService(
      mockDb,
      mockEntryRepo,
      mockTaskRepo,
      mockEventRepo,
      mockEdgeRepo,
      mockMetadataRepo,
      mockSearchService,
      mockJobManager,
      mockEmbeddingService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Exporting', () => {
    it('exports dumps with safe blob copies when requested', async () => {
      const mockBlob = new Uint8Array([0, 0, 128, 63]);
      mockEntryRepo.findAllByEntityIdWithBlobs.mockResolvedValue([
        { id: 'fact_1', entity_id: 'user_1', embedding_blob: mockBlob },
      ]);

      const dump = await importExportService.exportDump(['user_1']);

      expect(dump.entities['user_1']).toBeDefined();
      const exportedFact = dump.entities['user_1'].facts[0];

      expect(exportedFact.embedding_blob).toBeInstanceOf(Uint8Array);
      expect(exportedFact.embedding_blob).toEqual(mockBlob);
      expect(exportedFact.embedding_blob).not.toBe(mockBlob);
    });

    it('fetches all distinct entity IDs if none are provided', async () => {
      await importExportService.exportDump();

      expect(mockMetadataRepo.getDistinctEntityIds).toHaveBeenCalledTimes(1);
      expect(mockEntryRepo.findAllByEntityIdWithBlobs).toHaveBeenCalledWith('user_1', undefined, undefined);
      expect(mockEntryRepo.findAllByEntityIdWithBlobs).toHaveBeenCalledWith('user_2', undefined, undefined);
    });
  });

  describe('Importing: Validation and Merging', () => {
    let mockDump: MemoryDump;

    beforeEach(() => {
      mockDump = {
        generatedAt: Date.now(),
        entities: {
          user_1: {
            facts: [
              {
                id: 'fact_1',
                entity_id: 'user_1',
                title: 'Test',
                body: 'Body',
                source_type: 'user_stated',
                updated_at: 100,
              } as WikiFact,
            ],
            tasks: [],
            events: [], edges: [],
          },
        },
      };
    });

    it('rejects dumps with legacy source_types', async () => {
      // @ts-expect-error - Intentionally testing legacy/invalid enum values
      mockDump.entities['user_1'].facts[0].source_type = 'some_invalid_type';

      await expect(importExportService.importDump(mockDump)).rejects.toThrowError(
        /invalid source_type "some_invalid_type"/,
      );
    });

    it('normalizes legacy aliases like "user_document" to "immutable_document"', async () => {
      // @ts-expect-error - Intentionally testing pre-migration alias
      mockDump.entities['user_1'].facts[0].source_type = 'user_document';

      await importExportService.importDump(mockDump);

      expect(mockEntryRepo.upsertForImport).toHaveBeenCalledWith(
        expect.objectContaining({ source_type: 'immutable_document' }),
        mockDb,
        false,
        false,
      );
    });

    it('wipes existing facts in replace mode (merge: false)', async () => {
      await importExportService.importDump(mockDump, { merge: false });

      expect(mockEntryRepo.bulkSoftDeleteByEntityId).toHaveBeenCalledWith('user_1', mockDb);
      expect(mockEntryRepo.upsertForImport).toHaveBeenCalledTimes(1);
    });

    it('#510: sanitizes corrupt okf_verified elements out of an imported dump', async () => {
      mockDump.entities['user_1'].facts[0].okf_verified = [
        null,
        42,
        { by: 'human:x', at: '2026-01-01T00:00:00Z' },
      ] as never;
      mockDump.entities['user_1'].tasks.push({
        id: 'task_1',
        entity_id: 'user_1',
        title: 'T',
        updated_at: 100,
        okf_verified: [null],
      } as never);

      await importExportService.importDump(mockDump);

      // The persisted list keeps only plain-object events; the derived
      // last_verified_* mirrors come from the SANITIZED list.
      const factCall = mockEntryRepo.upsertForImport.mock.calls[0];
      expect(factCall[0]).toMatchObject({
        okf_verified: [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }],
        last_verified_by: 'human:x',
        last_verified_at: new Date('2026-01-01T00:00:00Z').getTime(),
      });
      const taskCall = mockTaskRepo.upsertForImport.mock.calls[0];
      expect(taskCall[0]).toMatchObject({ okf_verified: [] });
    });

    it('#510: wraps a bare-mapping okf_verified instead of dropping it (§11.2 rule 2)', async () => {
      // deriveTrustTier tiers a bare mapping as one event; the import
      // sanitizer must agree, not silently drop it.
      mockDump.entities['user_1'].facts[0].okf_verified = {
        by: 'human:y',
        at: '2026-02-01T00:00:00Z',
      } as never;

      await importExportService.importDump(mockDump);

      const factCall = mockEntryRepo.upsertForImport.mock.calls[0];
      expect(factCall[0]).toMatchObject({
        okf_verified: [{ by: 'human:y', at: '2026-02-01T00:00:00Z' }],
        last_verified_by: 'human:y',
      });
    });

    it('#510 r3 M3: the sanitizer agrees with deriveTrustTier across the corrupt-shape table', async () => {
      // Drift pin in action: whatever shape a dump carries, the stored list
      // must tier identically to deriveTrustTier's own reading of that shape.
      // This holds the duplicated predicate to the okf one without exporting
      // anything.
      const shapes: { id: string; verified: unknown }[] = [
        { id: 'f_null', verified: null },
        { id: 'f_scalar', verified: 42 },
        { id: 'f_arr', verified: [[]] },
        { id: 'f_empty', verified: {} },
        { id: 'f_by1', verified: { by: 123 } },
        { id: 'f_map', verified: { by: 'human:y', at: '2026-02-01T00:00:00Z' } },
        { id: 'f_list', verified: [null, { by: 'human:z', at: '2026-03-01T00:00:00Z' }] },
      ];
      mockDump.entities['user_1'].facts = shapes.map(
        (s) =>
          ({
            id: s.id,
            entity_id: 'user_1',
            title: 'T',
            body: 'B',
            source_type: 'user_stated',
            updated_at: 100,
            okf_verified: s.verified,
          }) as WikiFact,
      );

      await importExportService.importDump(mockDump);

      const calls = mockEntryRepo.upsertForImport.mock.calls;
      expect(calls).toHaveLength(shapes.length);
      shapes.forEach((s, i) => {
        const stored = calls[i][0].okf_verified as Parameters<typeof deriveTrustTier>[0];
        expect(deriveTrustTier(stored)).toBe(deriveTrustTier(s.verified as never));
      });
    });

    it('re-indexes only the facts it wrote (merge: true) (#232)', async () => {
      await importExportService.importDump(mockDump, { merge: true });

      expect(mockSearchService.syncEntries).toHaveBeenCalledWith('user_1', ['fact_1']);
      expect(mockSearchService.sync).not.toHaveBeenCalled();
    });

    it('rebuilds the whole entity in replace mode (merge: false) (#232)', async () => {
      mockEntryRepo.findIdsBySource.mockResolvedValue(['old_1', 'fact_1']);

      await importExportService.importDump(mockDump, { merge: false });

      // merge=false passes every touched id (upserted + soft-deleted) so a
      // ledger strategy drains them to completion (#280 B5).
      expect(mockSearchService.sync).toHaveBeenCalledWith('user_1', { ids: expect.arrayContaining(['fact_1']) });
      const ids = (mockSearchService.sync.mock.calls[0][1] as { ids: string[] }).ids;
      expect([...ids].sort()).toEqual(['fact_1', 'old_1']);
      expect(ids).toHaveLength(2);
      expect(mockSearchService.syncEntries).not.toHaveBeenCalled();
    });

    it('discards incoming facts if the existing DB row has a newer updated_at (LWW Merge)', async () => {
      mockEntryRepo.findExistingMetadataByIds.mockResolvedValue([
        { id: 'fact_1', entity_id: 'user_1', updated_at: 200 },
      ]);

      await importExportService.importDump(mockDump, { merge: true });

      expect(mockEntryRepo.bulkSoftDeleteByEntityId).not.toHaveBeenCalled();
      expect(mockEntryRepo.upsertForImport).not.toHaveBeenCalled();
      expect(mockEmbeddingService.embedFact).not.toHaveBeenCalled();
    });

    it('skips facts if a cross-entity collision is detected', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      mockEntryRepo.findExistingMetadataByIds.mockResolvedValue([
        { id: 'fact_1', entity_id: 'user_2', updated_at: 50 },
      ]);

      await importExportService.importDump(mockDump, { merge: true });

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'already belongs to entity "user_2"; skipping for entity "user_1"',
        ),
      );
      expect(mockEntryRepo.upsertForImport).not.toHaveBeenCalled();

      consoleWarnSpy.mockRestore();
    });

    it('applies LWW consistently for duplicate task ids in the same bundle (merge)', async () => {
      mockDump.entities['user_1'].facts = [];
      mockDump.entities['user_1'].tasks = [
        {
          id: 'task_1',
          entity_id: 'user_1',
          description: 'Newer',
          status: 'pending',
          priority: 1,
          created_at: 1,
          updated_at: 200,
          resolved_at: null,
          deleted_at: null,
        },
        {
          id: 'task_1',
          entity_id: 'user_1',
          description: 'Older duplicate in bundle',
          status: 'done',
          priority: 2,
          created_at: 2,
          updated_at: 100,
          resolved_at: null,
          deleted_at: null,
        },
      ];

      await importExportService.importDump(mockDump, { merge: true });

      expect(mockTaskRepo.upsertForImport).toHaveBeenCalledTimes(1);
      expect(mockTaskRepo.upsertForImport).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Newer', updated_at: 200 }),
        mockDb,
        200,
      );
    });

    it('escapes control characters in cross-entity collision warnings', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      mockDump.entities['user_1'].facts[0].entity_id = 'user_1\nINJECTED';
      mockEntryRepo.findExistingMetadataByIds.mockResolvedValue([
        { id: 'fact_1', entity_id: 'user_2\nINJECTED LOG LINE', updated_at: 50 },
      ]);

      await importExportService.importDump(mockDump, { merge: true });

      const message = consoleWarnSpy.mock.calls[0][0] as string;
      expect(message).not.toContain('\nINJECTED');
      expect(message).toContain('\\nINJECTED');

      consoleWarnSpy.mockRestore();
    });

    it('clips oversized title/body on import, and embeds the clipped text', async () => {
      mockDump.entities['user_1'].facts[0].title = 'T'.repeat(600);
      mockDump.entities['user_1'].facts[0].body = 'B'.repeat(9000);

      await importExportService.importDump(mockDump);

      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.title.length).toBe(500);
      expect(upserted.body.length).toBe(8000);

      expect(mockEmbeddingService.embedFact).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'T'.repeat(500),
          body: 'B'.repeat(8000),
        }),
        expect.objectContaining({
          operation: 'importDump',
          trigger: 'call',
        }),
      );
    });

    it('imports a plain ≤0.2-style dump unchanged: no okf diagnostics, NULL new columns', async () => {
      const onDiagnostic = vi.fn();
      const service = new ImportExportService(
        mockDb,
        mockEntryRepo,
        mockTaskRepo,
        mockEventRepo,
        mockEdgeRepo,
        mockMetadataRepo,
        mockSearchService,
        mockJobManager,
        mockEmbeddingService,
        { onDiagnostic },
      );

      // §B12 (spec okf-v03): a dump carrying none of the v0.3 fields stores
      // NULL in both new columns — replace semantics — and emits nothing.
      await service.importDump(mockDump);

      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.okf_extra).toBeNull();
      expect(upserted.stale_after_raw).toBeNull();
      expect(upserted.lifecycle_status).toBe('stable');
      expect(onDiagnostic).not.toHaveBeenCalledWith(
        expect.objectContaining({ code: 'okf_extra_invalid' }),
      );
      expect(onDiagnostic).not.toHaveBeenCalledWith(
        expect.objectContaining({ code: 'okf_bundle_metadata_invalid' }),
      );
    });
  });

  describe('Importing: Blobs and Vectors', () => {
    it('preserves valid blobs and suppresses external embed calls', async () => {
      const rawBlob = new Uint8Array([0, 0, 128, 63, 0, 0, 0, 0]);

      const dumpWithBlob: MemoryDump = {
        generatedAt: Date.now(),
        entities: {
          user_1: {
            facts: [
              {
                id: 'fact_blob',
                entity_id: 'user_1',
                title: 'Has Blob',
                body: 'Text',
                source_type: 'user_stated',
                updated_at: 100,
                embedding_blob: rawBlob,
              } as unknown as WikiFact,
            ],
            tasks: [],
            events: [], edges: [],
          },
        },
      };

      await importExportService.importDump(dumpWithBlob);

      expect(mockEntryRepo.upsertForImport).toHaveBeenCalledTimes(1);
      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.embedding_blob).toBeInstanceOf(Uint8Array);
      expect([...upserted.embedding_blob]).toEqual([...rawBlob]);

      expect(mockEmbeddingService.embedFact).not.toHaveBeenCalled();

      expect(mockEmbeddingService.notifyEmbeddingPersisted).toHaveBeenCalledWith(
        'user_1',
        'fact_blob',
        expect.any(Float32Array),
      );

      expect(mockEmbeddingService.storeEmbeddingDimension).toHaveBeenCalledWith(2);
    });

    it('drops oversized embedding_blob data and still imports the fact', async () => {
      // 32KB cap = 8192 floats = 32768 bytes. One byte over the cap.
      const oversizedData = new Array(32769).fill(0);

      const dumpWithOversizedBlob: MemoryDump = {
        generatedAt: Date.now(),
        entities: {
          user_1: {
            facts: [
              {
                id: 'fact_big',
                entity_id: 'user_1',
                title: 'Big Blob',
                body: 'Text',
                source_type: 'user_stated',
                updated_at: 100,
                embedding_blob: { type: 'Buffer', data: oversizedData },
              } as unknown as WikiFact,
            ],
            tasks: [],
            events: [], edges: [],
          },
        },
      };

      await importExportService.importDump(dumpWithOversizedBlob);

      expect(mockEntryRepo.upsertForImport).toHaveBeenCalledTimes(1);
      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      // Oversized blob is dropped, not stored.
      expect(upserted.embedding_blob).toBeUndefined();
      // Fact still imports and falls through to re-embed (no preserved blob).
      expect(mockEmbeddingService.embedFact).toHaveBeenCalled();
    });
  });

  describe('Importing: Edges', () => {
    it('fetches edges via getFullBundle', async () => {
      mockEdgeRepo.getByEntityId.mockResolvedValue([
        { id: 'edge_1', entity_id: 'user_1', source_id: 'fact_1', target_id: 'fact_2', edge_type: 'mentions', created_at: 100 },
      ]);

      const bundle = await importExportService.getFullBundle('user_1');

      expect(mockEdgeRepo.getByEntityId).toHaveBeenCalledWith('user_1');
      expect(bundle.edges).toHaveLength(1);
      expect(bundle.edges[0].edge_type).toBe('mentions');
    });

    it('wipes existing edges in replace mode (merge: false)', async () => {
      const dump = {
        generatedAt: Date.now(),
        entities: { user_1: { facts: [], tasks: [], events: [], edges: [] } },
      };

      await importExportService.importDump(dump, { merge: false });

      expect(mockEdgeRepo.bulkDeleteByEntityId).toHaveBeenCalledWith('user_1', mockDb);
    });

    it('does not wipe edges in merge mode (merge: true)', async () => {
      const dump = {
        generatedAt: Date.now(),
        entities: { user_1: { facts: [], tasks: [], events: [], edges: [] } },
      };

      await importExportService.importDump(dump, { merge: true });

      expect(mockEdgeRepo.bulkDeleteByEntityId).not.toHaveBeenCalled();
    });

    it('inserts each edge via addIgnoreDuplicate', async () => {
      const dump = {
        generatedAt: Date.now(),
        entities: {
          user_1: {
            facts: [],
            tasks: [],
            events: [],
            edges: [
              { id: 'edge_1', entity_id: 'spoofed_entity', source_id: 'a', target_id: 'b', edge_type: 'mentions', created_at: 100 },
              { id: 'edge_2', entity_id: 'user_1', source_id: 'b', target_id: 'c', edge_type: 'reports_to', created_at: 200 },
            ],
          },
        },
      };

      await importExportService.importDump(dump, { merge: true });

      expect(mockEdgeRepo.addIgnoreDuplicate).toHaveBeenCalledTimes(2);
      expect(mockEdgeRepo.addIgnoreDuplicate).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'edge_1', edge_type: 'mentions', entity_id: 'user_1' }),
        mockDb,
      );
    });
  });
});
