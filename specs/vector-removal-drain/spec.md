# Vector removals: pin the drain contract and add a prune-time safety valve (issue #487)

**Status:** Draft (2026-11-28) — awaiting owner approval.
**Date:** 2026-11-28
**Intent check:** touches INTENT rule 6 (honest reporting — the loud
diagnostic) and rule 7 (nothing spends your allowance invisibly — the growth
bound); extends the Implemented `specs/durable-vector-removal` spec §5.3/§5.6
(owner-directed extension, not a reconciliation edit); no schema_version bump
and no public result-type change.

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
- Marker UNSET already self-heals on hard delete (the trigger prunes
  nothing-can-owe rows, `schema.ts:209-213`), so the valve's UNSET branch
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
  drain cadence (setup drain, scheduler job, or explicit `wiki.drain()`);
  retention is until a hook call confirms the removal (force drain is the
  sanctioned discard path and clears the marker); an embedder that sets the
  marker accepts an obligation to drain.
- **`apps/docs/src/content/docs/guides/deleting-data.md`** — a short
  consumer-facing section mirroring the contract: what happens if you never
  drain (ledger grows; prune warns — see valve below), where the backlog
  count is visible (`getPendingExternalDeletions()`), and how to exit
  (`forceDeleteIgnoreRankerHook`).
- **`INTENT.md`** — one sentence in the maintenance/diagnostic area: the
  vector-removals ledger is bounded at prune time and a marker-set backlog
  is surfaced, never silently dropped (rule 6/7 framing).

### 2. Prune-time safety valve (bounded, non-breaking)

At the hookless-prune decision point (`MaintenanceService.ts:417-419`
area), extend the existing decision with a bounded cap:

- **Marker UNSET** → prune may cap/trim pending rows to
  `MAX_PENDING_LEDGER_ROWS` (default 10,000, newest-by-`seq` retained),
  deleting the oldest surplus. Safe per the owner ruling: with no active
  external index, no row can owe an embedding.
- **Marker SET** → trim nothing. Emit a new typed, content-free diagnostic
  `vector_removals_backlog` (severity `warn`) carrying the pending count in
  its detail, so a forgotten consumer is loud at every prune pass (INTENT
  rule 6). The rows stay until a drain confirms them or the host discards
  via force mode.

The cap is engine-level and always on; no host configuration is added in
this lane. No schema change: the pending count rides the existing
`vector_removals_pending` partial index (`schema.ts:189-190`) and the trim
is a bounded `DELETE ... WHERE confirmed_at IS NULL AND seq <= ?`; no
schema_version bump (the table is every-open idempotent, `schema.ts:174-176`).

The new diagnostic needs: a `WikiDiagnosticCode` entry
(`packages/core/src/types.ts`, ~:1027 block), a severity-table row
(`packages/core/src/utils/diagnostics.ts:18-77`), and a content-free
message template (same file, ~:122 pattern).

## Scope ruling

- The #491 hardening pack (write-path EQP probes, `MiniSearchIndexStrategy`
  §10 exception, executed-SQL pin, perf-fixture representativeness caveat)
  stays in #491's cycle (comment `7239350456`) — not re-scoped here.
- CT-side drain consumption is CT's PR-B (issue #487 context); this lane
  ships engine docs + valve only.
- No enqueue-time changes, no auto-force discard, no TTL columns (see
  Rejected alternatives).

## INTENT alignment

- **Rule 6 (honest reporting):** "Nothing is dropped silently." The SET
  branch of the valve drops nothing and warns; the UNSET branch only trims
  rows that cannot owe an embedding (the stated reason the durable spec's
  §5.3 already accepts).
- **Rule 7 (allowance):** the ledger is otherwise the one unbounded store
  in the engine; a prune-time cap makes its cost visible and bounded.
- **Extensions:** durable-vector-removal §5.3 is the owning spec for the
  ledger and is extended under the owner's explicit direction (ruling
  names it as the drain-contract home); INTENT.md gains one sentence.
  §5.3's existing gate table and non-goal are untouched.

## Files touched

- `packages/core/src/services/MaintenanceService.ts` — valve at the
  hookless-prune decision point (trim + diagnostic).
- `packages/core/src/types.ts` — `vector_removals_backlog` diagnostic code.
- `packages/core/src/utils/diagnostics.ts` — severity row + message template.
- `apps/docs/src/content/docs/guides/deleting-data.md` — drain-contract
  section.
- `specs/durable-vector-removal/spec.md` — §5.3 drain-contract subsection.
- `INTENT.md` — one-sentence contract pin.
- `packages/core/__tests__/vectorRemovalPrune.test.ts` (and one new
  focused test file if cleaner) — valve tests.

## Test plan

Vitest, `openTestDatabase()` + `LEGACY_AUTO` helpers, raw-SQL asserts on
`llm_wiki_vector_removals` / `llm_wiki_meta` (existing area conventions):

1. **UNSET trim:** seed >10,000 pending rows (marker absent), run prune →
   row count ≤ 10,000; the retained rows are the newest `seq`s; a
   `onDiagnostic` collector sees no `vector_removals_backlog`.
2. **SET loud, no drop:** seed pending rows, set marker to `'1'` (raw meta
   upsert, as vectorRemovalPrune.test.ts:97 does), run prune → rows all
   kept; exactly one `vector_removals_backlog` diagnostic with the pending
   count in detail; severity `warn`.
3. **Marker string semantics:** set meta value to `'1'` vs `'0'` vs absent —
   only `'1'` (string compare) takes the keep-and-warn branch (pins
   `externalIndexInUse()`'s `=== '1'`).
4. **Existing pins unchanged:** the hookless keep/delete tests
   (vectorRemovalPrune.test.ts:97-113) pass unmodified; drain-level suites
   (vectorRemovalDrain.test.ts) untouched.
5. **Backoff/force untouched:** force-mode prune still discards with
   `external_deletion_discarded`; hook-gated prune still throws
   `PrunePartialFailureError` (MaintenanceService.ts:508-512 path).

## Rejected alternatives

- **Enqueue-time cap:** bounded at insert. Violates the durable spec's
  non-goal ("ledger rows must outlive the fact's hard delete") and could
  drop an obligation at the moment it is created.
- **Auto-force discard when marker SET and backlog exceeds the cap:**
  silently drops removals for an active external index — forbidden by the
  owner valve constraint and INTENT rule 6.
- **TTL/`expires_at` column + migration 20:** adds a schema_version bump
  and a time-based semantic the ledger has never had; the seq-ordered cap
  needs no migration and matches the existing newest-first index.
- **Setup-time warning instead of prune-time:** `drainExternalDeletionsOnSetup`
  already emits `external_deletion_pending` for hosts that set up; the gap
  is hosts that never reach a drain — prune is the one pass every host runs.
