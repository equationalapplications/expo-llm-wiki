# Ledger — specs/vector-removal-drain

One checkbox per plan task; an evidence link per tick. Tick only after
verification, as a step of the loop.

- [x] T1 — diagnostic plumbing (`vector_removals_backlog` + `vector_removals_trim_failed`; detail `count`/`oldestEnqueuedAt`/`maxAttempts`/`reason`) — `ff1916cd`; controller acceptance 2026-11-28: typecheck exit 0, core suite `Test Files 275 passed (275)` / `Tests 3432 passed (3432)` exit 0, origin == HEAD
- [x] T2 — repository: `trimPendingOverflow(entityId, cap, chunk, tx?)` (dual-cutoff min over non-nulls, one tx, atomic NOT-EXISTS marker guard, chunk ≤ cap, no `DELETE … LIMIT`, measured EQP pins); counts reuse `pendingStats` — RED `a937d06d` (9/9 fail) → GREEN `6d097a9c` (+spacing fix `8cfcdec7`); controller acceptance 2026-11-28: typecheck exit 0, core suite `276 files / 3441 tests` exit 0 (baseline+9 exact), origin == HEAD
- [x] T3 — valve step in `_runPrune`: gate `'none'` only, best-effort (caught + `vector_removals_trim_failed`, never rethrown), after retention block / before vacuum, owner-`host`-only warn — RED `c028a294` (8/8 new fail) → GREEN `d8185687`; deviations adjudicated: `as unknown as` cast (TS2352, runtime-identical to pinned expression) + co-emission test INSERT-then-UPDATE fix, both documented; controller acceptance 2026-11-28: typecheck exit 0, core suite `276/3449` exit 0 (baseline+8 exact), origin == HEAD
- [ ] T4 — drain-contract docs (durable spec §5.3.1 subsection, deleting-data.md, INTENT sentence)
- [ ] T5 — gates and sweep (tsc, full tests, docs build, existing pins unchanged, cleanup-commit + ready-flip discipline)

**What's in flight:** T1+T2+T3 LANDED (ff1916cd, 6d097a9c, d8185687;
controller-verified 276/3449 green, 2026-11-28). T4 (docs) dispatch next.
