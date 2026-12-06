# Spec — #522: `okf_sources` / `okf_usage_window` can abort the whole bundle export

Status: Draft
Issue: equationalapplications/expo-llm-wiki#522
Lane: okf sibling columns (the #519 hazard on `okf_verified`'s siblings)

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
4. **The parser already silently drops junk.** `parseOkfBundle` on a
   hand-written over-nested source entry kept the entry's `resource` and
   silently dropped the nested `usage_window` junk (P7).
   `parseSourcesFlexible` keeps entries by the required-`resource` rule;
   extras ride along (okf-v03 refinement 47).
5. **Shapes differ, and the difference picks the remedy shape.**
   `okf_sources` is a LIST of `OkfSource` entries (`resource` required;
   `id`/`title`/`author`/`usage_count`/`last_modified`/`usage_window`
   optional). `okf_usage_window` is ONE object (`from`/`to`) or null.

Fence (#521 spec, r4 m5): the parser's silent clamp of non-finite
`priority`/`access_count` to 0 is a recorded disposition. This lane must not
receipt it, and must not disturb it.

## Proposed change (owner rules per column)

Both columns get the #519/#520 pattern: export-continues, an unconditional
return receipt (1-for-1 with the diagnostic emissions, Rule 6), and
`onDiagnostic` hydrated diagnostics. No new diagnostic-union sprawl beyond one
code per column, matching the `okf_verified_corrupt_dropped` precedent.

### `okf_sources` (list-valued) — option (a), per-element filter

Probe each entry's serializability during export. An entry the writer would
throw on is omitted from the row's `sources` list; the good entries stay.
Reporting: one `okf_sources_corrupt_dropped` diagnostic per affected row
(operation `exportDump`, row id + count, no corrupt value content) plus a
`droppedSources` receipt entry, same content-free identity + count contract as
`droppedVerified`.

Why per-element: `verified` set the precedent; a list can lose one bad entry
and keep the rest, so keeping good entries is strictly better than dropping
the column.

### `okf_usage_window` (single object) — option (a) adapted, whole-key omit

Probe the window's serializability as one unit during export. A window the
writer would throw on is omitted whole (the key disappears, like an empty
`verified`); one receipt row + one `okf_usage_window_corrupt_dropped`
diagnostic per affected row.

Why whole-key, not per-key: the window is one `{from, to}` unit; splitting it
emits a half-window (`from` without `to`) that re-imports as a corrupted
window. Absence only degrades freshness metadata — it never inverts meaning
(the non-finite fallback rule). The scalar fields of a valid window are
strings, so a valid window never trips the probe.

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
  plumbing (mirrors `exportSanitizedVerified` / `droppedVerified`).
- `packages/core/src/types.ts` — receipt types (`droppedSources`,
  `droppedUsageWindow`) if they live beside `OkfVerifiedDropReceipt`.
- `packages/core/src/services/ImportExportService.ts` — unchanged unless the
  owner picks (b).
- Tests: RED-first pins committed from the probe set (writer abort both
  columns, both row kinds; import-brick round trip; parser silent-drop
  unchanged; good entries survive; receipt 1-for-1 with diagnostics;
  copy-on-write). New file `formatOkfSourcesWindows.test.ts` or extensions in
  `formatOkfNonFinite.test.ts` — implementer picks per incumbent style.

## Gates

- RED-first: every pin above fails on a tree where the fix is reverted.
- `cd packages/core && pnpm typecheck` exit 0.
- `pnpm --filter @equationalapplications/core-llm-wiki test` full suite green;
  also run the okf package suite if `packages/okf` is touched (target: not
  touched — the probes live core-side like #519/#520).
- No core SOURCE changes outside `formatOkfBundle.ts` + types + tests
  (benchmark-lane scope rule).
- Docs: if diagnostics tables list `okf_verified_corrupt_dropped`, add the two
  new codes on one line each (docs-table single-line rule).

## Open questions for the owner

1. `okf_sources`: per-element filter (recommended) vs whole-column omit?
2. `okf_usage_window`: whole-key omit (recommended) vs per-key strip?
3. Receipt naming `droppedSources` / `droppedUsageWindow` — OK, or fold both
   into one receipt list?
4. Diagnostic codes `okf_sources_corrupt_dropped` /
   `okf_usage_window_corrupt_dropped` — OK?

## Rejected alternatives

- Option (b) import-boundary sanitize: second surface, contradicts the #519
  export-side ruling; separate lane if wanted.
- Option (c) document-only: does not unbrick stored data.
- Per-key `usage_window` strip: emits half-windows that re-import corrupted.
- Silent omit (no receipt): violates Rule 6; the #519/#520 pattern reports
  unconditionally.
