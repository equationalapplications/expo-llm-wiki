import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  parseOkfBundle,
  detectOkfBundleLayout,
  FACT_MAPPED_KEYS,
  TASK_MAPPED_KEYS,
} from '../src/utils/parseOkfBundle';
import { WikiMemory } from '../src/WikiMemory';
import { openTestDatabase } from './helpers/sqliteAdapter';
import { parseRootIndexMd } from '@equationalapplications/core-okf';
import type { OkfFile } from '@equationalapplications/core-okf';
import type { WikiFact, WikiTask, WikiOptions } from '../src/types';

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

  it('§B1 (T4-R1 m2): okf_version: 1.0 reads as v0.3-or-above, not "no version"', () => {
    // The float read turns 1.0 into "1", which the <major>.<minor> integer
    // comparison rejects — the verbatim raw text wins.
    const above = detectOkfBundleLayout(parseRootIndexMd(`---\nokf_version: 1.0\n---\n`));
    expect(above.isV3Bundle).toBe(true);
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

  it('v0.2 task with array-valued status: ["done"] stores the compact JSON lifecycle, pending execution (review 2026-12-04)', () => {
    // String(['done']) === 'done' passed the old guard and assigned the whole
    // array to `task.status`; the string-and-membership guard routes the
    // array through the out-of-vocabulary path instead.
    expect(v2TaskWithStatus('---\nokf_version: 0.2\n---\n', ['done'])).toEqual({
      lifecycle_status: '["done"]',
      status: 'pending',
    });
  });

  it('v0.2 task with an array-valued execution_status ignores it; the scalar wire status still wins', () => {
    expect(v2TaskWithStatus('---\nokf_version: 0.2\n---\n', 'done', { execution_status: ['pending'] })).toEqual({
      lifecycle_status: 'stable',
      status: 'done',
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

// §B2 (refinements 14f/25): on a v0.3 bundle the strict rule is the ONLY
// resolution — a `/`-prefixed target strips the slash and is looked up as an
// exact bundle-root path, a bare target resolves from the concept file's
// directory — and every legacy pre-match (the direct full-path/`./`/
// entity-relative-alias lookup and the §12.1 bundle-root fallback) is gated
// off, so `/facts/x.md` never names `entities/demo/facts/x.md`.
describe('parseOkfBundle §B2 — v0.3 strict path resolution', () => {
  function strictBundle(relatedMd: string, logLine?: string): OkfFile[] {
    const target =
      '---\ntype: fact\ntitle: X\nid: x_id\nentity_id: demo\ncreated_at: 1700000000000\n---\n\nBody.\n';
    const source = `---\ntype: fact\ntitle: F\nid: f_id\nentity_id: demo\ncreated_at: 1700000000000\n---\n\n${relatedMd}`;
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.3\n---\n${ENTITIES_LINE}` },
      { path: 'entities/demo/facts/x.md', content: target },
      { path: 'entities/demo/facts/f.md', content: source },
    ];
    if (logLine !== undefined) {
      files.push({
        path: 'entities/demo/log.md',
        content: `## 2026-01-01\n\n- (observation) ${logLine}\n`,
      });
    }
    return files;
  }

  it('/-rooted full path resolves from a sibling file', () => {
    const dump = parseOkfBundle(
      'demo',
      strictBundle('## Related\n\n- [rel](/entities/demo/facts/x.md)\n'),
    );
    expect(dump.entities.demo.edges).toHaveLength(1);
    expect(dump.entities.demo.edges[0]).toMatchObject({
      source_id: 'f_id',
      target_id: 'x_id',
      edge_type: 'rel',
    });
  });

  it('entity-relative bare link produces no edge (alias pre-match gated off)', () => {
    const dump = parseOkfBundle('demo', strictBundle('## Related\n\n- [rel](facts/x.md)\n'));
    expect(dump.entities.demo.edges).toEqual([]);
  });

  it('bare full-path link produces no edge', () => {
    const dump = parseOkfBundle(
      'demo',
      strictBundle('## Related\n\n- [rel](entities/demo/facts/x.md)\n'),
    );
    expect(dump.entities.demo.edges).toEqual([]);
  });

  it('/facts/x.md resolves nowhere in a body link', () => {
    const dump = parseOkfBundle('demo', strictBundle('## Related\n\n- [rel](/facts/x.md)\n'));
    expect(dump.entities.demo.edges).toEqual([]);
  });

  it('file-relative bare links still resolve on v0.3', () => {
    const dump = parseOkfBundle('demo', strictBundle('## Related\n\n- [rel](./x.md)\n'));
    expect(dump.entities.demo.edges).toHaveLength(1);
    expect(dump.entities.demo.edges[0]).toMatchObject({ source_id: 'f_id', target_id: 'x_id' });
  });

  it('/facts/x.md in a log link sets no related_entry_id', () => {
    const dump = parseOkfBundle('demo', strictBundle('', '[linked](/facts/x.md)'));
    expect(dump.entities.demo.events).toHaveLength(1);
    expect(dump.entities.demo.events[0]!.related_entry_id).toBeNull();
  });

  it('/entities/demo/facts/x.md in a log link sets related_entry_id', () => {
    const dump = parseOkfBundle('demo', strictBundle('', '[linked](/entities/demo/facts/x.md)'));
    expect(dump.entities.demo.events[0]!.related_entry_id).toBe('x_id');
  });

  it('bare log links resolve from the log file\'s directory', () => {
    const dump = parseOkfBundle('demo', strictBundle('', '[linked](facts/x.md)'));
    expect(dump.entities.demo.events[0]!.related_entry_id).toBe('x_id');
  });

  it('strictness hangs off isV3Bundle: explicit llm-wiki/3 declaring 0.2 is strict', () => {
    // The carried T9 ruling: an `llm-wiki/3` bundle declaring okf_version 0.2
    // rides the v0.3 path — §B2 strictness included.
    const files = strictBundle('## Related\n\n- [rel](facts/x.md)\n');
    files[0]!.content = `---\nokf_version: 0.2\nprofile: llm-wiki/3\n---\n${ENTITIES_LINE}`;
    expect(parseOkfBundle('demo', files).entities.demo.edges).toEqual([]);
  });
});

// §B11 import (refinements 18 and 24): `generated.at` parses through §5's
// `parseOkfTimestamp`, not `parseFrontmatterTimestamp`'s `Date.parse` — an
// offset-less date-time (§13.2-invalid) is NOT used, so the fallback applies
// and the result is identical on every host. The legacy keys (`timestamp`,
// `updated_at`, `created_at`, …) keep `parseFrontmatterTimestamp`. The
// `updated_at` precedence stays `generated.at → timestamp → legacy
// updated_at → now`; with `by` and no usable `at` the actor is kept while
// `updated_at` runs that fallback chain (timestamp, then legacy updated_at,
// then import time). A `generated` with no `by` stores no actor.
describe('parseOkfBundle §B11 — generated.at parse + fallback chain', () => {
  const TIMESTAMP = 1_600_000_000_000; // 2020-09-13 — distinct from every other reading below
  const AT_2025 = '2025-03-15T10:00:00Z';
  const AT_2025_MS = Date.parse(AT_2025);

  function b11Concept(kind: 'fact' | 'task', generatedFm: string, extraFm = ''): OkfFile[] {
    const isFact = kind === 'fact';
    const id = isFact ? 'f_b11' : 't_b11';
    const head = isFact
      ? `---\ntype: fact\ntitle: F\nid: ${id}\nentity_id: demo\ncreated_at: 1700000000000\n`
      : `---\ntype: task\ntitle: T\nid: ${id}\npriority: 1\ncreated_at: 1700000000000\n`;
    const content = `${head}${generatedFm}${extraFm}---\n\n${isFact ? 'Body.\n' : ''}`;
    return [
      { path: 'index.md', content: `---\nokf_version: 0.3\n---\n${ENTITIES_LINE}` },
      { path: `entities/demo/${isFact ? 'facts' : 'tasks'}/${id}.md`, content },
    ];
  }
  function b11Updated(
    kind: 'fact' | 'task',
    generatedFm: string,
    extraFm = '',
  ): { updated_at: unknown; generated_by: unknown } {
    const dump = parseOkfBundle('demo', b11Concept(kind, generatedFm, extraFm));
    const row = kind === 'fact' ? dump.entities.demo.facts[0]! : dump.entities.demo.tasks[0]!;
    return { updated_at: row.updated_at, generated_by: row.generated_by };
  }

  // Node honors a runtime TZ change on POSIX; the proof assertion inside the
  // test keeps it honest if a runner ever stops doing so.
  const ORIGINAL_TZ = process.env.TZ;
  function withTz<T>(tz: string, fn: () => T): T {
    process.env.TZ = tz;
    try {
      return fn();
    } finally {
      if (ORIGINAL_TZ === undefined) delete process.env.TZ;
      else process.env.TZ = ORIGINAL_TZ;
    }
  }

  it('an offset-less generated.at is not used; identical result under two TZ settings', () => {
    const offsetless = '2025-06-01T12:00:00';
    const run = () =>
      b11Updated('fact', `generated: { by: "engine/x", at: "${offsetless}" }\n`, `timestamp: ${TIMESTAMP}\n`);
    // Proof that Date.parse — the old parse's surface — really differs under
    // the two settings; otherwise this test could pass vacuously.
    const nyParse = withTz('America/New_York', () => Date.parse(offsetless));
    const tkParse = withTz('Asia/Tokyo', () => Date.parse(offsetless));
    expect(nyParse).not.toBe(tkParse);
    const ny = withTz('America/New_York', run);
    const tk = withTz('Asia/Tokyo', run);
    expect(ny).toEqual(tk);
    expect(ny.updated_at).toBe(TIMESTAMP);
    expect(ny.generated_by).toBe('engine/x');
    expect(ny.updated_at).not.toBe(nyParse);
    expect(ny.updated_at).not.toBe(tkParse);
  });

  it('{ by, at: 2025 } imports with updated_at in 2025 (historical import)', () => {
    expect(b11Updated('fact', `generated: { by: "engine/x", at: "${AT_2025}" }\n`)).toEqual({
      updated_at: AT_2025_MS,
      generated_by: 'engine/x',
    });
    expect(new Date(AT_2025_MS).getUTCFullYear()).toBe(2025);
  });

  it('{ by } alone with no usable at takes timestamp', () => {
    expect(b11Updated('fact', 'generated: { by: "engine/x" }\n', `timestamp: ${TIMESTAMP}\n`)).toEqual({
      updated_at: TIMESTAMP,
      generated_by: 'engine/x',
    });
  });

  it('{ by } alone with no usable at and no timestamp takes the legacy updated_at', () => {
    const legacy = 1_550_000_000_000;
    expect(b11Updated('fact', 'generated: { by: "engine/x" }\n', `updated_at: ${legacy}\n`)).toEqual({
      updated_at: legacy,
      generated_by: 'engine/x',
    });
  });

  it('{ by } with neither at nor timestamp takes import time and keeps the actor', () => {
    expect(b11Updated('fact', 'generated: { by: "engine/x" }\n')).toEqual({
      updated_at: 1_700_000_000_000, // the mocked import time
      generated_by: 'engine/x',
    });
  });

  it('{ at } alone uses the at value and stores no actor', () => {
    expect(b11Updated('fact', `generated: { at: "${AT_2025}" }\n`)).toEqual({
      updated_at: AT_2025_MS,
      generated_by: null,
    });
  });

  it('tasks parse generated.at symmetrically with facts', () => {
    // An offset-bearing at imports to its instant on the task route too.
    expect(b11Updated('task', `generated: { by: "engine/x", at: "${AT_2025}" }\n`)).toEqual({
      updated_at: AT_2025_MS,
      generated_by: 'engine/x',
    });
    // An offset-less at is not used: the fallback chain applies.
    expect(
      b11Updated('task', 'generated: { by: "engine/x", at: "2025-06-01T12:00:00" }\n', `timestamp: ${TIMESTAMP}\n`)
        .updated_at,
    ).toBe(TIMESTAMP);
  });
});

// §B8 (refinements 14b/22/37/43): okf_extra holds every parsed top-level key
// the route does not map to a column or family — spec-known keys with no
// column (`description`, the §10.2 Attested Computation keys) included —
// plus the two reserved slots: `x-llm-wiki-raw` (verbatim lines of unparsed
// unmapped keys) and `generated` (unknown nested keys of a parsed `generated`
// mapping, `by`/`at` excluded). The mapped set is export-emitted ∪
// import-read per route, `id`/`entity_id` included, so re-importing our own
// export under a new entity leaks no old id. Unparsed MAPPED keys are dropped
// with three exceptions where absent would assert something the wire did not:
// `stale_after` ⇒ `stale_after_raw = 'unreadable'` (never fresh, §5.5),
// `status` ⇒ `lifecycle_status = 'unreadable'`, `sources` counts as present
// for the `# Citations` rule.
describe('parseOkfBundle §B8 — okf_extra extraction and reserved slots', () => {
  function conceptWith(kind: 'fact' | 'task', id: string, fm: string, body = 'Body.\n'): OkfFile[] {
    const head =
      kind === 'fact'
        ? `---\ntype: fact\ntitle: F\nid: ${id}\nentity_id: demo\ncreated_at: 1700000000000\n`
        : `---\ntype: task\ntitle: T\nid: ${id}\npriority: 1\ncreated_at: 1700000000000\n`;
    const content = `${head}${fm}---\n\n${body}`;
    return [
      { path: 'index.md', content: `---\nokf_version: 0.3\n---\n${ENTITIES_LINE}` },
      { path: `entities/demo/${kind === 'fact' ? 'facts' : 'tasks'}/${id}.md`, content },
    ];
  }
  function factWith(id: string, fm: string, body = 'Body.\n'): WikiFact {
    return parseOkfBundle('demo', conceptWith('fact', id, fm, body)).entities.demo.facts[0]!;
  }
  function taskWith(id: string, fm: string): WikiTask {
    return parseOkfBundle('demo', conceptWith('task', id, fm)).entities.demo.tasks[0]!;
  }

  it('the route constants are the spec §B8 lists, verbatim', () => {
    expect(FACT_MAPPED_KEYS).toEqual([
      'type', 'title', 'tags', 'timestamp', 'resource', 'id', 'entity_id',
      'confidence', 'source_type', 'source_hash', 'created_at', 'updated_at',
      'access_count', 'last_accessed_at', 'deleted_at', 'status', 'stale_after',
      'generated', 'verified', 'sources', 'usage_window', 'valid_from',
      'valid_to', 'superseded_by', 'superseded_at', 'prior_valid_to',
      'source_pointer', 'derived_events', 'x-llm-wiki-lifecycle',
    ]);
    expect(TASK_MAPPED_KEYS).toEqual([
      'type', 'title', 'timestamp', 'id', 'entity_id', 'status',
      'execution_status', 'priority', 'created_at', 'updated_at', 'resolved_at',
      'deleted_at', 'stale_after', 'generated', 'verified', 'sources',
      'usage_window',
    ]);
  });

  it('passthrough breadth (flow form): description, the §10.2 keys and an x- key all keep through parse', () => {
    const f = factWith(
      'f_pass_flow',
      [
        'description: A keeper',
        'runtime: wasm',
        'parameters: [ { name: month, type: string } ]',
        'computation: ./q.sql',
        'executor: { name: bq-runner, version: 2 }',
        'attester: { resource: "human:controller" }',
        'x-custom: hello',
        '',
      ].join('\n'),
    );
    expect(f.okf_extra).toEqual({
      description: 'A keeper',
      runtime: 'wasm',
      parameters: [{ name: 'month', type: 'string' }],
      computation: './q.sql',
      executor: { name: 'bq-runner', version: 2 },
      attester: { resource: 'human:controller' },
      'x-custom': 'hello',
    });
  });

  it('passthrough breadth (block form): block mappings and a block list keep as extras', () => {
    const f = factWith(
      'f_pass_block',
      [
        'description:',
        '  purpose: revenue',
        '  level: monthly',
        'executor:',
        '  name: bq-runner',
        '  version: 2',
        'parameters:',
        '  - { name: month, type: string }',
        'x-note: keep',
        '',
      ].join('\n'),
    );
    expect(f.okf_extra).toEqual({
      description: { purpose: 'revenue', level: 'monthly' },
      executor: { name: 'bq-runner', version: 2 },
      parameters: [{ name: 'month', type: 'string' }],
      'x-note': 'keep',
    });
  });

  it('a fact-only key on the task route is unmapped there and is kept as an extra', () => {
    const t = taskWith('t_pass', 'tags: [t1]\nconfidence: certain\ndescription: keep\n');
    expect(t.okf_extra).toEqual({ tags: ['t1'], confidence: 'certain', description: 'keep' });
  });

  it('no mapped key lands in okf_extra on either route (id and entity_id included)', () => {
    const f = factWith('f_noleak', 'status: stable\nid: f_noleak\nentity_id: demo\ntags: [a]\n');
    expect('okf_extra' in f).toBe(false);
    const t = taskWith(
      't_noleak',
      'status: stable\nexecution_status: pending\nid: t_noleak\nentity_id: demo\nresolved_at: 1700000000000\n',
    );
    expect('okf_extra' in t).toBe(false);
  });

  it('importing under a different entityId leaves no trace of the old id or entity_id', () => {
    const files = conceptWith(
      'fact',
      'f_orig',
      'id: f_orig\nentity_id: some_other_entity\n---\n\nBody.\n',
    );
    const f = parseOkfBundle('brand_new_entity', files).entities.brand_new_entity.facts[0]!;
    expect(f.id).toBe('f_orig');
    expect('okf_extra' in f).toBe(false);
  });

  it('a wire key literally named x-llm-wiki-raw is dropped, parsed or unparsed', () => {
    // Parsed form (a flow mapping on the wire). The companion key is a plain
    // non-§A3f scalar, so it stays a parsed-value extra.
    const parsed = factWith('f_rawwire', 'x-llm-wiki-raw: { a: 1 }\nx-keep: keeper\n');
    expect(parsed.okf_extra).toEqual({ 'x-keep': 'keeper' });
    // Unparsed form (a block scalar) — never rides the reserved slot either.
    const unparsed = factWith('f_rawwire2', 'x-llm-wiki-raw: |\n  blocked\nx-keep: keeper\n');
    expect(unparsed.okf_extra).toEqual({ 'x-keep': 'keeper' });
  });

  it('raw lines of an unparsed unmapped key land in the x-llm-wiki-raw slot', () => {
    const f = factWith('f_rawslot', 'x-note: |\n  first line\n  second line\n');
    expect(f.okf_extra?.['x-llm-wiki-raw']).toEqual({
      'x-note': 'x-note: |\n  first line\n  second line',
    });
    expect(f.okf_extra?.['x-note']).toBeUndefined();
  });

  it('an inexact plain scalar rides the raw slot verbatim, never rounded (§A3f, refinement 48)', () => {
    // §A3f: the key keeps its parsed value AND its line. For an UNMAPPED key
    // the raw line carries the value — the parsed 1.1 is rounded — so the
    // parsed value is suppressed and the line rides the slot, keeping
    // `x-v: 1.10` byte-equal across export (spec §A3f via §B8; refinement 48).
    const f = factWith('f_inexact', 'x-v: 1.10\n');
    expect(f.okf_extra?.['x-v']).toBeUndefined();
    expect(f.okf_extra?.['x-llm-wiki-raw']).toEqual({ 'x-v': 'x-v: 1.10' });
  });

  it('a mapped inexact scalar keeps its parsed value and stores no raw line (§A3f)', () => {
    // The spec sentence's mapped half: a mapped key keeps its parsed value;
    // the raw slot is unmapped-only, so the line never rides it.
    const f = factWith('f_inexact_mapped', 'access_count: 1.10\n');
    expect(f.access_count).toBe(1.1);
    expect(f.okf_extra).toBeUndefined();
  });

  it('unknown nested keys of generated land in the reserved slot; by/at are excluded', () => {
    const f = factWith(
      'f_gen',
      'generated: { by: "engine/x", at: "2025-03-15T10:00:00Z", model: "gpt", run_id: 7 }\n',
    );
    expect(f.okf_extra).toEqual({ generated: { model: 'gpt', run_id: 7 } });
    expect(f.generated_by).toBe('engine/x');
  });

  it('a generated mapping with only by/at stores no slot; a wrong-typed generated is dropped', () => {
    expect('okf_extra' in factWith('f_gen2', 'generated: { by: "engine/x" }\n')).toBe(false);
    const wrong = factWith('f_gen3', 'generated: "x"\n');
    expect('okf_extra' in wrong).toBe(false);
    expect(wrong.generated_by).toBeNull();
  });

  it('a block-scalar stale_after stores stale_after_raw = unreadable (fact and task)', () => {
    const raw = 'stale_after: |\n  2026-09-23\n';
    const f = factWith('f_sa_unreadable', raw);
    expect(f.stale_after).toBeNull();
    expect(f.stale_after_raw).toBe('unreadable');
    // The raw lines of a mapped key never ride the reserved slot.
    expect(f.okf_extra).toBeUndefined();
    const t = taskWith('t_sa_unreadable', raw);
    expect(t.stale_after_raw).toBe('unreadable');
  });

  it('a block-scalar status stores lifecycle_status = unreadable', () => {
    const f = factWith('f_status_unreadable', 'status: |\n  draft\n');
    expect(f.lifecycle_status).toBe('unreadable');
    const t = taskWith('t_status_unreadable', 'status: |\n  draft\n');
    expect(t.lifecycle_status).toBe('unreadable');
    expect(t.status).toBe('pending'); // the execution state cannot come from an unreadable value
  });

  it('under the v0.1 rule a task status is never a lifecycle value, unreadable included (refinement 34)', () => {
    const files = conceptWith('task', 't_v1_status', 'status: |\n  done\n');
    files[0]!.content = '---\nprofile: llm-wiki/1\n---\n' + ENTITIES_LINE;
    const t = parseOkfBundle('demo', files).entities.demo.tasks[0]!;
    expect(t.lifecycle_status).toBe('stable');
    expect(t.status).toBe('pending');
  });

  it('a parser-unreadable sources counts as present for the # Citations rule', () => {
    const body = 'Body.\n\n# Citations\n\n- https://legacy.example.com/x\n';
    // The fallback fires when the key is truly absent (the gate is §B5's:
    // bundles declaring 0.2-or-earlier or no version).
    const absentFiles = conceptWith('fact', 'f_cit_absent', '', body);
    absentFiles[0]!.content = '---\nokf_version: 0.2\n---\n' + ENTITIES_LINE;
    const absent = parseOkfBundle('demo', absentFiles).entities.demo.facts[0]!;
    expect(absent.okf_sources).toEqual([{ resource: 'https://legacy.example.com/x' }]);
    // A sources the parser could not read is present: no synthesis behind it.
    const files = conceptWith('fact', 'f_cit_unreadable', 'sources: |\n  blocked\n', body);
    files[0]!.content = '---\nokf_version: 0.2\n---\n' + ENTITIES_LINE;
    const unreadable = parseOkfBundle('demo', files).entities.demo.facts[0]!;
    expect(unreadable.okf_sources).toEqual([]);
  });
});

// §B13 (refinements 31/40) + §B6 (refinement 21): one report channel for
// parse-time drops. `okf_parse_report` is present only when it has entries.
// `skippedFiles` lists what the importer skips — a type-less/empty-`type`
// `.md` under `facts/`/`tasks/` in a v0.3 bundle (`no_type`; skipped in BOTH
// passes, so no link resolves to it) and files outside the path allow-list
// (`path_not_allowed`) — capped at 100 entries, with `skippedFilesOmitted`
// holding the rest as a count. `droppedValues` is keyed by bundle path and
// lists, by key and reason slug and NEVER a value: an unreadable mapped key
// or a key dropped for an anchor or alias (reason from the parser's
// `issues`), the reserved `x-llm-wiki-raw` wire key, a non-scalar `status`,
// ignored `sources` entries (`sources_entry_invalid:<n>`, one entry per
// concept), a wrong-typed mapped value (`wrong_type`), `verified` entries
// without `by`/`at` (`verified_entry_invalid:<n>`), a `generated` with no
// `by`, and `x-llm-wiki-lifecycle` where nothing restores it
// (`not_applicable`). `importDump` ignores the report.
describe('parseOkfBundle §B13 — okf_parse_report + §B6 type-less skip', () => {
  const REPORT_ROOT = `---\nokf_version: 0.3\n---\n${ENTITIES_LINE}`;

  function factFiles(id: string, fm: string, dir: 'facts' | 'tasks' = 'facts'): OkfFile[] {
    const head =
      dir === 'facts'
        ? `type: fact\ntitle: F\nid: ${id}\nentity_id: demo\ncreated_at: 1700000000000\n`
        : `type: task\ntitle: T\nid: ${id}\nentity_id: demo\ncreated_at: 1700000000000\n`;
    return [
      { path: 'index.md', content: REPORT_ROOT },
      { path: `entities/demo/${dir}/${id}.md`, content: `---\n${head}${fm}---\n\nBody.\n` },
    ];
  }
  const dropped = (dump: ReturnType<typeof parseOkfBundle>) => dump.okf_parse_report?.droppedValues ?? [];

  it('a type-less .md under facts//tasks/ in a v0.3 bundle is skipped in both passes and reported (no_type)', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: REPORT_ROOT },
      {
        path: 'entities/demo/facts/kept.md',
        content:
          '---\ntype: fact\ntitle: Kept\nid: kept\nentity_id: demo\ncreated_at: 1700000000000\n---\n\n## Related\n\n- [rel](typeless.md)\n',
      },
      { path: 'entities/demo/facts/typeless.md', content: '---\ntitle: None\nid: tl\nentity_id: demo\n---\n\nBody.\n' },
      { path: 'entities/demo/facts/empty-type.md', content: '---\ntype: ""\ntitle: Empty\nid: et\nentity_id: demo\n---\n\nBody.\n' },
      { path: 'entities/demo/tasks/typeless-task.md', content: '---\ntitle: Task none\nid: tt\nentity_id: demo\n---\n\n' },
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.facts.map((f) => f.id)).toEqual(['kept']);
    expect(dump.entities.demo.tasks).toEqual([]);
    // No link resolves to a skipped file (the alias pass skips it too).
    expect(dump.entities.demo.edges).toEqual([]);
    expect(dump.okf_parse_report?.skippedFiles).toEqual([
      { path: 'entities/demo/facts/typeless.md', reason: 'no_type' },
      { path: 'entities/demo/facts/empty-type.md', reason: 'no_type' },
      { path: 'entities/demo/tasks/typeless-task.md', reason: 'no_type' },
    ]);
    expect(dump.okf_parse_report?.droppedValues).toBeUndefined();
    expect(dump.okf_parse_report?.skippedFilesOmitted).toBeUndefined();
  });

  it('files outside the allow-list are listed (path_not_allowed) and the 101st is counted', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: REPORT_ROOT },
      ...Array.from({ length: 101 }, (_, i) => ({
        path: `entities/demo/extra/f${i}.md`,
        content: '---\ntype: fact\ntitle: X\n---\n\n',
      })),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.facts).toEqual([]);
    const skipped = dump.okf_parse_report?.skippedFiles ?? [];
    expect(skipped).toHaveLength(100);
    expect(skipped.every((s) => s.reason === 'path_not_allowed')).toBe(true);
    expect(skipped[0]).toEqual({ path: 'entities/demo/extra/f0.md', reason: 'path_not_allowed' });
    expect(skipped[99]).toEqual({ path: 'entities/demo/extra/f99.md', reason: 'path_not_allowed' });
    expect(dump.okf_parse_report?.skippedFilesOmitted).toBe(1);
  });

  it('exactly 100 outside files list without an omitted count', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: REPORT_ROOT },
      ...Array.from({ length: 100 }, (_, i) => ({
        path: `entities/demo/extra/f${i}.md`,
        content: '---\ntype: fact\ntitle: X\n---\n\n',
      })),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.okf_parse_report?.skippedFiles).toHaveLength(100);
    expect('skippedFilesOmitted' in (dump.okf_parse_report ?? {})).toBe(false);
  });

  it('verified entries without by/at are counted, one entry per concept (both routes)', () => {
    const fm = 'verified: [ { by: "human:a", at: "2026-02-01T00:00:00Z" }, { by: "no-at" }, "junk" ]\n';
    const factDump = parseOkfBundle('demo', factFiles('f_ver', fm));
    expect(factDump.entities.demo.facts[0]!.okf_verified).toHaveLength(1);
    expect(dropped(factDump)).toEqual([
      { path: 'entities/demo/facts/f_ver.md', key: 'verified', reason: 'verified_entry_invalid:2' },
    ]);
    const taskDump = parseOkfBundle('demo', factFiles('t_ver', fm, 'tasks'));
    expect(taskDump.entities.demo.tasks[0]!.okf_verified).toHaveLength(1);
    expect(dropped(taskDump)).toEqual([
      { path: 'entities/demo/tasks/t_ver.md', key: 'verified', reason: 'verified_entry_invalid:2' },
    ]);
  });

  it('a generated with no by is reported (generated_without_by, both routes)', () => {
    const fm = 'generated: { at: "2025-03-15T10:00:00Z" }\n';
    const factDump = parseOkfBundle('demo', factFiles('f_gen', fm));
    expect(factDump.entities.demo.facts[0]!.generated_by).toBeNull();
    expect(dropped(factDump)).toEqual([
      { path: 'entities/demo/facts/f_gen.md', key: 'generated', reason: 'generated_without_by' },
    ]);
    const taskDump = parseOkfBundle('demo', factFiles('t_gen', fm, 'tasks'));
    expect(taskDump.entities.demo.tasks[0]!.generated_by).toBeNull();
    expect(dropped(taskDump)).toEqual([
      { path: 'entities/demo/tasks/t_gen.md', key: 'generated', reason: 'generated_without_by' },
    ]);
  });

  it('ignored sources entries are counted per concept (sources_entry_invalid:<n>, both routes)', () => {
    const fm =
      'sources: [ { resource: "https://example.com/a" }, "junk", { title: "no resource" }, { resource: "" } ]\n';
    const factDump = parseOkfBundle('demo', factFiles('f_src', fm));
    expect(factDump.entities.demo.facts[0]!.okf_sources).toEqual([{ resource: 'https://example.com/a' }]);
    expect(dropped(factDump)).toEqual([
      { path: 'entities/demo/facts/f_src.md', key: 'sources', reason: 'sources_entry_invalid:3' },
    ]);
    const taskDump = parseOkfBundle('demo', factFiles('t_src', fm, 'tasks'));
    expect(taskDump.entities.demo.tasks[0]!.okf_sources).toEqual([{ resource: 'https://example.com/a' }]);
    expect(dropped(taskDump)).toEqual([
      { path: 'entities/demo/tasks/t_src.md', key: 'sources', reason: 'sources_entry_invalid:3' },
    ]);
  });

  it('an unreadable mapped key reports the parser issue reason', () => {
    const dump = parseOkfBundle('demo', factFiles('f_unreadable', 'stale_after: |\n  2026-09-23\n'));
    expect(dump.entities.demo.facts[0]!.stale_after_raw).toBe('unreadable');
    expect(dropped(dump)).toEqual([
      { path: 'entities/demo/facts/f_unreadable.md', key: 'stale_after', reason: 'block_scalar' },
    ]);
  });

  it('a key dropped for an anchor or alias is reported, mapped or not', () => {
    // Unmapped: the value is dropped outright (never kept as raw lines, §A3e).
    const unmapped = parseOkfBundle('demo', factFiles('f_anchor_x', 'x-note: &anchor value\n'));
    expect(unmapped.entities.demo.facts[0]!.okf_extra).toBeUndefined();
    expect(dropped(unmapped)).toEqual([
      { path: 'entities/demo/facts/f_anchor_x.md', key: 'x-note', reason: 'anchor_or_alias' },
    ]);
    // Mapped: dropped with the same parser reason.
    const mapped = parseOkfBundle('demo', factFiles('f_anchor_m', 'tags: *alias\n'));
    expect(mapped.entities.demo.facts[0]!.tags).toEqual([]);
    expect(dropped(mapped)).toEqual([
      { path: 'entities/demo/facts/f_anchor_m.md', key: 'tags', reason: 'anchor_or_alias' },
    ]);
  });

  it('a wire key named x-llm-wiki-raw is reported as reserved, once per file, parsed or unparsed', () => {
    const parsed = parseOkfBundle('demo', factFiles('f_raw1', 'x-llm-wiki-raw: { a: 1 }\n'));
    expect(dropped(parsed)).toEqual([
      { path: 'entities/demo/facts/f_raw1.md', key: 'x-llm-wiki-raw', reason: 'reserved_key' },
    ]);
    const unparsed = parseOkfBundle('demo', factFiles('f_raw2', 'x-llm-wiki-raw: |\n  blocked\n'));
    expect(dropped(unparsed)).toEqual([
      { path: 'entities/demo/facts/f_raw2.md', key: 'x-llm-wiki-raw', reason: 'reserved_key' },
    ]);
  });

  it('a non-scalar status is reported (not_scalar); the bare status: pin rides the same object branch', () => {
    const list = parseOkfBundle('demo', factFiles('f_status', 'status: [stable]\n'));
    expect(list.entities.demo.facts[0]!.lifecycle_status).toBe('["stable"]');
    expect(dropped(list)).toEqual([
      { path: 'entities/demo/facts/f_status.md', key: 'status', reason: 'not_scalar' },
    ]);
    // The T10 review pin: a bare `status:` stores the string '[]' through the
    // same object branch — the behavior this report is designed against.
    const bare = parseOkfBundle('demo', factFiles('f_status_bare', 'status:\n'));
    expect(bare.entities.demo.facts[0]!.lifecycle_status).toBe('[]');
    expect(dropped(bare)).toEqual([
      { path: 'entities/demo/facts/f_status_bare.md', key: 'status', reason: 'not_scalar' },
    ]);
  });

  it('wrong-typed title and usage_window are dropped and reported (wrong_type)', () => {
    const title = parseOkfBundle('demo', factFiles('f_wt_title', 'title: [a]\n'));
    expect(title.entities.demo.facts[0]!.title).toBe('');
    expect(dropped(title)).toEqual([
      { path: 'entities/demo/facts/f_wt_title.md', key: 'title', reason: 'wrong_type' },
    ]);
    const usageWindow = parseOkfBundle('demo', factFiles('f_wt_uw', 'usage_window: 5\n'));
    expect(usageWindow.entities.demo.facts[0]!.okf_usage_window).toBeNull();
    expect(dropped(usageWindow)).toEqual([
      { path: 'entities/demo/facts/f_wt_uw.md', key: 'usage_window', reason: 'wrong_type' },
    ]);
  });

  it('x-llm-wiki-lifecycle: the §B9 restore applies on the projection pair (no report); where nothing restores it the key is reported (not_applicable) and never an extra', () => {
    // T20 flipped T18's interim pin: on a v0.3 bundle the wire pair —
    // `deprecated` + a non-empty key — restores the stored lifecycle, so the
    // report stays empty. The key is still mapped — never an extra.
    const restored = parseOkfBundle('demo', factFiles('f_lc', 'status: deprecated\nx-llm-wiki-lifecycle: stable\n'));
    expect(restored.entities.demo.facts[0]!.lifecycle_status).toBe('stable');
    expect(restored.entities.demo.facts[0]!.okf_extra).toBeUndefined();
    expect(dropped(restored)).toEqual([]);
    // A status edited after export wins; a ≤0.2 bundle never restores. Both
    // report the key (`not_applicable`).
    const edited = parseOkfBundle('demo', factFiles('f_lc_edit', 'status: stable\nx-llm-wiki-lifecycle: deprecated\n'));
    expect(edited.entities.demo.facts[0]!.lifecycle_status).toBe('stable');
    expect(dropped(edited)).toEqual([
      { path: 'entities/demo/facts/f_lc_edit.md', key: 'x-llm-wiki-lifecycle', reason: 'not_applicable' },
    ]);
    const legacy = parseOkfBundle(
      'demo',
      [{ path: 'entities/demo/facts/f_lc_v2.md', content: '---\ntype: fact\ntitle: F\nid: f_lc_v2\nentity_id: demo\ncreated_at: 1700000000000\nstatus: deprecated\nx-llm-wiki-lifecycle: stable\n---\n\nBody.\n' }],
    );
    expect(legacy.entities.demo.facts[0]!.lifecycle_status).toBe('deprecated');
    expect(dropped(legacy)).toEqual([
      { path: 'entities/demo/facts/f_lc_v2.md', key: 'x-llm-wiki-lifecycle', reason: 'not_applicable' },
    ]);
  });

  it('the root index is covered: an anchor root key is reported by its bundle path', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: '---\nokf_version: 0.3\nx-note: &a value\n---\n' },
      ...factFiles('f_root', '').slice(1),
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dropped(dump)).toEqual([
      { path: 'index.md', key: 'x-note', reason: 'anchor_or_alias' },
    ]);
  });

  it('no report when nothing was dropped', () => {
    const dump = parseOkfBundle('demo', factFiles('f_clean', 'status: stable\n'));
    expect(dump.okf_parse_report).toBeUndefined();
  });

  it('the report carries slugs, never values (hostile-marker absence)', () => {
    const dump = parseOkfBundle(
      'demo',
      factFiles('f_hostile', 'stale_after: |\n  SECRET-HOSTILE-VALUE\nsources: [ "SECRET-ENTRY" ]\n'),
    );
    expect(dump.entities.demo.facts[0]!.stale_after_raw).toBe('unreadable');
    const report = JSON.stringify(dump.okf_parse_report);
    expect(report).not.toContain('SECRET-HOSTILE');
    expect(report).not.toContain('SECRET-ENTRY');
    expect(dropped(dump)).toEqual([
      { path: 'entities/demo/facts/f_hostile.md', key: 'stale_after', reason: 'block_scalar' },
      { path: 'entities/demo/facts/f_hostile.md', key: 'sources', reason: 'sources_entry_invalid:1' },
    ]);
  });

  it('importDump ignores the report: it imports cleanly and the re-export carries none', async () => {
    const db = openTestDatabase();
    const wiki = new WikiMemory(db, {
      llmProvider: {
        generateText: vi.fn(async () => JSON.stringify({ facts: [], tasks: [] })),
        embed: vi.fn(async () => [0]),
      },
      config: { indexStrategy: 'minisearch', librarian: { strategy: 'ops' }, maintenance: 'deferred' },
    } as unknown as WikiOptions);
    await wiki.setup();
    const dump = parseOkfBundle('demo', factFiles('f_imp', 'status: [stable]\n'));
    expect(dump.okf_parse_report).toBeDefined();
    await wiki.importDump(dump);
    const back = await wiki.exportDump();
    expect(back.entities.demo?.facts.map((f) => f.id)).toEqual(['f_imp']);
    expect(back.okf_parse_report).toBeUndefined();
  });
});
