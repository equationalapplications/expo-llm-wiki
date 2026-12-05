import { describe, it, expect } from 'vitest';
import {
  deriveTrustTier,
  isStaleAfter,
  parseVerifiedFlexible,
  parseSourcesFlexible,
  formatSourcesJson,
  formatVerifiedJson,
  latestVerified,
  parseCitationsList,
} from '../src/v02-helpers';

describe('deriveTrustTier', () => {
  it('returns unverified for undefined / empty', () => {
    expect(deriveTrustTier(undefined)).toBe('unverified');
    expect(deriveTrustTier([])).toBe('unverified');
  });
  it('returns machine-confirmed for agent or process verifier', () => {
    expect(deriveTrustTier([{ by: 'reference_agent/gemini-2.5-pro', at: '2026-01-01T00:00:00Z' }])).toBe('machine-confirmed');
    expect(deriveTrustTier([{ by: 'process:finance-nightly', at: '2026-01-01T00:00:00Z' }])).toBe('machine-confirmed');
  });
  it('returns human-reviewed for any human:* verifier', () => {
    expect(deriveTrustTier([{ by: 'human:ahormati', at: '2026-01-01T00:00:00Z' }])).toBe('human-reviewed');
  });
  it('human tier is sticky — appended machine verifications do not downgrade', () => {
    expect(
      deriveTrustTier([
        { by: 'human:ahormati', at: '2026-01-01T00:00:00Z' },
        { by: 'process:cron-nightly', at: '2026-02-01T00:00:00Z' },
      ]),
    ).toBe('human-reviewed');
  });
  // --- OKF v0.3 §5.3 currency window (spec okf-v03 §A2, ruling R2) ---
  it('1-arg calls keep the sticky rule exactly (R2 regression)', () => {
    expect(
      deriveTrustTier([
        { by: 'human:ahormati', at: '2026-01-01T00:00:00Z' },
        { by: 'process:librarian', at: '2026-06-01T00:00:00Z' },
      ]),
    ).toBe('human-reviewed');
    expect(deriveTrustTier([{ by: 'human:x' } as never])).toBe('human-reviewed'); // no at — sticky rule never read it
  });
  it('a human event current at/after generatedAt confers human-reviewed (>= comparison)', () => {
    const gen = new Date('2026-06-01T00:00:00Z').getTime();
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-01T00:00:00Z' }], gen)).toBe('human-reviewed');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], gen)).toBe('human-reviewed');
  });
  it('a human event before generatedAt stops counting after an agent rewrite (the §5.3 example)', () => {
    const gen = new Date('2026-06-01T12:00:00Z').getTime(); // librarian rewrote at 12:00
    expect(
      deriveTrustTier(
        [
          { by: 'human:ahormati', at: '2026-06-01T10:00:00Z' }, // verified the old text
          { by: 'process:llm-wiki', at: '2026-06-01T14:00:00Z' },
        ],
        gen,
      ),
    ).toBe('machine-confirmed');
  });
  it('an event whose at does not parse is ignored for tiering — unverified when nothing is current', () => {
    const gen = new Date('2026-06-01T00:00:00Z').getTime();
    expect(deriveTrustTier([{ by: 'human:x', at: 'not-a-date' }], gen)).toBe('unverified');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-01-01T00:00:00' }, { by: 'process:y', at: '2026-06-02T00:00:00Z' }], gen)).toBe('machine-confirmed'); // offset-less
  });
  it('an unreadable generatedAt string means no event is current — the tier goes down to unverified', () => {
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], 'garbage')).toBe('unverified');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], '2026-06-02T00:00:00')).toBe('unverified'); // offset-less
  });
  it('accepts a bare mapping for verified (§11.2 rule 2)', () => {
    expect(deriveTrustTier({ by: 'human:x', at: '2026-01-01T00:00:00Z' })).toBe('human-reviewed');
    expect(deriveTrustTier({ by: 'agent/a', at: '2026-01-01T00:00:00Z' })).toBe('machine-confirmed');
  });
  it('accepts a parseable generatedAt string', () => {
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], '2026-06-01T00:00:00Z')).toBe('human-reviewed');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-05-02T00:00:00Z' }], '2026-06-01T00:00:00Z')).toBe('unverified');
  });
});

// --- #510: corrupt okf_verified elements — owner pin 2026-12-04: guard ALL
// non-plain-object elements (v !== null && typeof v === 'object' &&
// !Array.isArray(v)), both branches; [null], [42], [[]] never throw or misread. ---
describe('deriveTrustTier — corrupt okf_verified elements (#510)', () => {
  // Pinned timestamps: the cutoff is 2026-06-01T00:00:00Z; the current event
  // sits at it (+1ms), the stale event half a year earlier.
  const gen = new Date('2026-06-01T00:00:00Z').getTime();
  const currentHuman = { by: 'human:x', at: '2026-06-01T00:00:00.001Z' };
  const staleHuman = { by: 'human:old', at: '2026-01-01T00:00:00Z' };

  it('restricted branch: corrupt-only arrays never throw and read unverified', () => {
    expect(deriveTrustTier([null] as never, gen)).toBe('unverified');
    expect(deriveTrustTier([42] as never, gen)).toBe('unverified');
    expect(deriveTrustTier([[]] as never, gen)).toBe('unverified');
  });

  it('unrestricted branch: corrupt-only arrays read unverified, not machine-confirmed', () => {
    expect(deriveTrustTier([null] as never)).toBe('unverified');
    expect(deriveTrustTier([42] as never)).toBe('unverified');
    expect(deriveTrustTier([[]] as never)).toBe('unverified');
  });

  it('mixed arrays: corrupt elements are dropped, valid events still tier', () => {
    expect(deriveTrustTier([null, currentHuman] as never, gen)).toBe('human-reviewed');
    expect(deriveTrustTier([null, staleHuman] as never, gen)).toBe('unverified'); // only a stale event remains
    expect(deriveTrustTier([42, staleHuman] as never)).toBe('human-reviewed');
  });

  it('a plain object still counts as an event even without by/at (owner predicate keeps {})', () => {
    expect(deriveTrustTier([{}] as never)).toBe('machine-confirmed');
    expect(deriveTrustTier([{ by: 123 }] as never)).toBe('machine-confirmed'); // non-string by is not human
  });

  it('bare non-array non-object verified reads unverified (no bogus single event)', () => {
    expect(deriveTrustTier('x' as never)).toBe('unverified');
    expect(deriveTrustTier(42 as never)).toBe('unverified');
  });
});

describe('isStaleAfter', () => {
  it('null never stale', () => {
    expect(isStaleAfter(null, 1_700_000_000_000)).toBe(false);
  });
  it('accepts YYYY-MM-DD string and returns true when today >= stale_after', () => {
    const cutoff = new Date('2026-01-01T00:00:00Z').getTime();
    const before = new Date('2025-12-31T00:00:00Z').getTime();
    const after = new Date('2026-02-01T00:00:00Z').getTime();
    expect(isStaleAfter('2026-01-01', cutoff)).toBe(true); // exactly today == stale
    expect(isStaleAfter('2026-01-01', before)).toBe(false); // before cutoff — not yet stale
    expect(isStaleAfter('2026-01-01', after)).toBe(true); // well past cutoff — stale
  });
  it('accepts epoch ms number', () => {
    const t = new Date('2026-01-01T00:00:00Z').getTime();
    expect(isStaleAfter(t, t + 86_400_000)).toBe(true);
    expect(isStaleAfter(t, t - 1)).toBe(false);
  });
  it('empty and whitespace-only strings are absent — not stale (§11.2 rule 1)', () => {
    expect(isStaleAfter('', 1_700_000_000_000)).toBe(false);
    expect(isStaleAfter('  ', 1_700_000_000_000)).toBe(false);
  });
  it('an RFC 3339 date-time with offset compares as now >= cutoff (§5.5)', () => {
    const cutoff = new Date('2026-01-01T12:00:00+05:30').getTime();
    expect(isStaleAfter('2026-01-01T12:00:00+05:30', cutoff)).toBe(true);
    expect(isStaleAfter('2026-01-01T12:00:00+05:30', cutoff - 1)).toBe(false);
  });
  it('a present-but-unparseable value is STALE — never fresh (§5.5)', () => {
    expect(isStaleAfter('not-a-date', 1_700_000_000_000)).toBe(true);
    expect(isStaleAfter('2026-01-01T00:00:00', 1_700_000_000_000)).toBe(true); // offset-less is invalid
    expect(isStaleAfter(NaN, 1_700_000_000_000)).toBe(true);
    expect(isStaleAfter(undefined as unknown as string, 1_700_000_000_000)).toBe(false); // absent
  });
  it('latestVerified ignores an offset-less at (never "latest")', () => {
    expect(
      latestVerified(
        [
          { by: 'a', at: '2026-01-01T00:00:00' }, // offset-less — invalid
          { by: 'b', at: '2025-01-01T00:00:00Z' },
        ],
        0,
      )?.by,
    ).toBe('b');
  });
});

describe('parseVerifiedFlexible', () => {
  it('returns the array as-is when given a list', () => {
    const list = [{ by: 'a', at: '2026-01-01T00:00:00Z' }, { by: 'b', at: '2026-02-01T00:00:00Z' }];
    expect(parseVerifiedFlexible(list)).toEqual(list);
  });
  it('wraps a bare mapping into a one-element list', () => {
    const mapping = { by: 'human:ahormati', at: '2026-01-01T00:00:00Z' };
    expect(parseVerifiedFlexible(mapping)).toEqual([mapping]);
  });
  it('returns empty list for undefined', () => {
    expect(parseVerifiedFlexible(undefined)).toEqual([]);
  });
  it('returns empty list for unrecognized shape', () => {
    expect(parseVerifiedFlexible('not-a-shape' as any)).toEqual([]);
  });
});

// --- OKF v0.3 §A4: parseSourcesFlexible (spec okf-v03 §A4, refinement 26) ---
describe('parseSourcesFlexible', () => {
  it('wraps a bare mapping into a one-source list (§11.2 rule 2)', () => {
    const mapping = { resource: 'https://example.com/a', title: 'Example' };
    expect(parseSourcesFlexible(mapping)).toEqual({ sources: [mapping], ignored: 0 });
  });
  it('keeps list entries that are mappings with a non-empty string resource, in order', () => {
    const a = { resource: 'https://example.com/a' };
    const b = { resource: './facts/b.md', usage_count: 3 };
    expect(parseSourcesFlexible([a, b])).toEqual({ sources: [a, b], ignored: 0 });
  });
  it('ignores and counts a string entry (§11.2 rule 3)', () => {
    expect(parseSourcesFlexible(['https://example.com/a'])).toEqual({ sources: [], ignored: 1 });
  });
  it('ignores and counts an entry without resource (§5.1 REQUIRED)', () => {
    expect(parseSourcesFlexible([{ title: 'no resource' }])).toEqual({ sources: [], ignored: 1 });
  });
  it('ignores and counts an entry whose resource is empty or not a string', () => {
    expect(parseSourcesFlexible([{ resource: '' }])).toEqual({ sources: [], ignored: 1 });
    expect(parseSourcesFlexible([{ resource: 42 }])).toEqual({ sources: [], ignored: 1 });
  });
  it('counts every ignored entry in a mixed list', () => {
    const good = { resource: 'https://example.com/a' };
    expect(parseSourcesFlexible(['x', good, { title: 'n' }, null, good])).toEqual({
      sources: [good, good],
      ignored: 3,
    });
  });
  it('a bare mapping without a valid resource is the one item — ignored and counted', () => {
    expect(parseSourcesFlexible({ title: 'no resource' })).toEqual({ sources: [], ignored: 1 });
  });
  it('keeps the full entry object — extras are not stripped (refinement 47)', () => {
    const entry = { resource: 'https://example.com/a', x_custom: 'kept' };
    const { sources } = parseSourcesFlexible([entry]);
    expect(sources[0]).toBe(entry);
  });
  it('[] stays empty', () => {
    expect(parseSourcesFlexible([])).toEqual({ sources: [], ignored: 0 });
  });
  it('null / undefined / non-object shapes are absent — nothing ignored', () => {
    expect(parseSourcesFlexible(null)).toEqual({ sources: [], ignored: 0 });
    expect(parseSourcesFlexible(undefined)).toEqual({ sources: [], ignored: 0 });
    expect(parseSourcesFlexible('junk' as any)).toEqual({ sources: [], ignored: 0 });
    expect(parseSourcesFlexible(42 as any)).toEqual({ sources: [], ignored: 0 });
  });
});

describe('formatVerifiedJson', () => {
  it('produces JSON sorted by at ASC (latest last)', () => {
    const json = formatVerifiedJson([
      { by: 'b', at: '2026-02-01T00:00:00Z' },
      { by: 'a', at: '2026-01-01T00:00:00Z' },
    ]);
    expect(JSON.parse(json)).toEqual([
      { by: 'a', at: '2026-01-01T00:00:00Z' },
      { by: 'b', at: '2026-02-01T00:00:00Z' },
    ]);
  });
  it('skips non-plain-object elements instead of throwing (#510)', () => {
    const json = formatVerifiedJson([null, { by: 'a', at: '2026-01-01T00:00:00Z' }] as never);
    expect(JSON.parse(json)).toEqual([{ by: 'a', at: '2026-01-01T00:00:00Z' }]);
  });
});

describe('formatSourcesJson', () => {
  it('folds sharedWindow into entries that lack usage_window', () => {
    const shared = { from: '2026-01-01', to: '2026-12-31' };
    const json = formatSourcesJson(
      [{ resource: 'https://example.com' }, { resource: 'https://other.com', usage_window: { from: '2025-01-01', to: '2025-12-31' } }],
      shared,
    );
    const parsed = JSON.parse(json);
    expect(parsed[0].usage_window).toEqual(shared);
    expect(parsed[1].usage_window).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });
});

describe('latestVerified', () => {
  it('returns null for empty / undefined', () => {
    expect(latestVerified(undefined, new Date('2026-01-01T00:00:00Z').getTime())).toBeNull();
    expect(latestVerified([], new Date('2026-01-01T00:00:00Z').getTime())).toBeNull();
  });
  it('returns the verifier with the latest at as epoch ms', () => {
    const now = new Date('2026-06-01T00:00:00Z').getTime();
    expect(
      latestVerified(
        [
          { by: 'a', at: '2026-01-01T00:00:00Z' },
          { by: 'b', at: '2026-05-01T00:00:00Z' },
        ],
        now,
      ),
    ).toEqual({ by: 'b', at: new Date('2026-05-01T00:00:00Z').getTime() });
  });
  it('skips corrupt elements and still returns the latest valid entry (#510)', () => {
    const now = new Date('2026-06-01T00:00:00Z').getTime();
    expect(
      latestVerified([null, { by: 'a', at: '2026-05-01T00:00:00Z' }] as never, now),
    ).toEqual({ by: 'a', at: new Date('2026-05-01T00:00:00Z').getTime() });
    expect(latestVerified([42, { by: 'b', at: '2026-05-01T00:00:00Z' }] as never, now)?.by).toBe('b');
  });
  it('corrupt-only input returns null, not a throw (#510)', () => {
    expect(latestVerified([null] as never, 0)).toBeNull();
    expect(latestVerified([42] as never, 0)).toBeNull();
    expect(latestVerified([[]] as never, 0)).toBeNull();
  });
});

describe('parseCitationsList', () => {
  it('extracts URLs from a # Citations section', () => {
    const body = 'Some prose.\n\n# Citations\n\n- https://example.com/a\n- https://example.com/b\n\n## Related\n\n- [x](./x.md)';
    expect(parseCitationsList(body)).toEqual(['https://example.com/a', 'https://example.com/b']);
  });
  it('returns empty when # Citations is absent', () => {
    expect(parseCitationsList('No citations here.')).toEqual([]);
  });
  it('skips non-URL lines', () => {
    const body = '# Citations\n\n- https://example.com/a\n- Not a url\n';
    expect(parseCitationsList(body)).toEqual(['https://example.com/a']);
  });
});