import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import type { OkfFile } from '@equationalapplications/core-okf';

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

const V2_ROOT = `---\nokf_version: 0.2\nprofile: llm-wiki/2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n`;
const V2_ENTITY_INDEX = 'Demo summary v2.\n\n## Facts\n\n* [V2 fact](facts/f_v2.md)\n\n## Tasks\n\n* [V2 task](tasks/t_v2.md)\n\n[Event log](./log.md)\n';
const V2_FACT = `---
type: fact
title: V2 fact
status: stable
generated: { by: "reference_agent/gemini-2.5-pro", at: "2026-01-01T00:00:00Z" }
verified: [ { by: "human:ahormati", at: "2026-02-01T00:00:00Z" } ]
sources: [ { id: a, resource: "https://example.com/a" } ]
usage_window: { from: 2026-01-01, to: 2026-12-31 }
stale_after: 2026-06-01
id: f_v2
entity_id: demo
confidence: certain
source_type: user_stated
created_at: 1700000000000
---

Body.

## Related

- [links](./t_v2.md)
`;
const V2_TASK = `---
type: task
title: V2 task
status: stable
execution_status: in_progress
id: t_v2
entity_id: demo
created_at: 1700000000000
---

`;
const V2_LOG = `## 2026-01-01\n\n- (action) did a thing <!-- id: evt_v2_1 -->\n`;

const V2_FILES: OkfFile[] = [
  { path: 'index.md', content: V2_ROOT },
  { path: 'entities/demo/index.md', content: V2_ENTITY_INDEX },
  { path: 'entities/demo/facts/f_v2.md', content: V2_FACT },
  { path: 'entities/demo/tasks/t_v2.md', content: V2_TASK },
  { path: 'entities/demo/log.md', content: V2_LOG },
];

describe('parseOkfBundle v0.2 path', () => {
  it('reads generated + verified + status + stale_after + sources + usage_window into the new WikiFact fields', () => {
    const dump = parseOkfBundle('demo', V2_FILES);
    const f = dump.entities.demo.facts.find((x) => x.id === 'f_v2')!;
    expect(f.lifecycle_status).toBe('stable');
    expect(f.generated_by).toBe('reference_agent/gemini-2.5-pro');
    expect(f.updated_at).toBe(new Date('2026-01-01T00:00:00Z').getTime());
    expect(f.okf_sources?.[0]?.resource).toBe('https://example.com/a');
    expect(f.okf_verified?.[0]?.by).toBe('human:ahormati');
    expect(f.okf_usage_window?.to).toBe('2026-12-31');
    expect(f.stale_after).toBe(new Date('2026-06-01T00:00:00Z').getTime());
    expect(f.last_verified_by).toBe('human:ahormati');
  });

  it('maps v0.2 task wire status -> lifecycle_status and execution_status -> status', () => {
    const dump = parseOkfBundle('demo', V2_FILES);
    const t = dump.entities.demo.tasks.find((x) => x.id === 't_v2')!;
    expect(t.lifecycle_status).toBe('stable');
    expect(t.status).toBe('in_progress');
  });

  it('reads task stale_after symmetrically with facts (spec §2.5)', () => {
    const files: OkfFile[] = [
      ...V2_FILES,
      {
        path: 'entities/demo/tasks/t_stale.md',
        content: `---
type: task
title: Stale task
status: stable
execution_status: pending
stale_after: 2026-06-01
id: t_stale
entity_id: demo
created_at: 1700000000000
---

`,
      },
    ];
    const dump = parseOkfBundle('demo', files);
    const t = dump.entities.demo.tasks.find((x) => x.id === 't_stale')!;
    expect(t.stale_after).toBe(new Date('2026-06-01T00:00:00Z').getTime());
  });

  it('handles verified as bare mapping (one-element list)', () => {
    const files: OkfFile[] = [
      ...V2_FILES,
      {
        path: 'entities/demo/facts/f_bare.md',
        content: `---
type: fact
title: Bare verified
verified: { by: "process:cron", at: "2026-03-01T00:00:00Z" }
id: f_bare
entity_id: demo
created_at: 1700000000000
---

body
`,
      },
    ];
    const dump = parseOkfBundle('demo', files);
    const f = dump.entities.demo.facts.find((x) => x.id === 'f_bare')!;
    expect(f.okf_verified).toEqual([{ by: 'process:cron', at: '2026-03-01T00:00:00Z' }]);
  });

  it('v0.1 fallback: timestamp maps to updated_at and body # Citations becomes a synthetic source', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.1\nprofile: llm-wiki/1\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo summary\n\n## Facts\n\n* [v1 fact](facts/f_v1.md)\n' },
      { path: 'entities/demo/facts/f_v1.md', content: `---
type: fact
title: v1 fact
timestamp: 2026-04-01T00:00:00Z
id: f_v1
entity_id: demo
created_at: 1700000000000
---

Body.

# Citations

- https://legacy.example.com/x

## Related

- [x](./y.md)
` },
    ];
    const dump = parseOkfBundle('demo', files);
    const f = dump.entities.demo.facts.find((x) => x.id === 'f_v1')!;
    expect(f.updated_at).toBe(new Date('2026-04-01T00:00:00Z').getTime());
    // # Citations fallback: synthetic source with no id, no credibility signals.
    expect(f.okf_sources?.[0]?.resource).toBe('https://legacy.example.com/x');
    expect(f.okf_sources?.[0]?.id).toBeUndefined();
  });

  it('version-only 0.2 (no profile key) picks up the summary and reads v0.2 rules', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      ...V2_FILES.slice(1),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBe('Demo summary v2.');
    const t = dump.entities.demo.tasks.find((x) => x.id === 't_v2')!;
    expect(t.status).toBe('in_progress');
    expect(t.lifecycle_status).toBe('stable');
  });

  it('version-only 0.1 uses the v0.1 status rule and picks up the summary', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.1\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      ...V2_FILES.slice(1),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBe('Demo summary v2.');
    // v0.1 rule: wire `status` is the execution state; `execution_status` is not read.
    // `stable` is a lifecycle value, not an execution one, so the fallback is `pending`.
    const t = dump.entities.demo.tasks.find((x) => x.id === 't_v2')!;
    expect(t.status).toBe('pending');
    expect(t.lifecycle_status).toBe('stable');
  });

  it('unknown profile with okf_version 0.2 is best-effort v0.2 (summary + rename rule)', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.2\nprofile: acme/custom\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      ...V2_FILES.slice(1),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBe('Demo summary v2.');
    const t = dump.entities.demo.tasks.find((x) => x.id === 't_v2')!;
    expect(t.status).toBe('in_progress');
    expect(t.lifecycle_status).toBe('stable');
  });

  it('unknown profile with no okf_version stays summary-ineligible', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nprofile: acme/custom\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      ...V2_FILES.slice(1),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBeUndefined();
  });

  it('v0.1 task with status: done imports as execution status (no rename)', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.1\nprofile: llm-wiki/1\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Tasks\n\n* [v1 task](tasks/t_v1.md)\n' },
      { path: 'entities/demo/tasks/t_v1.md', content: `---
type: task
title: v1 task
status: done
id: t_v1
entity_id: demo
created_at: 1700000000000
---

` },
    ];
    const dump = parseOkfBundle('demo', files);
    const t = dump.entities.demo.tasks.find((x) => x.id === 't_v1')!;
    expect(t.status).toBe('done');
    expect(t.lifecycle_status).toBe('stable'); // default per spec §2.3 reader contract
  });
});

// §B5 on the ≤0.2 paths: the tags and sources forms apply to every version
// (each fixes a misread no version intended), and the body `# Citations`
// fallback still fires here — it is gated OFF only on v0.3 bundles
// (refinement 50) — while `sources: []` keeps suppressing it.
describe('parseOkfBundle §B5 — tags/sources forms and the Citations gate on ≤0.2', () => {
  function versionOnlyV2Fact(factFm: string, body: string): OkfFile[] {
    return [
      { path: 'index.md', content: `---\nokf_version: 0.2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      {
        path: 'entities/demo/facts/f_v2_b5.md',
        content: `---\ntype: fact\ntitle: V2 B5\nid: f_v2_b5\nentity_id: demo\ncreated_at: 1700000000000\n${factFm}---\n\n${body}`,
      },
    ];
  }

  it('scalar string tags imports as a one-element list; empty string is absent (every version)', () => {
    const withTag = parseOkfBundle('demo', versionOnlyV2Fact('tags: research\n', 'Body.\n'));
    expect(withTag.entities.demo.facts[0]!.tags).toEqual(['research']);
    const empty = parseOkfBundle('demo', versionOnlyV2Fact('tags: ""\n', 'Body.\n'));
    expect(empty.entities.demo.facts[0]!.tags).toEqual([]);
  });

  it('bare-mapping sources imports as one source', () => {
    const dump = parseOkfBundle(
      'demo',
      versionOnlyV2Fact('sources: { resource: "https://example.com/one" }\n', 'Body.\n'),
    );
    expect(dump.entities.demo.facts[0]!.okf_sources).toEqual([{ resource: 'https://example.com/one' }]);
  });

  it('the # Citations fallback fires on a version-only v0.2 bundle', () => {
    const dump = parseOkfBundle(
      'demo',
      versionOnlyV2Fact('', 'Body.\n\n# Citations\n\n- https://legacy.example.com/x\n'),
    );
    expect(dump.entities.demo.facts[0]!.okf_sources).toEqual([{ resource: 'https://legacy.example.com/x' }]);
  });

  it('sources: [] still suppresses the # Citations fallback', () => {
    const dump = parseOkfBundle(
      'demo',
      versionOnlyV2Fact('sources: []\n', 'Body.\n\n# Citations\n\n- https://legacy.example.com/x\n'),
    );
    expect(dump.entities.demo.facts[0]!.okf_sources).toEqual([]);
  });
});

// §B2 regression (refinements 14f/41): on bundles declaring 0.2-or-earlier or
// no version, the edge builder keeps today's order and results byte-identical
// — the direct alias pre-match (the §12.1 bundle-root fallback) still fires
// when file-directory resolution misses — and log links keep resolving
// `/facts/x.md` while gaining the `/`-rooted exact-root pre-lookup.
describe('parseOkfBundle §B2 — ≤0.2 legacy resolution regression', () => {
  const V2_ROOT = `---\nokf_version: 0.2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n`;

  function legacyBundle(sourcePath: string, sourceRelated: string, logLine?: string): OkfFile[] {
    const target =
      '---\ntype: fact\ntitle: X\nid: x_id\nentity_id: demo\ncreated_at: 1700000000000\n---\n\nBody.\n';
    const source = `---\ntype: fact\ntitle: S\nid: s_id\nentity_id: demo\ncreated_at: 1700000000000\n---\n\n${sourceRelated}`;
    const files: OkfFile[] = [
      { path: 'index.md', content: V2_ROOT },
      { path: 'entities/demo/facts/x.md', content: target },
      { path: sourcePath, content: source },
    ];
    if (logLine !== undefined) {
      files.push({
        path: 'entities/demo/log.md',
        content: `## 2026-01-01\n\n- (observation) ${logLine}\n`,
      });
    }
    return files;
  }

  it('the §12.1 bundle-root fallback still fires on a file-directory miss', () => {
    // `facts/x.md` from entities/demo/tasks/t.md misses file-directory
    // resolution; the entity-relative alias pre-match still resolves it.
    const dump = parseOkfBundle(
      'demo',
      legacyBundle(
        'entities/demo/tasks/t.md',
        '## Related\n\n- [rel](facts/x.md)\n',
      ),
    );
    expect(dump.entities.demo.edges).toHaveLength(1);
    expect(dump.entities.demo.edges[0]).toMatchObject({ source_id: 's_id', target_id: 'x_id' });
  });

  it('/-rooted body links keep today\'s results (both resolve nowhere)', () => {
    const full = parseOkfBundle(
      'demo',
      legacyBundle('entities/demo/facts/f.md', '## Related\n\n- [rel](/entities/demo/facts/x.md)\n'),
    );
    expect(full.entities.demo.edges).toEqual([]);
    const bare = parseOkfBundle(
      'demo',
      legacyBundle('entities/demo/facts/f.md', '## Related\n\n- [rel](/facts/x.md)\n'),
    );
    expect(bare.entities.demo.edges).toEqual([]);
  });

  it('a /facts/x.md log link still resolves', () => {
    const dump = parseOkfBundle(
      'demo',
      legacyBundle('entities/demo/facts/f.md', '', '[linked](/facts/x.md)'),
    );
    expect(dump.entities.demo.events[0]!.related_entry_id).toBe('x_id');
  });
});
// §B13: the parse report runs on every bundle version — the drops it lists
// are version-independent parses. The type-less skip itself is §B6's
// v0.3-only gate: a type-less file here imports as today (`okf_type: ''`)
// and is not reported. Also pins the T10 review find: bare `status:` stores
// the string '[]' through parseLifecycleStatus's object branch — the
// behavior the report is designed against.
describe('parseOkfBundle §B13 — v0.2 report behavior', () => {
  function v2FactFiles(entries: Array<{ path: string; fm: string }>): OkfFile[] {
    return [
      { path: 'index.md', content: V2_ROOT },
      ...entries.map(({ path, fm }) => ({
        path,
        content: `---\n${fm}---\n\nBody.\n`,
      })),
    ];
  }

  it('bare status: stores the string [] (object branch)', () => {
    const files = v2FactFiles([
      {
        path: 'entities/demo/facts/f_bare.md',
        fm: 'type: fact\ntitle: F\nid: f_bare\nentity_id: demo\ncreated_at: 1700000000000\nstatus:\n',
      },
    ]);
    const f = parseOkfBundle('demo', files).entities.demo.facts[0]!;
    expect(f.lifecycle_status).toBe('[]');
  });

  it('a list status stores JSON text and reports not_scalar; a type-less file imports as today and is not reported', () => {
    const files = v2FactFiles([
      {
        path: 'entities/demo/facts/f_v2st.md',
        fm: 'type: fact\ntitle: F\nid: f_v2st\nentity_id: demo\ncreated_at: 1700000000000\nstatus: [stable]\n',
      },
      { path: 'entities/demo/facts/typeless.md', fm: 'title: None\nid: tl_v2\nentity_id: demo\n' },
    ]);
    const dump = parseOkfBundle('demo', files);
    const st = dump.entities.demo.facts.find((f) => f.id === 'f_v2st')!;
    expect(st.lifecycle_status).toBe('["stable"]');
    const tl = dump.entities.demo.facts.find((f) => f.id === 'tl_v2')!;
    expect(tl.okf_type).toBe('');
    expect(dump.okf_parse_report?.droppedValues).toEqual([
      { path: 'entities/demo/facts/f_v2st.md', key: 'status', reason: 'not_scalar' },
    ]);
    expect(dump.okf_parse_report?.skippedFiles).toBeUndefined();
  });
});
