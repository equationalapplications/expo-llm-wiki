import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import type { OkfFile } from '@equationalapplications/core-okf';

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

describe('OKF cross-version interop', () => {
  it('a profile-1 bundle imports under the v0.2 path with timestamp -> updated_at', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.1\nprofile: llm-wiki/1\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Facts\n\n* [v1](facts/v1.md)\n' },
      { path: 'entities/demo/facts/v1.md', content: `---
type: fact
title: v1 fact
timestamp: 2026-04-01T00:00:00Z
id: v1
entity_id: demo
created_at: 1700000000000
---

body
` },
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.facts[0]?.updated_at).toBe(new Date('2026-04-01T00:00:00Z').getTime());
  });

  it('a profile-2 bundle imports with generated.at -> updated_at', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.2\nprofile: llm-wiki/2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Facts\n\n* [v2](facts/v2.md)\n' },
      { path: 'entities/demo/facts/v2.md', content: `---
type: fact
title: v2 fact
status: stable
generated: { by: "process:cron", at: "2026-04-01T00:00:00Z" }
id: v2
entity_id: demo
created_at: 1700000000000
---

body
` },
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.facts[0]?.updated_at).toBe(new Date('2026-04-01T00:00:00Z').getTime());
  });

  it('when both timestamp and generated.at are present, generated.at wins', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.2\nprofile: llm-wiki/2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Facts\n\n* [v2](facts/v2.md)\n' },
      { path: 'entities/demo/facts/v2.md', content: `---
type: fact
title: both
timestamp: 2020-01-01T00:00:00Z
generated: { by: "process:cron", at: "2026-04-01T00:00:00Z" }
id: v2
entity_id: demo
created_at: 1700000000000
---

body
` },
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.facts[0]?.updated_at).toBe(new Date('2026-04-01T00:00:00Z').getTime());
  });

  it('v0.1 task status:done imports as execution status; lifecycle_status defaults to stable', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.1\nprofile: llm-wiki/1\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Tasks\n\n* [t1](tasks/t1.md)\n' },
      { path: 'entities/demo/tasks/t1.md', content: `---
type: task
title: t1
status: done
id: t1
entity_id: demo
created_at: 1700000000000
---

` },
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.tasks[0]?.status).toBe('done');
    expect(dump.entities.demo.tasks[0]?.lifecycle_status).toBe('stable');
  });

  it('v0.2 task status:stable + execution_status:in_progress imports with both intact', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.2\nprofile: llm-wiki/2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Tasks\n\n* [t1](tasks/t1.md)\n' },
      { path: 'entities/demo/tasks/t1.md', content: `---
type: task
title: t1
status: stable
execution_status: in_progress
id: t1
entity_id: demo
created_at: 1700000000000
---

` },
    ];
    const dump = parseOkfBundle('demo', files);
    expect(dump.entities.demo.tasks[0]?.lifecycle_status).toBe('stable');
    expect(dump.entities.demo.tasks[0]?.status).toBe('in_progress');
  });

  it('body # Citations list (legacy v0.1) becomes a synthetic okf_sources entry on import', () => {
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.1\nprofile: llm-wiki/1\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Facts\n\n* [v1](facts/v1.md)\n' },
      { path: 'entities/demo/facts/v1.md', content: `---
type: fact
title: v1 with citations
timestamp: 2026-04-01T00:00:00Z
id: v1
entity_id: demo
created_at: 1700000000000
---

Body.

# Citations

- https://legacy.example.com/a
- https://legacy.example.com/b
` },
    ];
    const dump = parseOkfBundle('demo', files);
    const f = dump.entities.demo.facts[0]!;
    // Both URLs must be preserved (spec §13.1): a regression to first-URL-only
    // would silently drop the second source.
    expect(f.okf_sources?.map((s) => s.resource)).toEqual([
      'https://legacy.example.com/a',
      'https://legacy.example.com/b',
    ]);
  });

  it('body # Citations list (v0.2 with no sources key) also becomes a synthetic okf_sources entry', () => {
    // Regression guard for the v0.2-path case: when a v0.2 bundle has neither a
    // `sources` frontmatter key nor a profile that opts into the fallback, the
    // body-#-Citations URLs must still be parsed into synthetic sources (spec
    // §4.8 v0.2-path section). The previous `isLegacy && sources.length === 0`
    // gate silently dropped these URLs.
    const files: OkfFile[] = [
      { path: 'index.md', content: `---\nokf_version: 0.2\nprofile: llm-wiki/2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n` },
      { path: 'entities/demo/index.md', content: 'demo\n\n## Facts\n\n* [v2](facts/v2.md)\n' },
      { path: 'entities/demo/facts/v2.md', content: `---
type: fact
title: v2 with body citations
status: stable
generated: { by: "process:cron", at: "2026-04-01T00:00:00Z" }
id: v2
entity_id: demo
created_at: 1700000000000
---

Body.

# Citations

- https://example.com/a
- https://example.com/b
` },
    ];
    const dump = parseOkfBundle('demo', files);
    const f = dump.entities.demo.facts[0]!;
    expect(f.okf_sources?.map((s) => s.resource)).toEqual([
      'https://example.com/a',
      'https://example.com/b',
    ]);
  });
});

// §B2 (refinements 14f/25/41): the same links under a v0.2 and a v0.3 root
// index. On ≤0.2 every link that resolves today keeps resolving to the same
// target — the edge builder's legacy pre-matches stay, and the log link gains
// only the `/`-rooted exact-root pre-lookup; on v0.3 the `/`-rooted and
// file-relative forms are the only ones.
describe('OKF §B2 — one path resolver across versions', () => {
  const TARGET =
    '---\ntype: fact\ntitle: X\nid: x_id\nentity_id: demo\ncreated_at: 1700000000000\n---\n\nBody.\n';
  const V2_ROOT = `---\nokf_version: 0.2\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n`;
  const V3_ROOT = `---\nokf_version: 0.3\n---\n\n## Entities\n\n* [demo](entities/demo/index.md)\n`;

  function linkedBundle(rootIndex: string): OkfFile[] {
    const source =
      '---\ntype: fact\ntitle: F\nid: f_id\nentity_id: demo\ncreated_at: 1700000000000\n---\n\n## Related\n\n- [alias](facts/x.md)\n- [full](entities/demo/facts/x.md)\n- [rooted](/facts/x.md)\n';
    return [
      { path: 'index.md', content: rootIndex },
      { path: 'entities/demo/facts/x.md', content: TARGET },
      { path: 'entities/demo/facts/f.md', content: source },
      {
        path: 'entities/demo/log.md',
        content:
          '## 2026-01-01\n\n- (observation) [log-rooted](/facts/x.md)\n- (decision) [log-full](/entities/demo/facts/x.md)\n',
      },
    ];
  }

  function edgeTypes(dump: ReturnType<typeof parseOkfBundle>): string[] {
    return dump.entities.demo.edges.map((e) => e.edge_type);
  }
  function logTargets(dump: ReturnType<typeof parseOkfBundle>): Array<string | null | undefined> {
    return dump.entities.demo.events.map((e) => e.related_entry_id);
  }

  it('on ≤0.2 the alias and full-path pre-matches resolve exactly as today; /facts/x.md does not', () => {
    const dump = parseOkfBundle('demo', linkedBundle(V2_ROOT));
    // Entity-relative alias and bare full path both resolve today (the direct
    // pre-match); the `/`-rooted body form resolves nowhere (as today).
    expect(edgeTypes(dump)).toEqual(['alias', 'full']);
    // Log links: `/facts/x.md` keeps resolving (refinement 41), and the
    // `/`-rooted full path now gains the exact bundle-root pre-lookup.
    expect(logTargets(dump)).toEqual(['x_id', 'x_id']);
  });

  it('on v0.3 only the /-rooted and file-relative forms resolve', () => {
    const dump = parseOkfBundle('demo', linkedBundle(V3_ROOT));
    // None of the three Related links is a strict form → no edges.
    expect(edgeTypes(dump)).toEqual([]);
    // `/facts/x.md` sets none; the `/`-rooted full path does.
    expect(logTargets(dump)).toEqual([null, 'x_id']);
  });
});
