import { describe, it, expect } from 'vitest';
import { buildIndexMd, buildRootIndexMd, parseRootIndexMd } from '../src/index-md';

describe('buildIndexMd', () => {
  it('renders multiple sections with entries with and without description', () => {
    const result = buildIndexMd([
      {
        heading: 'Facts',
        entries: [
          { path: 'facts/a.md', title: 'A', description: 'desc A' },
          { path: 'facts/b.md', title: 'B' },
        ],
      },
      { heading: 'Tasks', entries: [] },
    ]);
    expect(result).toBe(
      '## Facts\n\n* [A](facts/a.md) - desc A\n* [B](facts/b.md)\n\n## Tasks\n'
    );
  });

  it('renders an empty string for an empty sections list', () => {
    expect(buildIndexMd([])).toBe('');
  });
});

describe('buildRootIndexMd — builder-owned keys in raw metadata (review 2026-12-04)', () => {
  it('parseRootIndexMd excludes okf_version from the raw slot on a fidelity handback', () => {
    const p = parseRootIndexMd('---\nokf_version: 0.20\nprofile: llm-wiki/3\n---\n');
    // T4-R1 m2: the verbatim source text is authoritative — the float form
    // would read "0.2" and reclassify the bundle.
    expect(p.okf_version).toBe('0.20');
    expect(p.metadata['x-llm-wiki-raw']).toBeUndefined();
    // The parser-level handback itself is intact; the ownership rule lives here.
    expect(p.raw['okf_version']).toBeDefined();
  });

  it('T4-R1 m2: okf_version: 1.0 keeps its verbatim text (a float read gives "1", no version)', () => {
    const p = parseRootIndexMd('---\nokf_version: 1.0\n---\n');
    expect(p.okf_version).toBe('1.0');
  });

  it('buildRootIndexMd drops builder-owned lines from raw blocks and keeps genuine metadata', () => {
    const out = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      bundleMetadata: {
        'x-llm-wiki-raw': {
          okf_version: 'okf_version: 0.20',
          description: 'description: folded prose kept',
        },
      },
    });
    expect(out).toContain('description: folded prose kept');
    expect((out.match(/okf_version/g) || []).length).toBe(1);
  });

  it('T4-R1 m6: the owned-key match binds key: with no space, a bare key: at EOL, and caller rawBlocks', () => {
    const out = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      rawBlocks: ['okf_version:"9"', 'okf_version:', 'description: kept'],
      bundleMetadata: { 'x-llm-wiki-raw': { profile: 'profile: spoofed' } },
    });
    expect(out).toContain('description: kept');
    expect(out).not.toContain('okf_version:"9"');
    expect(out).not.toContain('profile: spoofed');
    expect((out.match(/okf_version/g) || []).length).toBe(1);
  });

  it('T4-R1 m1: a raw handback (folded description) fills the derived slot without a reserved_key issue', () => {
    const p = parseRootIndexMd('---\nokf_version: 0.2\nprofile: llm-wiki/2\ndescription: >\n  folded prose\n---\n');
    expect(p.metadata['x-llm-wiki-raw']).toBeDefined();
    // The parse's own `block_scalar` issue is expected; what must NOT happen
    // is the derived slot being mistaken for a wire key (reserved_key).
    expect(p.issues.filter((i) => i.reason === 'reserved_key')).toEqual([]);
  });

  it('T4-R1 m1: a literal wire x-llm-wiki-raw key is dropped from metadata and reported reserved_key', () => {
    const p = parseRootIndexMd('---\nokf_version: 0.2\nx-llm-wiki-raw: hello\n---\n');
    expect(p.metadata['x-llm-wiki-raw']).toBeUndefined();
    expect(p.issues).toEqual([{ key: 'x-llm-wiki-raw', reason: 'reserved_key' }]);
  });
});

describe('buildRootIndexMd', () => {
  it('wraps the body in a frontmatter block containing only okf_version', () => {
    const result = buildRootIndexMd('0.1', [
      { heading: 'Entities', entries: [{ path: 'entities/alice/index.md', title: 'alice' }] },
    ]);
    expect(result).toBe(
      '---\nokf_version: "0.1"\n---\n\n## Entities\n\n* [alice](entities/alice/index.md)\n'
    );
  });

  it('escapes special characters in okf_version for valid YAML', () => {
    const result = buildRootIndexMd('0.1"\\evil\n', []);
    expect(result).toBe('---\nokf_version: "0.1\\"\\\\evil\\n"\n---\n\n');
  });

  it('emits profile key when provided', () => {
    const result = buildRootIndexMd('0.1', [], { profile: 'llm-wiki/1' });
    expect(result).toBe('---\nokf_version: "0.1"\nprofile: llm-wiki/1\n---\n\n');
  });

  it('emits bundleMetadata keys verbatim after okf_version and profile', () => {
    const result = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      bundleMetadata: { 'x-generator': 'hand', 'x-count': 2 },
    });
    expect(result).toBe('---\nokf_version: "0.3"\nprofile: llm-wiki/3\nx-generator: hand\nx-count: 2\n---\n\n');
  });

  it('never takes okf_version or profile from bundleMetadata', () => {
    const result = buildRootIndexMd('0.2', [], {
      profile: 'llm-wiki/2',
      bundleMetadata: { okf_version: '9.9', profile: 'llm-wiki/3' },
    });
    expect(result).toBe('---\nokf_version: "0.2"\nprofile: llm-wiki/2\n---\n\n');
  });

  it('writes the reserved x-llm-wiki-raw slot verbatim after the metadata keys on llm-wiki/3', () => {
    const result = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      bundleMetadata: { 'x-llm-wiki-raw': { description: 'description: >\n  folded text' } },
    });
    expect(result).toBe('---\nokf_version: "0.3"\nprofile: llm-wiki/3\ndescription: >\n  folded text\n---\n\n');
  });

  it('strips the reserved x-llm-wiki-raw slot on older profiles (owner note 1)', () => {
    const bundleMetadata = { 'x-llm-wiki-raw': { description: 'description: >\n  folded text' } };
    for (const profile of [undefined, 'llm-wiki/1', 'llm-wiki/2'] as const) {
      const result = buildRootIndexMd('0.1', [], { profile, bundleMetadata });
      expect(result).not.toContain('x-llm-wiki-raw');
      expect(result).not.toContain('description');
    }
  });

  it('writes rawBlocks option entries verbatim after the metadata keys', () => {
    const result = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      bundleMetadata: { 'x-a': 1 },
      rawBlocks: ['x-raw: |', '  lines'],
    });
    expect(result).toBe('---\nokf_version: "0.3"\nprofile: llm-wiki/3\nx-a: 1\nx-raw: |\n  lines\n---\n\n');
  });
});

describe('parseRootIndexMd', () => {
  it('reads okf_version and profile', () => {
    const content = buildRootIndexMd('0.1', [], { profile: 'llm-wiki/1' });
    expect(parseRootIndexMd(content)).toEqual({
      okf_version: '0.1',
      profile: 'llm-wiki/1',
      metadata: {},
      raw: {},
      issues: [],
    });
  });

  it('returns undefined profile for legacy bundles', () => {
    const content = buildRootIndexMd('0.1', []);
    expect(parseRootIndexMd(content)).toEqual({
      okf_version: '0.1',
      profile: undefined,
      metadata: {},
      raw: {},
      issues: [],
    });
  });

  it('holds every metadata key except okf_version, profile and the synthesized empty type', () => {
    const content = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      bundleMetadata: { 'x-generator': 'hand' },
    });
    const parsed = parseRootIndexMd(content);
    expect('type' in parsed.metadata).toBe(false);
    expect(parsed.metadata).toEqual({ 'x-generator': 'hand' });
    // Re-export from the stored metadata gains no type key either (refinement 44).
    expect(buildRootIndexMd('0.3', [], { profile: 'llm-wiki/3', bundleMetadata: parsed.metadata })).not.toContain(
      'type',
    );
  });

  it('round-trips metadata including x- keys byte-equal', () => {
    const built = buildRootIndexMd('0.3', [], {
      profile: 'llm-wiki/3',
      bundleMetadata: { 'x-generator': 'hand', 'x-count': 2 },
    });
    const parsed = parseRootIndexMd(built);
    expect(parsed.metadata).toEqual({ 'x-generator': 'hand', 'x-count': 2 });
    expect(parsed.issues).toEqual([]);
    expect(buildRootIndexMd('0.3', [], { profile: 'llm-wiki/3', bundleMetadata: parsed.metadata })).toBe(built);
  });

  it('round-trips a root description: > byte-equal via the raw slot on v3', () => {
    const rawBlock = 'description: >\n  A folded description\n  continued here.';
    const content = [
      '---',
      'okf_version: "0.3"',
      'profile: llm-wiki/3',
      'x-generator: test',
      rawBlock,
      '---',
      '',
      '## Entities',
      '',
      '* [alice](entities/alice/index.md)',
      '',
    ].join('\n');
    const parsed = parseRootIndexMd(content);
    expect(parsed.okf_version).toBe('0.3');
    expect(parsed.profile).toBe('llm-wiki/3');
    expect(parsed.raw).toEqual({ description: rawBlock });
    expect(parsed.metadata['x-llm-wiki-raw']).toEqual({ description: rawBlock });
    expect(parsed.issues).toEqual([{ key: 'description', reason: 'block_scalar' }]);
    expect(
      buildRootIndexMd(
        '0.3',
        [{ heading: 'Entities', entries: [{ path: 'entities/alice/index.md', title: 'alice' }] }],
        { profile: 'llm-wiki/3', bundleMetadata: parsed.metadata },
      ),
    ).toBe(content);
  });

  it('drops and reports anchors, keeping them out of metadata and raw', () => {
    const parsed = parseRootIndexMd('---\nokf_version: "0.3"\ndescription: &a x\n---\n\n');
    expect(parsed.issues).toEqual([{ key: 'description', reason: 'anchor_or_alias' }]);
    expect(parsed.metadata).toEqual({});
    expect(parsed.raw).toEqual({});
    expect(parsed.okf_version).toBe('0.3');
  });
});
