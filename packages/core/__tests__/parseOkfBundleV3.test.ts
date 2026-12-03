import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseOkfBundle, detectOkfBundleLayout } from '../src/utils/parseOkfBundle';
import { parseRootIndexMd } from '@equationalapplications/core-okf';
import type { OkfFile } from '@equationalapplications/core-okf';

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

// v0.3 wire is v0.2-shaped for the fields that exist today (§B1 gates are
// wired by their own tasks); detection is what differs here.
const V3_FACT = `---
type: fact
title: V3 fact
status: stable
id: f_v3
entity_id: demo
created_at: 1700000000000
---

Body.
`;
const V3_TASK = `---
type: task
title: V3 task
status: stable
execution_status: in_progress
id: t_v3
entity_id: demo
created_at: 1700000000000
---

`;
const ENTITY_INDEX =
  'Demo v0.3 summary.\n\n## Facts\n\n* [V3 fact](facts/f_v3.md)\n\n## Tasks\n\n* [V3 task](tasks/t_v3.md)\n';

function v3Bundle(rootIndex: string): OkfFile[] {
  return [
    { path: 'index.md', content: rootIndex },
    { path: 'entities/demo/index.md', content: ENTITY_INDEX },
    { path: 'entities/demo/facts/f_v3.md', content: V3_FACT },
    { path: 'entities/demo/tasks/t_v3.md', content: V3_TASK },
  ];
}

const ENTITIES_LINE = '\n## Entities\n\n* [demo](entities/demo/index.md)\n';

describe('parseOkfBundle §B1 v0.3 detection branches', () => {
  it('explicit profile llm-wiki/3 produces a v0.3-eligible dump', () => {
    const files = v3Bundle(`---\nokf_version: 0.3\nprofile: llm-wiki/3\n---\n${ENTITIES_LINE}`);
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBe('Demo v0.3 summary.');
    expect(dump.entities.demo.facts.map((f) => f.id)).toEqual(['f_v3']);
    // The v0.3 branch rides the modern (non-v0.1) rules today.
    const t = dump.entities.demo.tasks[0]!;
    expect(t.status).toBe('in_progress');
    expect(t.lifecycle_status).toBe('stable');
    const layout = detectOkfBundleLayout(parseRootIndexMd(files[0]!.content));
    expect(layout.isProfile3).toBe(true);
    expect(layout.isV3Bundle).toBe(true);
    expect(layout.isVersionOnlyV3).toBe(false);
    expect(layout.isUnknownProfileV3).toBe(false);
    expect(layout.summaryEligible).toBe(true);
  });

  it('version-only 0.3 (no profile key) produces a v0.3-eligible dump', () => {
    const files = v3Bundle(`---\nokf_version: 0.3\n---\n${ENTITIES_LINE}`);
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBe('Demo v0.3 summary.');
    const layout = detectOkfBundleLayout(parseRootIndexMd(files[0]!.content));
    expect(layout.isVersionOnlyV3).toBe(true);
    expect(layout.isProfile3).toBe(false);
    expect(layout.isV3Bundle).toBe(true);
    expect(layout.summaryEligible).toBe(true);
  });

  it('unknown profile with 0.3 is best-effort v0.3 (summary + eligible)', () => {
    const files = v3Bundle(`---\nokf_version: 0.3\nprofile: acme/custom\n---\n${ENTITIES_LINE}`);
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.summary).toBe('Demo v0.3 summary.');
    const layout = detectOkfBundleLayout(parseRootIndexMd(files[0]!.content));
    expect(layout.isUnknownProfileV3).toBe(true);
    expect(layout.isProfile3).toBe(false);
    expect(layout.isVersionOnlyV3).toBe(false);
    expect(layout.isV3Bundle).toBe(true);
    expect(layout.summaryEligible).toBe(true);
  });

  it('a declared 0.4 reads as v0.3 best-effort (version-only and unknown profile)', () => {
    const versionOnly = detectOkfBundleLayout(parseRootIndexMd(`---\nokf_version: 0.4\n---\n`));
    expect(versionOnly.isVersionOnlyV3).toBe(true);
    expect(versionOnly.isV3Bundle).toBe(true);
    const unknownProfile = detectOkfBundleLayout(
      parseRootIndexMd(`---\nokf_version: 0.4\nprofile: acme/custom\n---\n`),
    );
    expect(unknownProfile.isUnknownProfileV3).toBe(true);
    expect(unknownProfile.isV3Bundle).toBe(true);
    const dump = parseOkfBundle('demo', v3Bundle(`---\nokf_version: 0.4\n---\n${ENTITIES_LINE}`));
    expect(dump.entities.demo.summary).toBe('Demo v0.3 summary.');
  });

  it('versions compare as <major>.<minor> integers, not strings', () => {
    // Quoted: the quoted spelling is what keeps `0.10` as text on the wire
    // (a plain 0.10 normalizes to '0.1', i.e. the v0.1 branch).
    const v10 = detectOkfBundleLayout(parseRootIndexMd(`---\nokf_version: "0.10"\n---\n`));
    expect(v10.isVersionOnlyV3).toBe(true); // minor 10 >= 3; a string compare ('0.10' < '0.3') would miss
    expect(v10.isV3Bundle).toBe(true);
    const v2 = detectOkfBundleLayout(parseRootIndexMd(`---\nokf_version: 0.2\n---\n`));
    expect(v2.isVersionOnlyV2).toBe(true);
    expect(v2.isV3Bundle).toBe(false);
  });

  it('a non-conforming okf_version counts as no version', () => {
    for (const version of ['0.3.1', 'garbage', 'v0.3']) {
      const layout = detectOkfBundleLayout(parseRootIndexMd(`---\nokf_version: ${version}\n---\n`));
      expect(layout.isV3Bundle, version).toBe(false);
      expect(layout.isVersionOnlyV3, version).toBe(false);
      expect(layout.isUnknownProfileV3, version).toBe(false);
      expect(layout.isProfile3, version).toBe(false);
      expect(layout.summaryEligible, version).toBe(false);
    }
    const dump = parseOkfBundle('demo', v3Bundle(`---\nokf_version: 0.3.1\n---\n${ENTITIES_LINE}`));
    expect(dump.entities.demo.summary).toBeUndefined();
  });

  it('known profiles keep their exact current paths (precedence over okf_version)', () => {
    // A known profile declaring a newer version stays on its own path.
    expect(
      detectOkfBundleLayout({ okf_version: '0.3', profile: 'llm-wiki/2' }),
    ).toMatchObject({ isProfile2: true, isV3Bundle: false, summaryEligible: true });
    expect(
      detectOkfBundleLayout({ okf_version: '0.3', profile: 'llm-wiki/1' }),
    ).toMatchObject({ isProfile1: true, isV3Bundle: false, summaryEligible: true });
    // An explicit llm-wiki/3 wins over a conflicting older okf_version.
    expect(
      detectOkfBundleLayout({ okf_version: '0.2', profile: 'llm-wiki/3' }),
    ).toMatchObject({ isProfile3: true, isV3Bundle: true, isUnknownProfileV3: false });
  });

  it('no root index (empty metadata) is non-eligible', () => {
    const layout = detectOkfBundleLayout({});
    expect(layout.isV3Bundle).toBe(false);
    expect(layout.isProfile3).toBe(false);
    expect(layout.summaryEligible).toBe(false);
  });
});

// §B4 task route, v0.2/v0.3 (refinement 34): when today's fallback reads the
// wire `status` as the execution state (`execution_status` absent or not an
// execution value + an execution-valued `status`), the lifecycle is `stable`;
// any other out-of-vocabulary value is stored raw.
describe('parseOkfBundle §B4 — task route on v0.2/v0.3 bundles', () => {
  function v2TaskWithStatus(
    rootIndex: string,
    status: unknown,
    extraFm: Record<string, unknown> = {},
  ): { lifecycle_status: unknown; status: unknown } {
    const files: OkfFile[] = [
      { path: 'index.md', content: rootIndex },
      {
        path: 'entities/demo/tasks/t.md',
        content: `---\ntype: task\ntitle: T\nid: task_t\npriority: 1\ncreated_at: 1700000000000\n${fmLines(status, extraFm)}---\n`,
      },
    ];
    const t = parseOkfBundle('demo', files).entities.demo.tasks[0]!;
    return { lifecycle_status: t.lifecycle_status, status: t.status };
  }

  function fmLines(status: unknown, extraFm: Record<string, unknown>): string {
    const lines = [`status: ${JSON.stringify(status)}`];
    for (const [k, v] of Object.entries(extraFm)) lines.push(`${k}: ${JSON.stringify(v)}`);
    return lines.map((l) => `${l}\n`).join('');
  }

  it('v0.2 task with status: pending and no execution_status ⇒ lifecycle stable, execution pending', () => {
    // Today's fallback: the execution-valued wire `status` becomes the
    // execution state and the lifecycle is `stable`.
    expect(v2TaskWithStatus('---\nokf_version: 0.2\n---\n', 'pending')).toEqual({
      lifecycle_status: 'stable',
      status: 'pending',
    });
  });

  it('v0.2 task with out-of-vocabulary status: wip and no execution_status stores it raw', () => {
    expect(v2TaskWithStatus('---\nokf_version: 0.2\n---\n', 'wip')).toEqual({
      lifecycle_status: 'wip',
      status: 'pending', // `wip` is not an execution value
    });
  });

  it('v0.2 task with execution_status present stores an execution-valued wire status raw', () => {
    // The fallback only consumes the wire `status` when `execution_status`
    // does not already provide one; otherwise `done` is just an
    // out-of-vocabulary lifecycle value.
    expect(
      v2TaskWithStatus('---\nokf_version: 0.2\n---\n', 'done', { execution_status: 'pending' }),
    ).toEqual({ lifecycle_status: 'done', status: 'pending' });
  });

  it('an unreadable execution_status + execution-valued wire status ⇒ today\'s fallback (stable + done)', () => {
    expect(
      v2TaskWithStatus('---\nokf_version: 0.2\n---\n', 'done', { execution_status: 'wip' }),
    ).toEqual({ lifecycle_status: 'stable', status: 'done' });
  });

  it('v0.2 task with empty-string status is absent ⇒ stable, execution pending', () => {
    expect(v2TaskWithStatus('---\nokf_version: 0.2\n---\n', '')).toEqual({
      lifecycle_status: 'stable',
      status: 'pending',
    });
  });

  it('v0.3 task with out-of-vocabulary status stores it raw beside a valid execution_status', () => {
    expect(
      v2TaskWithStatus('---\nokf_version: 0.3\n---\n', 'wip', { execution_status: 'in_progress' }),
    ).toEqual({ lifecycle_status: 'wip', status: 'in_progress' });
  });
});

// §B3 import (owner fix 5): the stale_after PAIR. A string the §5 parser
// accepts — date-only at UTC midnight, or an offset-bearing RFC 3339
// date-time — becomes the epoch column with `stale_after_raw` NULL; a
// present-but-unparseable value is stored verbatim in `stale_after_raw`
// (epoch NULL); absent ⇒ both NULL. The parse is version-independent: the
// same rules run on every bundle.
describe('parseOkfBundle §B3 — stale_after epoch/raw pair', () => {
  function conceptWithStaleAfter(kind: 'fact' | 'task', staleFm: string): OkfFile[] {
    const isFact = kind === 'fact';
    const content = isFact
      ? `---\ntype: fact\ntitle: F\nid: f_sa\nentity_id: demo\ncreated_at: 1700000000000\n${staleFm}---\n\nBody.\n`
      : `---\ntype: task\ntitle: T\nid: t_sa\npriority: 1\ncreated_at: 1700000000000\n${staleFm}---\n\n`;
    const dir = isFact ? 'facts' : 'tasks';
    return [
      { path: 'index.md', content: `---\nokf_version: 0.3\n---\n${ENTITIES_LINE}` },
      { path: `entities/demo/${dir}/x.md`, content },
    ];
  }
  function parseStale(kind: 'fact' | 'task', staleFm: string): { stale_after: unknown; stale_after_raw: unknown } {
    const dump = parseOkfBundle('demo', conceptWithStaleAfter(kind, staleFm));
    const row = kind === 'fact' ? dump.entities.demo.facts[0]! : dump.entities.demo.tasks[0]!;
    return { stale_after: row.stale_after, stale_after_raw: row.stale_after_raw };
  }

  it('an RFC 3339 date-time with a Z offset imports to that instant (raw NULL)', () => {
    expect(parseStale('fact', 'stale_after: 2026-09-23T18:00:00Z\n')).toEqual({
      stale_after: Date.parse('2026-09-23T18:00:00Z'),
      stale_after_raw: null,
    });
  });

  it('a non-UTC offset imports to its instant (raw NULL)', () => {
    expect(parseStale('fact', 'stale_after: "2026-09-23T18:00:00+05:30"\n')).toEqual({
      stale_after: Date.parse('2026-09-23T18:00:00+05:30'),
      stale_after_raw: null,
    });
  });

  it('date-only keeps its current meaning: UTC midnight, raw NULL', () => {
    expect(parseStale('fact', 'stale_after: 2026-06-01\n')).toEqual({
      stale_after: Date.UTC(2026, 5, 1),
      stale_after_raw: null,
    });
  });

  it('an offset-less datetime is unparseable: raw verbatim, epoch NULL', () => {
    expect(parseStale('fact', 'stale_after: "2026-09-23T18:00:00"\n')).toEqual({
      stale_after: null,
      stale_after_raw: '2026-09-23T18:00:00',
    });
  });

  it('garbage stores raw verbatim (epoch NULL)', () => {
    expect(parseStale('fact', 'stale_after: garbage\n')).toEqual({
      stale_after: null,
      stale_after_raw: 'garbage',
    });
  });

  it('absent key ⇒ both NULL', () => {
    expect(parseStale('fact', '')).toEqual({ stale_after: null, stale_after_raw: null });
  });

  it('null, empty string and empty list are absent (both NULL)', () => {
    for (const fm of ['stale_after: null\n', 'stale_after: ""\n', 'stale_after: []\n']) {
      expect(parseStale('fact', fm), fm).toEqual({ stale_after: null, stale_after_raw: null });
    }
  });

  it('a non-string scalar is stored as its string form; list/mapping as compact JSON', () => {
    expect(parseStale('fact', 'stale_after: 42\n').stale_after_raw).toBe('42');
    expect(parseStale('fact', 'stale_after: true\n').stale_after_raw).toBe('true');
    expect(parseStale('fact', 'stale_after: [1,2]\n').stale_after_raw).toBe('[1,2]');
    expect(parseStale('fact', 'stale_after: {a: 1}\n').stale_after_raw).toBe('{"a":1}');
  });

  it('tasks parse the pair symmetrically with facts', () => {
    expect(parseStale('task', 'stale_after: garbage\n')).toEqual({
      stale_after: null,
      stale_after_raw: 'garbage',
    });
    expect(parseStale('task', 'stale_after: 2026-09-23T18:00:00Z\n')).toEqual({
      stale_after: Date.parse('2026-09-23T18:00:00Z'),
      stale_after_raw: null,
    });
  });
});

// §B5: the single-item forms and the Citations gate. A scalar string `tags`
// imports as a one-element list ('' is absent); both routes take the §A4
// flexible `sources` parse — a bare mapping is one source, an entry that is
// not a mapping with a string `resource` is ignored and never cast into
// `okf_sources` (its count reaches the parse report when T18 wires §B13).
// The body `# Citations` fallback is gated to bundles declaring
// 0.2-or-earlier or no version (refinement 50): a v0.3 bundle never
// synthesizes provenance from the body.
describe('parseOkfBundle §B5 — scalar tags, single-item sources, Citations gate', () => {
  function b5Concept(kind: 'fact' | 'task', id: string, fm: string, body = 'Body.\n'): OkfFile[] {
    const content = `---\ntype: ${kind}\ntitle: X\nid: ${id}\nentity_id: demo\ncreated_at: 1700000000000\n${fm}---\n\n${body}`;
    return [
      { path: 'index.md', content: `---\nokf_version: 0.3\n---\n${ENTITIES_LINE}` },
      { path: `entities/demo/${kind === 'fact' ? 'facts' : 'tasks'}/${id}.md`, content },
    ];
  }
  function b5Tags(fm: string): unknown {
    return parseOkfBundle('demo', b5Concept('fact', 'f_b5', fm)).entities.demo.facts[0]!.tags;
  }

  it('a scalar string tags imports as a one-element list; empty string is absent', () => {
    expect(b5Tags('tags: research\n')).toEqual(['research']);
    expect(b5Tags('tags: ""\n')).toEqual([]);
    // The list form keeps today's shape: string entries kept, the rest dropped.
    expect(b5Tags('tags: [a, 2, c]\n')).toEqual(['a', 'c']);
  });

  it('bare-mapping sources imports as one source on the fact route', () => {
    const dump = parseOkfBundle(
      'demo',
      b5Concept('fact', 'f_b5src', 'sources: { resource: "https://example.com/one" }\n'),
    );
    expect(dump.entities.demo.facts[0]!.okf_sources).toEqual([{ resource: 'https://example.com/one' }]);
  });

  it('bare-mapping sources imports as one source on the task route', () => {
    const dump = parseOkfBundle(
      'demo',
      b5Concept('task', 't_b5src', 'sources: { resource: "https://example.com/one" }\n'),
    );
    expect(dump.entities.demo.tasks[0]!.okf_sources).toEqual([{ resource: 'https://example.com/one' }]);
  });

  it('an entry without a string resource is ignored; only valid entries are kept', () => {
    // The dropped-entry count (`sources_entry_invalid:<n>`) becomes visible
    // via the parse report when T18 lands §B13 — the kept rows are the
    // assertion here.
    const fm =
      'sources: [ { resource: "https://example.com/a" }, "junk", { title: "no resource" }, { resource: "" } ]\n';
    const facts = parseOkfBundle('demo', b5Concept('fact', 'f_b5mixed', fm)).entities.demo.facts;
    expect(facts[0]!.okf_sources).toEqual([{ resource: 'https://example.com/a' }]);
    const tasks = parseOkfBundle('demo', b5Concept('task', 't_b5mixed', fm)).entities.demo.tasks;
    expect(tasks[0]!.okf_sources).toEqual([{ resource: 'https://example.com/a' }]);
  });

  it('the # Citations fallback does not fire on a v0.3 bundle', () => {
    const body = 'Body.\n\n# Citations\n\n- https://legacy.example.com/x\n';
    expect(
      parseOkfBundle('demo', b5Concept('fact', 'f_b5cit', '', body)).entities.demo.facts[0]!.okf_sources,
    ).toEqual([]);
    // The carried §B1 ruling: an explicit llm-wiki/3 rides the v0.3 path even
    // when it declares okf_version: 0.2 — the gate holds there too.
    const files = b5Concept('fact', 'f_b5cit2', '', body);
    files[0]!.content = `---\nokf_version: 0.2\nprofile: llm-wiki/3\n---\n${ENTITIES_LINE}`;
    expect(parseOkfBundle('demo', files).entities.demo.facts[0]!.okf_sources).toEqual([]);
  });
});
