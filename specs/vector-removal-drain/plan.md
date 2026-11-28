# Plan — vector-removal drain contract + prune-time safety valve (specs/vector-removal-drain/spec.md, Reviewed)

TDD where it buys behavior: the meaningful REDs are T2's and T3's
repository/valve tests; T1 is compiler-checked plumbing (the
`Record<WikiDiagnosticCode, …>` tables fail to compile without the new
code) plus the behavioral emission RED in T3. Conventional commits name the
spec section fulfilled. Commits go to `spec/487-vector-removal-drain`
(draft PR #493). Fold discipline: the Opus plan-cycle r1 findings are
already folded into this revision (dual-cutoff trim, valve placement,
index-honesty wording, API reuse, minors m1–m6).

## T1 — Diagnostic plumbing (`vector_removals_backlog`)

- Add `'vector_removals_backlog'` to the `WikiDiagnosticCode` union
  (`packages/core/src/types.ts:986-1044`); severity `warn` in the SEVERITY
  record (`packages/core/src/utils/diagnostics.ts:18-77`); content-free
  template in the `MESSAGE` record (same file, `:80-139`): "Pending
  external vector removals are accumulating faster than the host drains
  them."
- Detail reuses the existing vocabulary only: `count`
  (`WikiDiagnosticDetail`, `types.ts:1072`) plus
  `oldestEnqueuedAt`/`maxAttempts` as `external_deletion_pending` does
  (`types.ts:1091-1094`). NO new detail field (r1-M3).
- GREEN signal: the `Record<WikiDiagnosticCode, …>` tables force the
  additions to compile; the behavioral RED for the diagnostic is T3's
  emission tests.

## T2 — Repository: entity-scoped stats reuse + chunked trim

- REUSE `VectorRemovalRepository.pendingStats(entityId?)`
  (`VectorRemovalRepository.ts:255-269`) for the entity-scoped pending
  count — it already reads `count/oldestEnqueuedAt/maxAttempts` off the
  partial index. Do NOT add a parallel count method (r1-M3). The only new
  method is `trimPendingOverflow(entityId, cap, chunk)`.
- RED (new `vectorRemovalValve.test.ts`): seed pending rows; assert
  `trimPendingOverflow`:
  - **dual cutoff (r1-B1):** `capCut` =
    `SELECT seq … WHERE entity_id = ? AND confirmed_at IS NULL ORDER BY
    seq DESC LIMIT 1 OFFSET ?(cap)` — null when the entity is at/under
    cap → delete nothing; `chunkCut` = same shape
    `ORDER BY seq ASC LIMIT 1 OFFSET ?(chunk-1)`; delete
    `WHERE entity_id = ? AND confirmed_at IS NULL AND seq <= ?` with
    `min(capCut, chunkCut)`. Seeds: 12,000 rows → 2,000 deleted (surplus,
    clamped by cap); 15,001 rows → 5,000 first call, 5,000 second,
    1 on the third → converged at 10,000 newest.
  - entity isolation (never touches another entity's rows);
  - portable SQL: no `DELETE … LIMIT` anywhere (fails on SQLite builds
    without `SQLITE_ENABLE_UPDATE_DELETE_LIMIT`, e.g. expo-sqlite);
  - plan honesty (r1-M2): EXPLAIN QUERY PLAN on the cutoff subquery
    asserts `SEARCH … USING INDEX vector_removals_pending (entity_id=?)`
    and documents the `USE TEMP B-TREE FOR ORDER BY` cost as accepted
    (bounded per-entity candidate rows) — assert the full plan text.
- GREEN: implement `trimPendingOverflow` in `VectorRemovalRepository.ts`.

## T3 — Valve wiring in the hookless prune path

- Placement (r1-M1): the valve is its OWN step after the
  soft-delete-retention block (`if (retainSoftDeletedFor !== null)`,
  `MaintenanceService.ts:375`) — NOT inside it and not inside the
  `prunableIds.length`-guarded paths — with its own `ledgerPresent()`
  check, so a `retainSoftDeletedFor: null` call
  (vectorRemovalPrune.test.ts:91 uses one) or a zero-prunable pass still
  runs it. It runs for `owner: 'host' | 'erase'` alike.
- Behavior per pass (r1-m4: exactly ONE delete per pass):
  - `!externalIndexInUse()` (UNSET) → one `trimPendingOverflow(entityId,
    10_000, 5_000)` call in its own short transaction, before or after the
    hard-delete transaction (never inside it).
  - `externalIndexInUse()` (SET) → `pendingStats(entityId)`; if
    `count > 500` emit `vector_removals_backlog` (`warn`, detail
    `count`/`oldestEnqueuedAt`/`maxAttempts`). Trim nothing.
  - Constants `MAX_PENDING_LEDGER_ROWS = 10_000`,
    `WARN_PENDING_LEDGER_ROWS = 500`, `TRIM_CHUNK_ROWS = 5_000` live with
    the service (no host options). Force and hook gates keep their exact
    existing semantics.
- RED: spec Test-plan items 3, 4, 5(+5b), 6, 7 — SET warn above 500 /
  silent below; entity scoping; unconditional execution incl. the
  `retainSoftDeletedFor: null` and erase-owner variants; co-emission of
  `external_deletion_pending` + `vector_removals_backlog` in one pass is
  intended and pinned; marker string semantics.
- GREEN: implement in `MaintenanceService._runPrune`.

## T4 — Drain-contract docs

- `specs/durable-vector-removal/spec.md`: new subsection **§5.3.1 "The
  drain contract"** INSIDE §5.3 ("The hook gate, and the 'external index
  in use' marker", `spec.md:225-248`, §5.4 begins `:250`) — leaves the
  existing gate table untouched (r1-m6): marker set/clear conditions,
  host-owned cadence, retention until hook confirmation, force-discard
  exit, the DB-wide-marker physical-store rationale, and the
  consolidation-to-drain coupling invariant (`runPendingMaintenance`
  bundles `externalDeletions` — `MaintenanceScheduler.ts:120-121`).
- `apps/docs/src/content/docs/guides/deleting-data.md`: consumer-facing
  section mirroring it (never-drain behavior, prune warning,
  `getPendingExternalDeletions()`, `forceDeleteIgnoreRankerHook` exit,
  coupling invariant for sharpening-style hosts).
- `INTENT.md`: one sentence in the maintenance/diagnostic area — ledger is
  prune-time bounded; marker-set backlog is surfaced, never silently
  dropped.

## T5 — Gates, sweep, and close-out

- `pnpm exec tsc --noEmit` clean; `pnpm test` exit 0 (all suites).
- Existing pins unchanged: `vectorRemovalPrune.test.ts:97-113`, drain
  suites untouched; force/hook behavior byte-identical.
- Docs build (`apps/docs`) green.
- Cleanup commit discipline (specs/README.md): flip
  `specs/vector-removal-drain/spec.md` Status → **Implemented** and delete
  `plan.md` + `LEDGER.md` in ONE cleanup commit before `gh pr ready`;
  LEDGER ticked only after each task's verification, reconciled against
  disk at session start. `docs/ROADMAP.md`: this lane is not a numbered
  roadmap step — no done-mark (decision recorded 2026-11-28; revisit only
  if the owner maps Memory-Sharpening steps to lanes).
- PR body refreshed as-built (REST PATCH + read-back).

## In-flight

Opus plan cycle r1 REQUEST CHANGES ($0.66, 1 BLOCKER + 3 MAJORS + 6
minors) — every finding verified against the tree and folded into this
revision; r2 delta next (cap $2.00).
