import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseRootIndexMd, type OkfFile } from '@equationalapplications/core-okf';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import type { MemoryDump } from '../src/types';

const FIXTURES_ROOT = path.resolve(__dirname, '../../okf/fixtures');

function walkMd(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir).flatMap(entry => {
    const rel = prefix ? `${prefix}/${entry}` : entry;
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) return walkMd(full, rel);
    return rel.endsWith('.md') ? [rel] : [];
  });
}

function loadFixture(name: 'golden-v1' | 'golden-v2' | 'golden-v3' | 'edited-v3' | 'legacy-profile-0'): OkfFile[] {
  const root = path.join(FIXTURES_ROOT, name);
  return walkMd(root).map(rel => ({
    path: rel,
    content: fs.readFileSync(path.join(root, rel), 'utf8'),
  }));
}

describe('OKF profile conformance', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('profile §7 taken-id vector: an explicit id equal to vector 2, then the identical id-less line, gives vector 3', () => {
    const log = '## 2026-07-05\n\n- (decision) Chose path B <!-- id: evt_okf1_9a70e3a388247f9c27f96fc3855b3975 -->\n- (decision) Chose path B\n';
    const events = parseOkfBundle('demo', [{ path: 'entities/demo/log.md', content: log }]).entities.demo.events;
    expect(events.map(e => e.id)).toEqual(['evt_okf1_9a70e3a388247f9c27f96fc3855b3975', 'evt_okf1_549570648f50f8a88e414df0285d1de9']);
  });

  it('golden-v1 and golden-v2 keep their explicit event ids (no derived ids)', () => {
    for (const name of ['golden-v1', 'golden-v2'] as const) {
      const events = parseOkfBundle('demo', loadFixture(name)).entities.demo.events;
      expect(events.length).toBeGreaterThan(0);
      expect(events.some(e => e.id.startsWith('evt_okf1_'))).toBe(false);
    }
  });

  it('imports golden-v1 with summary, Related edges, and stable event ids', () => {
    const dump = parseOkfBundle('demo', loadFixture('golden-v1'));
    const bundle = dump.entities.demo;
    expect(bundle.summary).toBe('Demo entity summary prose.');
    expect(bundle.facts.find(f => f.id === 'fact_alpha')!.body.trimEnd()).toBe('Alpha body text.');
    expect(bundle.edges.map(e => [e.source_id, e.target_id, e.edge_type].join('|')).sort()).toEqual(
      ['fact_alpha|fact_beta|references', 'fact_alpha|task_follow|blocks'].sort(),
    );
    expect(bundle.events.map(e => e.id).sort()).toEqual(['evt_golden_1', 'evt_golden_2'].sort());
  });

  it('round-trips golden-v1 losslessly for normative fields', () => {
    const imported = parseOkfBundle('demo', loadFixture('golden-v1'));
    const { files: exported } = formatOkfBundle(imported, { profile: 'llm-wiki/1' });
    const reimported = parseOkfBundle('demo', exported);
    const a = imported.entities.demo;
    const b = reimported.entities.demo;
    expect(b.summary).toBe(a.summary);
    expect(b.facts.map(f => ({ id: f.id, body: f.body.trimEnd(), title: f.title }))).toEqual(
      a.facts.map(f => ({ id: f.id, body: f.body.trimEnd(), title: f.title })),
    );
    expect(
      b.edges.map(e => ({
        source_id: e.source_id,
        target_id: e.target_id,
        edge_type: e.edge_type,
      })),
    ).toEqual(
      a.edges.map(e => ({
        source_id: e.source_id,
        target_id: e.target_id,
        edge_type: e.edge_type,
      })),
    );
    expect(b.events.map(e => ({ id: e.id, summary: e.summary, event_type: e.event_type }))).toEqual(
      a.events.map(e => ({ id: e.id, summary: e.summary, event_type: e.event_type })),
    );
  });

  it('imports legacy-profile-0 without profile key', () => {
    const files = loadFixture('legacy-profile-0');
    expect(files.find(f => f.path === 'index.md')!.content).not.toContain('profile:');
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBeUndefined();
    expect(dump.entities.demo.events.every(e => e.id.startsWith('evt_'))).toBe(true);
    // spec specs/import-followups §3.3: pins the id derivation to a committed fixture.
    expect(dump.entities.demo.events.map(e => e.id)).toEqual([
      'evt_okf1_02dd42bf329719f258ab93b373f44506',
      'evt_okf1_9a70e3a388247f9c27f96fc3855b3975',
    ]);
  });

  it('rejects README.md mis-parse via allow-list', () => {
    const files = [
      ...loadFixture('legacy-profile-0'),
      {
        path: 'README.md',
        content: '---\ntype: fact\nid: readme_trap\ntitle: Trap\n---\n\nbody',
      },
    ];
    expect(parseOkfBundle('demo', files).entities.demo.facts.some(f => f.id === 'readme_trap')).toBe(
      false,
    );
  });
});

describe('OKF profile conformance — golden-v2', () => {
  it('imports golden-v2 with every new field populated and round-trips losslessly', () => {
    const files = loadFixture('golden-v2');
    const dump = parseOkfBundle('demo', files);
    const bundle = dump.entities.demo;
    expect(bundle.summary).toBe('Demo entity summary prose for v0.2 conformance.');

    const prov = bundle.facts.find((f) => f.id === 'f_provenance')!;
    expect(prov.lifecycle_status).toBe('stable');
    expect(prov.generated_by).toBe('reference_agent/gemini-2.5-pro');
    expect(prov.okf_sources).toHaveLength(2);
    expect(prov.okf_sources?.[1]?.usage_window?.to).toBe('2025-12-31'); // per-entry override
    expect(prov.okf_usage_window?.from).toBe('2026-01-01');
    expect(prov.okf_verified).toHaveLength(2);
    expect(prov.last_verified_by).toBe('human:ahormati'); // latest verifier wins
    // Footnote body preserved verbatim.
    expect(prov.body).toContain('[^a]: footnote a definition');

    const attested = bundle.facts.find((f) => f.id === 'f_attested')!;
    expect(attested.okf_type).toBe('Attested Computation');
    expect(attested.source_type).toBe('immutable_document');
    // §B8 (refinement 14b): the §10.2 Attested Computation keys have no
    // dedicated column, so they pass through `okf_extra` — the formerly
    // accepted v0.2 §2.9 loss is fixed, on every bundle version. `generated`
    // carries only `by`/`at`, so the reserved `generated` slot stays empty
    // and the extras object is exactly the five §10.2 keys.
    expect(attested.okf_extra).toEqual({
      runtime: 'bigquery',
      parameters: [{ name: 'month', type: 'string', required: true }],
      computation: './queries/monthly_revenue.sql',
      executor: { resource: 'bq://finance-prod', receipt: ['job_id', 'executed_sql', 'result'] },
      attester: { resource: 'human:controller@finance.example.com' },
    });

    const stale = bundle.facts.find((f) => f.id === 'f_stale')!;
    expect(stale.stale_after).toBe(new Date('2025-01-01T00:00:00Z').getTime());

    const renamedTask = bundle.tasks.find((t) => t.id === 't_rename')!;
    expect(renamedTask.lifecycle_status).toBe('stable');
    expect(renamedTask.status).toBe('in_progress'); // execution_status -> status
  });

  it('round-trips golden-v2 losslessly', () => {
    const imported = parseOkfBundle('demo', loadFixture('golden-v2'));
    const { files } = formatOkfBundle(imported);
    const reimported = parseOkfBundle('demo', files);
    const a = imported.entities.demo;
    const b = reimported.entities.demo;
    expect(b.summary).toBe(a.summary);
    expect(b.facts.map((f) => f.id).sort()).toEqual(a.facts.map((f) => f.id).sort());
    for (const id of ['f_provenance', 'f_attested', 'f_stale']) {
      const left = a.facts.find((f) => f.id === id)!;
      const right = b.facts.find((f) => f.id === id)!;
      expect(right.lifecycle_status).toBe(left.lifecycle_status);
      expect(right.generated_by).toBe(left.generated_by);
      expect(right.okf_sources).toEqual(left.okf_sources);
      expect(right.okf_verified).toEqual(left.okf_verified);
      expect(right.okf_usage_window).toEqual(left.okf_usage_window);
      expect(right.last_verified_by).toBe(left.last_verified_by);
    }
    const t = b.tasks.find((x) => x.id === 't_rename')!;
    expect(t.lifecycle_status).toBe('stable');
    expect(t.status).toBe('in_progress');
  });

  it('golden-v2 SHA256SUMS matches every committed fixture and vice versa', () => {
    const sumsPath = path.join(FIXTURES_ROOT, 'golden-v2', 'SHA256SUMS');
    const lines = fs.readFileSync(sumsPath, 'utf8').split('\n').filter((l) => l.trim().length > 0);
    const manifestPaths = new Set<string>();
    // Manifest stores entries with a leading `./` (the way `shasum -a 256` from
    // inside the directory emits them). Strip the prefix once so we can
    // compare against walkMd() output, which uses OS-relative paths.
    const normalize = (p: string) => p.replace(/^\.\//, '');
    for (const line of lines) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line);
      expect(m, `malformed SHA256SUMS line: ${line}`).not.toBeNull();
      const [, expected, relRaw] = m!;
      const rel = normalize(relRaw);
      const full = path.join(FIXTURES_ROOT, 'golden-v2', rel);
      const actual = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
      expect(actual, `drifted: ${rel}`).toBe(expected);
      manifestPaths.add(rel);
    }
    // Forward coverage: every .md on disk must appear in the manifest. A new
    // fixture that nobody updated SHA256SUMS for used to pass this test.
    const onDisk = new Set(walkMd(path.join(FIXTURES_ROOT, 'golden-v2')).map(normalize));
    for (const rel of onDisk) {
      expect(manifestPaths.has(rel), `missing from SHA256SUMS: ${rel}`).toBe(true);
    }
    for (const rel of manifestPaths) {
      expect(onDisk.has(rel), `in SHA256SUMS but not on disk: ${rel}`).toBe(true);
    }
  });

  it('no .md in golden-v2 contains an anchor or alias marker (billion-laughs ban)', () => {
    const files = loadFixture('golden-v2');
    for (const f of files) {
      if (!f.path.endsWith('.md')) continue;
      // Anchor `&` and alias `*` MUST NOT appear in frontmatter or body.
      // They are forbidden by spec §2.6 (hand-rolled parser rejects them).
      // Match standard YAML grammar: an anchor `&name` may appear after
      // whitespace, after `:` (key separator), or at line start. We scan
      // without the `&name:` colon requirement so generated anchors like
      // `generated: &ref { ... }` are also caught.
      expect(/^\s*&[\w-]+|[^\s]&[\w-]+/.test(f.content), `anchor in ${f.path}`).toBe(false);
      expect(/(^|[^\s])\*[\w-]+/.test(f.content), `alias in ${f.path}`).toBe(false);
    }
  });
});

describe('OKF bundle metadata round-trip (§B7)', () => {
  /** A single-entity bundle whose root index carries two scalar metadata keys and one raw handback. */
  const metaFiles = (): OkfFile[] => [
    {
      path: 'index.md',
      content: [
        '---',
        'okf_version: 0.2',
        'profile: llm-wiki/2',
        'team: alpha',
        'x-generator: hand',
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

  const rootIndexOf = (files: OkfFile[]): string =>
    files.find((f) => f.path === 'index.md')!.content;

  it('parse copies root-index metadata onto the entity beside summary, raw slot included', () => {
    const dump = parseOkfBundle('demo', metaFiles());
    const bundle = dump.entities.demo;
    expect(bundle.summary).toBe('Demo entity summary prose.');
    expect(bundle.bundleMetadata).toEqual({
      team: 'alpha',
      'x-generator': 'hand',
      'x-llm-wiki-raw': {
        description: 'description: >\n  A folded description\n  continued here.',
      },
    });
  });

  it('format emits the record on the bundle-root index for every profile (MUST is not version-gated)', () => {
    for (const profile of ['llm-wiki/1', 'llm-wiki/2'] as const) {
      const { files } = formatOkfBundle(parseOkfBundle('demo', metaFiles()), { profile });
      const root = parseRootIndexMd(rootIndexOf(files));
      expect(root.metadata).toEqual({ team: 'alpha', 'x-generator': 'hand' });
    }
  });

  it('strips the reserved raw slot on /1 and /2 export (owner note 1) while scalar keys ride', () => {
    const { files } = formatOkfBundle(parseOkfBundle('demo', metaFiles()), { profile: 'llm-wiki/2' });
    const content = rootIndexOf(files);
    expect(content).toContain('team: alpha');
    expect(content).not.toContain('x-llm-wiki-raw');
    expect(content).not.toContain('A folded description');
  });

  it('a record left empty emits no frontmatter keys (golden fixtures carry only builder-owned keys)', () => {
    const dump = parseOkfBundle('demo', loadFixture('golden-v2'));
    expect(dump.entities.demo.bundleMetadata).toEqual({});
    const { files } = formatOkfBundle(dump);
    expect(parseRootIndexMd(rootIndexOf(files)).metadata).toEqual({});
  });

  it('a multi-entity dump without an override emits none', () => {
    const dump: MemoryDump = {
      generatedAt: 0,
      entities: {
        a: { facts: [], tasks: [], events: [], edges: [], bundleMetadata: { team: 'a' } },
        b: { facts: [], tasks: [], events: [], edges: [], bundleMetadata: { team: 'b' } },
      },
    };
    const { files } = formatOkfBundle(dump);
    expect(parseRootIndexMd(rootIndexOf(files)).metadata).toEqual({});
  });

  it('the top-level dump.bundleMetadata override wins over entity records', () => {
    const dump: MemoryDump = {
      generatedAt: 0,
      bundleMetadata: { override: 'yes' },
      entities: {
        a: { facts: [], tasks: [], events: [], edges: [], bundleMetadata: { team: 'a' } },
        b: { facts: [], tasks: [], events: [], edges: [] },
      },
    };
    const { files } = formatOkfBundle(dump);
    expect(parseRootIndexMd(rootIndexOf(files)).metadata).toEqual({ override: 'yes' });
  });
});

describe('OKF profile conformance — golden-v3 (§B8/§B3 export round-trip, plan T19 scope)', () => {
  /** The fidelity projection this task owns; the §B9 wire-projection rows land with T20. */
  const rowProjection = (f: {
    id: string;
    okf_type?: string | null;
    title?: string;
    lifecycle_status?: unknown;
    stale_after?: number | null;
    stale_after_raw?: string | null;
    generated_by?: string | null;
    okf_extra?: Record<string, unknown> | null;
    okf_verified?: unknown;
    okf_sources?: unknown;
    superseded_by?: string | null;
  }) => ({
    id: f.id,
    okf_type: f.okf_type,
    title: f.title,
    lifecycle_status: f.lifecycle_status,
    stale_after: f.stale_after,
    stale_after_raw: f.stale_after_raw,
    generated_by: f.generated_by,
    okf_extra: f.okf_extra,
    okf_verified: f.okf_verified,
    okf_sources: f.okf_sources,
    superseded_by: f.superseded_by,
  });

  it('round-trips losslessly across the fidelity table', () => {
    const imported = parseOkfBundle('demo', loadFixture('golden-v3'));
    const a = imported.entities.demo;

    // The fixture's own import covers the fidelity rows this task emits.
    const extrasFact = a.facts.find((f) => f.id === 'f_extra')!;
    expect(extrasFact.okf_extra).toEqual({ description: 'Financial reporting domain notes from the close process.', 'x-review-cycle': 14 });
    expect(extrasFact.okf_verified?.[1]).toEqual({ by: 'process:close-check', at: '2026-11-21T02:00:00Z', 'x-run': 'close-2026-11' });
    expect(extrasFact.okf_sources?.[0]).toEqual({ resource: 'https://example.com/methodology', 'x-checked': '2026-11-01' });

    const teamFact = a.facts.find((f) => f.id === 'f_team')!;
    expect(teamFact.okf_verified?.[0]?.by).toBe('team:finance');

    const freshness = a.facts.find((f) => f.id === 'f_freshness')!;
    expect(freshness.stale_after).toBe(new Date('2026-09-23T18:00:00Z').getTime());
    expect(freshness.stale_after_raw).toBeNull();

    const wip = a.facts.find((f) => f.id === 'f_wip')!;
    expect(wip.lifecycle_status).toBe('wip');
    expect(wip.stale_after).toBeNull();
    expect(wip.stale_after_raw).toBe('2026-13-45');

    expect(a.bundleMetadata).toEqual({
      title: 'Demo v0.3 conformance bundle',
      description: 'Serializer-output conformance bundle for the llm-wiki/3 profile.',
    });

    // The default profile is llm-wiki/3 now (plan T19's flip).
    const { files } = formatOkfBundle(imported);
    const rootIndex = parseRootIndexMd(files.find((f) => f.path === 'index.md')!.content);
    expect(rootIndex.okf_version).toBe('0.3');
    expect(rootIndex.profile).toBe('llm-wiki/3');
    expect(rootIndex.metadata).toEqual(a.bundleMetadata);

    const reimported = parseOkfBundle('demo', files);
    const b = reimported.entities.demo;

    expect(b.facts.map(rowProjection)).toEqual(a.facts.map(rowProjection));
    expect(b.tasks.map((t) => ({ id: t.id, lifecycle_status: t.lifecycle_status, status: t.status, generated_by: t.generated_by })))
      .toEqual(a.tasks.map((t) => ({ id: t.id, lifecycle_status: t.lifecycle_status, status: t.status, generated_by: t.generated_by })));
    // `/`-rooted (f_successor's Related link) and relative links produce identical edges.
    expect(b.edges.map((e) => [e.source_id, e.target_id, e.edge_type].sort().join('|')).sort())
      .toEqual(a.edges.map((e) => [e.source_id, e.target_id, e.edge_type].sort().join('|')).sort());
    expect(b.summary).toBe(a.summary);
    expect(b.bundleMetadata).toEqual(a.bundleMetadata);
    expect(b.events.map((e) => ({ id: e.id, event_type: e.event_type, summary: e.summary, related_entry_id: e.related_entry_id })))
      .toEqual(a.events.map((e) => ({ id: e.id, event_type: e.event_type, summary: e.summary, related_entry_id: e.related_entry_id })));

    // §B9 rows (f_superseded, f_expired): the wire pair restores the stored
    // lifecycle (`stable`) and the path-form `superseded_by` resolves to the
    // successor's entry id. This describe runs on the real clock and the
    // fixture ends are fixed 2026 dates — already past — so the re-export
    // projects the pair again (`status: deprecated` +
    // `x-llm-wiki-lifecycle: stable`), and the re-import restores `stable`
    // once more: the fidelity line above proves the full reversibility on
    // fixture data. The expired archive carries no `superseded_by`.
    const superseded = b.facts.find((f) => f.id === 'f_superseded')!;
    expect(superseded.lifecycle_status).toBe('stable');
    expect(superseded.superseded_by).toBe('f_successor');
    expect(superseded.okf_extra).toBeUndefined();
    const exportedSuperseded = files.find((f) => f.path.endsWith('f_superseded.md'))!.content;
    expect(exportedSuperseded).toContain('superseded_by: /entities/demo/facts/f_successor.md');
    expect(exportedSuperseded).toContain('status: deprecated');
    expect(exportedSuperseded).toContain('x-llm-wiki-lifecycle: stable');
    const expired = b.facts.find((f) => f.id === 'f_expired')!;
    expect(expired.lifecycle_status).toBe('stable');
    const exportedExpired = files.find((f) => f.path.endsWith('f_expired.md'))!.content;
    expect(exportedExpired).toContain('status: deprecated');
    expect(exportedExpired).toContain('x-llm-wiki-lifecycle: stable');
    // No supersession key in the frontmatter (the fixture body names it).
    expect(exportedExpired).not.toMatch(/^superseded_by:/m);
  });
});
