/**
 * Spec okf-v03 §B12 (refinements 23/39/49; owner hygiene note 2): importDump
 * forwards and validates `okf_extra`, `stale_after_raw` and `bundleMetadata`.
 * A drop emits a content-free `warn` diagnostic — ids and a reason slug,
 * never any part of the refused value.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ImportExportService } from '../../src/services/ImportExportService';
import type { MemoryDump, WikiDiagnostic, WikiFact, WikiTask } from '../../src/types';
import { WikiMemory } from '../../src/WikiMemory';
import { openTestDatabase } from '../helpers/sqliteAdapter';

describe('importDump okf field checks (§B12)', () => {
  let mockDb: any;
  let mockEntryRepo: any;
  let mockTaskRepo: any;
  let mockEventRepo: any;
  let mockEdgeRepo: any;
  let mockMetadataRepo: any;
  let mockSearchService: any;
  let mockJobManager: any;
  let mockEmbeddingService: any;
  let diagnostics: WikiDiagnostic[];
  let importExportService: ImportExportService;

  beforeEach(() => {
    mockDb = {
      withTransactionAsync: vi.fn(async (cb) => await cb(mockDb)),
    };
    mockEntryRepo = {
      findIdsBySource: vi.fn().mockResolvedValue([]),
      bulkSoftDeleteByEntityId: vi.fn().mockResolvedValue(undefined),
      findExistingMetadataByIds: vi.fn().mockResolvedValue([]),
      upsertForImport: vi.fn().mockResolvedValue(undefined),
      setTemporal: vi.fn().mockResolvedValue(1),
      hasLegacySourceTypes: vi.fn().mockResolvedValue(false),
    };
    mockTaskRepo = {
      findAllByEntityId: vi.fn().mockResolvedValue([]),
      bulkSoftDeleteByEntityId: vi.fn().mockResolvedValue(undefined),
      findExistingMetadataByIds: vi.fn().mockResolvedValue([]),
      upsertForImport: vi.fn().mockResolvedValue(undefined),
    };
    mockEventRepo = { addIgnoreDuplicate: vi.fn().mockResolvedValue(undefined) };
    mockEdgeRepo = { bulkDeleteByEntityId: vi.fn().mockResolvedValue(undefined), addIgnoreDuplicate: vi.fn().mockResolvedValue(undefined) };
    mockMetadataRepo = {
      deleteCheckpoint: vi.fn().mockResolvedValue(undefined),
      getLibrarianWatermark: vi.fn().mockResolvedValue(null),
      getMeta: vi.fn().mockResolvedValue(null),
      setMeta: vi.fn().mockResolvedValue(undefined),
      deleteMeta: vi.fn().mockResolvedValue(undefined),
    };
    mockSearchService = { sync: vi.fn().mockResolvedValue(undefined), syncEntries: vi.fn().mockResolvedValue(undefined), evictCache: vi.fn() };
    mockJobManager = { acquireImportLocks: vi.fn(), releaseImportLocks: vi.fn(), isAnyReembedActive: vi.fn().mockReturnValue(false) };
    mockEmbeddingService = {
      embedFact: vi.fn().mockResolvedValue(true),
      notifyEmbeddingPersisted: vi.fn().mockResolvedValue(undefined),
      hasVectorHook: vi.fn().mockReturnValue(false),
      settleAfterVectorCall: vi.fn().mockResolvedValue(undefined),
      storeEmbeddingDimension: vi.fn().mockResolvedValue(undefined),
      reconcileEmbeddingDimension: vi.fn().mockResolvedValue(undefined),
    };
    diagnostics = [];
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
      { onDiagnostic: (d) => diagnostics.push(d) },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const fact = (id: string, extra: Record<string, unknown> = {}): WikiFact =>
    ({
      id,
      entity_id: 'user_1',
      title: 'T',
      body: 'B',
      source_type: 'user_stated',
      updated_at: 100,
      ...extra,
    }) as unknown as WikiFact;

  const task = (id: string, extra: Record<string, unknown> = {}): WikiTask =>
    ({
      id,
      entity_id: 'user_1',
      description: 'D',
      status: 'pending',
      priority: 1,
      created_at: 1,
      updated_at: 100,
      resolved_at: null,
      deleted_at: null,
      ...extra,
    }) as unknown as WikiTask;

  const dumpWith = (facts: WikiFact[], tasks: WikiTask[] = [], bundle: Record<string, unknown> = {}): MemoryDump =>
    ({
      generatedAt: Date.now(),
      entities: { user_1: { facts, tasks, events: [], edges: [], ...bundle } },
    }) as unknown as MemoryDump;

  const okfDiagnostics = () => diagnostics.filter((d) => d.code === 'okf_extra_invalid' || d.code === 'okf_bundle_metadata_invalid');

  describe('okf_verified sanitization (#510)', () => {
    it('drops corrupt elements, persists the sanitized list, and emits one diagnostic per record', async () => {
      await importExportService.importDump(dumpWith([
        fact('f1', { okf_verified: [null, 42, { by: 'human:x', at: '2026-01-01T00:00:00Z' }, []] }),
      ]));
      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.okf_verified).toEqual([{ by: 'human:x', at: '2026-01-01T00:00:00Z' }]);
      expect(upserted.last_verified_by).toBe('human:x');
      const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
      expect(hits).toHaveLength(1);
      expect(hits[0].detail).toEqual({ factId: 'f1', count: 3 });
    });

    it('emits nothing when the list is already clean (no spurious diagnostics)', async () => {
      await importExportService.importDump(dumpWith([
        fact('f1', { okf_verified: [{ by: 'human:x', at: '2026-01-01T00:00:00Z' }] }),
      ]));
      expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(0);
    });

    it('mirrors the fact-branch diagnostic on the task branch', async () => {
      await importExportService.importDump(dumpWith([], [
        task('t1', { okf_verified: ['human:x'] }),
      ]));
      const upserted = mockTaskRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.okf_verified).toEqual([]);
      const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
      expect(hits).toHaveLength(1);
      expect(hits[0].detail).toEqual({ taskId: 't1', count: 1 });
    });

    it('counts a bare non-object okf_verified as one dropped element (T4-R1 M1)', async () => {
      // A bare scalar/string is not "absent" — it is a value that did not
      // survive the sanitizer, so INTENT §6 requires it to be counted.
      // null/undefined stay silent (the unset-field shape, not a drop).
      await importExportService.importDump(dumpWith([
        fact('f1', { okf_verified: 'human:x' }),
      ]));
      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.okf_verified).toEqual([]);
      const hits = diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped');
      expect(hits).toHaveLength(1);
      expect(hits[0].detail).toEqual({ factId: 'f1', count: 1 });
    });

    it('emits nothing for an unset or null okf_verified (absent, not a drop)', async () => {
      await importExportService.importDump(dumpWith([
        fact('f1', {}),
        fact('f2', { okf_verified: null }),
      ]));
      expect(diagnostics.filter((d) => d.code === 'okf_verified_corrupt_dropped')).toHaveLength(0);
    });
  });

  describe('okf_extra forwarding', () => {
    it('forwards a valid okf_extra with reserved raw and generated slots (fact)', async () => {
      const extras = {
        spec_note: 'kept',
        generated: { trace_id: 't-1' },
        'x-llm-wiki-raw': { spec_raw: 'spec_raw: verbatim line' },
      };
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: extras })]));

      expect(mockEntryRepo.upsertForImport).toHaveBeenCalledTimes(1);
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0]).toEqual(
        expect.objectContaining({ okf_extra: extras }),
      );
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('drops a route-mapped key from okf_extra — it rides its column, never a shadow (review 2026-12-04)', async () => {
      const extras = { status: 'deprecated', stale_after: '2020-01-01', note: 'kept' };
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: extras })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({ note: 'kept' });
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('forwards a valid okf_extra for tasks', async () => {
      const extras = { note: 'task extra', 'x-llm-wiki-raw': { task_raw: 'task_raw: line' } };
      await importExportService.importDump(dumpWith([], [task('t1', { okf_extra: extras })]));

      expect(mockTaskRepo.upsertForImport).toHaveBeenCalledTimes(1);
      expect(mockTaskRepo.upsertForImport.mock.calls[0][0]).toEqual(
        expect.objectContaining({ okf_extra: extras }),
      );
      expect(okfDiagnostics()).toHaveLength(0);
    });
  });

  describe('okf_extra refusals', () => {
    it.each([
      ['a string value', 'HOSTILE_STRING_MARKER'],
      ['an array value', ['HOSTILE_ARRAY_MARKER']],
    ])('stores NULL with one not_object diagnostic when okf_extra is %s', async (_label, value) => {
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: value })]));

      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.okf_extra).toBeNull();
      const hits = okfDiagnostics();
      expect(hits).toHaveLength(1);
      expect(hits[0].severity).toBe('warn');
      expect(hits[0].operation).toBe('importDump');
      expect(hits[0].entityId).toBe('user_1');
      expect(hits[0].detail).toEqual({ factId: 'f1', reason: 'not_object' });
      // Content-free: no part of the refused value may appear anywhere.
      expect(JSON.stringify(hits[0])).not.toContain('HOSTILE');
    });

    it('stores NULL with one too_large diagnostic past the 16,000-char cap', async () => {
      // JSON.stringify adds 11 chars of envelope around the value.
      const extras = { blob: 'x'.repeat(15990) };
      expect(JSON.stringify(extras)).toHaveLength(16001);

      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: extras })]));

      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'too_large' });
      expect(JSON.stringify(okfDiagnostics()[0])).not.toContain('xxx');
    });

    it('keeps an okf_extra serialized at exactly the 16,000-char cap', async () => {
      const extras = { blob: 'x'.repeat(15989) };
      expect(JSON.stringify(extras)).toHaveLength(16000);

      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: extras })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual(extras);
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('stores NULL with not_serializable when a value nests past the §A3c bound', async () => {
      const extras = { executor: { runtime: { arch: { detail: 1 } } } };
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: extras })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'not_serializable' });
    });

    it('keeps values that sit within the §A3c bound', async () => {
      const extras = {
        flat: 'v',
        num: 1.5,
        flag: true,
        nothing: null,
        list: ['a', 2, false],
        mapping: { a: { b: 1 } },
        listOfMappings: [{ by: 'x', nested: { k: 1 } }],
        listOfLists: [[1, 2]],
        generated: { trace: 't' },
      };
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: extras })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual(extras);
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('stores NULL with not_object when a reserved slot is not a plain object', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { generated: 'not-an-object' } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'not_object' });
    });

    it('stores NULL with not_object when a raw-slot value is not a string', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { k: 42 } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'not_object' });
    });

    it('stores NULL with not_object for an explicit null okf_extra', async () => {
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: null })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'not_object' });
    });

    it('stores NULL with no diagnostic for an empty okf_extra object', async () => {
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: {} })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(0);
    });
  });

  describe('x-llm-wiki-raw entry checks (refinement 39)', () => {
    it('drops a malicious entry alone and keeps the clean one', async () => {
      const rawSlot = {
        clean: 'clean: 1',
        evil: 'evil: 1\nstatus: deprecated',
      };
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': rawSlot } })]),
      );

      const stored = mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra;
      expect(stored).toEqual({ 'x-llm-wiki-raw': { clean: 'clean: 1' } });
      const hits = okfDiagnostics();
      expect(hits).toHaveLength(1);
      expect(hits[0].code).toBe('okf_extra_invalid');
      expect(hits[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
      // Content-free: neither the dropped key nor its lines appear.
      expect(JSON.stringify(hits[0])).not.toContain('evil');
      expect(JSON.stringify(hits[0])).not.toContain('status');
    });

    it('drops an entry whose value node starts with an anchor (§A3e)', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { anch: 'anch: *ref' } } })]),
      );

      const stored = mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra;
      // The whole field is gone: the only entry was dropped, nothing to preserve.
      expect(stored).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('keeps a multi-line block entry whose later lines are blank or indented', async () => {
      const entry = 'executor:\n  receipt: [a, b]';
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { executor: entry } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({
        'x-llm-wiki-raw': { executor: entry },
      });
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('drops a raw entry whose key is in the fact route constant', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { title: 'title: spoofed' } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('drops a raw entry whose key smuggles a mapped key past the colon (first-colon rule)', async () => {
      // The parser derives a line's key from its FIRST colon, so the slot key
      // "title: x" is not what a re-parse derives — the line would emit as a
      // top-level `title:` line. The entry must read as raw_block_invalid.
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { 'title: x': 'title: x: y' } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('drops a raw entry whose QUOTED slot key re-derives as a mapped key', async () => {
      // The key grammar tries the quoted branches first and parseKey
      // unquotes, so slot key "title" (with quote characters) on line
      // `"title": spoofed` re-derives as top-level `title` — the same
      // injection as the colon smuggle, through the quoted form.
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { '"title"': '"title": spoofed' } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('drops a raw entry whose single-quoted slot key re-derives as a mapped key', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { "'title'": "'title': spoofed" } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('keeps an entry whose key line pads before the colon (parseKey trims)', async () => {
      const entry = 'spec key : verbatim value';
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { 'spec key': entry } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({
        'x-llm-wiki-raw': { 'spec key': entry },
      });
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('drops a raw entry whose continuation is an indented frontmatter delimiter', async () => {
      // An indented `---` would close the exported frontmatter mid-block
      // (the delimiter scan compares the trimmed line), so a parse could
      // never have produced this entry — the §B12 invariant rejects it
      // (review 2026-12-04).
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { 'x-a': 'x-a:\n  ---\n  injected' } } })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('T3-tail6: an indented document-end marker inside a handback survives (only --- closes)', async () => {
      // The delimiter scan matches only trimmed `---` — an indented `...`
      // inside a block-scalar handback round-trips verbatim (verified
      // against the parser; review CodeRabbit round 2).
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { 'x-a': 'x-a:\n  ...\n  more prose' } } })]),
      );
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({
        'x-llm-wiki-raw': { 'x-a': 'x-a:\n  ...\n  more prose' },
      });
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('T4-R1 m3: an empty stale_after_raw is absent, not a stale pin', async () => {
      await importExportService.importDump(dumpWith([fact('f1', { stale_after_raw: '' })]));
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBeNull();
    });

    it('T4-R1 m6: a raw entry carrying a bare \\r is dropped (a YAML line break this check never saw)', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { 'x-a': 'x-a: v\rspoofed: yes' } } })]),
      );
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });
    });

    it('T4-R3 F5/F9a: a __proto__ raw entry or an over-length entry is dropped, reported', async () => {
      // Computed key: a literal `'__proto__':` would set the prototype, not
      // an own key — the wire (JSON.parse) produces own-key shapes.
      const slot: Record<string, string> = {
        ['__proto__']: 'proto: v',
        'x-big': 'x-big: ' + 'y'.repeat(20000),
      } as Record<string, string>;
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': slot } })]));
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toBeNull();
      const drops = okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid');
      expect(drops).toHaveLength(2);
    });

    it('T3-tail2 #1: an unparseable wire stale_after is kept verbatim (never fresh), not dropped', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { stale_after: 'garbage' })]),
      );
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after).toBeNull();
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBe('garbage');
    });

    it('T3-tail #2: a parseable stale_after_raw promotes to the epoch column (no staleness flip)', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { stale_after_raw: '2027-01-01' })]),
      );
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after).toBe(Date.UTC(2027, 0, 1));
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBeNull();
    });

    it('T3-tail #1: a raw entry duplicating an extras key is dropped, reported (no double emission)', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { foo: 1, 'x-llm-wiki-raw': { foo: 'foo: 2' } } })]),
      );
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({ foo: 1 });
      expect(okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid')).toHaveLength(1);
    });

    it('T3-tail3 #1: a no-space `key:value` raw entry survives (the parser binds key: without a separator)', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': { 'x-n': 'x-n:1.00000000000000001' } } })]),
      );
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({
        'x-llm-wiki-raw': { 'x-n': 'x-n:1.00000000000000001' },
      });
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('T3-tail5 #1/#2: an inherited-name raw entry survives; __proto__ extras are refused', async () => {
      // `constructor` must not be shadowed by the duplicate-guard's
      // inherited-property lookup (`rk in out`), and `__proto__` extras stay
      // refused (own-key shapes from JSON.parse).
      const slot: Record<string, string> = {
        ['constructor']: 'constructor: data',
        ['__proto__']: 'proto: v',
        ['x-ok']: 'x-ok: kept',
      } as Record<string, string>;
      await importExportService.importDump(dumpWith([fact('f1', { okf_extra: { 'x-llm-wiki-raw': slot } })]));
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({
        'x-llm-wiki-raw': { constructor: 'constructor: data', 'x-ok': 'x-ok: kept' },
      });
      const drops = okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid');
      expect(drops).toHaveLength(1);
    });

    it('T3-tail5 #4: a boolean wire stale_after rides the raw column (never fresh)', async () => {
      await importExportService.importDump(dumpWith([fact('f1', { stale_after: true })]));
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after).toBeNull();
      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBe('true');
    });

    it('applies the route constant per route: a fact-only key is a valid task raw entry', async () => {
      const rawSlot = { tags: 'tags: task-with-tags', priority: 'priority: 1' };
      await importExportService.importDump(
        dumpWith([], [task('t1', { okf_extra: { 'x-llm-wiki-raw': rawSlot } })]),
      );

      // `tags` is not in TASK_MAPPED_KEYS (kept); `priority` is (dropped).
      expect(mockTaskRepo.upsertForImport.mock.calls[0][0].okf_extra).toEqual({
        'x-llm-wiki-raw': { tags: 'tags: task-with-tags' },
      });
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ taskId: 't1', reason: 'raw_block_invalid' });
    });
  });

  describe('stale_after_raw (refinements 23/49)', () => {
    it('clips an over-long string to IMPORT_TITLE_MAX', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { stale_after_raw: 'y'.repeat(600) })]),
      );

      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.stale_after_raw).toHaveLength(500);
      expect(upserted.stale_after_raw).toBe('y'.repeat(500));
    });

    it('keeps a short string verbatim (no trim)', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { stale_after_raw: '  not-a-date  ' })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBe('  not-a-date  ');
    });

    it('keeps a non-string scalar as its string form', async () => {
      await importExportService.importDump(dumpWith([fact('f1', { stale_after_raw: 12345 })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBe('12345');
    });

    it('keeps a list or mapping as its compact JSON text', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { stale_after_raw: ['a', { b: 1 }] })]),
      );

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].stale_after_raw).toBe('["a",{"b":1}]');
    });

    it('stores no raw value when stale_after is a finite number', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { stale_after: 1_800_000_000_000, stale_after_raw: 'also-present' })]),
      );

      const upserted = mockEntryRepo.upsertForImport.mock.calls[0][0];
      expect(upserted.stale_after).toBe(1_800_000_000_000);
      expect(upserted.stale_after_raw).toBeNull();
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('mirrors the rules for tasks', async () => {
      await importExportService.importDump(
        dumpWith([], [
          task('t1', { stale_after_raw: 'z'.repeat(501) }),
          task('t2', { stale_after: 5, stale_after_raw: 'ignored' }),
        ]),
      );

      const calls = mockTaskRepo.upsertForImport.mock.calls;
      expect(calls[0][0].stale_after_raw).toHaveLength(500);
      expect(calls[1][0].stale_after_raw).toBeNull();
    });
  });

  describe('lifecycle_status follows §B4', () => {
    it.each([
      ['empty string is stable', '', 'stable'],
      ['null is stable', null, 'stable'],
      ['absent is stable', undefined, 'stable'],
      ['a non-string scalar is its string form', 42, '42'],
      ['a list is its compact JSON text', ['draft'], '["draft"]'],
      ['a mapping is its compact JSON text', { a: 1 }, '{"a":1}'],
      ['an unknown string is kept', 'quarantined', 'quarantined'],
    ])('%s', async (_label, wire, expected) => {
      await importExportService.importDump(dumpWith([fact('f1', { lifecycle_status: wire as never })]));

      expect(mockEntryRepo.upsertForImport.mock.calls[0][0].lifecycle_status).toBe(expected);
    });

    it('T4-R2 #2: a stored lifecycle_status is clipped to the 500-char column bound', async () => {
      await importExportService.importDump(
        dumpWith([fact('f1', { lifecycle_status: 'X'.repeat(600) as never })]),
      );
      const stored = mockEntryRepo.upsertForImport.mock.calls[0][0].lifecycle_status as string;
      expect(stored).toHaveLength(500);
    });
  });

  describe('bundleMetadata checks (§B7/§B12, owner note 2)', () => {
    it('keeps a valid record and emits no diagnostic', async () => {
      const dump = dumpWith([fact('f1')], [], { bundleMetadata: { team: 'alpha' } });
      await importExportService.importDump(dump);

      expect(dump.entities.user_1.bundleMetadata).toEqual({ team: 'alpha' });
      expect(okfDiagnostics()).toHaveLength(0);
    });

    it('T4-R2 #7: builder-owned keys in the record are dropped at import, not stored', async () => {
      const dump = dumpWith([fact('f1')], [], { bundleMetadata: { okf_version: '9.9', profile: 'spoof', team: 'alpha' } });
      await importExportService.importDump(dump);

      expect(mockMetadataRepo.setMeta).toHaveBeenCalledWith(
        expect.stringContaining('okf_bundle_metadata'),
        JSON.stringify({ team: 'alpha' }),
        expect.anything(),
      );
    });

    it('treats a non-object record as absent with one not_object diagnostic', async () => {
      const dump = dumpWith([fact('f1')], [], { bundleMetadata: 'HOSTILE_META_MARKER' });
      await importExportService.importDump(dump);

      // The caller's bundle is left intact (review CodeRabbit round 2 — no
      // write-back): persistence simply treats the record as absent.
      expect(dump.entities.user_1.bundleMetadata).toBe('HOSTILE_META_MARKER');
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].code).toBe('okf_bundle_metadata_invalid');
      expect(okfDiagnostics()[0].detail).toEqual({ reason: 'not_object' });
      expect(JSON.stringify(okfDiagnostics()[0])).not.toContain('HOSTILE');
    });

    it('treats an over-cap record as absent with one too_large diagnostic', async () => {
      const dump = dumpWith([fact('f1')], [], { bundleMetadata: { blob: 'x'.repeat(16000) } });
      await importExportService.importDump(dump);

      expect(dump.entities.user_1.bundleMetadata).toEqual({ blob: 'x'.repeat(16000) });
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ reason: 'too_large' });
    });

    it('treats a record with a non-serializable value as absent', async () => {
      const dump = dumpWith([fact('f1')], [], { bundleMetadata: { deep: { a: { b: { c: 1 } } } } });
      await importExportService.importDump(dump);

      expect(dump.entities.user_1.bundleMetadata).toEqual({ deep: { a: { b: { c: 1 } } } });
      expect(okfDiagnostics()).toHaveLength(1);
      expect(okfDiagnostics()[0].detail).toEqual({ reason: 'not_serializable' });
    });

    it('drops a malicious raw-slot entry alone, keeps the clean one (owner note 2)', async () => {
      const dump = dumpWith([fact('f1')], [], {
        bundleMetadata: {
          'x-llm-wiki-raw': {
            clean: 'clean: 1',
            evil: 'evil: 1\nstatus: deprecated',
            anchored: 'anchored: *ref',
          },
        },
      });
      await importExportService.importDump(dump);

      // The caller's bundle is left intact (no write-back); the sanitized
      // record is what persistence stored.
      const stored = mockMetadataRepo.setMeta.mock.calls.find((c) =>
        String(c[0]).startsWith('okf_bundle_metadata'),
      );
      expect(stored?.[1]).toBe(JSON.stringify({ 'x-llm-wiki-raw': { clean: 'clean: 1' } }));
      const drops = okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid');
      expect(drops).toHaveLength(2);
      for (const d of drops) {
        expect(d.code).toBe('okf_bundle_metadata_invalid');
        expect(JSON.stringify(d)).not.toContain('evil');
        expect(JSON.stringify(d)).not.toContain('status');
        expect(JSON.stringify(d)).not.toContain('anchored');
      }
    });

    it('drops builder-owned okf_version/profile raw-slot entries', async () => {
      const dump = dumpWith([fact('f1')], [], {
        bundleMetadata: {
          'x-llm-wiki-raw': {
            okf_version: 'okf_version: 9.9',
            profile: 'profile: llm-wiki/3',
            clean: 'clean: 1',
          },
        },
      });
      await importExportService.importDump(dump);

      const stored = mockMetadataRepo.setMeta.mock.calls.find((c) =>
        String(c[0]).startsWith('okf_bundle_metadata'),
      );
      expect(stored?.[1]).toBe(JSON.stringify({ 'x-llm-wiki-raw': { clean: 'clean: 1' } }));
      const drops = okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid');
      expect(drops).toHaveLength(2);
    });

    it('drops an okf_version-smuggling key that hides behind a colon in the key', async () => {
      // First-colon bypass: the slot key "okf_version: x" is outside the owned
      // set, but the line re-derives as top-level `okf_version: x: 9.9` — a
      // builder-owned key injected into the root index. Must read
      // raw_block_invalid; the clean entry rides along.
      const dump = dumpWith([fact('f1')], [], {
        bundleMetadata: {
          'x-llm-wiki-raw': {
            'okf_version: x': 'okf_version: x: 9.9',
            clean: 'clean: 1',
          },
        },
      });
      await importExportService.importDump(dump);

      const stored = mockMetadataRepo.setMeta.mock.calls.find((c) =>
        String(c[0]).startsWith('okf_bundle_metadata'),
      );
      expect(stored?.[1]).toBe(JSON.stringify({ 'x-llm-wiki-raw': { clean: 'clean: 1' } }));
      const drops = okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid');
      expect(drops).toHaveLength(1);
      expect(JSON.stringify(drops[0])).not.toContain('okf_version: x: 9.9');
    });

    it('drops a QUOTED okf_version slot key that re-derives as the builder-owned key', async () => {
      // Same bypass through the quoted branch of the key grammar: slot key
      // "okf_version" (with quote characters) on line `"okf_version": 9.9`
      // re-derives as the builder-owned `okf_version` and would inject an
      // untrusted version into the emitted root index.
      const dump = dumpWith([fact('f1')], [], {
        bundleMetadata: {
          'x-llm-wiki-raw': {
            '"okf_version"': '"okf_version": 9.9',
            clean: 'clean: 1',
          },
        },
      });
      await importExportService.importDump(dump);

      const stored = mockMetadataRepo.setMeta.mock.calls.find((c) =>
        String(c[0]).startsWith('okf_bundle_metadata'),
      );
      expect(stored?.[1]).toBe(JSON.stringify({ 'x-llm-wiki-raw': { clean: 'clean: 1' } }));
      const drops = okfDiagnostics().filter((d) => d.detail?.reason === 'raw_block_invalid');
      expect(drops).toHaveLength(1);
      expect(JSON.stringify(drops[0])).not.toContain('9.9');
    });

    it('emits nothing when the record is absent', async () => {
      await importExportService.importDump(dumpWith([fact('f1')]));
      expect(okfDiagnostics()).toHaveLength(0);
    });
  });
});

describe('okf fields round-trip through exportDump → importDump (§B12)', () => {
  const embed = async (t: string) => [t.length % 7, (t.charCodeAt(0) || 1) % 5, 1, 0.5];

  async function mkWiki() {
    const db = openTestDatabase();
    const diagnostics: WikiDiagnostic[] = [];
    const wiki = new WikiMemory(db, {
      llmProvider: {
        generateText: vi.fn(async () => JSON.stringify({ facts: [], tasks: [] })),
        embed,
      },
      config: { librarian: { strategy: 'ops' }, maintenance: 'deferred', autoLibrarianThreshold: 1000 },
      onDiagnostic: (d) => diagnostics.push(d),
    });
    await wiki.setup();
    return { wiki, diagnostics };
  }

  const dumpWithExtras = (): MemoryDump =>
    ({
      generatedAt: Date.now(),
      entities: {
        u: {
          facts: [
            {
              id: 'f1',
              entity_id: 'u',
              title: 'T',
              body: 'B',
              tags: [],
              confidence: 'certain',
              source_type: 'user_stated',
              source_hash: 'h1',
              created_at: 100,
              updated_at: 100,
              last_accessed_at: null,
              access_count: 0,
              deleted_at: null,
              okf_extra: {
                spec_note: 'kept',
                generated: { trace_id: 't-1' },
                'x-llm-wiki-raw': { spec_raw: 'spec_raw: verbatim line' },
              },
              stale_after_raw: 'not-a-date',
            },
          ],
          tasks: [
            {
              id: 't1',
              entity_id: 'u',
              description: 'D',
              status: 'pending',
              priority: 1,
              created_at: 100,
              updated_at: 100,
              resolved_at: null,
              deleted_at: null,
              okf_extra: { 'x-llm-wiki-raw': { task_raw: 'task_raw: line' } },
              stale_after_raw: '2020-01-01',
            },
          ],
          events: [],
          edges: [],
        },
      },
    }) as unknown as MemoryDump;

  it('extras and raw survive exportDump → importDump for facts and tasks', async () => {
    const first = await mkWiki();
    await first.wiki.importDump(dumpWithExtras());
    expect(first.diagnostics.filter((d) => d.code === 'okf_extra_invalid')).toHaveLength(0);

    const exported = await first.wiki.exportDump(['u']);
    const exportedFact = exported.entities.u.facts.find((f) => f.id === 'f1');
    expect(exportedFact?.okf_extra).toEqual({
      spec_note: 'kept',
      generated: { trace_id: 't-1' },
      'x-llm-wiki-raw': { spec_raw: 'spec_raw: verbatim line' },
    });
    expect(exportedFact?.stale_after_raw).toBe('not-a-date');
    const exportedTask = exported.entities.u.tasks.find((t) => t.id === 't1');
    expect(exportedTask?.okf_extra).toEqual({ 'x-llm-wiki-raw': { task_raw: 'task_raw: line' } });
    // T3-tail #2: a parseable raw value promoted to the epoch column at
    // import — the verbatim text no longer rides the round trip (it would
    // flip staleness: raw reads stale, the parsed epoch may not be).
    expect(exportedTask?.stale_after).toBe(Date.UTC(2020, 0, 1));
    // The wire omits a NULL raw (conditional spread) — the verbatim text is
    // gone from the round trip either way.
    expect(exportedTask?.stale_after_raw == null).toBe(true);

    const second = await mkWiki();
    await second.wiki.importDump(exported);
    const reexported = await second.wiki.exportDump(['u']);
    expect(reexported.entities.u.facts.find((f) => f.id === 'f1')?.okf_extra).toEqual(
      exportedFact?.okf_extra,
    );
    expect(reexported.entities.u.facts.find((f) => f.id === 'f1')?.stale_after_raw).toBe('not-a-date');
    expect(reexported.entities.u.tasks.find((t) => t.id === 't1')?.okf_extra).toEqual(
      exportedTask?.okf_extra,
    );
    expect(
      second.diagnostics.filter((d) => d.code === 'okf_extra_invalid' || d.code === 'okf_bundle_metadata_invalid'),
    ).toHaveLength(0);
  });
});
