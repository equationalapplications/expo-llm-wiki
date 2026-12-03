import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { serializeFrontmatter, parseFrontmatter } from '../src/frontmatter';

describe('serializeFrontmatter', () => {
  it('serializes a minimal type-only frontmatter block', () => {
    expect(serializeFrontmatter({ type: 'fact' })).toBe('---\ntype: fact\n---\n');
  });

  it('serializes string, number, boolean, and null scalars', () => {
    const result = serializeFrontmatter({
      type: 'fact',
      priority: 5,
      active: true,
      resolved_at: null,
    } as any);
    expect(result).toBe('---\ntype: fact\npriority: 5\nactive: true\nresolved_at: null\n---\n');
  });

  it('serializes a string array as a YAML block list', () => {
    const result = serializeFrontmatter({ type: 'fact', tags: ['a', 'b'] });
    expect(result).toBe('---\ntype: fact\ntags:\n  - a\n  - b\n---\n');
  });

  it('serializes an array with mixed scalar types', () => {
    const result = serializeFrontmatter({
      type: 'fact',
      values: [1, true, null, 'text'],
    } as any);
    expect(result).toBe('---\ntype: fact\nvalues:\n  - 1\n  - true\n  - null\n  - text\n---\n');
  });

  it('does not quote ISO 8601 timestamps with timezone offsets', () => {
    const result = serializeFrontmatter({
      type: 'fact',
      timestamp: '2026-05-28T14:30:00+05:00',
    });
    expect(result).toBe('---\ntype: fact\ntimestamp: 2026-05-28T14:30:00+05:00\n---\n');
  });

  it('renders an empty array as []', () => {
    const result = serializeFrontmatter({ type: 'fact', tags: [] });
    expect(result).toBe('---\ntype: fact\ntags: []\n---\n');
  });

  it('quotes a string value containing a colon', () => {
    const result = serializeFrontmatter({ type: 'fact', title: 'Note: important' });
    expect(result).toBe('---\ntype: fact\ntitle: "Note: important"\n---\n');
  });

  it('quotes a string value containing a hash', () => {
    const result = serializeFrontmatter({ type: 'fact', title: 'foo # bar' });
    expect(result).toBe('---\ntype: fact\ntitle: "foo # bar"\n---\n');
  });

  it('quotes a string value with leading or trailing whitespace', () => {
    const result = serializeFrontmatter({ type: 'fact', title: ' foo' });
    expect(result).toBe('---\ntype: fact\ntitle: " foo"\n---\n');
  });

  it('quotes a tag that would otherwise parse as a YAML boolean literal', () => {
    const result = serializeFrontmatter({ type: 'fact', tags: ['true'] });
    expect(result).toBe('---\ntype: fact\ntags:\n  - "true"\n---\n');
  });

  it('quotes a string value that would otherwise parse as a YAML null literal', () => {
    const result = serializeFrontmatter({ type: 'fact', title: 'null' });
    expect(result).toBe('---\ntype: fact\ntitle: "null"\n---\n');
  });

  it('quotes a string value that would otherwise parse as a YAML number literal', () => {
    const result = serializeFrontmatter({ type: 'fact', title: '123' });
    expect(result).toBe('---\ntype: fact\ntitle: "123"\n---\n');
  });

  it('preserves key insertion order rather than sorting', () => {
    const result = serializeFrontmatter({ type: 'fact', b: 'x', a: 'y' } as any);
    expect(result).toBe('---\ntype: fact\nb: x\na: y\n---\n');
  });

  it('omits keys with an undefined value', () => {
    const result = serializeFrontmatter({ type: 'fact', resource: undefined, title: 'T' });
    expect(result).toBe('---\ntype: fact\ntitle: T\n---\n');
  });

  it('quotes a string value containing a newline', () => {
    const result = serializeFrontmatter({ type: 'fact', description: 'line one\nline two' });
    expect(result).toBe('---\ntype: fact\ndescription: "line one\\nline two"\n---\n');
  });

  it('quotes a string value containing a tab', () => {
    const result = serializeFrontmatter({ type: 'fact', title: 'a\tb' });
    expect(result).toBe('---\ntype: fact\ntitle: "a\\tb"\n---\n');
  });

  it('quotes a string value containing a carriage return', () => {
    const result = serializeFrontmatter({ type: 'fact', description: 'line one\rline two' });
    expect(result).toBe('---\ntype: fact\ndescription: "line one\\rline two"\n---\n');
  });

  it('quotes custom keys containing spaces or colons', () => {
    const result = serializeFrontmatter({
      type: 'fact',
      'custom key': 'v',
      'meta:field': 'w',
    } as any);
    expect(result).toBe('---\ntype: fact\n"custom key": v\n"meta:field": w\n---\n');
  });

  it('quotes custom keys that would parse as YAML literals', () => {
    const result = serializeFrontmatter({ '123': 'n', type: 'fact', true: 'b' } as any);
    expect(result).toBe('---\n"123": n\ntype: fact\n"true": b\n---\n');
  });
});

describe('parseFrontmatter', () => {
  it('parses a minimal type-only frontmatter block', () => {
    const { frontmatter, rest } = parseFrontmatter('---\ntype: fact\n---\n');
    expect(frontmatter).toEqual({ type: 'fact' });
    expect(rest).toBe('');
  });

  it('parses string, number, boolean, and null scalars', () => {
    const { frontmatter } = parseFrontmatter(
      '---\ntype: fact\npriority: 5\nactive: true\nresolved_at: null\n---\n',
    );
    expect(frontmatter).toEqual({ type: 'fact', priority: 5, active: true, resolved_at: null });
  });

  it('parses a YAML block list back into a string array', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntags:\n  - a\n  - b\n---\n');
    expect(frontmatter.tags).toEqual(['a', 'b']);
  });

  it('parses an empty array', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntags: []\n---\n');
    expect(frontmatter.tags).toEqual([]);
  });

  it('does not unquote ISO 8601 timestamps (none are quoted by the serializer)', () => {
    const { frontmatter } = parseFrontmatter(
      '---\ntype: fact\ntimestamp: 2026-05-28T14:30:00+05:00\n---\n',
    );
    expect(frontmatter.timestamp).toBe('2026-05-28T14:30:00+05:00');
  });

  it('unquotes a value containing a colon', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntitle: "Note: important"\n---\n');
    expect(frontmatter.title).toBe('Note: important');
  });

  it('unquotes a value that looks like a YAML boolean/null/number literal', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntags:\n  - "true"\n---\n');
    expect(frontmatter.tags).toEqual(['true']);
  });

  it('unquotes escaped newline, tab, and carriage return sequences', () => {
    const { frontmatter } = parseFrontmatter(
      '---\ntype: fact\ndescription: "line one\\nline two"\n---\n',
    );
    expect(frontmatter.description).toBe('line one\nline two');
  });

  it('unquotes a quoted custom key', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\n"custom key": v\n---\n');
    expect(frontmatter['custom key']).toBe('v');
  });

  it('unquotes single-quoted keys and scalar values', () => {
    const { frontmatter } = parseFrontmatter("---\n'type': 'fact'\ntitle: 'It''s fine'\n---\n");
    expect(frontmatter.type).toBe('fact');
    expect(frontmatter.title).toBe("It's fine");
  });

  it('unquotes a quoted custom key containing a colon', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\n"meta:field": w\n---\n');
    expect(frontmatter['meta:field']).toBe('w');
  });

  it('round-trips quoted keys containing colons', () => {
    const serialized = serializeFrontmatter({
      type: 'fact',
      'meta:field': 'w',
      'a:b': 'v',
    } as any);
    const { frontmatter } = parseFrontmatter(serialized);
    expect(frontmatter).toEqual({ type: 'fact', 'meta:field': 'w', 'a:b': 'v' });
  });

  it('returns the body after the closing delimiter as rest', () => {
    const { rest } = parseFrontmatter('---\ntype: fact\n---\n\nBody text\nline two');
    expect(rest).toBe('\nBody text\nline two');
  });

  it('falls back to type: "" when no frontmatter block is present', () => {
    const { frontmatter, rest } = parseFrontmatter('Just plain text, no frontmatter.');
    expect(frontmatter).toEqual({ type: '' });
    expect(rest).toBe('Just plain text, no frontmatter.');
  });

  it('falls back to type: "" when the closing delimiter is missing', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntitle: T\n');
    expect(frontmatter).toEqual({ type: '' });
  });

  it('defaults type to "" when the frontmatter block omits it', () => {
    const { frontmatter } = parseFrontmatter('---\ntitle: T\n---\n');
    expect(frontmatter.type).toBe('');
    expect(frontmatter.title).toBe('T');
  });
});

describe('parseFrontmatter — §A3 widened grammar (comments)', () => {
  it('skips a full-line comment', () => {
    const result = parseFrontmatter('---\n# a comment line\ntype: fact\n  # an indented comment\n---\n');
    expect(result.frontmatter).toEqual({ type: 'fact' });
    expect(result.issues).toEqual([]);
    expect(result.raw).toEqual({});
  });

  it('strips an inline comment after a plain value: `status: stable   # note` reads stable', () => {
    const { frontmatter, issues, raw } = parseFrontmatter('---\ntype: fact\nstatus: stable   # note\n---\n');
    expect(frontmatter.status).toBe('stable');
    expect(issues).toEqual([]);
    expect(raw).toEqual({});
  });

  it('strips an inline comment after a quoted value: `"2026-12-31T00:00:00Z"   # note` reads the quoted timestamp', () => {
    const { frontmatter } = parseFrontmatter(
      '---\ntype: fact\nuntil: "2026-12-31T00:00:00Z"   # note\n---\n',
    );
    expect(frontmatter.until).toBe('2026-12-31T00:00:00Z');
  });

  it('keeps a # with no whitespace before it (URL fragment) as data', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\nlink: https://x/y#frag\n---\n');
    expect(frontmatter.link).toBe('https://x/y#frag');
  });

  it('keeps a # inside quotes as data', () => {
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntitle: "a # b"\n---\n');
    expect(frontmatter.title).toBe('a # b');
  });

  it('does not let a mid-scalar quote open a comment-exempt region: `title: R&D "notes" #2` strips the comment', () => {
    // The quote is not at scalar start, so it does not open a quoted region;
    // the `#` after whitespace still starts a comment.
    const { frontmatter } = parseFrontmatter('---\ntype: fact\ntitle: R&D "notes" #2\n---\n');
    expect(frontmatter.title).toBe('R&D "notes"');
  });
});

describe('parseFrontmatter — §A3 widened grammar (anchors, indentation, raw/issues, inexact scalars)', () => {
  it('reads a value with mid-scalar & as data: `title: R&D notes` reads whole', () => {
    const { frontmatter, issues, raw } = parseFrontmatter('---\ntype: fact\ntitle: R&D notes\n---\n');
    expect(frontmatter.title).toBe('R&D notes');
    expect(issues).toEqual([]);
    expect(raw).toEqual({});
  });

  it('rejects an anchor (&a) at node start to issues only — never raw, never frontmatter', () => {
    const result = parseFrontmatter('---\ntype: fact\ngen: &a anchored value\n---\n');
    expect(result.frontmatter.gen).toBeUndefined();
    expect('gen' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'gen', reason: 'anchor_or_alias' }]);
  });

  it('rejects an alias (*a) at node start to issues only', () => {
    const result = parseFrontmatter('---\ntype: fact\nref: *a\n---\n');
    expect(result.frontmatter.ref).toBeUndefined();
    expect('ref' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'ref', reason: 'anchor_or_alias' }]);
  });

  it('sends an indented continuation to raw with reason multiline_scalar and never stores the first line', () => {
    const result = parseFrontmatter('---\ntype: fact\ntitle: R&D\n  notes continued\nstatus: kept\n---\n');
    expect(result.frontmatter.title).toBeUndefined();
    expect(result.frontmatter.status).toBe('kept');
    expect(result.raw.title).toBe('title: R&D\n  notes continued');
    expect(result.issues).toEqual([{ key: 'title', reason: 'multiline_scalar' }]);
  });

  it('never hoists an indented key line under a block-opening key (interim: raw + nested_too_deep)', () => {
    // §A3b: a line starting with whitespace is never a top-level key. Until T4
    // implements the block grammar, the block is handed back unparsed.
    const result = parseFrontmatter('---\ntype: fact\nsources:\n  resource: https://x\n---\n');
    expect(result.frontmatter.resource).toBeUndefined();
    expect(result.frontmatter.sources).toBeUndefined();
    expect(result.raw.sources).toBe('sources:\n  resource: https://x');
    expect(result.issues).toEqual([{ key: 'sources', reason: 'nested_too_deep' }]);
  });

  it('parses an inexact big integer and hands its line back in raw with no issue', () => {
    const result = parseFrontmatter('---\ntype: fact\nx-id: 1234567890123456789\n---\n');
    expect(result.frontmatter['x-id']).toBe(1234567890123456800);
    expect(result.raw['x-id']).toBe('x-id: 1234567890123456789');
    expect(result.issues).toEqual([]);
  });

  it('parses an inexact decimal (1.10) and hands its line back in raw with no issue', () => {
    const result = parseFrontmatter('---\ntype: fact\nx-v: 1.10\n---\n');
    expect(result.frontmatter['x-v']).toBe(1.1);
    expect(result.raw['x-v']).toBe('x-v: 1.10');
    expect(result.issues).toEqual([]);
  });

  it('parses True and ~ as today and hands their lines back in raw with no issue', () => {
    const result = parseFrontmatter('---\ntype: fact\nx-t: True\nx-n: ~\n---\n');
    expect(result.frontmatter['x-t']).toBe('True');
    expect(result.frontmatter['x-n']).toBe('~');
    expect(result.raw['x-t']).toBe('x-t: True');
    expect(result.raw['x-n']).toBe('x-n: ~');
    expect(result.issues).toEqual([]);
  });

  it('captures a block-scalar indicator value (|) with its indented lines as raw, reason block_scalar', () => {
    const result = parseFrontmatter('---\ntype: fact\ndesc: |\n  line one\n  line two\nstatus: kept\n---\n');
    expect(result.frontmatter.desc).toBeUndefined();
    expect(result.raw.desc).toBe('desc: |\n  line one\n  line two');
    expect(result.issues).toEqual([{ key: 'desc', reason: 'block_scalar' }]);
    expect(result.frontmatter.status).toBe('kept');
  });

  it('drops a left-open flow collection whose continuation is in column 0: issues only, no raw', () => {
    const result = parseFrontmatter('---\ntype: fact\nbad: { a: 1,\nnext: 2\n---\n');
    expect(result.frontmatter.bad).toBeUndefined();
    expect('bad' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'bad', reason: 'malformed' }]);
    expect(result.frontmatter.next).toBe(2);
  });

  it('captures an indented multi-line flow collection as raw with reason malformed', () => {
    const result = parseFrontmatter('---\ntype: fact\nbad: { a: 1,\n  b: 2 }\n---\n');
    expect(result.frontmatter.bad).toBeUndefined();
    expect(result.raw.bad).toBe('bad: { a: 1,\n  b: 2 }');
    expect(result.issues).toEqual([{ key: 'bad', reason: 'malformed' }]);
  });
});

// Regression gate (spec §A3, plan T3): every frontmatter block in the golden-v1,
// golden-v2 and legacy-profile-0 fixtures must parse to the values the v0.2-era
// parser produced (captured 2026-12-03, before the §A3 widening), with no
// issues and no raw hand-back — our own bundles stay byte-identical.
const FIXTURE_FRONTMATTER_GOLDEN: Record<string, Record<string, unknown>> = {
  'golden-v1/entities/demo/facts/fact_alpha.md': {"type":"fact","title":"Alpha fact","tags":["demo"],"timestamp":"2026-07-01T12:00:00.000Z","id":"fact_alpha","entity_id":"demo","confidence":"certain","source_type":"user_stated","created_at":1719835200000},
  'golden-v1/entities/demo/facts/fact_beta.md': {"type":"fact","title":"Beta fact","timestamp":"2026-07-01T12:05:00.000Z","id":"fact_beta","entity_id":"demo","confidence":"inferred","source_type":"librarian_inferred","created_at":1719835500000},
  'golden-v1/entities/demo/index.md': {"type":""},
  'golden-v1/entities/demo/log.md': {"type":""},
  'golden-v1/entities/demo/tasks/task_follow.md': {"type":"task","title":"Follow up","timestamp":"2026-07-01T12:10:00.000Z","id":"task_follow","entity_id":"demo","status":"pending","priority":1,"created_at":1719835800000,"resolved_at":null,"deleted_at":null},
  'golden-v1/index.md': {"okf_version":0.1,"profile":"llm-wiki/1","type":""},
  'golden-v2/entities/demo/facts/f_attested.md': {"type":"Attested Computation","title":"Monthly revenue","status":"stable","generated":{"by":"process:cron-nightly","at":"2026-01-01T00:00:00Z"},"runtime":"bigquery","parameters":[{"name":"month","type":"string","required":true}],"computation":"./queries/monthly_revenue.sql","executor":{"resource":"bq://finance-prod","receipt":["job_id","executed_sql","result"]},"attester":{"resource":"human:controller@finance.example.com"},"sources":[{"resource":"https://example.com/methodology"}],"id":"f_attested","entity_id":"demo","confidence":"certain","source_type":"immutable_document","created_at":1736899200000},
  'golden-v2/entities/demo/facts/f_provenance.md': {"type":"fact","title":"Provenance fact","status":"stable","generated":{"by":"reference_agent/gemini-2.5-pro","at":"2026-01-01T00:00:00Z"},"verified":[{"by":"process:cron-nightly","at":"2026-02-01T00:00:00Z"},{"by":"human:ahormati","at":"2026-03-01T00:00:00Z"}],"sources":[{"id":"a","resource":"https://example.com/a"},{"id":"b","resource":"https://example.com/b","usage_window":{"from":"2025-01-01","to":"2025-12-31"}}],"usage_window":{"from":"2026-01-01","to":"2026-12-31"},"id":"f_provenance","entity_id":"demo","confidence":"certain","source_type":"user_stated","created_at":1736899200000},
  'golden-v2/entities/demo/facts/f_stale.md': {"type":"fact","title":"Past-stale fact","status":"stable","stale_after":"2025-01-01","generated":{"by":"process:cron-nightly","at":"2024-01-01T00:00:00Z"},"verified":[{"by":"human:ahormati","at":"2024-06-01T00:00:00Z"}],"sources":[{"resource":"https://example.com/old"}],"id":"f_stale","entity_id":"demo","confidence":"inferred","source_type":"librarian_inferred","created_at":1704067200000},
  'golden-v2/entities/demo/index.md': {"type":""},
  'golden-v2/entities/demo/log.md': {"type":""},
  'golden-v2/entities/demo/tasks/t_rename.md': {"type":"task","title":"Submit Q3 OKR","status":"stable","execution_status":"in_progress","generated":{"by":"reference_agent/gemini-2.5-pro","at":"2026-07-01T00:00:00Z"},"verified":[{"by":"human:ahormati","at":"2026-07-15T00:00:00Z"}],"id":"t_rename","entity_id":"demo","priority":1,"created_at":1736899200000},
  'golden-v2/index.md': {"okf_version":0.2,"profile":"llm-wiki/2","type":""},
  'legacy-profile-0/entities/demo/facts/fact_alpha.md': {"type":"fact","title":"Alpha fact","tags":["demo"],"timestamp":"2026-07-01T12:00:00.000Z","id":"fact_alpha","entity_id":"demo","confidence":"certain","source_type":"user_stated","created_at":1719835200000},
  'legacy-profile-0/entities/demo/facts/fact_beta.md': {"type":"fact","title":"Beta fact","timestamp":"2026-07-01T12:05:00.000Z","id":"fact_beta","entity_id":"demo","confidence":"inferred","source_type":"librarian_inferred","created_at":1719835500000},
  'legacy-profile-0/entities/demo/index.md': {"type":""},
  'legacy-profile-0/entities/demo/log.md': {"type":""},
  'legacy-profile-0/entities/demo/tasks/task_follow.md': {"type":"task","title":"Follow up","timestamp":"2026-07-01T12:10:00.000Z","id":"task_follow","entity_id":"demo","status":"pending","priority":1,"created_at":1719835800000,"resolved_at":null,"deleted_at":null},
  'legacy-profile-0/index.md': {"okf_version":0.1,"type":""},
};

describe('parseFrontmatter — fixture regression (golden-v1, golden-v2, legacy-profile-0)', () => {
  function walkMd(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walkMd(p, out);
      else if (name.endsWith('.md')) out.push(p);
    }
    return out;
  }

  it('every fixture frontmatter block parses to today’s values with no issues and no raw', () => {
    const fixtureRoot = join(__dirname, '../fixtures');
    const files = ['golden-v1', 'golden-v2', 'legacy-profile-0']
      .flatMap((d) => walkMd(join(fixtureRoot, d)))
      .map((p) => p.slice(fixtureRoot.length + 1))
      .sort();
    const seen = new Set<string>();
    for (const rel of files) {
      const content = readFileSync(join(fixtureRoot, rel), 'utf8');
      const result = parseFrontmatter(content);
      seen.add(rel);
      expect(result.frontmatter, rel).toEqual(FIXTURE_FRONTMATTER_GOLDEN[rel]);
      expect(result.issues, rel).toEqual([]);
      expect(result.raw, rel).toEqual({});
    }
    // No stale golden entries: every key must correspond to a file on disk.
    expect([...seen].sort()).toEqual(Object.keys(FIXTURE_FRONTMATTER_GOLDEN).sort());
  });
});

describe('parseFrontmatter — numeric scalars (CodeQL #7)', () => {
  it('parses every accepted number form and leaves near-misses as strings', () => {
    const { frontmatter } = parseFrontmatter(
      '---\na: 1\nb: -1.\nc: .5\nd: +2e10\ne: 00.10E-3\nf: 1.2.3\ng: e5\nh: 9x\n---\n',
    );
    expect(frontmatter).toMatchObject({
      a: 1, b: -1, c: 0.5, d: 2e10, e: 0.0001, f: '1.2.3', g: 'e5', h: '9x',
    });
  });

  it('round-trips numbers through serializeFrontmatter', () => {
    const fm = { a: 1, b: -1.5, c: 0.5, d: 2e10 };
    expect(parseFrontmatter(serializeFrontmatter(fm) + '\n').frontmatter).toMatchObject(fm);
  });

  it('long digit run with a trailing letter completes in bounded time', () => {
    const t0 = performance.now();
    const { frontmatter } = parseFrontmatter('---\nn: ' + '9'.repeat(100_000) + 'x\n---\n');
    expect(performance.now() - t0).toBeLessThan(500);
    expect(typeof frontmatter.n).toBe('string');
  });
});
