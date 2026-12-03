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
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}
