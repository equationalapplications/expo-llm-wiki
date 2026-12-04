/**
 * Spec okf-v03 §B3/§B6/§B8/§F — the llm-wiki/3 export side (plan T19):
 * extras, nested extras and raw-line re-emission filtered by the route's
 * mapped-key constant, `stale_after` at stored precision, the `okf_type`
 * empty-string fallback, and the default-profile flip.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ImportExportService } from '../src/services/ImportExportService';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import type { MemoryDump, WikiDiagnostic, WikiFact, WikiTask } from '../src/types';
import type { OkfFile } from '@equationalapplications/core-okf';

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

const fact = (patch: Partial<WikiFact> = {}): WikiFact =>
  ({
    id: 'f1',
    entity_id: 'demo',
    title: 'Fact one',
    body: 'Body.',
    tags: ['demo'],
    confidence: 'certain',
    source_type: 'user_stated',
    source_hash: null,
    source_ref: null,
    created_at: 1_700_000_000_000,
    updated_at: 1_700_000_000_000,
    last_accessed_at: null,
    access_count: 0,
    deleted_at: null,
    okf_type: 'fact',
    lifecycle_status: 'stable',
    stale_after: null,
    stale_after_raw: null,
    generated_by: null,
    okf_sources: [],
    okf_verified: [],
    okf_usage_window: null,
    ...patch,
  }) as WikiFact;

const task = (patch: Partial<WikiTask> = {}): WikiTask =>
  ({
    id: 't1',
    entity_id: 'demo',
    description: 'Task one',
    status: 'pending',
    priority: 1,
    created_at: 1_700_000_000_000,
    updated_at: 1_700_000_000_000,
    resolved_at: null,
    deleted_at: null,
    okf_type: 'task',
    lifecycle_status: 'stable',
    stale_after: null,
    stale_after_raw: null,
    generated_by: null,
    okf_sources: [],
    okf_verified: [],
    okf_usage_window: null,
    ...patch,
  }) as WikiTask;

const dumpOf = (
  facts: WikiFact[] = [],
  tasks: WikiTask[] = [],
  extra: Record<string, unknown> = {},
): MemoryDump =>
  ({
    generatedAt: 1_700_000_000_000,
    entities: { demo: { facts, tasks, events: [], edges: [], ...extra } },
  }) as unknown as MemoryDump;

const file = (files: OkfFile[], suffix: string): OkfFile =>
  files.find((f) => f.path.endsWith(suffix))!;

/** A minimal concept file, for tests that enter through the wire. */
const conceptFile = (frontmatterLines: string[], body = 'Body.'): OkfFile[] => [
  { path: 'entities/demo/facts/f_x.md', content: `---\n${frontmatterLines.join('\n')}\n---\n\n${body}\n` },
];

describe('llm-wiki/3 default flip', () => {
  it('writes okf_version 0.3 and profile llm-wiki/3 by default', () => {
    const { files } = formatOkfBundle(dumpOf());
    const root = files.find((f) => f.path === 'index.md')!;
    expect(root.content).toContain('okf_version: "0.3"');
    expect(root.content).toContain('profile: llm-wiki/3');
  });

  it('round-trips through its own default export (detection reads the quoted version)', () => {
    const { files } = formatOkfBundle(dumpOf([fact()]));
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts.map((f) => f.id)).toEqual(['f1']);
  });
});

describe('extras and nested extras re-emission (§B8)', () => {
  it('emits top-level extras after the mapped keys, in okf_extra order', () => {
    const dump = dumpOf([
      fact({
        generated_by: 'process:cron-nightly',
        okf_verified: [{ by: 'human:ahormati', at: '2026-11-15T09:00:00Z' }],
        okf_extra: { description: 'Domain notes.', 'x-review-cycle': 14 },
      }),
    ]);
    const { files } = formatOkfBundle(dump);
    const factFile = file(files, 'facts/f1.md');
    const sourcesIdx = factFile.content.indexOf('verified:');
    const descriptionIdx = factFile.content.indexOf('description: Domain notes.');
    const cycleIdx = factFile.content.indexOf('x-review-cycle: 14');
    expect(descriptionIdx).toBeGreaterThan(sourcesIdx);
    expect(cycleIdx).toBeGreaterThan(descriptionIdx);
  });

  it('round-trips extras through parseOkfBundle', () => {
    const dump = dumpOf([
      fact({ okf_extra: { description: 'Domain notes.', 'x-review-cycle': 14, 'x-extra': { note: 'Q&A' } } }),
    ]);
    const { files } = formatOkfBundle(dump);
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].okf_extra).toEqual({
      description: 'Domain notes.',
      'x-review-cycle': 14,
      'x-extra': { note: 'Q&A' },
    });
  });

  it('re-attaches the reserved generated slot only inside an emitted generated', () => {
    const dump = dumpOf([
      fact({ generated_by: 'process:cron-nightly', okf_extra: { generated: { trace_id: 't-1' } } }),
      fact({ id: 'f2', okf_extra: { generated: { trace_id: 't-2' } } }), // no actor
    ]);
    const { files } = formatOkfBundle(dump);
    const withActor = file(files, 'facts/f1.md').content;
    expect(withActor).toContain('generated: { by: "process:cron-nightly", at: "2023-11-14T22:13:20.000Z", trace_id: t-1 }');
    const withoutActor = file(files, 'facts/f2.md').content;
    expect(withoutActor).not.toContain('generated:');
    expect(withoutActor).not.toContain('trace_id');
  });

  it('keeps by/at column-owned even when a hand-built slot carries them', () => {
    const dump = dumpOf([
      fact({
        generated_by: 'process:real',
        okf_extra: { generated: { by: 'process:spoofed', at: '2020-01-01T00:00:00.000Z', trace_id: 't-1' } },
      }),
    ]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('generated: { by: "process:real", at: "2023-11-14T22:13:20.000Z", trace_id: t-1 }');
    expect(content).not.toContain('process:spoofed');
  });

  it('never spreads the two reserved slots as keys', () => {
    const dump = dumpOf([
      fact({
        okf_extra: {
          description: 'kept',
          generated: { trace_id: 't-1' },
          'x-llm-wiki-raw': { x_note: 'x_note: verbatim' },
        },
      }),
    ]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('description: kept');
    expect(content).not.toMatch(/^x-llm-wiki-raw:/m);
    expect(content).not.toMatch(/^generated: \{ trace_id/m);
  });

  it('never writes a hand-built extra whose key is in the route constant (fact route)', () => {
    const dump = dumpOf([
      fact({
        okf_extra: {
          verified: [{ by: 'human:spoof', at: '2026-01-01T00:00:00Z' }],
          stale_after: 42,
          title: 'spoofed title',
          tags: ['spoofed'],
          id: 'spoofed-id',
          entity_id: 'spoofed-entity',
          generated: { by: 'ignored', at: 'ignored', trace_id: 'kept' },
        },
        generated_by: 'process:real',
      }),
    ]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'facts/f1.md').content;
    expect(content).not.toContain('verified:');
    expect(content).not.toContain('stale_after:');
    expect(content).toContain('title: Fact one');
    expect(content).toContain('tags:');
    expect(content).toContain('id: f1');
    expect(content).toContain('entity_id: demo');
    expect(content).toContain('by: "process:real"');
    expect(content).toContain('trace_id: kept');
  });

  it('never writes a hand-built extra whose key is in the route constant (task route)', () => {
    const dump = dumpOf([], [
      task({ okf_extra: { execution_status: 'spoofed', tags: ['fact-only-extra'] } }),
    ]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'tasks/t1.md').content;
    expect(content).toContain('execution_status: pending'); // the row's own value stands
    // A fact-only key is unmapped on the task route and is kept as an extra (§B8).
    expect(content).toContain('tags:');
  });

  it('skips every raw-slot entry keyed by the route constant, not just emitted keys', () => {
    const dump = dumpOf([
      fact({
        okf_extra: {
          'x-llm-wiki-raw': {
            verified: 'verified: [ { by: "human:spoof", at: "2026-01-01T00:00:00Z" } ]',
            stale_after: 'stale_after: 2030-01-01',
            x_good: 'x_good: kept\n  indented',
          },
        },
      }),
    ]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'facts/f1.md').content;
    expect(content).not.toContain('verified: [ { by: "human:spoof"');
    expect(content).not.toContain('stale_after: 2030-01-01');
    expect(content).toContain('x_good: kept\n  indented\n---');
  });
});

describe('stale_after precision (§B3)', () => {
  const EVENING = new Date('2026-09-23T18:00:00Z').getTime();
  const MIDNIGHT = new Date('2026-09-23T00:00:00Z').getTime();

  it('re-exports a non-midnight instant as a full RFC 3339 UTC date-time', () => {
    const { files } = formatOkfBundle(dumpOf([fact({ stale_after: EVENING })]));
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('stale_after: 2026-09-23T18:00:00.000Z');
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].stale_after).toBe(EVENING);
    expect(reimported.entities.demo.facts[0].stale_after_raw).toBeNull();
  });

  it('re-exports exactly UTC midnight as a date', () => {
    const { files } = formatOkfBundle(dumpOf([fact({ stale_after: MIDNIGHT })]));
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('stale_after: 2026-09-23');
    expect(content).not.toContain('stale_after: 2026-09-23T');
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].stale_after).toBe(MIDNIGHT);
  });

  it('re-exports the stored raw text verbatim when the epoch is absent', () => {
    const { files } = formatOkfBundle(dumpOf([fact({ stale_after_raw: '2026-13-45' })]));
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('stale_after: 2026-13-45');
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].stale_after).toBeNull();
    expect(reimported.entities.demo.facts[0].stale_after_raw).toBe('2026-13-45');
  });

  it('prefers the raw column when a hand-built row carries both', () => {
    const { files } = formatOkfBundle(dumpOf([fact({ stale_after: MIDNIGHT, stale_after_raw: 'unreadable' })]));
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('stale_after: unreadable');
    expect(content).not.toContain('stale_after: 2026-09-23');
  });

  it('keeps the llm-wiki/2 date form for the same rows', () => {
    const { files } = formatOkfBundle(
      dumpOf([fact({ stale_after: EVENING, stale_after_raw: 'unreadable' })]),
      { profile: 'llm-wiki/2' },
    );
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('stale_after: 2026-09-23');
    expect(content).not.toContain('2026-09-23T18:00:00');
    expect(content).not.toContain('unreadable');
  });

  it('emits tasks symmetrically', () => {
    const { files } = formatOkfBundle(dumpOf([], [task({ stale_after_raw: 'not-a-date' })]));
    expect(file(files, 'tasks/t1.md').content).toContain('stale_after: not-a-date');
  });
});

describe('okf_type empty-string fallback (§B6)', () => {
  it('exports type: fact for okf_type = "" on every profile', () => {
    for (const profile of ['llm-wiki/1', 'llm-wiki/2', 'llm-wiki/3'] as const) {
      const { files } = formatOkfBundle(dumpOf([fact({ okf_type: '' })]), { profile });
      expect(file(files, 'facts/f1.md').content).toContain('type: fact');
    }
  });

  it('exports type: task for okf_type = "" on every profile', () => {
    for (const profile of ['llm-wiki/1', 'llm-wiki/2', 'llm-wiki/3'] as const) {
      const { files } = formatOkfBundle(dumpOf([], [task({ okf_type: '' })]), { profile });
      expect(file(files, 'tasks/t1.md').content).toContain('type: task');
    }
  });

  it('survives a v0.3 round-trip as a typed concept', () => {
    const { files } = formatOkfBundle(dumpOf([fact({ okf_type: '' })]));
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].okf_type).toBe('fact');
    expect(reimported.okf_parse_report?.skippedFiles ?? []).toEqual([]);
  });
});

describe('& and * as data (§A3e)', () => {
  it('survives formatOkfBundle → parseOkfBundle', () => {
    const files = conceptFile([
      'type: fact',
      'title: Ampersand fact',
      'id: f_x',
      'entity_id: demo',
      'created_at: 1700000000000',
      'status: stable',
      'sources: [ { id: fpa-handbook, resource: "https://wiki.acme/fpa", title: FP&A reporting handbook } ]',
      'x-extra: { note: Q&A }',
    ]);
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.facts[0].okf_sources?.[0]?.title).toBe('FP&A reporting handbook');
    const { files: exported } = formatOkfBundle(dump);
    const reimported = parseOkfBundle('demo', exported);
    const back = reimported.entities.demo.facts[0];
    expect(back.okf_sources?.[0]?.title).toBe('FP&A reporting handbook');
    expect(back.okf_extra).toEqual({ 'x-extra': { note: 'Q&A' } });
  });
});

describe('inexact scalars and folded blocks ride the raw slot byte-equal', () => {
  it('re-exports x-id/x-v text and the folded x-note verbatim', () => {
    const files = conceptFile([
      'type: fact',
      'title: Inexact scalars',
      'id: f_x',
      'entity_id: demo',
      'created_at: 1700000000000',
      'status: stable',
      'x-id: 1234567890123456789',
      'x-v: 1.10',
      'x-note: >',
      '  Folded note line one.',
      '  Folded note line two.',
    ]);
    const dump = parseOkfBundle('demo', files);
    const { files: exported } = formatOkfBundle(dump);
    const content = file(exported, 'facts/f_x.md').content;
    expect(content).toContain('x-id: 1234567890123456789\n');
    expect(content).toContain('x-v: 1.10\n');
    expect(content).toContain('x-note: >\n  Folded note line one.\n  Folded note line two.\n---');
    const reimported = parseOkfBundle('demo', exported);
    expect(reimported.entities.demo.facts[0].okf_extra?.['x-llm-wiki-raw']).toEqual(
      dump.entities.demo.facts[0].okf_extra?.['x-llm-wiki-raw'],
    );
  });
});

describe('wire key x-llm-wiki-raw dropped and reported', () => {
  it('never reaches okf_extra, so export never writes it', () => {
    const files = conceptFile([
      'type: fact',
      'title: Reserved key',
      'id: f_x',
      'entity_id: demo',
      'created_at: 1700000000000',
      'status: stable',
      'x-llm-wiki-raw: { spoofed: yes }',
    ]);
    const dump = parseOkfBundle('demo', files);
    expect(dump.okf_parse_report?.droppedValues).toEqual([
      { path: 'entities/demo/facts/f_x.md', key: 'x-llm-wiki-raw', reason: 'reserved_key' },
    ]);
    expect(dump.entities.demo.facts[0].okf_extra).toBeUndefined();
    const { files: exported } = formatOkfBundle(dump);
    expect(file(exported, 'facts/f_x.md').content).not.toContain('x-llm-wiki-raw');
  });
});

describe('stored JSON-text statuses export as strings (T18 hand-off)', () => {
  it('writes a bare-status row back as a quoted string that re-imports to the same text', () => {
    const { files } = formatOkfBundle(dumpOf([fact({ lifecycle_status: '[]' })]));
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('status: "[]"');
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].lifecycle_status).toBe('[]');
  });
});

describe('bundle metadata raw slot rides llm-wiki/3', () => {
  const metaFiles = (): OkfFile[] => [
    {
      path: 'index.md',
      content: [
        '---',
        'okf_version: 0.2',
        'profile: llm-wiki/2',
        'team: alpha',
        'description: >',
        '  A folded description',
        '  continued here.',
        '---',
        '',
        '## Entities',
        '',
        '* [demo](entities/demo/index.md)',
        '',
      ].join('\n'),
    },
    { path: 'entities/demo/index.md', content: 'Demo entity summary prose.\n' },
  ];

  it('emits the reserved raw slot verbatim on the default profile', () => {
    const { files } = formatOkfBundle(parseOkfBundle('demo', metaFiles()));
    const root = files.find((f) => f.path === 'index.md')!.content;
    expect(root).toContain('team: alpha');
    expect(root).toContain('description: >\n  A folded description\n  continued here.\n---');
  });
});

describe('raw_block_invalid at the §B12 gate keeps export pristine (refinement 39)', () => {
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
    mockDb = { withTransactionAsync: vi.fn(async (cb) => await cb(mockDb)) };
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
    mockEdgeRepo = {
      bulkDeleteByEntityId: vi.fn().mockResolvedValue(undefined),
      addIgnoreDuplicate: vi.fn().mockResolvedValue(undefined),
    };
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

  it('drops the unparseable block with raw_block_invalid and emits only what a parse stored', async () => {
    const hostile: MemoryDump = dumpOf([
      fact({
        okf_extra: {
          note: 'kept',
          'x-llm-wiki-raw': {
            x_bad: 'x_bad: v\nunindented second line',
            x_good: 'x_good: keep\n  indented continuation',
          },
        },
      }),
    ]);
    await importExportService.importDump(hostile);

    const hits = diagnostics.filter((d) => d.code === 'okf_extra_invalid');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toEqual({ factId: 'f1', reason: 'raw_block_invalid' });

    const stored = mockEntryRepo.upsertForImport.mock.calls[0][0].okf_extra;
    expect(stored).toEqual({
      note: 'kept',
      'x-llm-wiki-raw': { x_good: 'x_good: keep\n  indented continuation' },
    });

    // What the store kept exports verbatim; what it refused never reaches the wire.
    const { files } = formatOkfBundle(dumpOf([fact({ okf_extra: stored })]));
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('x_good: keep\n  indented continuation\n---');
    expect(content).not.toContain('unindented second line');
    expect(content).toContain('note: kept');
  });
});
