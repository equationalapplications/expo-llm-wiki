# Plan — vector-removal drain contract + prune-time safety valve (specs/vector-removal-drain/spec.md, Reviewed)

TDD: every task lands RED (failing test) before GREEN (implementation).
Conventional commits name the spec section fulfilled. Commits go to
`spec/487-vector-removal-drain` (draft PR #493).

## T1 — Diagnostic plumbing (`vector_removals_backlog`)

- RED: extend the diagnostics registry tests — every `WikiDiagnosticCode`
  must have a severity and a content-free message; add
  `vector_removals_backlog: 'warn'` with message "Pending external vector
  removals are accumulating faster than the host drains them." and detail
  fields `pendingCount` (and reuse the existing diagnostic-detail pattern,
  `types.ts:1091-1093` style).
- GREEN: add the code to the `WikiDiagnosticCode` union
  (`packages/core/src/types.ts:1027` block), severity row
  (`packages/core/src/utils/diagnostics.ts:18-77`), message template
  (`:122` pattern).

## T2 — Repository: entity-scoped count + chunked trim

- RED (`vectorRemovalPrune.test.ts` or a new `vectorRemovalValve.test.ts`
  — cleaner, new file): seed pending rows; assert
  `pendingCountFor(entityId)` is entity-scoped; assert
  `trimPendingOverflow(entityId, cap, chunk)`:
  - deletes at most `chunk` rows per call,
  - keeps the newest `cap` rows once converged,
  - never touches another entity's rows,
  - the cutoff comes from an indexed plan (assert `SEARCH …
    vector_removals_pending` via EXPLAIN QUERY PLAN on the cutoff
    subquery),
  - chunking works without `DELETE … LIMIT` (not portable across the
    expo-sqlite/better-sqlite3 pair): cutoff =
    `SELECT seq … WHERE entity_id = ? AND confirmed_at IS NULL
    ORDER BY seq ASC LIMIT 1 OFFSET (chunk-1)`, then
    `DELETE … AND seq <= ?` — deletes exactly `min(chunk, surplus)` rows.
- GREEN: implement both methods in `VectorRemovalRepository.ts`.

## T3 — Valve wiring in the hookless prune path

- RED: spec Test-plan items 3/4/5 — SET warns above 500 / silent below;
  entity scoping (`runPrune('user:…')` touches nothing of `repo:*`);
  unconditional execution (zero prunable facts still evaluates the valve).
  Plus item 1/2 (UNSET trim converges, 5,000-per-pass bound).
- GREEN: in `MaintenanceService.runPrune`, inside the
  `if (ledgerOn && vr && vrRepo)` block, after the gate decision, when
  `gate` is hookless and `!externalIndexInUse()` → chunked trim loop
  (bounded: at most `TRIM_CHUNK_ROWS` deleted per prune pass); when
  `externalIndexInUse()` → emit `vector_removals_backlog` iff
  `pendingCountFor(entityId) > 500`. Constants
  `MAX_PENDING_LEDGER_ROWS = 10_000`, `WARN_PENDING_LEDGER_ROWS = 500`,
  `TRIM_CHUNK_ROWS = 5_000` live with the service (no host options).
  Placement must be outside any `prunableIds.length` early-exit path.
  Force and hook gates keep their exact existing semantics (spec §Scope
  ruling).

## T4 — Drain-contract docs

- `specs/durable-vector-removal/spec.md`: new §5.3 subsection "The drain
  contract" — marker set/clear conditions, host-owned cadence, retention,
  force-discard exit, the DB-wide-marker physical-store rationale, and the
  consolidation-to-drain coupling invariant (`runPendingMaintenance`
  bundles `externalDeletions` — `MaintenanceScheduler.ts:120-121`).
- `apps/docs/src/content/docs/guides/deleting-data.md`: consumer-facing
  section mirroring it (never-drain behavior, prune warning,
  `getPendingExternalDeletions()`, `forceDeleteIgnoreRankerHook` exit,
  coupling invariant for sharpening-style hosts).
- `INTENT.md`: one sentence in the maintenance/diagnostic area — ledger is
  prune-time bounded; marker-set backlog is surfaced, never silently
  dropped.

## T5 — Gates and sweep

- `pnpm exec tsc --noEmit` clean; `pnpm test` exit 0 (all suites).
- Existing pins unchanged: `vectorRemovalPrune.test.ts:97-113`,
  drain suites untouched; force/hook behavior byte-identical.
- Docs build (`apps/docs`) green; PR body refreshed as-built.

## In-flight

None yet — plan just written (2026-11-28 ~09:50 ET).
