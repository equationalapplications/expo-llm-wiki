import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { serializeFrontmatter, parseFrontmatter } from '../src/frontmatter';
import { buildConceptDocument } from '../src/concept';
import { parseOkfTimestamp } from '../src/v03-helpers';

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

describe('serializeFrontmatter — rawBlocks (§A7)', () => {
  it('writes a rawBlock verbatim after the serialized keys, before the closing ---', () => {
    const result = serializeFrontmatter(
      { type: 'fact', status: 'kept' },
      { rawBlocks: ['desc: |\n  line one\n  line two'] },
    );
    expect(result).toBe('---\ntype: fact\nstatus: kept\ndesc: |\n  line one\n  line two\n---\n');
  });

  it('writes multiple rawBlocks in the order given', () => {
    const result = serializeFrontmatter(
      { type: 'fact' },
      { rawBlocks: ['a: |\n  x', 'b: >\n  y'] },
    );
    expect(result).toBe('---\ntype: fact\na: |\n  x\nb: >\n  y\n---\n');
  });

  it('buildConceptDocument passes rawBlocks through before the body', () => {
    const doc = buildConceptDocument({ type: 'fact' }, 'Body', { rawBlocks: ['x: |\n  y'] });
    expect(doc).toBe('---\ntype: fact\nx: |\n  y\n---\n\nBody');
  });

  it('without rawBlocks (or with an empty list) the output is byte-identical', () => {
    const fm = { type: 'fact', tags: ['a'], generated: { by: 'x', at: 'y' } };
    expect(serializeFrontmatter(fm as any)).toBe(serializeFrontmatter(fm as any, { rawBlocks: [] }));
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

  it('parses an indented key line as a one-level block mapping without hoisting (§A3c)', () => {
    // §A3b: a line starting with whitespace is never a top-level key; §A3c:
    // under a block-opening key it is the block mapping's own line.
    const result = parseFrontmatter('---\ntype: fact\nsources:\n  resource: https://x\n---\n');
    expect(result.frontmatter.resource).toBeUndefined();
    expect(result.frontmatter.sources).toEqual({ resource: 'https://x' });
    expect(result.raw).toEqual({});
    expect(result.issues).toEqual([]);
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

describe('parseFrontmatter — §A3c one bounded block level', () => {
  it('parses a block mapping to the same value as its flow form', () => {
    const flow = parseFrontmatter(
      '---\ntype: fact\nexecutor: { resource: "/references/x", receipt: [job_id, executed_sql] }\n---\n',
    ).frontmatter.executor;
    const block = parseFrontmatter(
      '---\ntype: fact\nexecutor:\n  resource: /references/x\n  receipt: [job_id, executed_sql]\n---\n',
    ).frontmatter.executor;
    expect(block).toEqual({ resource: '/references/x', receipt: ['job_id', 'executed_sql'] });
    expect(block).toEqual(flow);
  });

  it('parses a block list of flow mappings to the same value as its flow form', () => {
    const flow = parseFrontmatter(
      '---\ntype: fact\nverified: [ { by: "human:a", at: "2026-01-01T00:00:00Z" }, { by: "process:x", at: "2026-02-01T00:00:00Z" } ]\n---\n',
    ).frontmatter.verified;
    const block = parseFrontmatter(
      '---\ntype: fact\nverified:\n  - { by: "human:a", at: "2026-01-01T00:00:00Z" }\n  - { by: "process:x", at: "2026-02-01T00:00:00Z" }\n---\n',
    ).frontmatter.verified;
    expect(block).toEqual([
      { by: 'human:a', at: '2026-01-01T00:00:00Z' },
      { by: 'process:x', at: '2026-02-01T00:00:00Z' },
    ]);
    expect(block).toEqual(flow);
  });

  it('parses a block list of block mappings (`- k: v` + aligned continuations) to the same value as its flow form', () => {
    const flow = parseFrontmatter(
      '---\ntype: fact\nsources: [ { id: a, resource: "https://x/a" }, { id: b, resource: "https://x/b" } ]\n---\n',
    ).frontmatter.sources;
    const block = parseFrontmatter(
      '---\ntype: fact\nsources:\n  - id: a\n    resource: https://x/a\n  - id: b\n    resource: https://x/b\n---\n',
    ).frontmatter.sources;
    expect(block).toEqual([
      { id: 'a', resource: 'https://x/a' },
      { id: 'b', resource: 'https://x/b' },
    ]);
    expect(block).toEqual(flow);
  });

  it('parses a column-0 block list of scalars (today\'s form) unchanged', () => {
    const { frontmatter, raw, issues } = parseFrontmatter('---\ntype: fact\ntags:\n- a\n- b\n---\n');
    expect(frontmatter.tags).toEqual(['a', 'b']);
    expect(raw).toEqual({});
    expect(issues).toEqual([]);
  });

  it('reads a scalar item whose text holds a colon with no separator (`- http://x/y`)', () => {
    const { frontmatter, raw, issues } = parseFrontmatter(
      '---\ntype: fact\nsources:\n  - http://x/y\n  - 2026-01-01T00:00:00Z\n---\n',
    );
    expect(frontmatter.sources).toEqual(['http://x/y', '2026-01-01T00:00:00Z']);
    expect(raw).toEqual({});
    expect(issues).toEqual([]);
  });

  it('reads an inner block key with no value as an empty list (§11.2 rule 1)', () => {
    const { frontmatter, raw, issues } = parseFrontmatter(
      '---\ntype: fact\nexecutor:\n  resource: x\n  note:\n---\n',
    );
    expect(frontmatter.executor).toEqual({ resource: 'x', note: [] });
    expect(raw).toEqual({});
    expect(issues).toEqual([]);
  });

  it('captures a block-scalar indicator on its own line with its body as raw, reason block_scalar', () => {
    const piped = parseFrontmatter('---\ntype: fact\ndesc:\n  |\n  line one\nstatus: kept\n---\n');
    expect(piped.frontmatter.desc).toBeUndefined();
    expect(piped.frontmatter.status).toBe('kept');
    expect(piped.raw.desc).toBe('desc:\n  |\n  line one');
    expect(piped.issues).toEqual([{ key: 'desc', reason: 'block_scalar' }]);
    const folded = parseFrontmatter('---\ntype: fact\ndesc:\n  >\n  folded text\n---\n');
    expect(folded.frontmatter.desc).toBeUndefined();
    expect(folded.raw.desc).toBe('desc:\n  >\n  folded text');
    expect(folded.issues).toEqual([{ key: 'desc', reason: 'block_scalar' }]);
  });

  it('hands a block line whose flow value nests past the bound back as raw with nested_too_deep', () => {
    // Refinement 36: a block is representable only if the serializer can write
    // its value — one level below the block-opening key is already the budget.
    const result = parseFrontmatter('---\ntype: fact\nouter:\n  x: { a: { b: 1 } }\nstatus: kept\n---\n');
    expect(result.frontmatter.outer).toBeUndefined();
    expect(result.frontmatter.status).toBe('kept');
    expect(result.raw.outer).toBe('outer:\n  x: { a: { b: 1 } }');
    expect(result.issues).toEqual([{ key: 'outer', reason: 'nested_too_deep' }]);
  });

  it('hands a block that does not hold one indentation back as raw with nested_too_deep (not guessed at)', () => {
    const result = parseFrontmatter('---\ntype: fact\nouter:\n  a: 1\n    b: 2\n---\n');
    expect(result.frontmatter.outer).toBeUndefined();
    expect(result.raw.outer).toBe('outer:\n  a: 1\n    b: 2');
    expect(result.issues).toEqual([{ key: 'outer', reason: 'nested_too_deep' }]);
  });

  it('sends a block-list item carrying an anchor to issues only — no list, no raw', () => {
    const result = parseFrontmatter('---\ntype: fact\ntags:\n  - &a x\nstatus: kept\n---\n');
    expect(result.frontmatter.tags).toBeUndefined();
    expect('tags' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'tags', reason: 'anchor_or_alias' }]);
    expect(result.frontmatter.status).toBe('kept');
  });

  it('sends a block-list mapping item whose value carries an anchor to issues only', () => {
    const result = parseFrontmatter('---\ntype: fact\nsources:\n  - id: *a\n    resource: https://x\n---\n');
    expect(result.frontmatter.sources).toBeUndefined();
    expect('sources' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'sources', reason: 'anchor_or_alias' }]);
  });

  it('sends a block mapping line carrying an anchor to issues only', () => {
    const result = parseFrontmatter('---\ntype: fact\nexecutor:\n  resource: &a bq://x\n---\n');
    expect(result.frontmatter.executor).toBeUndefined();
    expect('executor' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'executor', reason: 'anchor_or_alias' }]);
  });

  it('§A3f exactness is a top-level check: an inexact scalar inside a flow value gets no raw entry (ruled final)', () => {
    const { frontmatter, raw, issues } = parseFrontmatter('---\ntype: fact\nx: [1.10]\n---\n');
    expect(frontmatter.x).toEqual([1.1]);
    expect(raw).toEqual({});
    expect(issues).toEqual([]);
  });

  it('rejects an alias two spaces deep inside a flow (`[  *x ]`) to issues only', () => {
    // Carry-over from T3 review: node-start detection must allow any amount of
    // whitespace after a flow opener, or a deep alias reads as data.
    const result = parseFrontmatter('---\ntype: fact\nx: [  *x ]\n---\n');
    expect(result.frontmatter.x).toBeUndefined();
    expect('x' in result.raw).toBe(false);
    expect(result.issues).toEqual([{ key: 'x', reason: 'anchor_or_alias' }]);
  });

  it('reads a bare dash glued to an alias as data (`a-*b`), not as an anchor', () => {
    // Carry-over Minor from T3 review: the dash is a node start only at a node
    // boundary; `a-*b` is a plain scalar (refinement 35).
    const { frontmatter, issues, raw } = parseFrontmatter('---\ntype: fact\ntitle: a-*b\n---\n');
    expect(frontmatter.title).toBe('a-*b');
    expect(issues).toEqual([]);
    expect(raw).toEqual({});
  });
});

describe('parseFrontmatter — upstream Appendix A computations/revenue.md (composite per refinement 45)', () => {
  // The upstream OKF v0.3 spec's Appendix A file, with §5.4's commented
  // `status` line and §5.5's commented `stale_after` line substituted.
  const revenue = [
    '---',
    'type: Attested Computation',
    'title: Revenue for fiscal year',
    'description: Recognized revenue for a fiscal year, per Finance\'s definition.',
    'tags: [finance, revenue]',
    'status: stable        # draft | stable | deprecated',
    'runtime: bigquery',
    'parameters:',
    '  - { name: year, type: integer, required: true }',
    'executor:',
    '  resource: /references/skills/run-on-bq.md',
    '  receipt: [job_id, executed_sql, result]',
    'attester:',
    '  resource: /references/attesters/sql-equality.py',
    'generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-20T14:00:00Z" }',
    'verified: { by: "human:ahormati", at: "2026-06-25T09:00:00Z" }',
    'stale_after: "2026-12-31T00:00:00Z"   # content is stale on or after this instant',
    'sources:',
    '  - id: rev-policy',
    '    resource: https://wiki.acme/finance/revenue-recognition',
    '    title: Revenue recognition policy',
    '    author: "team:finance-fpa"',
    '    last_modified: "2026-04-02T00:00:00Z"',
    '  - id: exec-rev-dash',
    '    resource: https://bi.acme.example/dashboards/exec-revenue',
    '    title: Executive revenue dashboard',
    '    author: "team:finance-fpa"',
    '    usage_count: 5000',
    '    last_modified: "2026-06-18T00:00:00Z"',
    'usage_window: { from: "2026-06-01T00:00:00Z", to: "2026-06-30T00:00:00Z" }',
    '---',
    '',
    '# Computation',
    '',
  ].join('\n');

  it('parses with its own title, no top-level resource, and no hoisted keys', () => {
    const result = parseFrontmatter(revenue);
    expect(result.frontmatter.title).toBe('Revenue for fiscal year');
    expect('resource' in result.frontmatter).toBe(false);
    expect(result.raw).toEqual({});
    expect(result.issues).toEqual([]);
  });

  it('reads the commented status and stale_after lines and the block forms', () => {
    const result = parseFrontmatter(revenue);
    expect(result.frontmatter.status).toBe('stable');
    expect(result.frontmatter.stale_after).toBe('2026-12-31T00:00:00Z');
    expect(parseOkfTimestamp(result.frontmatter.stale_after as string)).not.toBeNull();
    expect(result.frontmatter.tags).toEqual(['finance', 'revenue']);
    expect(result.frontmatter.generated).toEqual({
      by: 'reference_agent/gemini-2.5-pro',
      at: '2026-06-20T14:00:00Z',
    });
    expect(result.frontmatter.verified).toEqual({ by: 'human:ahormati', at: '2026-06-25T09:00:00Z' });
    expect(result.frontmatter.usage_window).toEqual({
      from: '2026-06-01T00:00:00Z',
      to: '2026-06-30T00:00:00Z',
    });
  });

  it('reads executor and attester as mappings and parameters as a list of one mapping', () => {
    const { frontmatter } = parseFrontmatter(revenue);
    expect(frontmatter.executor).toEqual({
      resource: '/references/skills/run-on-bq.md',
      receipt: ['job_id', 'executed_sql', 'result'],
    });
    expect(frontmatter.attester).toEqual({ resource: '/references/attesters/sql-equality.py' });
    expect(frontmatter.parameters).toEqual([{ name: 'year', type: 'integer', required: true }]);
  });

  it('reads two sources mappings with their own titles, nothing hoisted', () => {
    const { frontmatter } = parseFrontmatter(revenue);
    expect(frontmatter.sources).toEqual([
      {
        id: 'rev-policy',
        resource: 'https://wiki.acme/finance/revenue-recognition',
        title: 'Revenue recognition policy',
        author: 'team:finance-fpa',
        last_modified: '2026-04-02T00:00:00Z',
      },
      {
        id: 'exec-rev-dash',
        resource: 'https://bi.acme.example/dashboards/exec-revenue',
        title: 'Executive revenue dashboard',
        author: 'team:finance-fpa',
        usage_count: 5000,
        last_modified: '2026-06-18T00:00:00Z',
      },
    ]);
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

describe('parseFrontmatter — §A3a comments inside block collections + §A3c item depth (review 2026-12-04)', () => {
  it('a standalone comment between column-0 block items keeps every item', () => {
    const { frontmatter, issues, raw } = parseFrontmatter(
      '---\nokf_version: 0.2\nprofile: llm-wiki/2\ntags:\n- alpha\n# note\n- beta\n---\n',
    );
    expect(frontmatter.tags).toEqual(['alpha', 'beta']);
    expect(issues).toEqual([]);
    expect(raw).toEqual({});
  });

  it('a nested-array item past the serializer bound is handed back raw, and the handback re-serializes', () => {
    const { frontmatter, issues, raw } = parseFrontmatter(
      '---\nokf_version: 0.2\nprofile: llm-wiki/3\nx-data:\n  - [[alpha]]\n---\n',
    );
    expect(frontmatter['x-data']).toBeUndefined();
    expect(raw['x-data']).toContain('[[alpha]]');
    expect(issues.some((i) => i.key === 'x-data')).toBe(true);
    expect(() => serializeFrontmatter(frontmatter, { rawBlocks: Object.values(raw) })).not.toThrow();
  });

  it('scalar and one-level array items still parse and round-trip', () => {
    const { frontmatter } = parseFrontmatter('---\nxs:\n  - alpha\n  - [a, b]\n---\n');
    expect(frontmatter.xs).toEqual(['alpha', ['a', 'b']]);
    expect(() => serializeFrontmatter(frontmatter)).not.toThrow();
  });

  it('§A3e (T4-R1 M1): an anchor on a nested line routes the key to issues only, never raw', () => {
    const { frontmatter, issues, raw } = parseFrontmatter(
      '---\nk:\n  a:\n    b: &x 1\n  c: *x\n---\n',
    );
    expect(frontmatter.k).toBeUndefined();
    expect(raw.k).toBeUndefined();
    expect(issues).toEqual([{ key: 'k', reason: 'anchor_or_alias' }]);
  });

  it('§A3e (T4-R1 M1): an alias on a flow continuation line is never handed back raw', () => {
    const { frontmatter, issues, raw } = parseFrontmatter('---\nk: [ a,\n  *al ]\n---\n');
    expect(frontmatter.k).toBeUndefined();
    expect(raw.k).toBeUndefined();
    expect(issues.some((i) => i.key === 'k' && i.reason === 'anchor_or_alias')).toBe(true);
  });

  it('§A3e exception (T4-R1 M1): a block scalar keeps anchored content verbatim', () => {
    const { frontmatter, issues, raw } = parseFrontmatter('---\nk: >\n  &x anchored text\n---\n');
    expect(frontmatter.k).toBeUndefined();
    expect(raw.k).toContain('&x');
    expect(issues).toEqual([{ key: 'k', reason: 'block_scalar' }]);
  });

  it('T4-R1 m4: single-quoted backslashes are data in flow scanning', () => {
    const { frontmatter, issues } = parseFrontmatter(
      "---\nxs: [ { resource: 'C:\\docs\\' } ]\n---\n",
    );
    expect(frontmatter.xs).toEqual([{ resource: 'C:\\docs\\' }]);
    expect(issues).toEqual([]);
  });

  it('T4-R1 m8: an unterminated quoted list item refuses the block (multiline_scalar)', () => {
    const { frontmatter, issues, raw } = parseFrontmatter('---\nxs:\n  - "open\n---\n');
    expect(frontmatter.xs).toBeUndefined();
    expect(raw.xs).toBeDefined();
    expect(issues[0]).toEqual({ key: 'xs', reason: 'multiline_scalar' });
  });

  it('T4-R3 F1: a mid-word apostrophe cannot blind the anchor scan — the reviewer bypass fixture', () => {
    // `it's` used to open a quote span that swallowed the tail, so `&a`
    // never registered and both lines rode the raw handback verbatim.
    const { frontmatter, issues, raw } = parseFrontmatter(
      "---\nk: [ it's, &a [ 1, 2 ],\n  b ]\n---\n",
    );
    expect(frontmatter.k).toBeUndefined();
    expect(raw.k).toBeUndefined();
    expect(issues.some((i) => i.key === 'k' && i.reason === 'anchor_or_alias')).toBe(true);
  });

  it('T4-R3 F5: a top-level __proto__ key never reaches frontmatter', () => {
    const { frontmatter } = parseFrontmatter('---\n__proto__:\n  x: 1\n---\n');
    expect(Object.getPrototypeOf(frontmatter)).toBe(Object.prototype);
    // Bracket reads hit Object.prototype's accessor — assert on own-ness.
    expect(Object.prototype.hasOwnProperty.call(frontmatter, '__proto__')).toBe(false);
    // Only the parser's synthesized `type: ''` remains (refinement 44).
    expect(Object.keys(frontmatter)).toEqual(['type']);
  });

  it('T3-tail6: an anchor behind a long tab run is still caught (linear key-tail scan)', () => {
    // Regression pin for the CodeQL js/polynomial-redos fix: the handback
    // scan must find `&x` after repeated tabs, not just parse quickly.
    const { frontmatter, issues, raw } = parseFrontmatter(
      '---\nk:\n' + ' \t'.repeat(2000) + 'b: &x 1\n---\n',
    );
    expect(frontmatter.k).toBeUndefined();
    expect(raw.k).toBeUndefined();
    expect(issues.some((i) => i.key === 'k' && i.reason === 'anchor_or_alias')).toBe(true);
  });
});

describe('#521 writer/parser round-trip matrix', () => {
  // Every value the writer emits must come back deep-equal with zero issues,
  // or the writer must have thrown. Byte-identity is pinned only for
  // hazard-free shapes (the writer legitimately re-escapes hazard characters).
  const HAZARD_VALUES: [string, string][] = [
    ['apostrophe', "Bob's review"],
    ['double quote', 'He said "hi"'],
    ['backslash', 'a\\b'],
    ['colon', 'a:b'],
    ['comma', 'a,b'],
    ['open brace', 'a{b'],
    ['close brace', 'a}b'],
    ['open bracket', 'a[b'],
    ['close bracket', 'a]b'],
    ['hash', 'a #b'],
    ['leading whitespace', '  padded'],
    ['trailing whitespace', 'padded  '],
    ['newline', 'line1\nline2'],
    ['carriage return', 'line1\rline2'],
    ['tab', 'a\tb'],
    ['NUL control', 'a\x00b'],
    ['unit separator (U+001F)', 'a\x1Fb'],
    ['NEL (U+0085)', 'a\u0085b'],
    ['line separator (U+2028)', 'a\u2028b'],
    ['paragraph separator (U+2029)', 'a\u2029b'],
    // Degenerate forms (review fold, 2026-12-06): the hazard alone.
    ['only apostrophe', "'"],
    ['only double quote', '"'],
    ['only backslash', '\\'],
    ['empty string', ''],
    // Anchor/alias-shaped text (review T3-r1 M1 / T4-r1 M1): ordinary
    // markdown that the parser's node-start scan rejects when bare.
    ['alias after dash', 'Notes - *draft*'],
    ['alias after comma', 'Q3 plan, *tentative*'],
    ['anchor after comma', 'Sales, &Marketing'],
    ['alias after bracket', 'see [ *x'],
    // Full C1 range + noncharacters (review T3-r1 m3 / T4-r1 m6)
    ['C1 control (U+0082)', 'a\u0082b'],
    ['noncharacter (U+FFFE)', 'a\ufffeb'],
    ['noncharacter (U+FFFF)', 'a\uffffb'],
    ['C1 boundary (U+0080)', 'a\u0080b'],
    ['C1 boundary (U+009F)', 'a\u009fb'],
  ];

  function expectRoundTrip(fm: Record<string, unknown>, label?: string): void {
    const serialized = serializeFrontmatter(fm as any);
    const { frontmatter, issues } = parseFrontmatter(serialized);
    expect(issues, `issues for ${label ?? JSON.stringify(fm)}`).toEqual([]);
    expect(frontmatter, `round-trip for ${label ?? JSON.stringify(fm)}`).toEqual(fm);
  }

  it('round-trips every hazard character as a top-level scalar', () => {
    for (const [name, v] of HAZARD_VALUES) {
      expectRoundTrip({ type: 'fact', note: v }, `top-level scalar: ${name}`);
    }
  });

  it('round-trips every hazard character inside a flow mapping value', () => {
    for (const [name, v] of HAZARD_VALUES) {
      expectRoundTrip({ type: 'fact', meta: { note: v, by: 'human:bob' } }, `flow mapping value: ${name}`);
    }
  });

  it('round-trips every hazard character inside a BLOCK LIST item', () => {
    // An all-scalar top-level array serializes as a block list, not a flow
    // sequence (review T3-r1 M2 / T4-r1 m1 — the old name claimed flow).
    for (const [name, v] of HAZARD_VALUES) {
      expectRoundTrip({ type: 'fact', tags: [v, 'plain'] }, `block list item: ${name}`);
    }
  });

  it('round-trips every hazard character inside a real FLOW SEQUENCE item (nested in a mapping)', () => {
    for (const [name, v] of HAZARD_VALUES) {
      expectRoundTrip({ type: 'fact', meta: { tags: [v, 'plain'] } }, `flow sequence item: ${name}`);
    }
  });

  it('round-trips every hazard character inside a real FLOW SEQUENCE item (mixed array)', () => {
    // A scalar+mapping array forces flow form at the top level.
    for (const [name, v] of HAZARD_VALUES) {
      expectRoundTrip({ type: 'fact', mixed: [v, { k: 1 }] }, `mixed flow sequence: ${name}`);
    }
  });

  it('round-trips every hazard character as a flow mapping KEY', () => {
    const keys = [',', 'a,b', '{', '}', '[', ']', '#', ':', '"', "'", '\\', 'a b', '2026-01-01T00:00:00.000Z', 'null', 'true', '5', 'a\x01b', 'a\nb', 'a ', 'a\u0082b', 'x, *y'];
    for (const k of keys) {
      expectRoundTrip({ type: 'fact', meta: { [k]: 1, plain: 'x' } });
    }
  });

  it('round-trips every hazard character as a TOP-LEVEL key', () => {
    const keys = ['a,b', 'a{b', 'a}b', 'a[b', 'a]b', 'a:b', 'a"b', "a'b", 'a\\b', 'a b', '2026-01-01T00:00:00.000Z', 'null', 'true', '5', 'a\x01b', 'a\nb', 'a\u0082b', 'x, *y'];
    for (const k of keys) {
      expectRoundTrip({ type: 'fact', [k]: 1 });
    }
  });

  it('round-trips the #521 reproduction shape (verified-style array of mappings)', () => {
    expectRoundTrip({
      type: 'fact',
      okf_verified: [{ by: 'human:bob', at: '2026-01-01T00:00:00.000Z', note: "Bob's review", 'a,b': 1 }],
    });
  });

  it('escapes control characters — no raw C0/NEL/line-separator bytes in the output', () => {
    const serialized = serializeFrontmatter({ type: 'fact', note: 'a\x00b\u0085c\u2028d' } as any);
    expect(serialized).not.toMatch(/[\x00\u0085\u2028]/);
    expectRoundTrip({ type: 'fact', note: 'a\x00b\u0085c\u2028d' });
  });

  it('throws explicitly on non-finite numbers instead of emitting a lossy literal', () => {
    expect(() => serializeFrontmatter({ type: 'fact', n: NaN } as any)).toThrow(/non-finite/);
    expect(() => serializeFrontmatter({ type: 'fact', n: Infinity } as any)).toThrow(/non-finite/);
    expect(() => serializeFrontmatter({ type: 'fact', n: -Infinity } as any)).toThrow(/non-finite/);
    // Keyed: the message names the offending key (review T4-r1 m2)
    expect(() => serializeFrontmatter({ type: 'fact', meta: { n: NaN } } as any)).toThrow(/key "n"/);
    // Sequence items inherit the key they sit under (review T4-r3 m7)
    expect(() => serializeFrontmatter({ type: 'fact', tags: [NaN] } as any)).toThrow(/key "tags"/);
  });

  it('a foreign non-finite scalar PARSES back — exactness handback, never a throw (review T4-r1 B1)', () => {
    for (const [line, expected] of [['n: 1e999', Infinity], ['n: -1e999', -Infinity], [`n: ${'9'.repeat(400)}`, Infinity]] as const) {
      const { frontmatter, raw, issues } = parseFrontmatter(`---\ntype: fact\n${line}\n---\n`);
      expect(issues, `issues for ${line}`).toEqual([]);
      // Main parity: the parsed (lossy) value stays in frontmatter AND the
      // original line is handed back raw — only the THROW is new and removed.
      expect(frontmatter['n'], `frontmatter for ${line}`).toBe(expected);
      expect(raw['n'], `raw handback for ${line}`).toBe(line);
    }
  });

  it('hazard-free shapes stay byte-identical (no over-quoting)', () => {
    expect(serializeFrontmatter({ type: 'fact', x: 'plain', n: 5, ok: true, empty: null } as any))
      .toBe('---\ntype: fact\nx: plain\nn: 5\nok: true\nempty: null\n---\n');
  });
});
