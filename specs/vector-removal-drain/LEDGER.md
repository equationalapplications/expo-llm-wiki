# Ledger — specs/vector-removal-drain

One checkbox per plan task; an evidence link per tick. Tick only after
verification, as a step of the loop.

- [x] T1 — diagnostic plumbing (`vector_removals_backlog` + `vector_removals_trim_failed`; detail `count`/`oldestEnqueuedAt`/`maxAttempts`/`reason`) — `ff1916cd`; controller acceptance 2026-11-28: typecheck exit 0, core suite `Test Files 275 passed (275)` / `Tests 3432 passed (3432)` exit 0, origin == HEAD
- [ ] T2 — repository: `trimPendingOverflow(entityId, cap, chunk, tx?)` (dual-cutoff min over non-nulls, one tx, atomic NOT-EXISTS marker guard, chunk ≤ cap, no `DELETE … LIMIT`, measured EQP pins); counts reuse `pendingStats`
- [ ] T3 — valve step in `_runPrune`: gate `'none'` only, best-effort (caught + `vector_removals_trim_failed`, never rethrown), after retention block / before vacuum, owner-`host`-only warn
- [ ] T4 — drain-contract docs (durable spec §5.3.1 subsection, deleting-data.md, INTENT sentence)
- [ ] T5 — gates and sweep (tsc, full tests, docs build, existing pins unchanged, cleanup-commit + ready-flip discipline)

**What's in flight:** implementation T1 LANDED (`ff1916cd`, controller-verified
275/3432 green, 2026-11-28). T2 dispatch next.
