# The read surface returns stored `okf_verified` elements raw, and the docs say so

**Status:** Implemented (2026-12-05, PR #518). Owner rulings recorded in
§2.2: option (b); no predicate export; the predicate rides the docs inline.
Core suite 283 files / 3809 tests green at the fold head; typecheck exit 0.

**Superseded in part (2026-12-05):** the EXPORT half of premise 5 below —
"exports re-emit the stored list verbatim" — together with the export-pin
statements that follow from it (§3 and §5) is superseded by
`specs/okf-verified-export-depth` (#519, PR #520, owner ruling option 1):
the export now omits contract-violating `okf_verified` elements. The
supersession is scoped to export behavior; premise 5's READ half and the
keep-raw READ DTO ruling in §2.2 stand untouched. How export reports the
drops: reporting is unconditional through `formatOkfBundle`'s
`droppedVerified` return receipt (`[]` when nothing dropped); the hydrated
`okf_verified_corrupt_dropped` diagnostic is emitted only when the export
call carries `onDiagnostic`; the `llm-wiki/1` profile skips the sanitize
pass entirely and returns an empty receipt.

**Review history:** T1.5 Haiku r1 ($0.0091, REQUEST CHANGES → folded) + delta
r2 ($0.0044, all resolved); T3 Opus delta cycle 2 ($0.36, APPROVE WITH NITS,
4 nits folded in `ab9e337d`); T4 Fable cycle 1 ($1.96, APPROVE WITH NITS,
6 minors folded in `837dcc0a`, export-serializer exception filed as #519);
T3 Opus delta cycle 3, owner-directed ($0.46, APPROVE WITH NITS, 5 minors
folded in this commit). Total ladder spend ≈ $2.83.
**Date:** 2026-12-05
**Issue:** #513. Follow-up from PR #512 (merged `03724852`, closes #510);
T4 r1 m6 / T4-D4 m6, owner ruling: follow-up issue, not the PR.

**Intent check:** Rule 6 ("Honest reporting") cuts both ways here, and this
spec sides with the export half. Option (b) keeps every stored byte on the
read DTO and on the wire; nothing is dropped, so nothing needs a diagnostic.
Option (a) drops corrupt elements on every read and export with no
diagnostic, which breaks rule 6 unless we build read-path diagnostic
plumbing. Rule 11 does not apply: no benchmark claim. Rule 13 (clean
portability) is untouched. No `INTENT.md` amendment is needed under (b);
under (a) one would be, because (a) creates a new silent-drop path.

## 1. Problem

A host reads a fact through the repository and maps the trust list:

```ts
fact.okf_verified.map((v) => v.by)
```

The DTO types `okf_verified` as `OkfVerifiedEntry[]`
(`packages/core/src/types.ts`, `WikiFact`). On a row whose stored column
holds a corrupt element, `v` can be `null`. `v.by` throws the original #510
`TypeError`.

Premises, all verified on `origin/main` at `e4b29ae2`:

1. `EntryRepository.mapRowToFact` maps the column through `parseJsonArray`
   (`packages/core/src/repositories/EntryRepository.ts:67`).
   `parseJsonArray` parses the column and casts the whole array as `T[]`;
   it never inspects the elements
   (`packages/core/src/repositories/rowMappers.ts:10-22`). `TaskRepository`
   is the same shape (`packages/core/src/repositories/TaskRepository.ts:8`).
2. PR #512 guarded the write surfaces (trust append, JSON import) and both
   trust-tier derivations. The engine no longer stores a corrupt element,
   and `deriveTrustTier` ignores one. The read DTO still carries whatever is
   stored: rows written before #512, or by a non-engine writer.
3. The existing test pins the tier outcome only, not the DTO list contents
   (`packages/core/__tests__/repositories/EntryRepository.test.ts:480`).
4. Rust parity: graphrag-core hydrates the same column raw
   (`crates/graphrag-core/src/hydrate.rs:136`). Only `derive_trust_tier`
   filters (`crates/graphrag-core/src/okf.rs:231`). Both DTOs carry corrupt
   elements; both tiers ignore them. The engines match today.
5. The bundle export re-emits the DTO list verbatim as the wire `verified`
   key (`packages/core/src/utils/formatOkfBundle.ts:235` and `:271`) — with
   two exceptions: `llm-wiki/1` exports omit `verified` entirely (by
   design; the v0.1 subset carries no verification history), and the
   frontmatter serializer rejects deeply nested element shapes (Fable
   cycle 1 m2, tracked as #519), so a stored list holding one fails the
   export rather than exporting it.

## 2. Deciding question (ruled 2026-12-05 — see §2.2)

Does OKF v0.3 require read-time stripping of non-object `okf_verified`
elements, or is keeping the raw stored list on the DTO and documenting the
contract cleaner?

**Option (a) — filter in the row mappers.** Map each element through
`isPlainObjectElement` and return only plain objects. The DTO never lies.
Costs: the export path silently drops corrupt elements from the wire bundle
(premise 5) with no `okf_verified_corrupt_dropped` diagnostic — that
diagnostic exists only on write paths — which is a new INTENT §6 violation
unless read-path diagnostics get built. Stripping TS-side only also breaks
the TS↔Rust DTO parity that PR #509 just converged; restoring it widens the
lane into graphrag-core plus a new parity fixture.

**Option (b) — keep raw, document the contract. CHOSEN (owner ruling,
§2.2).** The read DTO
returns the stored list verbatim; the docs state the contract: elements are
stored raw, `deriveTrustTier` ignores non-objects on both engines (the crate
mirrors it as `derive_trust_tier`, `crates/graphrag-core/src/okf.rs:231`),
`latestVerified` guards them on the TS write paths
(`packages/okf/src/v02-helpers.ts:176` — the crate keeps the
`last_verified_*` columns raw with no equivalent helper), and hosts that
touch elements must apply the plain-object rule.
Nothing is dropped anywhere (rule 6 satisfied by construction); parity holds
without touching the crate; the lane stays small.

### 2.2 Owner rulings (2026-12-05, thread 1578057465407213717 — do not relitigate)

1. **Option (b): keep raw + document.** Reads return the stored list
   unchanged; the docs state the contract and pin tests lock it in.
2. **Do NOT export `isPlainObjectElement` in this lane.** Deferred until a
   real host asks for it. The one-line predicate
   (`v !== null && typeof v === 'object' && !Array.isArray(v)`) rides the
   `types.ts` JSDoc and the `diagnostics.md` example verbatim, so the PR
   stays strictly docs + pin tests with zero public-API or minor-release
   churn.
3. **Premise check passed:** `latestVerified` carries the non-object guard
   (`packages/okf/src/v02-helpers.ts:176`,
   `if (!isPlainObjectElement(e)) continue;`), so the "tiers ignore
   non-objects" prose names both helpers honestly.

## 3. Proposed change (option b)

1. `apps/docs/src/content/docs/guides/diagnostics.md`: extend the
   `okf_verified_corrupt_dropped` row (or add a short paragraph beside it)
   stating the read-surface contract: repository reads return stored
   elements raw; the tier helpers ignore non-objects; filtering corrupt
   elements is a host-side concern, with the one-line predicate written out
   verbatim so a host can copy it (`v !== null && typeof v === 'object' &&
   !Array.isArray(v)`). No new export backs the example.
2. `packages/core/src/types.ts`: extend the `WikiFact.okf_verified` and
   `WikiTask.okf_verified` doc comments with the same contract and the same
   one-line predicate, so the typed-lie risk is stated at the type the host
   reads.
3. Pin tests: a row stored with
   `[null, {"by":"human:bob","at":...}]` reads back with
   `okf_verified` deep-equal to the stored array — corrupt element present
   (both repository suites; the fact pin also covers scalar `42` and nested
   `[[]]` elements). Plus a wire pin in
   `packages/core/__tests__/formatOkfBundle.test.ts` (Fable cycle 1 m4/m6):
   the exported bundle's `verified` key carries the corrupt element
   verbatim, pinning the export half of the rule-6 argument. These pin the
   documented contract against a future accidental strip on either the read
   or the export path.

No engine code changes. No behavior change. This is a docs-plus-pin lane.

## 4. Rejected alternatives

1. **Option (a), mapper-level filtering.** Rejected: silent drop on the
   export path (rule 6), TS-only parity break, and the honest fix (read-path
   diagnostics) is a much larger lane than the gap deserves.
2. **Filter plus read-path diagnostic.** Rejected for this cycle: reads
   (list queries, traversal, export) have no `DiagnosticBuffer` wiring, and
   a scan-time drop report per row is new plumbing with a new delivery
   contract. If you want it, it needs its own spec.
3. **Change the DTO type to `Array<OkfVerifiedEntry | unknown>`.** Rejected:
   it breaks every host's compilation on a patch and forces the filtering
   decision on hosts that never touch the field. Documentation achieves the
   honesty without the break.
4. **Strip in the crate to match a TS strip.** Rejected with (a): same
   export-drop problem, plus a crate release and fixture churn.

## 5. Files touched

- `apps/docs/src/content/docs/guides/diagnostics.md` — read-surface
  contract paragraph.
- `packages/core/src/types.ts` — doc comments on the two `okf_verified`
  fields only (no type change).
- `packages/core/__tests__/repositories/EntryRepository.test.ts` — raw-read
  pin test (null + scalar + nested-array elements).
- `packages/core/__tests__/repositories/TaskRepository.test.ts` — raw-read
  pin test, same element shapes (T3 delta cycle 3 minor 3).
- `packages/core/__tests__/formatOkfBundle.test.ts` — wire pins: the exported
  bundle's `verified` key carries the corrupt element verbatim, on both the
  fact and task emission paths (Fable cycle 1 m4/m6 + T3 delta cycle 3
  minor 3 folds).

## 6. Test plan

1. New pin tests in both repository suites (§3 item 3). RED-first is not
   applicable (no behavior change); the pins guard the documented contract.
2. `pnpm --filter @equationalapplications/core-llm-wiki test` — full core
   suite green, exit 0 read from the run output.
3. `pnpm --filter @equationalapplications/core-llm-wiki typecheck` clean.
4. Docs-site build not required (markdown content page; CI covers it).
5. No crate changes, so no cargo run.

## 7. Open questions

None. §2.2 records both rulings; the export sub-decision is deferred until a
real host asks for it (owner word, 2026-12-05).
