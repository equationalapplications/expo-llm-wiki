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

- Add to the `WikiDiagnosticCode` union
  (`packages/core/src/types.ts:986-1044`): `'vector_removals_backlog'` and
  `'vector_removals_trim_failed'`, both `warn` in the SEVERITY record
  (`packages/core/src/utils/diagnostics.ts:18-77`); content-free templates
  in the `MESSAGE` record (same file, `:80-139`): backlog — "Pending
  external vector removals are accumulating faster than the host drains
  them."; trim-failed — "Trimming the pending external vector removals
  ledger failed; it will retry on the next prune pass."
- Detail reuses existing vocabulary: `count` +
  `oldestEnqueuedAt`/`maxAttempts` for the backlog code (as
  `external_deletion_pending` does, `types.ts:1091-1094`); the EXISTING
  `reason` field (`types.ts:1068`, already carried by
  `prune_checkpoint_incomplete`) for the trim-failed code — never a second
  declaration (r4-m1). `reason` content pinned as an error-class string:
  `err instanceof Error ? (err.code ?? err.name) : 'unknown'`, never
  `err.message` (can embed SQL/paths, r4-m2).
  r3-M2: the failure MUST be host-observable on `onDiagnostic` —
  `vector_removals_trim_failed` mirrors `prune_checkpoint_incomplete`.

## T2 — Repository: entity-scoped stats reuse + chunked trim

- REUSE `VectorRemovalRepository.pendingStats(entityId?)`
  (`VectorRemovalRepository.ts:255-269`) for the entity-scoped pending
  count — it already reads `count/oldestEnqueuedAt/maxAttempts` off the
  partial index. Do NOT add a parallel count method (r1-M3). The only new
  method is `trimPendingOverflow(entityId, cap, chunk)`.
- Signature + transaction ownership (r4-M1): 
  `trimPendingOverflow(entityId, cap, chunk, tx?: SQLiteAdapter)`. When
  `tx` is given, run all three statements on it and open NO transaction
  (the `readPage` precedent, `VectorRemovalRepository.ts:81`). When
  absent, wrap them in `this.db.withTransactionAsync` (the T3 valve calls
  the no-`tx` form, so the repo method owns its one short transaction).
- RED (new `vectorRemovalValve.test.ts`): seed pending rows; assert
  `trimPendingOverflow`:
  - **dual cutoff (r1-B1, r2-B1 arithmetic):** `capCut` =
    `SELECT seq … WHERE entity_id = ? AND confirmed_at IS NULL ORDER BY
    seq DESC LIMIT 1 OFFSET ?(cap)` — null when the entity is at/under
    cap → delete nothing; `chunkCut` = same shape
    `ORDER BY seq ASC LIMIT 1 OFFSET ?(chunk-1)`; delete
    `WHERE entity_id = ? AND confirmed_at IS NULL AND seq <= ?` — plus the
    trigger's atomic meta guard
    `AND NOT EXISTS (SELECT 1 FROM ${prefix}meta WHERE
    key = 'external_index_in_use' AND value = '1')` (`schema.ts:213`
    pattern, r3-m1) — with the min over the NON-null cutoffs (never
    `Math.min(x, null)` — JS gives `0`; assert `chunk <= cap` upfront).
    Both cutoff reads and the delete run in ONE short transaction
    (r2-m2). Seeds: 12,000 rows → 2,000 deleted (surplus, clamped by
    cap); 15,001 rows → 5,000 first call, 1 second, 0 third — converged
    at 10,000 newest (the cap binds once the backlog is under cap+chunk;
    do NOT write 5,000/5,000/1).
  - entity isolation (never touches another entity's rows);
  - portable SQL: no `DELETE … LIMIT` anywhere (fails on SQLite builds
    without `SQLITE_ENABLE_UPDATE_DELETE_LIMIT`, e.g. expo-sqlite);
  - plan honesty (r1-M2, r2-m3, r3-M1, r4-M1 — MEASURED): the test spy
    must wrap `getAllAsync`, `getFirstAsync` AND `runAsync` (the
    `vectorRemovalPlan.test.ts:14-18` spy wraps only the first two, and
    its `withTransactionAsync` copy hands the callback the RAW adapter —
    that gap is why r3-M1 happened), pass the spy as `tx`, and assert
    exactly THREE captured queries. All three plans are MEASURED (EQP
    probe run 2026-11-28, better-sqlite3, 12,001-row fixture, production
    DDL — see spec pin 4) and regex-pinned: both cutoff SELECTs →
    `/USING INDEX llm_wiki_vector_removals_pending \(entity_id=\?\)/` and
    `/TEMP B-TREE FOR ORDER BY/`; the DELETE →
    `/USING INDEX llm_wiki_vector_removals_pending \(entity_id=\?\)/` and
    the `NOT EXISTS … external_index_in_use` guard. The captured DELETE
    is additionally asserted to contain the guard text (r3-m1).
- GREEN: implement `trimPendingOverflow` in `VectorRemovalRepository.ts`.

## T3 — Valve wiring in the hookless prune path

- Placement (r1-M1 + r2-M1/M2 + r3-m2): the valve is its OWN best-effort
  step AFTER the soft-delete-retention block (`if
  (retainSoftDeletedFor !== null)`, `MaintenanceService.ts:375`) and the
  event-retention block (`:517-554`), immediately BEFORE the vacuum block
  (`:556`) — with its own `ledgerPresent()` check, outside every
  `prunableIds.length` / `retainSoftDeletedFor`-guarded path, so a
  zero-prunable pass or a `retainSoftDeletedFor: null` call still runs it,
  and the diagnostic order is deterministic for the co-emission test.
  Wrapped in try/catch: a failed valve is caught, ONE
  `vector_removals_trim_failed` (`warn`, `detail: { reason }`) diagnostic
  is emitted, and the error is NEVER rethrown — the hand-off at
  `MaintenanceService.ts:570-571` (`syncedIds` fill + `syncEntries`) must
  still happen regardless. r3-M2: the vacuum checkpoint block
  (`:556-563`) is placement precedent ONLY — it is defer-then-throw, and
  the valve deliberately is not.
- Gate predicate (r2-M1): the valve runs ONLY when `gate === 'none'`.
  Gates `'hook'` and `'force'` skip it entirely — the marker is set only
  in setup's prelude (`WikiMemory.ts:514-515`), so a hook-gated store can
  have the marker UNSET (pre-setup pass, upgraded store) and an UNSET trim
  there could drop removals the active hook could still confirm.
- Behavior per pass (r1-m4: exactly ONE delete per pass):
  - gate `'none'`, marker UNSET → one `trimPendingOverflow(entityId,
    10_000, 5_000)` call.
  - gate `'none'`, marker SET, `owner: 'host'` → `pendingStats(entityId)`;
    if `count > 500` emit `vector_removals_backlog` (`warn`) with the
    `event_retention_held` envelope shape (`MaintenanceService.ts:551`):
    `{ code, operation: 'prune', trigger: 'call', entityId,
    detail: { count, oldestEnqueuedAt, maxAttempts } }`. Trim nothing.
    Erase-owner passes stay silent (r2-m1).
  - Constants `MAX_PENDING_LEDGER_ROWS = 10_000`,
    `WARN_PENDING_LEDGER_ROWS = 500`, `TRIM_CHUNK_ROWS = 5_000` live with
    the service (no host options).
- RED: spec Test-plan items 1, 2 (PRUNE-level, r4-M2: seed 12,000 UNSET
  rows, run `runPrune`, assert exactly 2,000 deleted and no
  `vector_removals_*` diagnostic — pins the valve's wiring and constant
  order at the service level, so an arg-swap hidden by the best-effort
  catch cannot pass), 3, 4, 5, 6, 7, 8 — plus SET warn above 500 / silent
  below; entity scoping; gate predicate (hook + marker-UNSET + >10k rows
  → nothing trimmed; zero-prunable and `retainSoftDeletedFor: null` still
  evaluate the valve); best-effort failure isolation (failing trim via
  `vi.spyOn(VectorRemovalRepository.prototype, 'trimPendingOverflow')
  .mockRejectedValueOnce(...)` → prune returns, `syncedIds` filled,
  `syncEntries` ran, one `vector_removals_trim_failed` emitted with the
  pinned error-class `reason`, nothing rethrown); co-emission pin; marker
  string semantics.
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

Opus plan cycle: r1 $0.66 (1B+3M+6m), r2 $0.90 (1B+2M+6m), r3 $0.81
(2M+3m), r4 $0.71 (2M+5m) — all tree-verified and folded into this
revision; r4-m5's EQP probe MEASURED on this machine (both cutoffs:
SEARCH on the partial index + temp B-tree; DELETE: SEARCH on the partial
index — see spec pin 4). r5 delta next (cap $2.00).
