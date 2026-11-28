# Ledger — specs/vector-removal-drain

One checkbox per plan task; an evidence link per tick. Tick only after
verification, as a step of the loop.

- [ ] T1 — diagnostic plumbing (`vector_removals_backlog` code + severity + message + detail)
- [ ] T2 — repository: entity-scoped `pendingCountFor` + chunked `trimPendingOverflow` (indexed cutoff, no `DELETE … LIMIT`)
- [ ] T3 — valve wiring in the hookless prune path (unconditional, entity-scoped, thresholds 10k/500/5k)
- [ ] T4 — drain-contract docs (durable spec §5.3 subsection, deleting-data.md, INTENT sentence)
- [ ] T5 — gates and sweep (tsc, full tests, docs build, existing pins unchanged)

**What's in flight:** nothing — plan written 2026-11-28 ~09:50 ET; T1 next.
