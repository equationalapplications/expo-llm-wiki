# OKF v0.2 → v0.3 adoption — ledger

In flight: T15 — core okf_extra extraction/storage (§B8)

- [x] 1. T1 okf `parseOkfTimestamp` + `isStaleAfter` (§A1) — evidence: commit `a0f467c`; `pnpm -C packages/okf test` 15 files / 206 passed; core 276 files / 3479 passed after okf rebuild
- [x] 2. T2 okf `deriveTrustTier` currency (§A2) — evidence: commit `91f4c40`; okf 213 passed; core 3479 passed. Owner amendment 2026-12-03: zero current events → `unverified` (commit `98008278`)
- [x] 3. T3 okf parser comments/indentation/raw/issues/anchors (§A3a–f) — evidence: commit `96cf3de2`; okf 15 files / 231 passed; core 3478/3479 — one ruled interim failure (`sourcePointers.test.ts` pins old hoisting; T4's block grammar restores it)
- [x] 4. T4 okf parser block level + rawBlocks (§A3c, §A7) — evidence: commit `11ce0515`; okf 15 files / 255 passed; core 3479/3479 (sourcePointers healed at original expectations, no test edit); core typecheck clean
- [x] 5. T5 okf `parseSourcesFlexible` + surface (§A4, §A6) — evidence: commit `3bc58c17`; okf 15 files / 265 passed; typecheck clean; purely additive (86 insertions, 0 deletions)
- [x] 6. T6 okf root-index metadata (§A5; owner note 1) — evidence: commit `119db948`; okf 15 files / 274 passed; typecheck + build clean; golden fixtures untouched (deletion accounting closes byte-identity)
- [x] 7. T7 okf fixtures golden-v3/edited-v3 + READMEs (§B10) — evidence: commit `22a13b59`; okf 275 tests passed (guard red→green); old trees byte-identical (diff file-list proof); validity windows verified pre-fixture-date
- [x] 8. T8 core migration v20 + Rust pin 20 (§F) — evidence: commit `c2b5757a`; core 277 files / 3489 passed; core typecheck clean; cargo 136 passed (incl. schema_parity); migrated-vs-fresh parity tested both directions; includes disclosed 2-line type-only fix in parseOkfBundle.ts (T6's parseRootIndexMd widening had left core typecheck red)
- [x] 9. T9 core v0.3 detection branches (§B1) — evidence: commit `02712d73`; core 278 files / 3501 passed; core typecheck clean; `detectOkfBundleLayout` exported (three 0.3 branches + integer version compare + 0.4 best-effort + non-conforming = no version; four v0.3 gates introduced as the `isV3Bundle` boolean, unwired); V2 regression additions pin version-only 0.1/0.2 and unknown-profile 0.2 branches
- [x] 10. T10 core status vocabulary (§B4 storage) — evidence: commit `1328b1e8`; core 278 files / 3519 passed (+18 §B4 tests), typecheck clean; RED first (8 of them failed on today's coerce-to-`stable`); `parseLifecycleStatus` shared by both routes (raw string verbatim, ''/null/absent ⇒ `stable`, scalar ⇒ string form, list/mapping ⇒ compact JSON text; report deferred to T18); v0.1 task rule now stores lifecycle `stable` always (refinement 34 — wire `status: draft` no longer leaks into lifecycle); v0.2 fallback byte-identical (unusable `execution_status` + execution-valued wire `status` ⇒ execution from `status`, lifecycle `stable`), every other out-of-vocab value stored raw
- [x] 11. T11 core stale_after pair (§B3) — evidence: commit `1b73bfd0`; core 278 files / 3531 passed (12 new §B3 tests), typecheck clean; RED first (all 12 failed: parse emitted no `stale_after_raw`, writers left the raw column untouched); `parseStaleAfterPair` shared by both routes via okf `parseOkfTimestamp` (date-only + offset-bearing RFC 3339 ⇒ epoch + raw NULL; unparseable ⇒ raw verbatim + epoch NULL; absent/`null`/`''`/`[]` ⇒ both NULL; scalar ⇒ string form, list/mapping ⇒ compact JSON; parser-unreadable ⇒ `unreadable` rule defined, wired by T15); `setStaleAfter`/`setStaleAfterTask` set `stale_after_raw = NULL` alongside the cutoff (valid write clears raw, clearing NULLs both), `updated_at` untouched; no clip on the wire parse — the `IMPORT_TITLE_MAX` clip is T16's importDump check
- [x] 12. T12 core tags/sources/citations gate (§B5) — evidence: commit `cbe92821`; core 278 files / 3540 passed (+9 §B5 tests), typecheck clean; RED first (7 failed: scalar `tags` dropped, bare-mapping `sources` dropped on both routes, invalid entries cast into `okf_sources`, v0.3 synthesized `# Citations`); `parseTagsList` (scalar string ⇒ one-element list, `''` ⇒ `[]`, list filter unchanged) and `parseSourcesFlexible` on BOTH routes, every version (bare mapping ⇒ one source; an entry without mapping + non-empty string `resource` is ignored and never cast — `sources_entry_invalid:<n>` count left for T18's report); `# Citations` fallback fires only when `sources` is absent AND not `isV3Bundle` (refinement 50; llm-wiki/3 declaring `okf_version: 0.2` rides the v0.3 path per the T9 ruling — test-pinned); parser-unreadable `sources` counts as present — rule defined at the gate, wired by T15
- [x] 13. T13 core generated.at timestamps (§B11) — evidence: commit `9c4789f9`; core 278 files / 3548 passed (+8), typecheck clean; RED first (offset-less `generated.at` read as local time on fact/task/version-less routes); chain `generatedAt ?? timestamp-fallbacks` order-preserved with `??` (epoch 0 survives); TZ-invariance pinned under UTC + Australia/Eucla with a self-proof assertion; in-passing T12 comment fix (comment-only, superseded wording routed to T14)
- [x] 14. T14 core path resolution (§B2) — evidence: commit `6a9cd26a`; core 278 files / 3562 passed, typecheck clean; RED first (8 failures = each §B2 behavior); shared `strictTargetPath` (v0.3: `/`-rooted exact bundle-root lookup on an alias-free canonical map + file-directory only; ≤0.2 arms byte-identical incl. §12.1 fallback; `/`-rooted pre-lookup added to ≤0.2 log links); traversal safe by construction (map-key-only, no fs access); `okfVersionInterop.test.ts` extended not recreated (brief's "(new)" was stale)
- [ ] 15. T15 core okf_extra extraction/storage (§B8) — evidence:
- [ ] 16. T16 core importDump checks + diagnostics (§B12; owner note 2) — evidence:
- [ ] 17. T17 core bundle metadata round-trip (§B7, §D) — evidence:
- [ ] 18. T18 core parse report + type-less skip (§B13, §B6) — evidence:
- [ ] 19. T19 core export v3 (§B3/§B6/§B8/§F) — evidence:
- [ ] 20. T20 core superseded_by + projection (§B9) — evidence:
- [ ] 21. T21 core gated upserts + shared instant (§C2, §C5) — evidence:
- [ ] 22. T22 core stamping + heal downgrades (§C1, §C4) — evidence:
- [ ] 23. T23 core trust-append json_patch (§C landmine) — evidence:
- [ ] 24. T24 core excludeDrafts reads + unknownStatus (§B4 reads) — evidence:
- [ ] 25. T25 core erase coverage composite (§D) — evidence:
- [ ] 26. T26 docs — profile §13/§14, docs site, READMEs (§E) — evidence:
- [ ] 27. T27 full verification + release notes (§F) — evidence:

## Discrepancies

- (none)
