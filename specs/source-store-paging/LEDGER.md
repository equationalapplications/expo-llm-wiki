# Ledger — specs/source-store-paging

One checkbox per plan task; an evidence link per tick. Tick only after
verification, as a step of the loop.

- [ ] T1 — paged listing: `ListStoredSourcesOptions` type, byte-identical no-args builder, keyset predicate + `LIMIT`, safe-integer `limit`, named throws (spec §1-§4 RED first)
- [ ] T2 — `hasStoredSource` point probe + `WikiMemory` passthroughs with `assertEntityId` guards (spec §5 RED first)
- [ ] T3 — docs pages (wiki-memory.md, types.md, source-store.md) + durable spec §7 amendment recorded in Errata
- [ ] T4 — measured probe, record-only, timings into spec Errata
- [ ] T5 — gates (tsc, full suite, docs build, #489 pin unedited), founding-doc sweep, cleanup commit (spec → Implemented, plan/LEDGER deleted), `gh pr ready 495`

**What's in flight:** nothing — plan written 2026-11-28 ~15:55 ET; Opus plan-review r1 next, then T1.
