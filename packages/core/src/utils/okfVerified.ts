import type { OkfVerified, OkfVerifiedEntry } from '@equationalapplications/core-okf';

/**
 * The owner's #510 plain-object predicate (2026-12-04 ruling): a stored
 * trust element counts only when it is a non-null, non-array object.
 *
 * DRIFT PIN (#510 review r2 M3, hardened T4-R1 m4): this predicate is the
 * SINGLE core-internal source. It must stay identical to the private
 * `isPlainObjectElement` in packages/okf/src/v02-helpers.ts, the Rust
 * `v.is_object()` filter in crates/graphrag-core/src/okf.rs, and the SQL
 * `WHERE type = 'object'` json_each filters in
 * packages/core/src/db/okf-trust-writes.ts. The okf copy stays private (not
 * exported) to keep the lane fix:-typed (patch release).
 */
export function isPlainObjectElement(v: unknown): v is OkfVerifiedEntry {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Normalize a wire `okf_verified` value to a list of plain-object events
 * (#510): a bare object wraps to a one-element list (§11.2 rule 2 — mirrors
 * `deriveTrustTier`'s own normalization and `parseVerifiedFlexible`);
 * `null`/`undefined` are ABSENT, not a drop (the common unset-field shape);
 * a bare non-object scalar is one dropped element; corrupt array elements
 * are dropped with a count (INTENT §6 honest reporting — the import path
 * and the trust-append path both emit `okf_verified_corrupt_dropped` when
 * the count is non-zero).
 */
export function sanitizeOkfVerifiedElements(value: unknown): {
  verified: OkfVerified;
  dropped: number;
} {
  if (Array.isArray(value)) {
    const verified = value.filter(isPlainObjectElement) as OkfVerified;
    return { verified, dropped: value.length - verified.length };
  }
  if (isPlainObjectElement(value)) return { verified: [value], dropped: 0 };
  if (value === null || value === undefined) return { verified: [], dropped: 0 };
  return { verified: [], dropped: 1 };
}
