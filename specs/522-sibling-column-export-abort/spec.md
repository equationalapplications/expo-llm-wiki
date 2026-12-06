# Spec — #522: `okf_sources` / `okf_usage_window` can abort the whole bundle export

Status: Implemented
Issue: equationalapplications/expo-llm-wiki#522
Lane: okf sibling columns (the #519 hazard on `okf_verified`'s siblings)
Plan/LEDGER: existed and were deleted by the cleanup commit (`654a6a10`) per
`specs/README.md` (transient, deleted before the ready flip) — the folder
carries only `spec.md` post-cleanup, matching the `521` precedent.

## Problem

A stored `okf_sources` entry or `okf_usage_window` value the OKF writer cannot
serialize aborts the WHOLE `formatOkfBundle` export. No diagnostic fires. The
#519 ruling fixed this exact hazard for `okf_verified` (export-continues +
`okf_verified_corrupt_dropped` + `droppedVerified` receipt). The two sibling
columns keep the original behavior.

## Ground truth (probed live 2026-12-06, worktree at `a15148d2` = v9.22.2)

All probes ran as a scratch vitest file against the built workspace; console
evidence captured to `/tmp/elw522-probe-results.jsonl` (session scratch — the
RED-first pins below re-pin every fact permanently).

1. **The abort is real for both columns.** An over-nested `sources` entry
   (probe P1, fact; P3, task) throws
   `serializeFlowMappingValue: nesting deeper than one level is not supported`
   out of `packages/okf/src/frontmatter.ts`. The whole export aborts; the
   diagnostic stream stayed empty (P1 collected `onDiagnostic` — zero codes).
2. **The `usage_window` depth boundary is deeper than the issue implies.**
   `okf_usage_window` is a top-level object, so the writer's budget
   (mapping → mapping → scalar) lets a TWO-level window through — and it
   round-trips (P8: writer emits `usage_window: { from: { deep: x }, to:
   2026-01-02 }`; parser reads it back unchanged). The abort needs THREE
   mapping levels from the frontmatter root (P2/P4/P9:
   `from: { deeper: { x: y } }` throws). `okf_sources` is a list, so each
   entry mapping rides at the base shape and ONE extra level inside an entry
   field aborts (P1: `usage_window.from` as a mapping).
3. **The abort is reachable from STORED data — unlike #527.**
   `importDump` stores both columns verbatim with no depth check
   (`ImportExportService.ts:1044` facts, `:1191` tasks). A hand-built or
   foreign dump with an over-nested entry imports fine, then bricks every
   later export of that entity (P5/P6/P9: import OK → `exportDump` OK →
   `formatOkfBundle` throws).
4. **The parser rejects an over-nested `sources` value wholesale.** A
   hand-written bundle whose source entry carries an over-nested
   `usage_window` parses back with `okf_sources` EMPTY — no junk rides
   through `parseOkfBundle` (de-vacuous probe, r3 T1.5: the original P7
   reading "entry kept, junk dropped" was an artifact of a replace needle
   that never matched the writer's padded flow syntax). The writer-side
   filter is still required: verbatim `importDump` bypasses the parser
   entirely, so stored data can hold these shapes regardless.
   `parseSourcesFlexible` keeps entries by the required-`resource` rule;
   extras ride along (okf-v03 refinement 47) for shapes that do parse.
5. **Shapes differ, and the difference picks the remedy shape.**
   `okf_sources` is a LIST of `OkfSource` entries (`resource` required;
   `id`/`title`/`author`/`usage_count`/`last_modified`/`usage_window`
   optional). `okf_usage_window` is ONE object (`from`/`to`) or null.

Fence (#521 spec, r4 m5): the parser's silent clamp of non-finite
`priority`/`access_count` to 0 is a recorded disposition. This lane must not
receipt it, and must not disturb it.

## Proposed change (owner rules per column) — APPROVED 2026-12-06

The owner approved the recommended design and confirmed Q1–Q4 (Discord msg
`1579102063327973608` + follow-ups). Both columns get the #519/#520 pattern:
export-continues, an unconditional return receipt (1-for-1 with the diagnostic
emissions, Rule 6), and `onDiagnostic` hydrated diagnostics. No new
diagnostic-union sprawl beyond one code per column, matching the
`okf_verified_corrupt_dropped` precedent.

### Ruling Q1 — `okf_sources`: per-element filter

Keep valid source entries; omit corrupt/unserializable ones. An entry is
corrupt when it is not a plain object (`null`, primitives, arrays — the #519
`[null, 42]` class: scalars never trip the writer throw, so the probe must be
the plain-object contract, NOT "what makes `serializeFrontmatter` throw"),
when it violates the entry contract (no non-empty string `resource` — the
`parseSourcesFlexible` keep rule, okf-v03 §5.1/§11.2 rule 3), or when its
structure exceeds the writer's depth budget. Valid entries stay; valid rows
are never touched.

## Review folds (controller adjudications — NOT part of the owner's Q1–Q4 ruling)

- **Non-finite leaves are not corruption** (T3 c1 M1, premise probed live on
  main): the #521 stripper owns non-finite VALUES (field-level strip +
  `okf_nonfinite_row_field_omitted` — `sources[0].usage_count` was stripped,
  not the entry), so the probes run on a non-finite-neutralized clone.
- **Bare valid object wraps** to a one-element list (§11.2 rule 2, mirroring
  the #519 verified normalizer) — deliberate new wire output for hand-built
  dumps that previously emitted no `sources` key (T3 c1 m2).
- **Falsy scalar columns** (`''`/`0`/`false`) were never emitted (truthiness
  gate) and stay absent with zero diagnostic (T3 c1 m1). A TRUTHY
  non-array scalar (`42`, `true`, a non-empty string) counts as ONE dropped
  entry even though only the string was ever on the wire pre-branch — the
  same normalize-then-count semantics as the #519 verified normalizer
  (T4 c1 m2, recorded here; consistent with precedent, not re-ruled).
- **Per-entry `usage_window` must be a plain object** (T3 c1 m3 / T4 c1 m1
  re-point): a scalar/array/non-plain window inside an entry would serialize
  as a typed lie; the scalar-FIELD check is dead code there (a collection
  under the depth-1 entry mapping already fails the writer probe).
- **Own `__proto__` keys cannot bypass the probe** (T4 c1 M1): the probe
  clone is null-prototype, so a JSON-parsed own `__proto__` key stays data,
  fails the probe, and drops the entry — it can never vanish from the view
  and brick the export.
- **`windowProbe` needs no serialize call** (T4 c1 m6): plain object +
  all-scalar fields cannot trip any writer throw.

### Ruling Q2 — `okf_usage_window`: whole-key omit

When the column is non-null and corrupt, the `usage_window` key is omitted
whole — never emit a half-window. Corrupt means: not a plain object (array,
primitive) or carrying a non-scalar field (`from: { deep: x }` violates the
`{ from, to: string }` `OkfSourceUsageWindow` contract and would round-trip
as a typed lie — probe P8's shape is IN scope, per the owner's contract
check). A normal `null`/`undefined` window stays absent with ZERO diagnostic
(absence is already the emitted shape for an unset window).

### Ruling Q3 — receipts: two arrays, one item shape

Separate `droppedSources` and `droppedUsageWindow` arrays on
`formatOkfBundle`'s return object, ALWAYS present (`[]` when clean, never
`undefined`), reusing the exact `{ entityId, factId | taskId, count }` item
shape the sibling receipts use (`count: 1` for `droppedUsageWindow` rows,
entry count for `droppedSources` rows) so callers need no third receipt-item
schema. Diagnostic detail keys are cloned cleanly per the `62b2eba4`
copyDetail lesson (never share arrays with caller-mutable surfaces).

### Ruling Q4 — diagnostic codes + semver

`okf_sources_corrupt_dropped` and `okf_usage_window_corrupt_dropped`
(`operation: 'exportDump'`, 1-for-1 with the return receipts whether or not
`onDiagnostic` is passed). Implementation merges as `feat(core):` → MINOR
release (`WikiDiagnosticCode` and `FormatOkfBundleResult` grow).

### Contract check 1 — plain-object + round-trip contract (owner)

The probe is the plain-object/round-trip contract, not merely "the writer
throws": `okf_sources` rejects non-plain-object elements (`null`, primitives,
arrays); `okf_usage_window` rejects non-plain-object values and windows whose
`from`/`to` (or any field) is non-scalar — dropping beats emitting
`{ from: { deep: x } }` just because two-level YAML serializes.

### Contract check 2 — profiles (probed live + static read)

`llm-wiki/1` never emits `sources` or `usage_window` at all
(`factFrontmatterV1`/`taskFrontmatterV1` carry neither — read at `a23c5f55`),
so only the v2/v3 builders reach the filters. In v1 a corrupt stored column
is not emitted and not dropped — receipts stay empty there (nothing dropped
⇒ nothing reported; pinned by test).

### Import boundary (option b) — rejected for this lane

Sanitizing all three columns at the write/import boundary adds a second
sanitize surface next to the export filters and re-litigates the #519 ruling,
which chose the export side. With the export filter in place, a verbatim
stored value can no longer brick anything; it just exports filtered. If the
owner wants import-side rejection too, that is a separate lane.

### Document-only (option c) — rejected as the sole remedy

Probes P5/P6/P9 show stored data can brick exports TODAY. A doc note does not
unbrick a vault. (c) can ride along as doc lines in the diagnostic tables, not
replace the fix.

## Files touched

- `packages/core/src/utils/formatOkfBundle.ts` — the two probes + receipt
  plumbing (mirrors `exportSanitizedVerified` / `droppedVerified`), the
  receipt types (`OkfSourcesDropReceipt` / `OkfUsageWindowDropReceipt`,
  aliases of the shared item shape — there is no named
  `FormatOkfBundleResult` type; the return type is inline on
  `formatOkfBundle`), re-exported from `packages/core/src/index.ts`.
- `packages/core/src/types.ts` — the two new `WikiDiagnosticCode` union
  members.
- `packages/core/src/utils/diagnostics.ts` — `SEVERITY` map entry + message
  per new code (one line each, added cleanly).
- `apps/docs/src/content/docs/guides/diagnostics.md` — one table row per new
  code (docs-table single-line rule); `guides/okf.md` — the receipts comment
  names all four receipt arrays.
- `packages/core/src/services/ImportExportService.ts` — unchanged unless the
  owner picks (b) (rejected; see below).
- Tests: RED-first pins committed from the probe set (writer abort both
  columns, both row kinds; import-brick round trip; parser silent-drop
  unchanged; good entries survive; non-plain-object corruption classes —
  `null`/scalar/array elements and values; receipt 1-for-1 with diagnostics
  with and without `onDiagnostic`; always-present `[]`; v1 emits nothing;
  copy-on-write). New file `formatOkfSourcesWindows.test.ts` or extensions in
  `formatOkfNonFinite.test.ts` — implementer picks per incumbent style.

## Gates

- RED-first: every pin above fails on a tree where the fix is reverted.
- `cd packages/core && pnpm typecheck` exit 0.
- `pnpm --filter @equationalapplications/core-llm-wiki test` full suite green;
  also run the okf package suite if `packages/okf` is touched (target: not
  touched — the probes live core-side like #519/#520).
- No core SOURCE changes outside `formatOkfBundle.ts`, `types.ts`,
  `diagnostics.ts` (SEVERITY/messages for the new codes), `index.ts`
  (receipt re-exports), and tests (benchmark-lane scope rule).
- Docs: if diagnostics tables list `okf_verified_corrupt_dropped`, add the two
  new codes on one line each (docs-table single-line rule).

## Open questions — ALL RESOLVED by owner 2026-12-06 (see Rulings Q1–Q4 above)

1. ~~`okf_sources`: per-element filter (recommended) vs whole-column omit?~~
   → Per-element filter.
2. ~~`okf_usage_window`: whole-key omit (recommended) vs per-key strip?~~
   → Whole-key omit; `null`/`undefined` stays absent with zero diagnostic.
3. ~~Receipt naming `droppedSources` / `droppedUsageWindow` — OK, or fold both
   into one receipt list?~~ → Two separate arrays, shared
   `{ entityId, factId | taskId, count }` item shape, always present.
4. ~~Diagnostic codes `okf_sources_corrupt_dropped` /
   `okf_usage_window_corrupt_dropped` — OK?~~ → Confirmed;
   `feat(core):` MINOR release (`WikiDiagnosticCode` grows; the
   `formatOkfBundle` return type grows with it — inline, there is no named
   `FormatOkfBundleResult` type).

## Rejected alternatives

- Option (b) import-boundary sanitize: second surface, contradicts the #519
  export-side ruling; separate lane if wanted.
- Option (c) document-only: does not unbrick stored data.
- Per-key `usage_window` strip: emits half-windows that re-import corrupted.
- Silent omit (no receipt): violates Rule 6; the #519/#520 pattern reports
  unconditionally.
