import { describe, it, expect } from 'vitest';
import {
  deriveTrustTier,
  isStaleAfter,
  parseVerifiedFlexible,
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
  it('an event whose at does not parse is ignored for tiering (kept as history)', () => {
    const gen = new Date('2026-06-01T00:00:00Z').getTime();
    expect(deriveTrustTier([{ by: 'human:x', at: 'not-a-date' }], gen)).toBe('machine-confirmed');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-01-01T00:00:00' }, { by: 'process:y', at: '2026-06-02T00:00:00Z' }], gen)).toBe('machine-confirmed'); // offset-less
  });
  it('an unreadable generatedAt string means no event is current — the tier can only go down', () => {
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], 'garbage')).toBe('machine-confirmed');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], '2026-06-02T00:00:00')).toBe('machine-confirmed'); // offset-less
  });
  it('accepts a bare mapping for verified (§11.2 rule 2)', () => {
    expect(deriveTrustTier({ by: 'human:x', at: '2026-01-01T00:00:00Z' })).toBe('human-reviewed');
    expect(deriveTrustTier({ by: 'agent/a', at: '2026-01-01T00:00:00Z' })).toBe('machine-confirmed');
  });
  it('accepts a parseable generatedAt string', () => {
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-06-02T00:00:00Z' }], '2026-06-01T00:00:00Z')).toBe('human-reviewed');
    expect(deriveTrustTier([{ by: 'human:x', at: '2026-05-02T00:00:00Z' }], '2026-06-01T00:00:00Z')).toBe('machine-confirmed');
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