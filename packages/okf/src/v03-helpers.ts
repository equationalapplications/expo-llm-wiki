/**
 * OKF v0.3 timestamp helpers (spec okf-v03 §A1; upstream §5, §13.2).
 *
 * v0.3 §5 accepts exactly two forms: an RFC 3339 date-time WITH an explicit
 * offset, or a date-only `YYYY-MM-DD` (meaning start of that day, UTC). An
 * offset-less date-time (`2026-01-01T00:00:00`) stays invalid — §13.2. Our
 * YAML layer is 1.2 core schema, so quoted and native scalars both arrive
 * here as strings; finite numbers (epoch ms, the stored column form) pass
 * through. Returns epoch ms, or null when unparseable.
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/;

/** Review T4-R1 m5: compute the epoch from the already-captured components
 *  instead of the host's `Date.parse`, which differs across engines on
 *  lowercase `t`/`z` and fraction digits beyond six — the doc comment
 *  promises host independence. Second 60 (RFC 3339 leap second) rolls over
 *  deterministically in Date.UTC. Fraction digits past milliseconds
 *  truncate. */
function epochFromDateTime(dt: RegExpExecArray): number {
  const year = Number(dt[1]);
  const month = Number(dt[2]);
  const day = Number(dt[3]);
  const hour = Number(dt[4]);
  const minute = Number(dt[5]);
  const second = Number(dt[6]);
  const frac = dt[7];
  const fracMs = frac ? Number(frac.slice(1, 4).padEnd(3, '0')) : 0;
  let ms = Date.UTC(year, month - 1, day, hour, minute, second, fracMs);
  const offset = dt[8];
  if (offset[0] === '+' || offset[0] === '-') {
    const sign = offset[0] === '-' ? -1 : 1;
    const oh = Number(offset.slice(1, 3));
    const om = Number(offset.slice(4, 6));
    ms -= sign * (oh * 60 + om) * 60_000;
  }
  return ms;
}

/** Date.UTC silently normalizes calendar-invalid dates (2025-02-29 → 2025-03-01);
 * round-trip back through Date and reject any component that doesn't match. */
function utcDayValid(year: number, month: number, day: number): boolean {
  const ts = Date.UTC(year, month - 1, day);
  const d = new Date(ts);
  return (
    d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month && d.getUTCDate() === day
  );
}

export function parseOkfTimestamp(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (s.length === 0) return null;

  const dateOnly = DATE_ONLY.exec(s);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (!utcDayValid(year, month, day)) return null;
    return Date.UTC(year, month - 1, day);
  }

  const dt = DATE_TIME.exec(s);
  if (!dt) return null;
  const year = Number(dt[1]);
  const month = Number(dt[2]);
  const day = Number(dt[3]);
  const hour = Number(dt[4]);
  const minute = Number(dt[5]);
  const second = Number(dt[6]);
  if (!utcDayValid(year, month, day)) return null;
  if (hour > 23 || minute > 59 || second > 60) return null; // RFC 3339 allows leap second 60
  // Offset component bounds (review T3-tail7 #2): the regex admits `+99:99`,
  // which RFC 3339 does not — an invalid offset must read unparseable (raw /
  // stale), not become a "valid" cutoff.
  const offset = dt[8];
  if (offset[0] !== 'Z' && offset[0] !== 'z') {
    const oh = Number(offset.slice(1, 3));
    const om = Number(offset.slice(4, 6));
    if (oh > 23 || om > 59) return null;
  }
  return epochFromDateTime(dt);
}
