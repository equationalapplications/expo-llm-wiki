import { describe, it, expect } from 'vitest';
import { parseOkfTimestamp } from '../src/v03-helpers';

describe('parseOkfTimestamp', () => {
  it('parses date-only as UTC midnight', () => {
    expect(parseOkfTimestamp('2026-01-01')).toBe(new Date('2026-01-01T00:00:00Z').getTime());
  });

  it('rejects calendar-invalid dates (2025-02-29)', () => {
    expect(parseOkfTimestamp('2025-02-29')).toBeNull();
  });

  it('parses RFC 3339 date-time with Z offset', () => {
    expect(parseOkfTimestamp('2026-06-15T12:00:00Z')).toBe(new Date('2026-06-15T12:00:00Z').getTime());
  });

  it('T3-tail7 #2: an out-of-range timezone offset is unparseable (goes raw / stale)', () => {
    expect(parseOkfTimestamp('2026-01-02T03:04:05+99:99')).toBeNull();
    expect(parseOkfTimestamp('2026-01-02T03:04:05+23:59')).toBe(
      new Date('2026-01-01T03:05:05Z').getTime(),
    );
  });

  it('T3-tail7 #2: parses RFC 3339 date-time with numeric offset (+05:30)', () => {
    expect(parseOkfTimestamp('2026-06-15T12:00:00+05:30')).toBe(
      new Date('2026-06-15T12:00:00+05:30').getTime(),
    );
  });

  it('parses fractional seconds', () => {
    expect(parseOkfTimestamp('2026-06-15T12:00:00.123Z')).toBe(
      new Date('2026-06-15T12:00:00.123Z').getTime(),
    );
  });

  it('T4-R1 m5: lowercase t/z and long fractions compute host-independently', () => {
    expect(parseOkfTimestamp('2026-01-02t03:04:05.123456789z')).toBe(Date.UTC(2026, 0, 2, 3, 4, 5, 123));
    expect(parseOkfTimestamp('2026-06-15T12:00:00+02:00')).toBe(
      new Date('2026-06-15T10:00:00Z').getTime(),
    );
  });

  it('rejects an offset-less date-time (§13.2 keeps it invalid)', () => {
    expect(parseOkfTimestamp('2026-01-01T00:00:00')).toBeNull();
  });

  it('rejects garbage', () => {
    expect(parseOkfTimestamp('not-a-date')).toBeNull();
    expect(parseOkfTimestamp('')).toBeNull();
  });

  it('rejects non-string non-number input', () => {
    expect(parseOkfTimestamp(null)).toBeNull();
    expect(parseOkfTimestamp(undefined)).toBeNull();
    expect(parseOkfTimestamp({})).toBeNull();
    expect(parseOkfTimestamp(['2026-01-01'])).toBeNull();
    expect(parseOkfTimestamp(NaN)).toBeNull();
  });

  it('accepts a finite number as epoch ms (quoted/native equivalence: both arrive as strings at the YAML layer; numbers pass through)', () => {
    const t = new Date('2026-01-01T00:00:00Z').getTime();
    expect(parseOkfTimestamp(t)).toBe(t);
  });
});
