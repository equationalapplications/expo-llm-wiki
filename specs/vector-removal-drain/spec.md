# Vector removals: pin the drain contract and add a prune-time safety valve (issue #487)

**Status:** Implemented (2026-11-28 — T1–T5 landed on PR #493: diagnostics
`ff1916cd`, trim `6d097a9c`, valve `d8185687`, docs `084fb9b0`; full sweep
green — typecheck 0, core 276/3450, root `pnpm test` 0, docs build 0).
**Date:** 2026-11-28
**Intent check:** amends rule 6 (honest reporting — the
unset-marker trim carve-out); touches rule 7 (nothing spends your
allowance invisibly — the growth bound and the chunked trim) and rule 3
(entity scoping — both valve branches); extends the Implemented
`specs/durable-vector-removal` spec §5.3 (owner-directed extension, not a
reconciliation edit); no schema_version bump and no public result-type
change.

## Problem

The `vector_removals` ledger accumulates rows without bound until some
consumer drains it. The enqueue paths (`vector_removals_hard_delete`
trigger, `schema.ts:206-218`; backstop enqueue,
`VectorRemovalRepository.ts:194-213` via `MaintenanceService.ts:402`) only
insert rows; the only consumer is `VectorRemovalService.drain`
(`VectorRemovalService.ts:140-312`), and it runs solely where a host wires
it: setup drain (`WikiMemory.ts:528`), `runExternalDeletions`
(`WikiMemory.ts:567`), the maintenance scheduler's externalDeletions job
(`MaintenanceScheduler.ts:344`), prune's per-id drain
(`MaintenanceService.ts:405-407`), and forget (`MaintenanceService.ts:1443`).

An embedder that sets the sticky marker `external_index_in_use = '1'`
(`VectorRemovalService.ts:128-130`) but registers no `vectorRanker`
hook — exactly the shape the curated-thoughts adoption warned about
(issue #487, filed from CT PR #366's Tier-4 gate) — gets silent unbounded
growth: every hard delete enqueues a row, nothing confirms it, and prune
explicitly keeps the rows (`MaintenanceService.ts:417-419`,
pinned by vectorRemovalPrune.test.ts:97).

The intended drain contract — who sets and clears the marker, who drains,
at what cadence, with what retention — is documented only in fragments
(durable-vector-removal §5.3 gate table; deleting-data.md guide). Nothing
pins it as a contract, and no bound makes a forgotten consumer visible.

## Root cause

The ledger is an obligation store with no owner-side liveness signal:

1. Rows must outlive the fact's hard delete (durable-vector-removal
   non-goal, spec.md:179) — so enqueue-time bounds are correctly absent.
2. The only safe moment to bound the store is prune time, where the engine
   already knows which facts are being finalized. Today the hookless
   decision there is binary (`removeLedger = !externalIndexInUse()`,
   `MaintenanceService.ts:417-419`): when the marker is set, prune keeps
   every pending row forever and reports nothing, so the backlog is
   invisible to any host that never calls `drain`.
3. The marker-set case has a partial signal — gate-`none` drain emits
   `external_deletion_pending` (`VectorRemovalService.ts:146-150`) — but a
   host that never drains never triggers it.

Owner valve constraint (Kurt, ruling msg `1576078199958405121`, restated
2026-11-28 msg `1576081158758998158`): when `external_index_in_use` is
UNSET, capping/trimming pending rows is safe; when SET, the valve emits a
loud diagnostic rather than silently dropping removals for an active
external index during a backlog.

## Evidence

Structural, from the main tip (`a4d4c6df`); no reproduction run needed
because the growth is not a perf effect but an unbounded insert-only path:

- Insert-only under marker SET: trigger
  `vector_removals_hard_delete` enqueues on every live-row hard delete
  (`schema.ts:217`); confirmations happen only inside a hook-gated drain
  (`VectorRemovalService.ts:277-299`).
- Prune keeps rows under marker SET: `MaintenanceService.ts:417-419` +
  test `'without a hook and with the marker set, prune keeps ledger rows'`
  (`vectorRemovalPrune.test.ts:97`).
- Marker UNSET already self-heals on hard delete (the trigger drops
  rows the store no longer claims, `schema.ts:209-213`), so the valve's
  UNSET branch
  is a bounded backstop for pre-marker rows and any residue, not the
  primary gap.
- The backlog the CT adoption feared is marker-SET with no consumer:
  issue #487 quotes the exact shape ("any OTHER embedder that enables
  `external_index_in_use` without a drain consumer gets silent unbounded
  growth").

## Proposed change

### 1. Pin the drain contract (docs)

- **`specs/durable-vector-removal/spec.md`** — add a subsection under §5.3
  ("The drain contract") stating: the marker is set when (and only when) a
  `vectorRanker.onEmbeddingPersisted` hook is configured; the host owns
  drain cadence (setup drain, scheduler job, or explicit `runExternalDeletions()`);
  retention is until a hook call confirms the removal (force drain is the
  sanctioned discard path and clears the marker); an embedder that sets the
  marker accepts an obligation to drain. Add the **consolidation-to-drain
  coupling invariant**: any host running automated sharpening passes
  (Librarian SUPERSEDE consolidation, heal alias-merge/decay) with an
  external vector ranker must pair `externalDeletions` in the same
  maintenance tick — or use `runPendingMaintenance`, whose default job set
  already bundles it (`MaintenanceScheduler.ts:120-121`) — because
  consolidation hard-deletes become unconfirmed ledger rows and stale
  vector ghosts if nothing drains them. Order note: `runPendingMaintenance`
  drains FIRST in each tick (the drain precedes the librarian/heal loop,
  `MaintenanceScheduler.ts:121`), so consolidation rows created by a tick's
  sharpening passes drain on the NEXT tick — an accepted one-tick lag,
  bounded meanwhile by the valve; a host needing same-tick draining calls
  `runExternalDeletions()` after the sharpening jobs.
- **`apps/docs/src/content/docs/guides/deleting-data.md`** — a short
  consumer-facing section mirroring the contract: what happens if you never
  drain (ledger grows; prune warns — see valve below), where the backlog
  count is visible (`getPendingExternalDeletions()`), how to exit
  (`forceDeleteIgnoreRankerHook`), and the coupling invariant above for
  sharpening-style hosts.
- **`INTENT.md`** — the maintenance/diagnostic area carries the valve's
  rule 6 framing: a marker-set backlog is surfaced, never silently dropped;
  rule 6's lead sentence gains the unclaimed-row carve-out, and a short
  paragraph names the silent removals (rows with pruned facts, the
  hard-delete trigger's drops, the valve's bounded trim) and the owner
  ruling behind the valve.

### 2. Prune-time safety valve (bounded, non-breaking)

At the hookless-prune decision point (`MaintenanceService.ts:417-419`
area), extend the existing decision with a bounded cap. Two thresholds,
decoupled per the owner's harmonization review:

- **`MAX_PENDING_LEDGER_ROWS = 10_000`** — the UNSET storage cap.
  **Marker UNSET** → prune may cap/trim the entity's pending rows to this
  cap (newest-by-`seq` retained), deleting the oldest surplus. Safe per the
  owner ruling: an UNSET marker means no hook has claimed the ledger, so
  unclaimed rows are bounded without ceremony (see the honesty note in the
  harmonization pins and the INTENT rule 6 carve-out).
- **`WARN_PENDING_LEDGER_ROWS = 500`** — the SET alert threshold, decoupled
  from the storage cap. **Marker SET** → trim nothing; emit the new typed,
  content-free diagnostic `vector_removals_backlog` (severity `warn`) only
  when the entity's pending count exceeds 500, carrying the count in its
  detail. Envelope follows the `event_retention_held` precedent
  (`MaintenanceService.ts:551`): `{ code, operation: 'prune',
  trigger: 'call', entityId, detail: { count, oldestEnqueuedAt?,
  maxAttempts? } }` — the optional fields go in via the conditional-spread
  pattern the existing `external_deletion_pending` emitter uses
  (`VectorRemovalService.ts:370-374`, r5-m2: `pendingStats` returns
  `number | null` and the detail type is `?: number`; `count > 500`
  implies both are non-null, so the spread always fires in practice).
  The warn emits only on `owner: 'host'` passes — an
  erase is about to wipe the entity, so a "drain faster" warning there is
  noise (r2-m1). Rationale: a SET backlog is live vector drift (ghost
  embeddings of dead/decayed/superseded facts crowding the external
  ranker's top-k pool), so it must surface within days of a broken
  integration, not after months of silent accumulation at a 10,000-row
  threshold. Below 500 the valve stays silent to keep multi-process hosts
  (normal inter-scheduler queueing) from false-alarming.

Execution and scope pins (all four folded from the owner's 2026-11-28
harmonization review):

1. **Thresholds split** as above — the SET diagnostic never waits for the
   storage cap.
2. **Unconditional within its gate (r2-M1):** the valve runs on *every*
   hookless — gate `'none'` — `runPrune` pass where the ledger is present,
   as its own step after the soft-delete-retention block, so neither a
   `prunableIds.length === 0` short-circuit nor the
   `retainSoftDeletedFor: null` retention override
   (vectorRemovalPrune.test.ts:91) can skip it. Gate `'hook'` and
   `'force'` SKIP the valve entirely: the marker is set only in setup's
   background prelude (`WikiMemory.ts:514-515`), so a hook-gated store can
   legitimately have the marker UNSET (pre-setup pass, upgraded store with
   queued rows) — trimming then could drop removals an active hook could
   still confirm, which is exactly the silent drop the owner forbids.
   Recognition of a possible hook-gated owner IS the store-wide marker
   (§5.3 of the durable spec): any hook-gated process sets it in setup's
   prelude before its first drain, so under gate `'none'` a marker UNSET
   means no hook owner has claimed the store (trim safe, per the owner
   ruling) and a marker SET means warn, never trim. What the UNSET trim
   may delete, honestly stated: soft-delete enqueue fires regardless of
   the marker (the trigger has no marker condition), so a hook-gated
   process that soft-deletes between hook configuration and setup's
   prelude creates owed rows under UNSET — rows the pre-setup window can
   trim silently. The owner's ruling accepts exactly this: UNSET means
   unclaimed, and unclaimed rows are bounded without ceremony; claimed
   rows (marker SET) are never trimmed and are warned above the
   threshold. The partial trigger-level safety that does hold: the
   hard-delete enqueue fires only while the marker is SET
   (`schema.ts:217`), a hook-gated process that exits without draining
   leaves the marker SET (so later hookless passes warn, not trim), and
   the marker is cleared by the force paths: setup's force exit clears
   it when nothing is owed, while an entity-scoped force drain discards
   that entity's rows and deletes the store-wide marker even when other
   entities still hold rows (those rows become unclaimed and subject to
   the valve's bound). One more case, stated
   honestly: after a force exit decommissions an index, later soft deletes
   enqueue rows under UNSET whose facts the decommissioned index may still
   hold; for that index alone, the trim deletes nothing currently owed (a
   decommissioned index carries no drain obligation — force is the
   sanctioned discard path), and no broader inference follows: every other
   UNSET row is the ruling-accepted bounded silent trim described above.
   Silence of the UNSET trim is pinned by test (`vectorRemovalValve.test.ts`
   UNSET-trim case asserts no `vector_removals_*` diagnostic).
   A bulk import, embedder switch, or quiet period after a consolidation
   burst must still not strand the backlog behind a no-deletes path.
3. **Entity scoping (INTENT rule 3):** the ledger carries `entity_id`
   (`schema.ts:181-188`), so both the SET count/diagnostic and the UNSET
   trim are scoped `WHERE entity_id = ? AND confirmed_at IS NULL` —
   `runPrune(entityId)` stays strictly per-entity. The shipped asymmetry is
   documented, not changed: `external_index_in_use` is a database-wide meta
   key (durable spec §5.3's physical-store marker), and the drain-contract
   pin states that rationale so the review ladder reads it as a Rule-3
   store-level exception, not a violation.
4. **Indexed, chunked SQL (portable, cap-faithful):** the trim computes TWO
   cutoffs and deletes up to the smaller — `capCut` from
   `SELECT seq … WHERE entity_id = ? AND confirmed_at IS NULL
   ORDER BY seq DESC LIMIT 1 OFFSET 10000` (the newest row that must go to
   respect the cap) and `chunkCut` from the same shape
   `ORDER BY seq ASC LIMIT 1 OFFSET 4999` (the oldest chunk boundary), then
   `DELETE … WHERE entity_id = ? AND confirmed_at IS NULL AND seq <= ?`
   with `min(capCut, chunkCut)`; skip the delete entirely when `capCut` is
   null (entity at or under the cap). This keeps "newest 10,000 retained"
   exact AND bounds each pass to ≤ 5,000 rows (`TRIM_CHUNK_ROWS`),
   the remainder waiting for the next pass so a first-trim on a large
   legacy backlog never holds the WAL writer long enough to spike ambient
   hook reads or trip `SQLITE_BUSY` on concurrent captures. Bare
   `DELETE … LIMIT` is prohibited (not portable across the
   expo-sqlite/better-sqlite3 pair without
   `SQLITE_ENABLE_UPDATE_DELETE_LIMIT`); the delete is one statement per
   pass in its own short transaction, never inside the hard-delete
   transaction, and both cutoff reads share that transaction with the
   delete so a concurrent drain in another process cannot shift the cap
   between the reads and the delete (r2-m2). The DELETE additionally
   carries the trigger's own atomic guard —
   `AND NOT EXISTS (SELECT 1 FROM ${prefix}meta WHERE
   key = 'external_index_in_use' AND value = '1')` (`schema.ts:213`
   pattern, r3-m1) — so a marker that flips mid-transaction (another
   process's setup prelude) cannot make the trim drop rows an external
   index suddenly owes. Null cutoffs mean "no
   constraint from that side" — `min` is taken over the non-null cutoffs
   only (`Math.min(x, null)` is `0` in JS and would delete nothing); the
   method asserts `chunk <= cap` so the chunk side cannot be the looser
   bound. The valve step itself is BEST-EFFORT (r2-M2): a failed trim
   (e.g. `SQLITE_BUSY`) is caught, a `vector_removals_trim_failed`
   diagnostic is emitted, and the error is never rethrown — the hand-off
   at `MaintenanceService.ts:570-571` (`syncedIds` fill + `syncEntries`)
   must still happen regardless (r3-M2; the vacuum checkpoint's
   defer-then-report block is placement precedent only, `:556-563`); the
   valve sits immediately BEFORE the vacuum block (after the
   event-retention block, `:517-554`) so freed pages are reclaimed when
   vacuum runs and the diagnostic order is deterministic for the
   co-emission test (r3-m2). Index honesty — MEASURED, not guessed
   (EXPLAIN QUERY PLAN probe run 2026-11-28 on this machine,
   better-sqlite3, 12,001-row fixture with the production DDL): both
   cutoff SELECTs plan as `SEARCH … USING INDEX … vector_removals_pending
   (entity_id=?)` + `USE TEMP B-TREE FOR ORDER BY` (the
   `(entity_id, attempts, seq)` index, `schema.ts:189-190`, serves the
   entity equality; the order-by sorts the bounded per-entity candidate
   rows — accepted, documented), and the DELETE plans as
   `SEARCH … USING INDEX … vector_removals_pending (entity_id=?)` with a
   scalar subquery probing the meta primary key — so all three
   statements' plans are pin-able in the test (r4-m5 resolved by running
   the probe).

The caps are engine-level and always on; no host configuration is added in
this lane. No schema change: the pending count and the cutoff ride the
existing `vector_removals_pending` partial index (`schema.ts:189-190`); no
schema_version bump (the table is every-open idempotent,
`schema.ts:174-176`).

The new diagnostics re-use the existing detail vocabulary — `count`
(`WikiDiagnosticDetail`, `types.ts:1072`, already carried by
`event_retention_held`/`erase_tombstones_remaining`) plus the
`oldestEnqueuedAt`/`maxAttempts` fields `external_deletion_pending` uses
(`types.ts:1091-1094`) — reusing the EXISTING `reason` field
(`types.ts:1068`, already carried by `prune_checkpoint_incomplete`) for
the failure code, never a second declaration (r4-m1), with its content
pinned as an error-class string that compiles under `strict: true`
(r5-m1):
`err instanceof Error ? (typeof (err as { code?: unknown }).code ===
'string' ? (err as { code: string }).code : err.name) : 'unknown'` —
never `err.message`, which can embed SQL or paths (r4-m2). TWO codes:
`vector_removals_backlog` (the SET-branch warning above) and
`vector_removals_trim_failed` (`warn`, `detail: { reason }` — emitted when
a valve step (probe, stats, or trim) fails, mirroring `prune_checkpoint_incomplete`,
`MaintenanceService.ts:574`) so a failed valve is visible on
`onDiagnostic`, not just a console line (r3-M2). Each needs: a
`WikiDiagnosticCode` entry (the union at
`packages/core/src/types.ts:986-1044`), a severity-table row
(`packages/core/src/utils/diagnostics.ts:18-77`), and a content-free
message template (the `MESSAGE` record, same file `:80-139`).

## Scope ruling

- The #491 hardening pack (write-path EQP probes, `MiniSearchIndexStrategy`
  §10 exception, executed-SQL pin, perf-fixture representativeness caveat)
  stays in #491's cycle (comment `7239350456`) — not re-scoped here.
- CT-side drain consumption is CT's PR-B (issue #487 context); this lane
  ships engine docs + valve only.
- No enqueue-time changes, no auto-force discard, no TTL columns (see
  Rejected alternatives).

## INTENT alignment

- **Rule 3 (entity scoping):** both valve branches are entity-scoped
  (`WHERE entity_id = ?`); the DB-wide `external_index_in_use` marker is
  shipped §5.3 behavior and its physical-store rationale is pinned in the
  drain contract, not introduced by this lane.
- **Rule 6 (honest reporting):** "Nothing is dropped silently, except the
  unclaimed-ledger-row removals described below." The SET branch of the valve drops nothing and
  warns (above the 500-row alert threshold); the UNSET branch silently
  bounds unclaimed rows — the pinned exception (see the honesty note in
  the harmonization pins and the INTENT rule 6 carve-out).
- **Rule 7 (allowance):** the ledger is otherwise the one unbounded store
  in the engine; the prune-time cap bounds only the UNCLAIMED
  (marker-unset) ledger — the marker-SET ledger stays unbounded and is
  only warned about — and the 5,000-row chunk keeps a first-trim from
  monopolizing the WAL writer.
- **Extensions:** durable-vector-removal §5.3 is the owning spec for the
  ledger and is extended under the owner's explicit direction (ruling
  names it as the drain-contract home); INTENT.md gains the rule-6
  carve-out and valve paragraph described in proposed change 1.
  §5.3's existing gate table and non-goal are untouched.

## Files touched

- `packages/core/src/services/MaintenanceService.ts` — valve step in
  `_runPrune` (gate-`none` only, best-effort, after the retention block).
- `packages/core/src/repositories/VectorRemovalRepository.ts` —
  `trimPendingOverflow` (dual-cutoff, chunked; counts reuse `pendingStats`).
- `packages/core/src/types.ts` — `vector_removals_backlog` +
  `vector_removals_trim_failed` diagnostic codes.
- `packages/core/src/utils/diagnostics.ts` — severity rows + message
  templates (two codes).
- `packages/core/__tests__/vectorRemovalValve.test.ts` — new focused valve
  suite.
- `apps/docs/src/content/docs/guides/deleting-data.md` — drain-contract
  section.
- `apps/docs/src/content/docs/guides/diagnostics.md` — the two valve codes'
  table rows.
- `apps/docs/src/content/docs/guides/maintenance.md` — the hookless
  cross-link bullet.
- `specs/durable-vector-removal/spec.md` — §5.3.1 drain-contract subsection.
- `INTENT.md` — the rule-6 carve-out and valve paragraph described in
  proposed change 1.
- `packages/core/__tests__/vectorRemovalPrune.test.ts` — extended only where
  an existing pin needs the valve in scope.

## Test plan

Vitest, `openTestDatabase()` + `LEGACY_AUTO` helpers, raw-SQL asserts on
`llm_wiki_vector_removals` / `llm_wiki_meta` (existing area conventions):

1. **UNSET trim:** seed 15,001 pending rows for one entity (marker
   absent), run prune → first pass deletes exactly 5,000 (chunk bound),
   second pass deletes the 1 remaining surplus row, third is a no-op
   (r2-B1 arithmetic: capCut binds once the backlog is under
   cap+chunk); the retained rows are the newest 10,000 `seq`s; a
   `onDiagnostic` collector sees no `vector_removals_backlog`.
2. **Trim is cap-faithful:** seed 12,000 pending rows UNSET, run one
   prune → exactly 2,000 deleted (the surplus — the ASC chunk cutoff is
   clamped by the DESC cap cutoff, never the other way around).
3. **SET loud above threshold, silent below:** with marker `'1'`, seed 600
   pending rows → one `vector_removals_backlog` diagnostic with the count
   in detail, severity `warn`, rows all kept; seed 400 → no diagnostic,
   rows kept.
4. **Entity scoping (rule 3):** seed a >500 backlog on `repo:*` and a
   10-row backlog on `user:*`; `runPrune('user:…')` emits nothing and
   touches no `repo:*` rows; `runPrune('repo:…')` warns only about its own
   count.
5. **Gate predicate:** the valve runs only under gate `'none'`. With a
   `vectorRanker` hook configured, marker UNSET, and >10,000 pending rows,
   `runPrune` trims NOTHING (r2-M1 — the hook may still confirm those
   removals). Force and hook gates never trim and never warn, regardless
   of marker state. Within gate `'none'`, zero prunable facts still
   evaluates the valve (diagnostic fires on a >500 backlog — proves no
   `prunableIds.length` or `retainSoftDeletedFor: null` short-circuit
   swallowed it).
6. **Best-effort failure isolation (r2-M2, r3-M2):** inject a failing trim
   via `vi.spyOn(VectorRemovalRepository.prototype,
   'trimPendingOverflow').mockRejectedValueOnce(...)` (r4-m3) → prune
   still returns its result, `options.syncedIds` is filled,
   `searchService.syncEntries` ran, the error is NOT rethrown, and one
   `vector_removals_trim_failed` (`warn`, `detail: { reason }` — reason
   pinned as the error-class string, r4-m2) diagnostic is emitted — the
   failure is host-observable on `onDiagnostic`.
7. **Co-emission is intended:** with marker SET, prunable facts, and a
   >500 backlog, one prune pass may emit both `external_deletion_pending`
   (from the hookless drain) and `vector_removals_backlog` — pin both.
8. **Marker string semantics:** set meta value to `'1'` vs `'0'` vs absent —
   only `'1'` (string compare) takes the keep-and-warn branch (pins
   `externalIndexInUse()`'s `=== '1'`).
9. **Existing pins unchanged:** the hookless keep/delete tests
   (vectorRemovalPrune.test.ts:97-113) pass unmodified; drain-level suites
   (vectorRemovalDrain.test.ts) untouched.
10. **Backoff/force untouched:** force-mode prune still discards with
   `external_deletion_discarded`; hook-gated prune still throws
   `PrunePartialFailureError` (MaintenanceService.ts:576-580 path).
11. **Erase-owned passes:** reached through the maintenance service's shared
   prune body with `owner: 'erase'` (erase wipes its own evidence, so the
   private body is the only seam, and the options differ from erase's real
   call — documented in the test): marker SET + 12,000 rows → zero
   `vector_removals_*` diagnostics, rows kept; marker UNSET + 12,000 rows →
   trimmed to the 10,000 cap, zero diagnostics.

## Rejected alternatives

- **Enqueue-time cap:** bounded at insert. Violates the durable spec's
  non-goal ("ledger rows must outlive the fact's hard delete") and could
  drop an obligation at the moment it is created.
- **Auto-force discard when marker SET and backlog exceeds the cap:**
  silently drops removals for an active external index — forbidden by the
  owner valve constraint and INTENT rule 6.
- **TTL/`expires_at` column + migration 20:** adds a schema_version bump
  and a time-based semantic the ledger has never had; the seq-ordered cap
  needs no migration. It rides the existing partial index for the
  entity-scoped SEARCH and accepts a temp-B-tree sort of the entity's
  bounded candidate rows (a perfectly order-matching index would need the
  schema change this lane rules out).
- **Setup-time warning instead of prune-time:** `drainExternalDeletionsOnSetup`
  already emits `external_deletion_pending` for hosts that set up; the gap
  is hosts that never reach a drain — prune is the one pass every host runs.
- **SET warn threshold at the 10,000 storage cap** (the pre-review form):
  in a sharpening-heavy world hard deletes are steady-state exhaust, so a
  marker-SET backlog would drift silently for months before the single
  warning — hence the decoupled 500-row alert threshold.
- **Age-gated SET warning** (any unconfirmed row older than 24h): strictly
  more sensitive, but needs an extra index probe per prune pass and a
  time-semantics decision the ledger has never carried; the count
  threshold at 500 achieves the detection-latency goal. Revisit if a host
  reports sustained sub-500 chronic backlogs.
- **DB-wide trim/count** (no `entity_id` predicate): rejected — the ledger
  carries `entity_id`, and `runPrune(entityId)` must stay rule-3 pure;
  a DB-wide count would also cross-warn namespaces when a host loops prune
  across entities.
