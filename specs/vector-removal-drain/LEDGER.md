# Ledger — specs/vector-removal-drain

One checkbox per plan task; an evidence link per tick. Tick only after
verification, as a step of the loop.

- [ ] T1 — diagnostic plumbing (`vector_removals_backlog` + `vector_removals_trim_failed`; detail `count`/`oldestEnqueuedAt`/`maxAttempts`/`reason`)
- [ ] T2 — repository: `trimPendingOverflow(entityId, cap, chunk, tx?)` (dual-cutoff min over non-nulls, one tx, atomic NOT-EXISTS marker guard, chunk ≤ cap, no `DELETE … LIMIT`, measured EQP pins); counts reuse `pendingStats`
- [ ] T3 — valve step in `_runPrune`: gate `'none'` only, best-effort (caught + `vector_removals_trim_failed`, never rethrown), after retention block / before vacuum, owner-`host`-only warn
- [ ] T4 — drain-contract docs (durable spec §5.3.1 subsection, deleting-data.md, INTENT sentence)
- [ ] T5 — gates and sweep (tsc, full tests, docs build, existing pins unchanged, cleanup-commit + ready-flip discipline)

**What's in flight:** PLAN CYCLE CONVERGED (r5 APPROVE WITH NITS, all nits
folded; spend $3.91/$8). Implementation not started — next session per
owner handoff.
