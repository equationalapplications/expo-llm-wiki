## [9.23.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.23.0...v9.23.1) (2026-12-08)

### Bug Fixes

* **deps:** bump node-forge floor to 1.4.4 (GHSA-w73w-hhm4-q25p) + fold 2 new tar HIGHs into the audit bridge ([bc6822c](https://github.com/equationalapplications/expo-llm-wiki/commit/bc6822cb8f4ae25a4f09fa67e44b2339d70f8601)), references [#278](https://github.com/equationalapplications/expo-llm-wiki/issues/278)

### Miscellaneous Chores

* **review:** fold 3 T3-Opus minors (comment precision) ([f0400d5](https://github.com/equationalapplications/expo-llm-wiki/commit/f0400d531b92abfa51da79e28b02c784012e3455)), references [#512](https://github.com/equationalapplications/expo-llm-wiki/issues/512) [#532](https://github.com/equationalapplications/expo-llm-wiki/issues/532) [#278](https://github.com/equationalapplications/expo-llm-wiki/issues/278) [#278](https://github.com/equationalapplications/expo-llm-wiki/issues/278)
* **review:** fold 4 T4-Fable minors (comment precision + patched-version record) ([cef1107](https://github.com/equationalapplications/expo-llm-wiki/commit/cef1107b0a3aecd970a020842b54d3d58c5e7e22))

## [9.23.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.22.2...v9.23.0) (2026-12-06)

### Features

* **core:** export-continue filters for okf_sources / okf_usage_window ([#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522)) ([831d29a](https://github.com/equationalapplications/expo-llm-wiki/commit/831d29abd22afa718913519cf4bff4ac530f4dc6)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519) [#527](https://github.com/equationalapplications/expo-llm-wiki/issues/527) [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)

### Bug Fixes

* **core:** r1 T1.5 folds — writer-tolerated undefined window fields, spec Implemented, parser pin ([c949ed3](https://github.com/equationalapplications/expo-llm-wiki/commit/c949ed38db6c933dc151724b32d3b2b9f6d4eaec)), references [#521-family](https://github.com/equationalapplications/expo-llm-wiki/issues/521-family)
* **core:** r2 T1.5 folds — stale docs prose, receipt re-exports, plain-object guard ([996a6cf](https://github.com/equationalapplications/expo-llm-wiki/commit/996a6cf5a0065d99890e7d805e9b433e6fd9010f)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519) [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522)
* **core:** T3 c1 folds — non-finite ownership, falsy guards, entry-window contract, spec sync ([ff7436e](https://github.com/equationalapplications/expo-llm-wiki/commit/ff7436e9415574954ec2844849ba6c65b96c73dc)), references [#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521) [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)
* **core:** T4 c1 folds — __proto__ probe bypass, entry-window live branch, provenance + prose ([d83503d](https://github.com/equationalapplications/expo-llm-wiki/commit/d83503d83888728b9beb3944d79abd0d74f7b697)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)

### Documentation

* **specs:** [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) owner rulings folded (Q1-Q4 + 2 contract checks); Status: Reviewed ([9041af9](https://github.com/equationalapplications/expo-llm-wiki/commit/9041af98ac5dfd1a5bfa1d733844df0fd300aab5)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519) [#529](https://github.com/equationalapplications/expo-llm-wiki/issues/529)
* **specs:** [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) sibling-column export-abort spec (owner ruling carrier) ([80e72f8](https://github.com/equationalapplications/expo-llm-wiki/commit/80e72f870f7e550bfc40fd40bac24430c40d9a17)), references [#527](https://github.com/equationalapplications/expo-llm-wiki/issues/527) [519/#520](https://github.com/equationalapplications/expo-llm-wiki/issues/520)
* **specs:** [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) T3 delta residuals — Gates scope line, plan/ledger disposition recorded ([7efefb5](https://github.com/equationalapplications/expo-llm-wiki/commit/7efefb5265cd9300330f18f53b8c030220132ef4))

### Miscellaneous Chores

* **specs:** [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) cleanup — delete transient plan/ledger per specs/README lifecycle ([654a6a1](https://github.com/equationalapplications/expo-llm-wiki/commit/654a6a1059ab69fef02a30bc7e6bb43d464db60f))

### Tests

* **core:** pin the [#527](https://github.com/equationalapplications/expo-llm-wiki/issues/527) by-design loud throw for non-finite root bundleMetadata ([2b6cfcf](https://github.com/equationalapplications/expo-llm-wiki/commit/2b6cfcfabbc6070a51e0a3ccd971437f4baeda94)), references [519/#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522)
* **core:** r3 follow-up — the parser pin exposed a wrong ground truth, spec corrected ([f5ef66f](https://github.com/equationalapplications/expo-llm-wiki/commit/f5ef66f9d14bc4512ea1338e5d01460bd6fc55c4))
* **core:** r3 T1.5 fold — de-vacuous the parser silent-drop pin ([bbec072](https://github.com/equationalapplications/expo-llm-wiki/commit/bbec07274f42d2a33675f8d57406427888d1c84e))

## [9.22.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.22.1...v9.22.2) (2026-12-06)

### Bug Fixes

* **core:** copy-on-write strip, own-property fallback lookup, receipt count — 3-3 r4 fold ([b18bcb5](https://github.com/equationalapplications/expo-llm-wiki/commit/b18bcb5d2ed5458d1c864bf59a7ccbe9392e260a))
* **core:** export-continue on non-finite row fields + import clamp — 3-3 r2 fold ([3d203f5](https://github.com/equationalapplications/expo-llm-wiki/commit/3d203f5903a20abc7902721006b09e101d1f045f)), closes [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)
* **core:** isolate droppedNonFinite receipts from diagnostic-hook mutation ([62b2eba](https://github.com/equationalapplications/expo-llm-wiki/commit/62b2eba4c592b27bd406d108820e8e4351ee6a6e))
* **core:** receipted finite fallbacks for non-finite valid_from — 3-3 r9 fold ([2732ad0](https://github.com/equationalapplications/expo-llm-wiki/commit/2732ad0f77e7ef1f589c3c8a76fa88da0eb59f99)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)
* **core:** root->record depth exemption + sign-aware valid_to fallback — 3-3 r7 fold ([d8a2c81](https://github.com/equationalapplications/expo-llm-wiki/commit/d8a2c81fe6efb36b2529dee5e5b8a0ea1dcb166b))
* **core:** root-only fallback via explicit isRoot flag, writer-budget depth bound — 3-3 r6 fold ([be78244](https://github.com/equationalapplications/expo-llm-wiki/commit/be78244a7010c1793191b7df897fd3f54fd21c67))
* **core:** root-only tombstone fallback, writer-faithful depth walk — 3-3 r5 fold ([2a68618](https://github.com/equationalapplications/expo-llm-wiki/commit/2a68618386b0abdd56c14dd2cdbd17504be90106))
* **core:** sign-aware valid_to (fact rows) + valid_from +Infinity throw — 3-3 r8 fold ([dd524cc](https://github.com/equationalapplications/expo-llm-wiki/commit/dd524cc2912d2aabf5a01796eb1d2ebf9915ead5))
* **core:** unconditional droppedNonFinite receipt, nested strip, tombstone fallback — 3-3 r3 fold ([712c4b7](https://github.com/equationalapplications/expo-llm-wiki/commit/712c4b7e4c8c0d2e27fd051180f00b56784f6f2e)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)
* **okf:** fold 3-3 review r1 — B1 parse-path guard, anchor-shape quoting, C1 escapes, keyed error ([7fac589](https://github.com/equationalapplications/expo-llm-wiki/commit/7fac58956e992a97a5cea6efc78b560dc3725253)), references [#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521)
* **okf:** quote flow values/keys the parser rejected — [#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521) round-trip matrix ([c9fbec4](https://github.com/equationalapplications/expo-llm-wiki/commit/c9fbec433e367d34096e81795280f51448d4f667))

### Documentation

* **core:** qualify the OKF_MAX_DATE_MS never-live claim to asOf < the sentinel ([302fa9a](https://github.com/equationalapplications/expo-llm-wiki/commit/302fa9a2d81c58383badb33aed4ab3a6cae860b7))
* **spec:** 521 okf writer-side quoting — round-trip matrix spec + plan ([7ea5ef1](https://github.com/equationalapplications/expo-llm-wiki/commit/7ea5ef16a48252f254ad1ef55670cf907e7913dd))
* **spec:** fold T4-r11 + haiku-delta nits — sentinel naming, permanent-substitution note, sharing non-contract ([f7b5a4e](https://github.com/equationalapplications/expo-llm-wiki/commit/f7b5a4e4cfe0fac72237d1f6811a9c11c58b31c9))

### Tests

* **core:** fold T4-r11 minors — OKF_MAX_DATE_MS constant, projection pin, gate test ([a87cee0](https://github.com/equationalapplications/expo-llm-wiki/commit/a87cee058ee85cd61733b748fac65b256fa8ab85))
* **core:** spec throw-sentence retraction, NaN projection alignment, Date-safe sentinel — 3-3 r10 fold ([56f7001](https://github.com/equationalapplications/expo-llm-wiki/commit/56f7001485758de868d7f9d6f761a4c903e6501b))
* **okf:** fold review findings — degenerate values + control-char keys in the [#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521) matrix ([006a4e8](https://github.com/equationalapplications/expo-llm-wiki/commit/006a4e8cde49b42c955217e53ac2263b521ae6d3))

## [9.22.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.22.0...v9.22.1) (2026-12-06)

### Bug Fixes

* **deps:** drop dead exact terser selector + correct comment facts (T4 Fable cycle-1 minors) ([2515bee](https://github.com/equationalapplications/expo-llm-wiki/commit/2515bee2212fbcf318f70eefde455ecedd020d7f))

### Documentation

* **deps:** reword terser exact-selector rationale + fix undici pointer (T3 cycle-2 minors) ([d12ec14](https://github.com/equationalapplications/expo-llm-wiki/commit/d12ec145a2095387c0461326dcbe173f21c3f34e))

### Miscellaneous Chores

* **deps:** add exact terser@5.51.2 selector + fix retirement note (CodeRabbit minors) ([cb4cdf0](https://github.com/equationalapplications/expo-llm-wiki/commit/cb4cdf0d792d853dcf73c48945557838eb803b14))
* **deps:** force terser >=5.51.4 (GHSA-6jpm-p5cq-9q44, Dependabot [#211](https://github.com/equationalapplications/expo-llm-wiki/issues/211)) ([7fadca4](https://github.com/equationalapplications/expo-llm-wiki/commit/7fadca4f54599915fe2f55979c2ccf04ff1f0081))

## [9.22.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.21.2...v9.22.0) (2026-12-05)

### Features

* **core),docs,docs(spec:** droppedVerified return receipt — owner ruling resolves T4 c2 M1 ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([72b44b6](https://github.com/equationalapplications/expo-llm-wiki/commit/72b44b6490962a4903f5e971bc12acd1210d57c7))
* **core:** export keeps going on unserializable okf_verified elements — per-element filter + okf_verified_corrupt_dropped ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([8859697](https://github.com/equationalapplications/expo-llm-wiki/commit/885969721026e91dde071242bc9b921e11175063)), references [#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510) [post-#512](https://github.com/post-/issues/512)

### Bug Fixes

* **core),docs,docs(spec:** fold T4 Fable cycle 1 (full PR, $3.62) — APPROVE WITH CHANGES, no blockers ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([2504b92](https://github.com/equationalapplications/expo-llm-wiki/commit/2504b925ae066e6510f47ba19894c7cda054a7e8)), references [#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521) [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) [#522](https://github.com/equationalapplications/expo-llm-wiki/issues/522) [#513](https://github.com/equationalapplications/expo-llm-wiki/issues/513) [#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510) [#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510)
* **core),docs(spec:** fold independent review — gate the export sanitize pass off llm-wiki/1; commit spec clarifications ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([105a6ca](https://github.com/equationalapplications/expo-llm-wiki/commit/105a6ca19b2f9f68680dea3a0d77bb4f766582c1)), references [superseded-#513-pin](https://github.com/superseded-/issues/513-pin)

### Documentation

* **core:** [#513](https://github.com/equationalapplications/expo-llm-wiki/issues/513) read-surface okf_verified contract — keep raw + document (owner ruling b) ([0366956](https://github.com/equationalapplications/expo-llm-wiki/commit/0366956fa4323dc7075385d9d5d3dfd566db4742))
* fold CodeRabbit minor — llm-wiki/1 exports omit verified by design ([4508cce](https://github.com/equationalapplications/expo-llm-wiki/commit/4508ccef8fc40b6b4020d7d3d1253f5ffc24b6b3)), references [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)
* fold review r1 — last_verified_* are stored columns, not read-derived; spec names the crate's raw columns ([781ee4a](https://github.com/equationalapplications/expo-llm-wiki/commit/781ee4a163d7adc23a067dfdcd1ca016e7cf9fee))
* okf_verified_corrupt_dropped export surface — [#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519) export filter contract + onDiagnostic pass-through snippet ([a3b885c](https://github.com/equationalapplications/expo-llm-wiki/commit/a3b885c79a3b9adcfcc81cab505bc6a6959d260d))
* **spec:** cleanup — okf-verified-export-depth Status: Implemented; plan.md + LEDGER.md removed (repo lifecycle step 4, before the ready flip) ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([c445c10](https://github.com/equationalapplications/expo-llm-wiki/commit/c445c1000e154450f33a16f8383bd6be930bab9b))
* **spec:** fold CodeRabbit — supersede the read-surface export pin statements (§3/§5) explicitly; document the receipt/diagnostic split and the llm-wiki/1 skip ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([d881906](https://github.com/equationalapplications/expo-llm-wiki/commit/d8819060d4a69eb1a52e3d74c4548cfaa62dec8b))
* **spec:** fold owner rulings into [#513](https://github.com/equationalapplications/expo-llm-wiki/issues/513) spec — keep raw + document, no predicate export; Status: Reviewed ([b4f3165](https://github.com/equationalapplications/expo-llm-wiki/commit/b4f3165b97c6641f7d92a7d4f2c7af50d593b324))
* **spec:** fold owner spec pass — hydrated WikiDiagnostic callback (§3.4), direct-JSON importDump premise (§6); Status: Reviewed ([34f249e](https://github.com/equationalapplications/expo-llm-wiki/commit/34f249ebef6dd3eae87576eb3d9f7ab594c24af6))
* **spec:** fold T1.5 r1 (haiku high, $0.015) — ledger RED-count accuracy + round-trip scope note ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([452d193](https://github.com/equationalapplications/expo-llm-wiki/commit/452d193d57ac73f6a74cc74da4c7018477a7a234))
* **spec:** ledger — Tasks 1-3 ticked with real run evidence ([642b788](https://github.com/equationalapplications/expo-llm-wiki/commit/642b78817a4e7cf767121bfea94059d4ced2e445))
* **spec:** okf-verified read-surface spec ([#513](https://github.com/equationalapplications/expo-llm-wiki/issues/513)) — decide read-time strip vs keep-raw+document ([24ac45d](https://github.com/equationalapplications/expo-llm-wiki/commit/24ac45d29f1be0ffeb80cc4b7d71cf1584764286))
* **spec:** okf-verified-export-depth — export filter + diagnostic ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519), owner ruling option 1) ([abb017f](https://github.com/equationalapplications/expo-llm-wiki/commit/abb017f570bcd5d03db0e092867fb6d9e38a2d7a))
* **spec:** plan + ledger for [#513](https://github.com/equationalapplications/expo-llm-wiki/issues/513) implementation ([a00eb2c](https://github.com/equationalapplications/expo-llm-wiki/commit/a00eb2c3cd787e7137a4117ec1199f278367d9e4))
* **spec:** plan + ledger for okf-verified-export-depth implementation ([fd8ec38](https://github.com/equationalapplications/expo-llm-wiki/commit/fd8ec38e4d8abe18031ed2ed66786b330ce39355))
* **test:** pin the settling-advance budget in the comment (Opus delta r2 fold) ([de0bbb8](https://github.com/equationalapplications/expo-llm-wiki/commit/de0bbb8b699ad6a7b40f0268e5d2121866ea9a9e))

### Miscellaneous Chores

* **spec:** [#513](https://github.com/equationalapplications/expo-llm-wiki/issues/513) cleanup — spec flips to Implemented; plan and ledger deleted (pre-ready) ([9af9668](https://github.com/equationalapplications/expo-llm-wiki/commit/9af9668c0bde85fbd19f75d4d11eb1691f4c5e49))

### Tests

* **core),docs,docs(spec:** fold T3 Opus cycle 2 (delta, $0.74) — APPROVE WITH NITS, no blockers/majors ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([b8dcb9a](https://github.com/equationalapplications/expo-llm-wiki/commit/b8dcb9a9207989525e3135790aae40a43c0f879c)), references [#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510) [#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521)
* **core),docs(spec:** fold T1.5 r3 (haiku max, $0.017) — flow-breaking round-trip case + wire-change note + ledger counts ([#519](https://github.com/equationalapplications/expo-llm-wiki/issues/519)) ([63ee99c](https://github.com/equationalapplications/expo-llm-wiki/commit/63ee99cccda7e00d30cc49fcdcee45981cf78bdc))
* **core:** assert the timeout-wins outcome behaviorally (T1.5 r3 fold) ([46f14c0](https://github.com/equationalapplications/expo-llm-wiki/commit/46f14c0e91c674667e3bf9953ccfad63eb5d527b)), references [#515](https://github.com/equationalapplications/expo-llm-wiki/issues/515)
* **core:** correct the [#515](https://github.com/equationalapplications/expo-llm-wiki/issues/515) flake mechanism in the comment (T1.5 r2 fold) ([9cfcf86](https://github.com/equationalapplications/expo-llm-wiki/commit/9cfcf8684297e93d57722a73d4a254b1a6918d3c))
* **core:** flush microtasks + pin the fake-timer race wiring ([#515](https://github.com/equationalapplications/expo-llm-wiki/issues/515) T1.5 r1 fold) ([fcf01e4](https://github.com/equationalapplications/expo-llm-wiki/commit/fcf01e491670c09f4979ae91c211ee3aae1b3483))
* **core:** force the forget timeout race winner with fake timers ([#515](https://github.com/equationalapplications/expo-llm-wiki/issues/515)) ([7fb03db](https://github.com/equationalapplications/expo-llm-wiki/commit/7fb03dbc63345f2f681a87cc51957b98a89fcac7)), references [#514](https://github.com/equationalapplications/expo-llm-wiki/issues/514)
* **core:** reconnect hookSleepSettled to the hook's completion (CodeRabbit fold) ([cb3b23f](https://github.com/equationalapplications/expo-llm-wiki/commit/cb3b23f7e149b52f3807b30f2af63448dadc636d)), references [#517](https://github.com/equationalapplications/expo-llm-wiki/issues/517)
* **core:** T3 Opus tidies — scoped afterEach, review note out of code ([ae5c2d5](https://github.com/equationalapplications/expo-llm-wiki/commit/ae5c2d5abdcf4bfe8afe6ad74d5fea42af937954))

## [9.21.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.21.1...v9.21.2) (2026-12-05)

### Bug Fixes

* **core:** array-gate the okf trust-append history arm — close the bare-mapping laundering hole (T1.5 r1 folds) ([8e04a54](https://github.com/equationalapplications/expo-llm-wiki/commit/8e04a547ed472e7f5aec5c9bee817de1d439a06d))
* **core:** document the okf drop-report bounds; pin host-rollback delivery (T4-D4 folds) ([574b0e0](https://github.com/equationalapplications/expo-llm-wiki/commit/574b0e07661752de944970db3e4f787413ceb3d9))
* **core:** emit okf_verified_corrupt_dropped diagnostic on import sanitize drops (T1.5 r3 folds) ([3d8d699](https://github.com/equationalapplications/expo-llm-wiki/commit/3d8d699b82118fd7f0e49a0b387b09934d75eb4a))
* **core:** no internal transaction in okf trust appends — host-owned transactions stay safe (T4-D3 folds) ([b139dee](https://github.com/equationalapplications/expo-llm-wiki/commit/b139deef5a34cd366b68d691e9e94e6bb6fcbff0))
* **core:** okf drop diagnostics report only real drops, deliver post-commit (T4-D1 folds) ([9044627](https://github.com/equationalapplications/expo-llm-wiki/commit/904462782b05591c24697da45a412c7456627b00))
* **core:** okf drop reports gated on real row writes; bound wording honest (T4-D5 approve-with-minors folds) ([4e24cef](https://github.com/equationalapplications/expo-llm-wiki/commit/4e24cef29825a364cb511594c4e603aa7e3c933a))
* **core:** per-call diagnostic buffers for okf trust appends — rolled-back writes deliver nothing (T4-D2 folds) ([abad716](https://github.com/equationalapplications/expo-llm-wiki/commit/abad716a0ca08801442c6938317592d77b8e49c0))
* **core:** report every okf_verified drop (INTENT §6) — append + import paths emit okf_verified_corrupt_dropped (T4-R1 folds) ([0fae0ba](https://github.com/equationalapplications/expo-llm-wiki/commit/0fae0ba13211b197b0a9b98f8f48b69960e9ed12))
* **core:** type-column element filter + caller-batch plain-object filter on okf trust appends (T1.5 r2 folds) ([881a38b](https://github.com/equationalapplications/expo-llm-wiki/commit/881a38b72f707e307a933d5352ab485064f86166))
* **okf:** fold [#512](https://github.com/equationalapplications/expo-llm-wiki/issues/512) review r1 — trust-append drops non-object elements; spec synced; import wraps bare mapping ([1ec1360](https://github.com/equationalapplications/expo-llm-wiki/commit/1ec13609a5177b90d4f3335a07a03c8f5bbe8974))
* **okf:** fold [#512](https://github.com/equationalapplications/expo-llm-wiki/issues/512) review r2 — append preserves stored bare mapping; okf-v03 spec amended ([da513fb](https://github.com/equationalapplications/expo-llm-wiki/commit/da513fb24f9ee77462d1d86638a96061dd5643bd)), references [#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510)
* **okf:** fold [#512](https://github.com/equationalapplications/expo-llm-wiki/issues/512) review r3 — bare-mapping append pinned as loud pre-existing failure; drift-pin table test; tasks-arm test ([6939a0d](https://github.com/equationalapplications/expo-llm-wiki/commit/6939a0dab3c79ae2b5d1b8cb9d6b2267ee9e8892))
* **okf:** guard non-object okf_verified entries across tier, latestVerified, import ([#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510)) ([e65bfad](https://github.com/equationalapplications/expo-llm-wiki/commit/e65bfad742e6f3cc1db11f4b08748d72fe591d52))

### Continuous Integration

* extend tar audit bridge with GHSA-9239-v992-p74f (20th tar HIGH, published after the 2026-12-03 bridge landed) ([a5c4f4f](https://github.com/equationalapplications/expo-llm-wiki/commit/a5c4f4f8a4f6577233c8e61d09673c19de1167f6))

## [9.21.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.21.0...v9.21.1) (2026-12-05)

### Bug Fixes

* **graphrag-core:** hydration read-rule tests 6-11 (spec §2, red-first) ([50423e0](https://github.com/equationalapplications/expo-llm-wiki/commit/50423e0753801399a6dfa3070c7f33ea8e45ac62))
* **graphrag-core:** hydration reads stale_after_raw and the generated_by currency cutoff (spec §2) ([46b7866](https://github.com/equationalapplications/expo-llm-wiki/commit/46b7866b1b968c3f04e6dc38cf99136b9a639168))
* **graphrag-core:** okf helpers follow the OKF v0.3 read rules (spec §1) ([8cc974d](https://github.com/equationalapplications/expo-llm-wiki/commit/8cc974d559c57ff54251761d8503bacc560eecee))
* **graphrag-core:** R2 review nits — lossy generated_by DTO, REAL stale_after test, edge assertions, README wording (review fold R2) ([d97a60a](https://github.com/equationalapplications/expo-llm-wiki/commit/d97a60a1201b2fdc752e6f4140e489d60f2e4aad))
* **graphrag-core:** read entry columns via ValueRef so invalid UTF-8 maps to a defined result (review fold R1) ([65d9c93](https://github.com/equationalapplications/expo-llm-wiki/commit/65d9c93b60599a15328f00aa12653011b023ec7e))
* **graphrag-core:** replay the okf_v03_read_rules fixture in hydration and walk tests (spec §6.3) ([6fd1b01](https://github.com/equationalapplications/expo-llm-wiki/commit/6fd1b0155c3a63da27ce5287e682b5a6b1fcb293))
* **graphrag-core:** schema check requires stale_after_raw; divergence warnings removed (spec §3, §4) ([2e18e91](https://github.com/equationalapplications/expo-llm-wiki/commit/2e18e919cd11fc0620acbed6f32e6e2da6cb6e98))
* **graphrag-core:** schema read-rule tests 14-15 (spec §3-§4, red-first) ([be1166b](https://github.com/equationalapplications/expo-llm-wiki/commit/be1166bf4592fb26ff0537d6cf0b9e6dcfa2b520))
* **graphrag-core:** task 2 controller compile/lint fixup — cargo fmt --check drift on parse_digits wrap (gate: cargo fmt) ([75860f5](https://github.com/equationalapplications/expo-llm-wiki/commit/75860f58006a37a433e8f93d0f0e6b5f356b2dde))
* **graphrag-core:** task 3 controller compile/lint fixup — cargo fmt wrapping in hydrate.rs (gate: cargo fmt) ([a14fb80](https://github.com/equationalapplications/expo-llm-wiki/commit/a14fb80f39514182585a267d587973a9f77a1304))
* **graphrag-core:** test DDLs carry the v20 entries columns (spec §5) ([c09fb73](https://github.com/equationalapplications/expo-llm-wiki/commit/c09fb73953cac5a168afd2e747ad49ee3c3793ec))

### Documentation

* **graphrag-core:** BLOB example is driver-dependent — Uint8Array vs Node Buffer (CodeRabbit R1 fold) ([94756e2](https://github.com/equationalapplications/expo-llm-wiki/commit/94756e296b638473c4cf8c14ce9a8b3f4c4fb6c8))
* **okf:** record the 2026-12-04 raw-only downgrade ruling (spec §7) ([f178e57](https://github.com/equationalapplications/expo-llm-wiki/commit/f178e57dbbb4ff0224ffba6240378e415015579d))
* **specs:** 3-3 cycle R2 folds — fixture counts + existsSync guard, distinct updated_at seeds, no-twin vectors named, TEXT/BLOB DTO difference, epoch-0 wording ([74f9090](https://github.com/equationalapplications/expo-llm-wiki/commit/74f9090dc91b2ecda5456f8621d78d8330bcfa6e))
* **specs:** 3-3 round 2 folds — non-TEXT generated_by declared difference; spec as-built amendments (R2 nits) ([789fa1f](https://github.com/equationalapplications/expo-llm-wiki/commit/789fa1f9fb32db727f1be349cef3a35d7db06a37))
* **specs:** 3-3 round 3 folds — four-item counts, non-TEXT generated_by tests, formatting (review fold R3) ([8817993](https://github.com/equationalapplications/expo-llm-wiki/commit/8817993589e4f29b6ed560e8935643eac7a03c06))
* **specs:** add graphrag-v20-read-rules spec (issue [#506](https://github.com/equationalapplications/expo-llm-wiki/issues/506)) ([b339056](https://github.com/equationalapplications/expo-llm-wiki/commit/b33905661cc35e9f48405a54f1442d6e1e707ea1))
* **specs:** graphrag-v20-read-rules — cycle-3 nits + owner rulings; Status flips to Reviewed ([f290fa8](https://github.com/equationalapplications/expo-llm-wiki/commit/f290fa8dc9d539893a4843db569a23889b12ba24)), references [#510](https://github.com/equationalapplications/expo-llm-wiki/issues/510)
* **specs:** graphrag-v20-read-rules — owner review folds ([f8145ba](https://github.com/equationalapplications/expo-llm-wiki/commit/f8145ba82eaa7293645ae7409381231a71f0a698))
* **specs:** graphrag-v20-read-rules — plan and ledger for the reviewed spec ([98e47c9](https://github.com/equationalapplications/expo-llm-wiki/commit/98e47c9160fa1a566abc48c923072987f7e30824))
* **specs:** graphrag-v20-read-rules implemented; plan and ledger removed ([50997fa](https://github.com/equationalapplications/expo-llm-wiki/commit/50997fa39f296c77711f1d1c405597a7b224c684))
* **specs:** ledger — task 8 local gate green; CI green held for owner ruling on CodeQL alert [#32](https://github.com/equationalapplications/expo-llm-wiki/issues/32) ([b4deeb9](https://github.com/equationalapplications/expo-llm-wiki/commit/b4deeb90b0c3d6f209d1be071e30b9925994b144))
* **specs:** ledger: task 8 gate run done ([71e632e](https://github.com/equationalapplications/expo-llm-wiki/commit/71e632e0a84791e3fe5624088d12d26d329619b0))
* **specs:** plan review folds — Sonnet delta confirm R2 (test 15 keep-passing guard; skip latestVerified twin) ([28ec0a8](https://github.com/equationalapplications/expo-llm-wiki/commit/28ec0a82824244c0d367b63a35350d48647579c1))
* **specs:** plan review folds — Sonnet gate R1 ([5804d21](https://github.com/equationalapplications/expo-llm-wiki/commit/5804d2159edb63902a8ab1ed398f7f52513be60a))
* **specs:** tick ledger task 1 — v20 test DDLs (c09fb739; cargo 136/136, proof/bench RC=0) ([ffbac20](https://github.com/equationalapplications/expo-llm-wiki/commit/ffbac20b3a893b6e819a651f5ac75a74d655444b))
* **specs:** tick ledger task 2 — okf helper port (8cc974d5 + fmt fixup 75860f58; lib okf 54/54, full 167/167) ([b96e078](https://github.com/equationalapplications/expo-llm-wiki/commit/b96e07816240c6974c30d771c5ad20ba9907199f))
* **specs:** tick ledger task 3 — mapper port (RED 8-fail at 50423e07, GREEN 23/23 + 176/176 at 46b7866b) ([dad7417](https://github.com/equationalapplications/expo-llm-wiki/commit/dad7417f3e9ce32cc7a32869951c66951cee7a2f))
* **specs:** tick ledger task 4 — schema check + README (RED 14-fail at be1166bf, GREEN 178/178 at 2e18e919) ([ce02089](https://github.com/equationalapplications/expo-llm-wiki/commit/ce020892aa273566076561d0ec01853cb498e9c8))
* **specs:** tick ledger task 5 — parity fixture (4ad0b494; drift passes, test 17 guard proven, core 3771/3771) ([3be49c4](https://github.com/equationalapplications/expo-llm-wiki/commit/3be49c461c2d17577a23cf3c8ef5d12db71b4edb))
* **specs:** tick ledger task 6 — fixture replays (6fd1b015; hydrate 24/24, walk 28/28, full 180/180, fmt clean) ([9aeae45](https://github.com/equationalapplications/expo-llm-wiki/commit/9aeae45262135329217c8198241fd3e913c77fb9))
* **specs:** tick ledger task 7 — okf-profile fold (f178e57d; owed-gone, ruling at :413, single-file) ([ad1c01b](https://github.com/equationalapplications/expo-llm-wiki/commit/ad1c01b6e1a564fa96e3f736a3d6c3eae610335c))

### Tests

* **core:** okf_v03_read_rules parity fixture and missing-fixture guard (spec §6) ([4ad0b49](https://github.com/equationalapplications/expo-llm-wiki/commit/4ad0b49446f3488a904ebec6ac3d9cbcd82d0f74))

## [9.21.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.20.2...v9.21.0) (2026-12-04)

### Features

* **core:** §6 path resolution — /-rooted and file-relative; strict on v0.3 bundles (spec §B2) ([6a9cd26](https://github.com/equationalapplications/expo-llm-wiki/commit/6a9cd26aed386e95328f0231b2bb64df2994738c))
* **core:** bundle-metadata round-trip in {prefix}meta with wipe coverage (spec §B7, §D) ([1d01040](https://github.com/equationalapplications/expo-llm-wiki/commit/1d01040a421ffcab4c9e0f3093be90cb098d504e))
* **core:** content-gated upsert no-op and shared write instant (spec §C2, §C5) ([479520b](https://github.com/equationalapplications/expo-llm-wiki/commit/479520b81f4be0e65e8f167fdd4dc98853e2f8ce))
* **core:** engine authorship stamping and heal downgrade discipline (spec §C1, §C4, §C5) ([33d09fe](https://github.com/equationalapplications/expo-llm-wiki/commit/33d09fe27bf5f6dd7cd9ab05c46e477934562f00))
* **core:** excludeDrafts covers unknown statuses; lint unknownStatus count (spec §B4) ([4eebd47](https://github.com/equationalapplications/expo-llm-wiki/commit/4eebd470c1095883bc90c52083f69dbba4ffbc92))
* **core:** extras-preserving OKF trust append via json_patch (spec §C landmine) ([c29f3d1](https://github.com/equationalapplications/expo-llm-wiki/commit/c29f3d1c878357dfa9110c361bcb2565c1ddb1e2))
* **core:** generated.at parsed per OKF v0.3 §5; fallback chain pinned (spec §B11) ([9c4789f](https://github.com/equationalapplications/expo-llm-wiki/commit/9c4789f9567f4da74f6be0c3c5d05c95a2a5e9b7))
* **core:** importDump forwards and validates okf_extra, stale_after_raw, bundleMetadata (spec §B12) ([bc02858](https://github.com/equationalapplications/expo-llm-wiki/commit/bc02858dbf6522869dc4e4b67b996b3780e53a51))
* **core:** llm-wiki/3 export — extras, raw lines, stale_after precision, default flip (spec §B3/§B6/§B8/§F) ([11c4d36](https://github.com/equationalapplications/expo-llm-wiki/commit/11c4d36be46d5bdcbd1ccaea358abe4e9428bf18))
* **core:** migration v20 — stale_after_raw + okf_extra; Rust schema pin 20 (spec §F) ([c2b5757](https://github.com/equationalapplications/expo-llm-wiki/commit/c2b5757ac6ab27b830265322f0bf3ed755699646))
* **core:** OKF v0.3 bundle detection branches (spec §B1) ([02712d7](https://github.com/equationalapplications/expo-llm-wiki/commit/02712d73abe419f4876b623deab214fd44892d23))
* **core:** okf_extra passthrough with reserved raw/generated slots (spec §B8) ([97dc830](https://github.com/equationalapplications/expo-llm-wiki/commit/97dc83022caf920dfdc3c41355b10906afd53a7f))
* **core:** okf_parse_report and v0.3 type-less skip (spec §B13, §B6) ([e4f0a52](https://github.com/equationalapplications/expo-llm-wiki/commit/e4f0a52b89f393577b248c8266cecbeccf22fe38))
* **core:** scalar tags and single-item sources; citations fallback gated to ≤0.2 (spec §B5) ([cbe9282](https://github.com/equationalapplications/expo-llm-wiki/commit/cbe9282163634c18a45a5cb190fd3c582311d54f))
* **core:** stale_after epoch/raw pair with writer exclusivity (spec §B3) ([1b73bfd](https://github.com/equationalapplications/expo-llm-wiki/commit/1b73bfd0cafd6ef65398d782b01fc93547180079))
* **core:** store unknown OKF status values verbatim (spec §B4, refinement 34) ([1328b1e](https://github.com/equationalapplications/expo-llm-wiki/commit/1328b1e8336c8d90f1416ade6522e2d0a4933fd8))
* **core:** superseded_by path form and reversible wire status projection (spec §B9) ([6cbb8ad](https://github.com/equationalapplications/expo-llm-wiki/commit/6cbb8ad52f82e9ae073956dcbfb12185228b3264))
* **okf:** deriveTrustTier currency window (spec §A2, ruling R2) ([91f4c40](https://github.com/equationalapplications/expo-llm-wiki/commit/91f4c4064c118a8ed2b84b0b3bb8c392f6ca641b))
* **okf:** hand-rolled frontmatter comment/indentation rules with raw+issues hand-back (spec §A3) ([96cf3de](https://github.com/equationalapplications/expo-llm-wiki/commit/96cf3de286c625343e3d724d79752cb88c1cd17b)), references [#7](https://github.com/equationalapplications/expo-llm-wiki/issues/7)
* **okf:** one-level block structure in frontmatter parser; rawBlocks emission (spec §A3c, §A7) ([11ce051](https://github.com/equationalapplications/expo-llm-wiki/commit/11ce0515e17566bbf4d884eac5981549bb349271))
* **okf:** parseOkfTimestamp helper and §5.5-conformant isStaleAfter (spec §A1) ([a0f467c](https://github.com/equationalapplications/expo-llm-wiki/commit/a0f467c2139be92f126a4430fa58a1542d5ca316))
* **okf:** parseSourcesFlexible and v0.3 surface exports (spec §A4, §A6) ([3bc58c1](https://github.com/equationalapplications/expo-llm-wiki/commit/3bc58c17fdd7eaa4ad47c940b24604be1350a4f5))
* **okf:** root-index frontmatter metadata round-trip (spec §A5, §B7; owner note 1) ([119db94](https://github.com/equationalapplications/expo-llm-wiki/commit/119db94842ea8c1f053c461ead20e3d3f83b045d))

### Bug Fixes

* **core,okf:** CodeRabbit round-2 folds — raw-block validator aligned to the parser grammar; root-index once-only keys; version comment strip; offset bounds; stale-pair edge cases; heal-prompt test hygiene ([8d5fce3](https://github.com/equationalapplications/expo-llm-wiki/commit/8d5fce3ad8b30ffd780ede50eb60932ee979fab8))
* **core,okf:** T3-tail folds — no duplicate extras/raw emission keys; parseable stale_after_raw promotes to the epoch column; §F upgrade-tier note; parser comment + import debris cleanup ([ad0835b](https://github.com/equationalapplications/expo-llm-wiki/commit/ad0835b8336b32edc6f144700c09a83ebb2682b5))
* **core,okf:** T3-tail5 folds — duplicate-guard own-key test; __proto__ screened at emission and in the generated slot; whitespace stale_after absent on the bundle route; non-string wire cutoffs ride raw; heal task strip narrowed to §B12 metadata ([9dbbd6b](https://github.com/equationalapplications/expo-llm-wiki/commit/9dbbd6bee26cf24e84888d56c26b4464d23407d1)), references [#6](https://github.com/equationalapplications/expo-llm-wiki/issues/6)
* **core:** §A3f inexact-scalar extras ride the raw slot, never rounded (review) ([0e90225](https://github.com/equationalapplications/expo-llm-wiki/commit/0e9022532684194c13098420397d5e26f75afd54))
* **core:** 3-3 review cycle T3-R1 folds — §C4 outbox actor mirrors, raw-block delimiter check, librarian write instant, tolerant bundle-metadata export, okf_extra mapped-key drop ([24468d8](https://github.com/equationalapplications/expo-llm-wiki/commit/24468d85f7a99fdf795074861b14d4bc08294c48))
* **core:** raw-slot key check must use the parser key grammar (review round 2) ([af0ad71](https://github.com/equationalapplications/expo-llm-wiki/commit/af0ad7121222dd2299f5b3b1763d6cef2556851c))
* **core:** raw-slot keys must match the parser-derived first-colon key (review) ([6e16fb3](https://github.com/equationalapplications/expo-llm-wiki/commit/6e16fb3e2c5045aa660532d4322b1d622a803936))
* **core:** review round — task status string-and-membership guards; outbox payloads mirror stored (NULL) okf metadata in both repositories ([57b30a9](https://github.com/equationalapplications/expo-llm-wiki/commit/57b30a947da0e4e2e0066c4f755575328b08bbf3))
* **core:** T3-tail2 folds — unparseable wire stale_after kept verbatim (regression of the promotion fold); §C2 tombstone caller note; Rust divergence marker ([#506](https://github.com/equationalapplications/expo-llm-wiki/issues/506)); upsert clock type fix ([90011ca](https://github.com/equationalapplications/expo-llm-wiki/commit/90011ca20a0c8abea82b520d5c413f84b189128e)), references [#5](https://github.com/equationalapplications/expo-llm-wiki/issues/5)
* **core:** T3-tail3 folds — raw-block validator no longer stricter than the parser on key: separators; graphrag-core divergence README note; task priority mirror Number()-normalized ([597d179](https://github.com/equationalapplications/expo-llm-wiki/commit/597d179ac65d34564dc0300ba55dcd0eb0d5a917)), references [#506](https://github.com/equationalapplications/expo-llm-wiki/issues/506)
* **core:** T3-tail4 folds — heal prompts strip okf_extra/stale_after_raw; task prompt shape moves to an explicit allowlist ([b7a424b](https://github.com/equationalapplications/expo-llm-wiki/commit/b7a424b2ee19c155574b8cd83a62c250fbe52497))
* **core:** T3-tail6 folds — whitespace-only lifecycle status is stable; priority mirror Object.is; §F gains the search-drop upgrade note ([793c72c](https://github.com/equationalapplications/expo-llm-wiki/commit/793c72c6d8af5374c475227f8989d86b2f7c2cd1))
* **core:** T4-R2 folds — lifecycle_status column clip; raw-entry bound-check before probe parse; builder-owned bundle-metadata keys dropped at import; writeOkfTrust behaviors documented ([96b0e7c](https://github.com/equationalapplications/expo-llm-wiki/commit/96b0e7cae34db831b6a52b81c06c3eb7fb017d79))
* **okf,core:** CodeRabbit round-3 folds — node-start dash rule, escape-aware handback keys, parser-decoded raw claims, once-only raw blocks, raw-carrier emission, stale-pair edge parity ([378351c](https://github.com/equationalapplications/expo-llm-wiki/commit/378351c8c46d9c96cfa3ba8db50ebda884e98c6c))
* **okf,core:** T3-tail7 folds — shave only on an actual clip; RFC 3339 offset component bounds; writeOkfTrust comment corrected; priority mirror compares stored forms ([9cfa94c](https://github.com/equationalapplications/expo-llm-wiki/commit/9cfa94c9f2db0f24f359c7921a34256beb961a92)), references [#5](https://github.com/equationalapplications/expo-llm-wiki/issues/5)
* **okf,core:** T4-R1 folds — §A3e anchors never ride raw handbacks; root raw-metadata ownership; verbatim okf_version; empty stale_after_raw is absent; single-quote escape parity; deterministic RFC 3339 parsing ([63f631b](https://github.com/equationalapplications/expo-llm-wiki/commit/63f631b3bd6f47e88bbfa15bf46c392887fb8193))
* **okf,core:** T4-R3 folds — §A3e anchor scan node-start quote gating; shared raw-block validation at emission; __proto__ sinks closed; verbatim okf_version metadata shape check ([dad54bf](https://github.com/equationalapplications/expo-llm-wiki/commit/dad54bf39633f480d87fee1bf7b38d8af7065894))
* **okf:** CodeQL js/polynomial-redos — handback key-tail scan walks instead of backtracking ([1d1e28b](https://github.com/equationalapplications/expo-llm-wiki/commit/1d1e28bd4941fc21734f72323c4a738aa4ce6337))
* **okf:** deriveTrustTier returns unverified when no verification is current ([9800827](https://github.com/equationalapplications/expo-llm-wiki/commit/980082788530d6d326d6bf9b3964682416ce8ddd))
* **okf:** review round — block capture transparent to full-line comments; array items parse at the serializer's depth; builder-owned keys excluded from root raw metadata ([0a3be15](https://github.com/equationalapplications/expo-llm-wiki/commit/0a3be15dd13452e04c379f6df58c9a876db4d4a7)), references [#505](https://github.com/equationalapplications/expo-llm-wiki/issues/505)
* **release,wiki-demo,docs:** cycle-2 folds — Node-24 install/build with 26 only at semantic-release; pin wiki-demo types; remaining initSqlJs snippets; citation order ([8e4c3c7](https://github.com/equationalapplications/expo-llm-wiki/commit/8e4c3c77858641d0bc4b4f3ad92a757b4680fbec))
* **scopelab:** satisfy @types/sql.js@1.16 required useOldExtensionFunctions; declare the types dep ([7ada2bf](https://github.com/equationalapplications/expo-llm-wiki/commit/7ada2bfba6936139b72121221013608d0a778c0a)), references [#504](https://github.com/equationalapplications/expo-llm-wiki/issues/504)
* **wiki-demo,docs:** same initSqlJs required-property fix for wiki-demo + the quickstart snippet ([4da26ea](https://github.com/equationalapplications/expo-llm-wiki/commit/4da26ea00c64b55526203babbfc11daf83625e98))

### Documentation

* **core:** trustTier JSDoc gains the §5.3 currency rule (spec §A2) ([5677172](https://github.com/equationalapplications/expo-llm-wiki/commit/5677172744071185672da5f92b197f70d72b45d4))
* OKF v0.3 conformance — profile §13/§14, parser grammar, docs site, READMEs (spec §E) ([3f1920f](https://github.com/equationalapplications/expo-llm-wiki/commit/3f1920f1c5c29acd18c0b619b5bf155b49d38f75))
* **okf-profile:** name the actor-less-fact exception in the currency qualifiers (§13.8) ([2200dd4](https://github.com/equationalapplications/expo-llm-wiki/commit/2200dd4cc6a5d0eeabe949cf26a96ccb77e2c828))
* **okf-profile:** qualify the §11.2/§12 sticky trust-tier notes as the v0.2-era rule ([f8f6f8e](https://github.com/equationalapplications/expo-llm-wiki/commit/f8f6f8ee397593fa39ba37e8e3c43f22d2c0b64a))
* **specs:** add OKF v0.2 → v0.3 adoption spec (llm-wiki/3) ([da03f95](https://github.com/equationalapplications/expo-llm-wiki/commit/da03f955b218c07d36baab18d8592126eb0db2cd))
* **specs:** okf-v03 — Reviewed flip; implementation plan and ledger ([7fbd628](https://github.com/equationalapplications/expo-llm-wiki/commit/7fbd6289acb1d3c7414296c9131301e4c97b061d))
* **specs:** okf-v03 — Status flips to Implemented; ledger records whole-branch review clean ([748901d](https://github.com/equationalapplications/expo-llm-wiki/commit/748901d451f2b93bab1027e097045392d3465918))
* **specs:** okf-v03 ledger — set T23 in flight ([649a2d0](https://github.com/equationalapplications/expo-llm-wiki/commit/649a2d09f4319bcf76300c0e1d9fb388648a53f3))
* **specs:** okf-v03 ledger — T10 tick (status vocabulary storage) ([5d5b80a](https://github.com/equationalapplications/expo-llm-wiki/commit/5d5b80a638825e2393e28953b9d8441895a31b53))
* **specs:** okf-v03 ledger — T11 tick (stale_after pair) ([92dd749](https://github.com/equationalapplications/expo-llm-wiki/commit/92dd749364984230cf9bd2e3b2fef49fd53d3fd3))
* **specs:** okf-v03 ledger — T12 tick (tags/sources/citations gate) ([abcdce6](https://github.com/equationalapplications/expo-llm-wiki/commit/abcdce657bc1c1a1f9c43bf70f2e1e68f7ad817d))
* **specs:** okf-v03 ledger — T13/T14 ticks ([4545b83](https://github.com/equationalapplications/expo-llm-wiki/commit/4545b832af929eb837c05cd1e8bddba7ebfa14b9))
* **specs:** okf-v03 ledger — T15 tick (§A3f raw-slot fix clean) ([65ebb42](https://github.com/equationalapplications/expo-llm-wiki/commit/65ebb42a5ea7b7f5cece8be819135101f1c1e1a8))
* **specs:** okf-v03 ledger — T16 tick (injection guard closed after 2 rounds) ([e740aba](https://github.com/equationalapplications/expo-llm-wiki/commit/e740ababd5aafe29db3f1c84b01bd8d519dd19a4))
* **specs:** okf-v03 ledger — T17 tick ([964a972](https://github.com/equationalapplications/expo-llm-wiki/commit/964a972ad364c0406f35fb4d2f8d802a6181d411))
* **specs:** okf-v03 ledger — T18 tick ([3a12ef7](https://github.com/equationalapplications/expo-llm-wiki/commit/3a12ef7aa7e2d40a1a28eb7b75ee45dfbea96559))
* **specs:** okf-v03 ledger — T19 review evidence appended ([9d27f6f](https://github.com/equationalapplications/expo-llm-wiki/commit/9d27f6f24d5a68f3093867db286dff5b4ab70cda))
* **specs:** okf-v03 ledger — T19 tick ([46949f5](https://github.com/equationalapplications/expo-llm-wiki/commit/46949f5ec6ec5920d57fb3a4276d4dfb8c5891fb))
* **specs:** okf-v03 ledger — T2 owner amendment recorded ([7c12d66](https://github.com/equationalapplications/expo-llm-wiki/commit/7c12d661166fce4e1a210b32828afd1ffc1c6f7a))
* **specs:** okf-v03 ledger — T20 tick ([376f791](https://github.com/equationalapplications/expo-llm-wiki/commit/376f7916fbd9ce6aea6646f3e56c8c18da88ed0d))
* **specs:** okf-v03 ledger — T21 tick ([e34d8f6](https://github.com/equationalapplications/expo-llm-wiki/commit/e34d8f668b722246fbdc72327fd0b95da3caad36))
* **specs:** okf-v03 ledger — T22 tick ([2ae62ac](https://github.com/equationalapplications/expo-llm-wiki/commit/2ae62ac26a67ed4cfa058ba789cd74742a1f5ffc))
* **specs:** okf-v03 ledger — T23 tick ([1f2a039](https://github.com/equationalapplications/expo-llm-wiki/commit/1f2a039468c8a7f8fae5e588ca6a10896cc6565f))
* **specs:** okf-v03 ledger — T24 tick ([4148aa1](https://github.com/equationalapplications/expo-llm-wiki/commit/4148aa19767b5cbcf26a20170d8c73d3c0d5e59a))
* **specs:** okf-v03 ledger — T25 tick ([4f3bfcc](https://github.com/equationalapplications/expo-llm-wiki/commit/4f3bfcc4c3c97b9f5a6b66711374ef4ab9fa2ce0))
* **specs:** okf-v03 ledger — T26 tick ([1855b4d](https://github.com/equationalapplications/expo-llm-wiki/commit/1855b4d8a69e38664b78311b371821b526cb2aa6))
* **specs:** okf-v03 ledger — T27 tick ([3ce5230](https://github.com/equationalapplications/expo-llm-wiki/commit/3ce5230efa0ea8a9eb28e764b88b11fa9e40d2df))
* **specs:** okf-v03 ledger — T3 tick (okf gate green, interim core red ruled) ([e609c1d](https://github.com/equationalapplications/expo-llm-wiki/commit/e609c1dcb1f331d83f493698a9ef40f1481c48dc))
* **specs:** okf-v03 ledger — T4 tick (core healed, full suites green) ([9a532b9](https://github.com/equationalapplications/expo-llm-wiki/commit/9a532b96c0743a9a845f4d7de0fd8628e46cc82b))
* **specs:** okf-v03 ledger — T5 tick ([3c81d35](https://github.com/equationalapplications/expo-llm-wiki/commit/3c81d352eced5b3c5d17b01e8c4f21ec9378f9f7))
* **specs:** okf-v03 ledger — T6 tick ([7b70ccd](https://github.com/equationalapplications/expo-llm-wiki/commit/7b70ccdbdba98a656f42c9a7f5fe2d475a13b8fd))
* **specs:** okf-v03 ledger — T7 tick (phase 1 okf primitives complete) ([a2f578a](https://github.com/equationalapplications/expo-llm-wiki/commit/a2f578a005233660f2ff80f47dddd8e0a08267eb))
* **specs:** okf-v03 ledger — T8 tick (migration v20 + rust pin 20) ([45f2b9a](https://github.com/equationalapplications/expo-llm-wiki/commit/45f2b9a622f5bb23002114352c06ae87de44caa0))
* **specs:** okf-v03 ledger — T9 tick (detection branches + isV3Bundle boolean) ([6a0bc26](https://github.com/equationalapplications/expo-llm-wiki/commit/6a0bc268623d43295dd7b4032d32759d368b355e))
* **specs:** okf-v03 owner review — narrow unchanged set, meta-table erasure, heal downgrades, code-survey folds ([db08d72](https://github.com/equationalapplications/expo-llm-wiki/commit/db08d7269fc04d1a625680a6b6bbf6f086f21688))
* **specs:** okf-v03 plan — Task N heading shape for SDD tooling ([e270f1b](https://github.com/equationalapplications/expo-llm-wiki/commit/e270f1baa338c36fef8a7006ce831ff3a60baab5))
* **specs:** okf-v03 plan tweaks — rawBlocks filter on mapped-key constant, T27 verify gate; ledger ticks T1-T2 ([785d8db](https://github.com/equationalapplications/expo-llm-wiki/commit/785d8db9d4923e8f99db839832a8742de64521db))
* **specs:** okf-v03 third review — parser widening, status reads, wire status projection, re-check corrections ([872ac07](https://github.com/equationalapplications/expo-llm-wiki/commit/872ac071566d08c15fe074b526c916c9faba7cc0))
* trim incident round-tags from code comments (cycle-3 hygiene) ([dcd51b5](https://github.com/equationalapplications/expo-llm-wiki/commit/dcd51b5be644cf141146fd2c5be056e439d95c9b))

### Miscellaneous Chores

* **deps:** bump the npm-all group across 1 directory with 17 updates ([1939c5f](https://github.com/equationalapplications/expo-llm-wiki/commit/1939c5f833e6ac5227598741c3361edfead2ec02))

### Tests

* **core:** erase coverage for okf_extra, stale_after_raw, bundle metadata (spec §D) ([3df0871](https://github.com/equationalapplications/expo-llm-wiki/commit/3df08710346c89fe4ac988db655bfcff91dfff47))
* **okf:** golden-v3 and edited-v3 fixtures with SHA guard; README to v0.3 (spec §B10) ([22a13b5](https://github.com/equationalapplications/expo-llm-wiki/commit/22a13b59150f59791fbf5434d723806bc00cae83))

### Continuous Integration

* **release:** run the semantic-release job on Node 26.13 ([a71b9b4](https://github.com/equationalapplications/expo-llm-wiki/commit/a71b9b43be1b626f71079e062f9174335e052aa9)), references [#504](https://github.com/equationalapplications/expo-llm-wiki/issues/504)

## [9.20.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.20.1...v9.20.2) (2026-12-03)

### Bug Fixes

* **deps:** mature advisory bumps (glob, minimatch, ws) + critical cross-spawn fix + date-bounded tar audit bridge ([8e1feeb](https://github.com/equationalapplications/expo-llm-wiki/commit/8e1feeb6986c5fef95100cb7dbd10e085f3e37b2))

## [9.20.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.20.0...v9.20.1) (2026-11-28)

### Bug Fixes

* **core:** fold wiki-memory reference review — 4 precision fixes + nit ([8bcffe7](https://github.com/equationalapplications/expo-llm-wiki/commit/8bcffe72e31013326f0b13b006492a49acba0e0a))

## [9.20.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.19.0...v9.20.0) (2026-11-28)

### Features

* **source-store:** hasStoredSource point probe + WikiMemory guards (spec §7, plan T2) ([014c17e](https://github.com/equationalapplications/expo-llm-wiki/commit/014c17ece0b6cb36465b47162e7cb258eb2fb3a3))
* **source-store:** paged listStoredSources keyset variant (spec §7, plan T1) ([647f02e](https://github.com/equationalapplications/expo-llm-wiki/commit/647f02e93b17f3ff2b041393026c1954159731a4))

## [9.19.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.18.1...v9.19.0) (2026-11-28)

### Features

* **vector-removal:** add backlog and trim-failed diagnostic codes (spec proposed change 2) ([ff1916c](https://github.com/equationalapplications/expo-llm-wiki/commit/ff1916cd5e3b929042a2e2a684595045ecfa8d7a))
* **vector-removal:** add trimPendingOverflow entity-scoped chunked trim (spec proposed change 3) ([6d097a9](https://github.com/equationalapplications/expo-llm-wiki/commit/6d097a9c3173cd517e4e700ca89faeb22fbeea61))
* **vector-removal:** prune-time drain valve in _runPrune (spec proposed change 5) ([d818568](https://github.com/equationalapplications/expo-llm-wiki/commit/d818568737bc2d6981017be5bb65e98d2a45f6b4))

### Bug Fixes

* **vector-removal:** fold CodeRabbit r1 — probe containment, tx-routing test, docs precision ([56cc03b](https://github.com/equationalapplications/expo-llm-wiki/commit/56cc03b03a169bba5893336ffa8fe4200b29aad2))
* **vector-removal:** fold T1.5 r1 — constants out of import block, pre-setup window documented ([7f9643e](https://github.com/equationalapplications/expo-llm-wiki/commit/7f9643ebd57d84e67dc57755fae7336ab6811383))

## [9.18.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.18.0...v9.18.1) (2026-11-28)

### Bug Fixes

* **source-store:** keep the §10 entity filter as a non-indexable term (T4 M1 fold) ([805d15f](https://github.com/equationalapplications/expo-llm-wiki/commit/805d15f13b2a7da5b3d99b022d75a05ba1498d8e)), closes [#491](https://github.com/equationalapplications/expo-llm-wiki/issues/491) [#491](https://github.com/equationalapplications/expo-llm-wiki/issues/491)
* **source-store:** probe the passage count on the document index ([1cc8c51](https://github.com/equationalapplications/expo-llm-wiki/commit/1cc8c513d168d1f43b3ce3d461a291b390dceb89))
* **source-store:** spec the passage count index fix ([841271d](https://github.com/equationalapplications/expo-llm-wiki/commit/841271da1539d30dc0b63ee5871c1e0d8e1f83b2)), closes [#489](https://github.com/equationalapplications/expo-llm-wiki/issues/489) [#489](https://github.com/equationalapplications/expo-llm-wiki/issues/489)

## [9.18.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.17.0...v9.18.0) (2026-11-24)

### Features

* **core:** events.forgotten_at — forgotten events stop being raw material (specs/forget-event-exclusion §1-§6) ([c3da30d](https://github.com/equationalapplications/expo-llm-wiki/commit/c3da30da0b5778b1a02dd0a878cad1d678ad6b0f))

### Bug Fixes

* **core:** exact forgotten-event checkpoint decrement; guard pre-v19 stores (specs/forget-event-exclusion §2, §5) ([4ca5027](https://github.com/equationalapplications/expo-llm-wiki/commit/4ca50274500fcc58d9a215342c8214500bbba121))
* **core:** forgotten-event prune probe, pre-v19 notes and tests (specs/forget-event-exclusion §2, §5) ([e5e6532](https://github.com/equationalapplications/expo-llm-wiki/commit/e5e6532ac8542329fba409159fac875af8b3a81d))

## [9.17.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.16.2...v9.17.0) (2026-11-24)

### Features

* **core:** classifier typing stage at the ingest door, engaged prompt, zero-facts gate on mode (ingest-time-typing §3, §5, §8, §9) ([2322a28](https://github.com/equationalapplications/expo-llm-wiki/commit/2322a285cc0b4d3b0971876ad6ac641acfa76ea1))
* **core:** typeOnIngest key, shared engagement predicate, classify concurrency opt (ingest-time-typing §1, §2, §3, §9) ([efbad53](https://github.com/equationalapplications/expo-llm-wiki/commit/efbad533740ad2d289b073dbc9028c4a6f20a2e7))

### Bug Fixes

* **core:** refresh classifier-typed title-index entries before edge resolution; IngestTypingCounters; skip classify when hash held (ingest-time-typing §4, §9) ([3db7ba5](https://github.com/equationalapplications/expo-llm-wiki/commit/3db7ba55013556c2c304d72cdcfc936edc4feeed))

## [9.16.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.16.1...v9.16.2) (2026-11-24)

### Bug Fixes

* **core:** reserve budget before each metered call so parallel calls no longer multiply the overshoot (spec §1-§3, §8; [#475](https://github.com/equationalapplications/expo-llm-wiki/issues/475)) ([229ac7c](https://github.com/equationalapplications/expo-llm-wiki/commit/229ac7c8165d020d62ed6862de6a01fb8e0704e4))

## [9.16.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.16.0...v9.16.1) (2026-11-24)

### Bug Fixes

* **core:** import diagnostics are emitted only after the transaction commits ([#473](https://github.com/equationalapplications/expo-llm-wiki/issues/473), spec §Proposed change) ([74cdcfc](https://github.com/equationalapplications/expo-llm-wiki/commit/74cdcfc8787c42fb9068ca98b5a24e5c2f6abff9))

## [9.16.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.15.0...v9.16.0) (2026-11-23)

### Features

* **core:** derived_events column, schema v18, repository read/write (spec §1, §2, §5) ([d7807b4](https://github.com/equationalapplications/expo-llm-wiki/commit/d7807b4bd2096b06291e2631a5e23dae4003edce))
* **core:** dump import validates derived_events with presence rule (spec §5) ([13685a6](https://github.com/equationalapplications/expo-llm-wiki/commit/13685a6d7a340369cc0601894b1fd3eb4d598ed7))
* **core:** forget({ eventId }) matches derived_events (spec §4) ([f03fcb9](https://github.com/equationalapplications/expo-llm-wiki/commit/f03fcb96fe8fea0234e269843e9963920d42444a))
* **core:** OKF frontmatter derived_events emit/parse (spec §5) ([35b3c51](https://github.com/equationalapplications/expo-llm-wiki/commit/35b3c51bd53ca3761da580e3a59c458686326468))
* **core:** ops librarian records contributing events, apply-time event re-check (spec §2, §3) ([e4a16e6](https://github.com/equationalapplications/expo-llm-wiki/commit/e4a16e6a6513e169406d605f317a1ccf3c80ddc5))
* **core:** schema v18 adds prior_valid_to, Rust pin 17 to 18 (spec D1) ([6114a7a](https://github.com/equationalapplications/expo-llm-wiki/commit/6114a7aa61fbf26520b55c36376c296d45beb784))
* **core:** supersede records the replaced end; add reopen() and diagnostic (spec D2-D5) ([1a11878](https://github.com/equationalapplications/expo-llm-wiki/commit/1a11878756c20b2cc0057d88c61c2ff0c7d312da))

### Bug Fixes

* **core:** buffer derived_events_invalid until import commit; spec Status; exportDump array args (CodeRabbit) ([cab3397](https://github.com/equationalapplications/expo-llm-wiki/commit/cab3397442460d8c27f9dd5d2a421293f8cabdfa))
* **core:** keep valid ids of a partly valid derived_events; disclose per-label coverage (T3 r1) ([cb9865a](https://github.com/equationalapplications/expo-llm-wiki/commit/cb9865a8e58fa45432eaaf33c5a3403e4be10870))
* **core:** move Rust schema fixtures to 18, record build timing, drop invented open questions (spec Proposed change 2-3) ([0a8b940](https://github.com/equationalapplications/expo-llm-wiki/commit/0a8b940243a748140ee57fb0c95151d9cea5ecdf))
* **core:** prior_valid_to replace-on-import and always-written on supersede (spec D2, D5; T4 r1) ([6b1b139](https://github.com/equationalapplications/expo-llm-wiki/commit/6b1b139a6a3d3bef82164b9ff517662b0535bbe2))
* **core:** reopen restores null for an invalid prior; review r1 folds (Sonnet) ([2f273f5](https://github.com/equationalapplications/expo-llm-wiki/commit/2f273f5fda9d71c2bd2c582c671ab6fe615f0fbe))
* **graphrag-core:** proof example stamps schema 18 (spec D1) ([39c5c60](https://github.com/equationalapplications/expo-llm-wiki/commit/39c5c6087e30ceddf3daf99d9210770ebd961c9b))

### Performance Improvements

* **core:** v18 partial index on entries(entity_id, deleted_at) for prune (spec Proposed change 1-3) ([1d3c95f](https://github.com/equationalapplications/expo-llm-wiki/commit/1d3c95f4f6ff7473bbe2861bdb4cf77bbf67296a))

## [9.15.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.14.1...v9.15.0) (2026-11-23)

### Features

* **core:** librarian_rewritten / librarian_superseded receipts (type-on-write §9, INTENT rule 12) ([3c79177](https://github.com/equationalapplications/expo-llm-wiki/commit/3c79177b2092abec501197e065513fc18e8dd17b))
* **core:** shared typing module for write-time typing (type-on-write §2, §3, §13) ([1162895](https://github.com/equationalapplications/expo-llm-wiki/commit/11628959cc16ce2c3d5750ce6668de2da94ff086))
* **core:** split write and backfill ontology prompt templates (type-on-write §5) ([176e366](https://github.com/equationalapplications/expo-llm-wiki/commit/176e366454deba8f4344420ed93588c4197a6eda))
* **core:** systemOne.typeOnWrite key and resolver (type-on-write §1) ([8977547](https://github.com/equationalapplications/expo-llm-wiki/commit/89775471392fc6c3cea054ee45d158e157093e84))
* **core:** type on write for the legacy librarian (type-on-write §3, §4, §8) ([f968ad7](https://github.com/equationalapplications/expo-llm-wiki/commit/f968ad722f1211eebc2c4e7e18534b3788082d7d))
* **core:** type on write for the ops librarian, typedOnWrite counter, engaged getInstructions (type-on-write §3-§8) ([197f666](https://github.com/equationalapplications/expo-llm-wiki/commit/197f666ffaa0029cf910caf76eae211ed7d97238))

### Bug Fixes

* **core:** public write builders keep accepting OntologyPromptContext; spec and docs folds (type-on-write §5) ([75b1261](https://github.com/equationalapplications/expo-llm-wiki/commit/75b126132fa0f57ed4a13f86fbc6ffbbb748c79c))
* **core:** stop scheduler run on typing exhaustion, no contradictory door receipts, drop internal export (type-on-write §6, §8) ([87c33dc](https://github.com/equationalapplications/expo-llm-wiki/commit/87c33dcc087c1aabc7e7b8419642591aea180492))

## [9.14.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.14.0...v9.14.1) (2026-11-23)

### Bug Fixes

* **core:** classify llama.rn "Context is full" as context overflow (spec s3, s5) ([4949e85](https://github.com/equationalapplications/expo-llm-wiki/commit/4949e8544a623bc6ad0dd8c7f6716d9cc6f911c5))
* **core:** word-bound the "context is full" pattern (spec §3, review r1) ([c74a9c4](https://github.com/equationalapplications/expo-llm-wiki/commit/c74a9c4e02e7551d8143aea96b827e995b790f7b))

## [9.14.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.13.0...v9.14.0) (2026-11-22)

### Features

* **core:** step-12 wave 1 — healScreen union member, heal_deleted/heal_downgraded codes, HealResult id fields, resolvers, exports, tests ([55e8145](https://github.com/equationalapplications/expo-llm-wiki/commit/55e8145196e74bd1226dd6290f99539225c29005))
* **core:** step-12 wave 2 — {id,confidence} heal contract, normalizing parse, confidence carrier, applied/withheld seam, per-fact receipts, changed-id lists ([4dbf682](https://github.com/equationalapplications/expo-llm-wiki/commit/4dbf68285eff0c5d6915ad2a1986bfcfd1af5752))
* **core:** step-12 wave 3 — withheld-delete+restate scenario test, host-clock docs, doRunHeal docstring, config reference updates ([13b7873](https://github.com/equationalapplications/expo-llm-wiki/commit/13b7873db2e7d66a40a479eaf668e44825960bfb))

### Bug Fixes

* **core:** step-12 close-out — order-independent warnOnce tests, receipt-verdict docstring, cross-batch duplicate test, floor-1 assertions, symbol-ref docstrings, spec as-landed note, guide receipt sentence, warning wording ([22d9dbc](https://github.com/equationalapplications/expo-llm-wiki/commit/22d9dbcc5f65313e350fd2d81cb72ff9e64cec85))

## [9.13.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.12.0...v9.13.0) (2026-11-22)

### Features

* **core:** step-11 wave 1 — resolve site member, systemOne.resolve key, resolveSystemOneResolve, resolveResolveMinConfidence, public exports (plan tasks 2,3,4,8; red-first; 73/73 targeted, typecheck clean) ([aa0db68](https://github.com/equationalapplications/expo-llm-wiki/commit/aa0db68cd04bc5216dddcf1db828841ef6c39bba))
* **core:** step-11 wave 2 — classifier resolution screen, runResolve wiring, classifier receipts (plan tasks 5,6,7,9; D2/D3/D5 applied; zero new codes; apply/gate/prompts untouched) ([11a11b4](https://github.com/equationalapplications/expo-llm-wiki/commit/11a11b4ba01f61dfec07e8230bc5057dd4bea15c))

### Bug Fixes

* **core:** step-11 review folds — distinct absent/threw warn-once keys, test-production alignment, overflow case, classifierSettled docstring (opus m2/m3/m4/m6) ([a9cc3e5](https://github.com/equationalapplications/expo-llm-wiki/commit/a9cc3e5e04aa57e69788b64a903511e7ee416013))

## [9.12.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.11.0...v9.12.0) (2026-11-22)

### Features

* **core:** step-10 wave 1 — edges site, resolvers, config tests ([06b282b](https://github.com/equationalapplications/expo-llm-wiki/commit/06b282b6c100c49c9eb015f35a253729c8a07619))
* **core:** step-10 wave 2 — exports, edge-screen plumbing, compat pins, question map ([dd4c0a4](https://github.com/equationalapplications/expo-llm-wiki/commit/dd4c0a49fd6a41066b5e105b70afe0d01b0ef812))
* **core:** step-10 wave 3 — band scoring, retry-once, escalation gate (tasks 9-12) ([849c94e](https://github.com/equationalapplications/expo-llm-wiki/commit/849c94e4675727c67e91d924fadf06abe86a5c2c))

### Bug Fixes

* **core:** CodeRabbit close-out — prototype-free candidate map, committed counters on off-branch ([f5abac6](https://github.com/equationalapplications/expo-llm-wiki/commit/f5abac69f51c2ce59144f94f82a427cb08671c5b))
* **core:** step-10 close-out — retarget-race guard, warn scope, trims ([9bff529](https://github.com/equationalapplications/expo-llm-wiki/commit/9bff5293694e91bd6b5e61de884d1569a7ab9e87))

## [9.11.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.10.0...v9.11.0) (2026-11-22)

### Features

* **core:** add the backfill op to the context-budget resolver (spec change 2, test item 3) ([72c0a62](https://github.com/equationalapplications/expo-llm-wiki/commit/72c0a628b7235a05940bb6f6caf9de18089e8997))
* **core:** wire the backfill cap to the resolver at pass entry (spec changes 3-4, test items 4-5) ([8978d4c](https://github.com/equationalapplications/expo-llm-wiki/commit/8978d4cc58e0998a232e5f10ca8745b15dbbeee1))

## [9.10.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.9.0...v9.10.0) (2026-11-22)

### Features

* **core:** backfill prompt carries per-fact candidate sections (spec §1, OQ1) ([f19382e](https://github.com/equationalapplications/expo-llm-wiki/commit/f19382e4fb0ae7eeb8dc5684ce88eda2fa1724c1))
* **core:** per-fact candidate section renderer (spec §1) ([e321b98](https://github.com/equationalapplications/expo-llm-wiki/commit/e321b98a145920b32350baa89f5c08760799e41d))
* **core:** shortlist scoring rows query (spec §2, OQ2) ([ce1a40a](https://github.com/equationalapplications/expo-llm-wiki/commit/ce1a40a790da941a9b6a83abe327ad4153366a1e))
* **core:** shortlist wiring in the ontology backfill pass (spec §1) ([d781b49](https://github.com/equationalapplications/expo-llm-wiki/commit/d781b492dcd47ad6eee1beb07c39fe8ab6cc35cd))
* **core:** shortlistK config knob for the backfill shortlist (spec §3) ([56e1669](https://github.com/equationalapplications/expo-llm-wiki/commit/56e16692408259b7d9662b8a0b9aa0a8f061f4d8))

### Bug Fixes

* **core:** shortlist fold — non-exclusive footer once, zero-pool relabel, per-pass scorer caching (opus M1/M2/m1-m3) ([b6823bb](https://github.com/equationalapplications/expo-llm-wiki/commit/b6823bbc13aac134bbb13c6e6d0215537ebecaf5))
* **core:** shortlistK validated at backfill entry; neutral candidate header; stale comments (opus delta M1/m3-m5) ([619795a](https://github.com/equationalapplications/expo-llm-wiki/commit/619795a7fa9f9a59640cfedc8c43192f64d99cf3))

## [9.9.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.8.0...v9.9.0) (2026-11-21)

### Features

* **benchmarks:** add title-variant distractor pool to shortlist-recall benchmark ([7258f90](https://github.com/equationalapplications/expo-llm-wiki/commit/7258f9001388dfbeff0c6759687b5a7d577c4ea9))

### Bug Fixes

* **benchmarks:** bound buildVariantDistractors' skip loop (pre-PR review finding) ([597448f](https://github.com/equationalapplications/expo-llm-wiki/commit/597448f9b94bf3e1275fd707d061a5920ce21f80))
* **benchmarks:** fold T3 delta round 2 findings (m2, m3) ([141512b](https://github.com/equationalapplications/expo-llm-wiki/commit/141512b54d26368ed16473274ffce3be9f691547))
* **benchmarks:** fold T3 review round 1 findings (M1, m1-m7) ([44b086d](https://github.com/equationalapplications/expo-llm-wiki/commit/44b086dc8810fe4bb4b6d8d91fa915c00f85217c)), closes [#448](https://github.com/equationalapplications/expo-llm-wiki/issues/448)
* **specs:** catch-up repairs from [#448](https://github.com/equationalapplications/expo-llm-wiki/issues/448) T3 review (B1 via stack, M1, M2, m1) + honesty correction ([4f5c6a4](https://github.com/equationalapplications/expo-llm-wiki/commit/4f5c6a4b1e4265fa79ccb83ef763f86a8de93f83)), closes [#447](https://github.com/equationalapplications/expo-llm-wiki/issues/447) [#449](https://github.com/equationalapplications/expo-llm-wiki/issues/449)

## [9.8.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.7.0...v9.8.0) (2026-11-21)

### Features

* **diagnostics:** ontology receipt vocabulary (codes, severities, helpers) ([87eef4d](https://github.com/equationalapplications/expo-llm-wiki/commit/87eef4d58d93694187e46094de1095e28ba376f2))
* **ingest:** partial path types facts and resolves edges against the current manifest ([f5eaba4](https://github.com/equationalapplications/expo-llm-wiki/commit/f5eaba41e12c40cdd08e7b159a993c405f0d6193))
* **lint:** nodeTypeViolations count + sampled ids; prompts amended for exact slugs ([c42b69a](https://github.com/equationalapplications/expo-llm-wiki/commit/c42b69a56bf7dd0b327b63e71889cbae31291325))
* **maintenance:** recheckCheckedBefore option; typing queue sees current facts only ([9d76fd2](https://github.com/equationalapplications/expo-llm-wiki/commit/9d76fd2a30ac7b655c3c8022bdbe361bebaab320))
* **ontology:** carry match evidence on validateAndNormalizeFact ([0376912](https://github.com/equationalapplications/expo-llm-wiki/commit/0376912854d77870e07cd6ff12dfdd210f264289))
* **ontology:** door receipts at all type doors; merge rejection reporting; ingest_zero_facts ([4fde0f0](https://github.com/equationalapplications/expo-llm-wiki/commit/4fde0f0fd17449b4dbcf3bc8360531075cd7a2e4)), closes [#442](https://github.com/equationalapplications/expo-llm-wiki/issues/442)
* **ontology:** unique-normalized fallback in node/edge resolvers ([31c0861](https://github.com/equationalapplications/expo-llm-wiki/commit/31c0861097df75a799142b5eb09f4e3dc8804444))

### Bug Fixes

* **core:** adapt S1-0 mergeEmergentUpdates sentinel test to merge-rejection return shape ([14d02ed](https://github.com/equationalapplications/expo-llm-wiki/commit/14d02ed8bb050e7143e38f42501db15db530cfe1))
* **core:** resolve auto-merge duplicate diagnostics/detail fields — landed node_type_assigned shape wins, writer union gains 'inherited'; amend spec/plan job name to landed 'ontologyBackfill' ([879173c](https://github.com/equationalapplications/expo-llm-wiki/commit/879173c1c3d2effe9ee23477a8057ce33d0b235e))
* **ontology:** CodeRabbit round-2 fold — queue validity, off-mode remember door, ruled prompt wording, guards ([7138790](https://github.com/equationalapplications/expo-llm-wiki/commit/7138790125adf6917d3d4caf87b088e2aa7445d5))

## [9.7.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.6.0...v9.7.0) (2026-11-21)

### Features

* **context-budget:** add config/context.ts resolver with legacy/declared modes ([74d4337](https://github.com/equationalapplications/expo-llm-wiki/commit/74d43371af6a4c3d444776d5ebf43aac5b81486d))
* **context-budget:** add ContextBudget type and estimateTokensWith wrapper ([6a17c3d](https://github.com/equationalapplications/expo-llm-wiki/commit/6a17c3d2f370fa73d5a15ad46d1431031e97b284))
* **context-budget:** export context-budget resolver surface from core index ([7aacaba](https://github.com/equationalapplications/expo-llm-wiki/commit/7aacaba5184688296a874cc36086c89b1053af1e))
* **context-budget:** ingest chunk fallback through resolver; signature-only selectBatch call sites in existing suites ([921d633](https://github.com/equationalapplications/expo-llm-wiki/commit/921d6336b2eff283ebddb14c0b2d662fd1d47c2b))
* **context-budget:** wire config.context through selectBatch/runResolve/heal cap sites (fail-fast at construction) ([b48eb06](https://github.com/equationalapplications/expo-llm-wiki/commit/b48eb0650aa03785b07c70288fed7c015c67e7be))

## [9.6.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.5.3...v9.6.0) (2026-11-21)

### Features

* **benchmarks:** bench shortlist-recall subcommand (T4) + CLI tests ([0d3875a](https://github.com/equationalapplications/expo-llm-wiki/commit/0d3875a5cac61afad1e400c7e73f6b311964c756))
* **benchmarks:** pure shortlist-recall benchmark pools, guard, math (T2) ([b167471](https://github.com/equationalapplications/expo-llm-wiki/commit/b167471c020086d1459c3107f5b395cd2a2d6765))
* **core:** pure lexical shortlist builder (PR 2a T1) ([3a73520](https://github.com/equationalapplications/expo-llm-wiki/commit/3a7352097d98acb152e6189d68de839483a200a8))
* **core:** scheduler-driven ontology backfill job (S1-0, specs/system-one-config §8) ([96d9db1](https://github.com/equationalapplications/expo-llm-wiki/commit/96d9db1dbb2ab62f751de145b458f64072c97b51))
* **core:** System-One config surface, abstain sentinel, low-confidence routing, typing receipts (S1-0, specs/system-one-config §3-§7) ([aa5abb9](https://github.com/equationalapplications/expo-llm-wiki/commit/aa5abb9dba8fe9134bcfe134e11dcee794698d34))
* **core:** System-One config surface, abstain sentinel, low-confidence routing, typing receipts (S1-0, specs/system-one-config §3-§7) ([940686b](https://github.com/equationalapplications/expo-llm-wiki/commit/940686b35f9cf1a781402c28521fbfdf746c8118))

### Bug Fixes

* **core:** buildShortlist drops empty-okf_type rows before dedupe (CodeRabbit PRRT...YiBW) ([fea105a](https://github.com/equationalapplications/expo-llm-wiki/commit/fea105a44a86edbfe3b117c7341a9d2ef4c3a264))
* **core:** S1-0 review adjudication — safe config warnings, escalation live-mode guard, scheduler deadline precedence (PR [#442](https://github.com/equationalapplications/expo-llm-wiki/issues/442) round 2) ([a6575ec](https://github.com/equationalapplications/expo-llm-wiki/commit/a6575ec9d7348cfbca01ea6cac784d224b0557dd))

## [9.5.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.5.2...v9.5.3) (2026-11-19)

### Bug Fixes

* **extract:** run the minimal-prompt probe on the first overflow, before the retry tree ([#429](https://github.com/equationalapplications/expo-llm-wiki/issues/429)) ([b8c2bb3](https://github.com/equationalapplications/expo-llm-wiki/commit/b8c2bb37ab885e0ff74b5e44b257eb1d3de5e2c4))
* **pr433:** meter the early probe per INTENT rule 7; once-per-run pin, metered-budget surfacing, env-stub hygiene (T1.5 rung 1) ([c490705](https://github.com/equationalapplications/expo-llm-wiki/commit/c490705121994bc91153be68b2cc67aa07a550bb))

## [9.5.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.5.1...v9.5.2) (2026-11-19)

### Bug Fixes

* **pr1:** add isContextOverflowError with provider-message corpus (errata E2) ([5afcc2a](https://github.com/equationalapplications/expo-llm-wiki/commit/5afcc2ac5357e6bcc22f64f7ddf4d85615f20d4c))
* **pr1:** benchmarks gain the classify call site, instrument wrap, BENCH_CLASSIFIER_* + BENCH_CONTEXT_TOKENS (errata E4) ([663740f](https://github.com/equationalapplications/expo-llm-wiki/commit/663740f61fb3a33c0cf173638c91f827efcf0f21))
* **pr1:** classifier site uses callClassify with budget-stop semantics + context_overflow_skipped (errata E1/E2) ([09ff593](https://github.com/equationalapplications/expo-llm-wiki/commit/09ff593a2b8901177ced3fbdd98ecc549eb09493))
* **pr1:** classify input overflow in runBatched — split, gated escalation, cooldown-stamped skip (errata E2) ([a4bb06d](https://github.com/equationalapplications/expo-llm-wiki/commit/a4bb06d559a8e56a6236174361f24be0f945c990))
* **pr1:** ClassifyResponse.usage + shared callClassify wrapper with metering (errata E1) ([54b2759](https://github.com/equationalapplications/expo-llm-wiki/commit/54b275984a3fe794fd267558d47bdfa9b534fbb0))
* **pr1:** closing-delta fixes — all-skipped probe, errata sync, resolve onSkip, doc comments ([c9437dd](https://github.com/equationalapplications/expo-llm-wiki/commit/c9437ddd8fbb9ccc3126adfdc5a60c5c83c0f077))
* **pr1:** delta-3 fixes — vLLM dual-match enforced, probe errata sanction, review minors ([5a47d5f](https://github.com/equationalapplications/expo-llm-wiki/commit/5a47d5f9badcf14cfdf80abec43930191be79ec6))
* **pr1:** final-delta fixes — unmetered probe, segment call cap, doc alignment ([a28f6a0](https://github.com/equationalapplications/expo-llm-wiki/commit/a28f6a0dc904e0a3e0bfc28891237ba60d6e687a))
* **pr1:** ops-extract halves on overflow, segments lone oversized events, watermark follows extracted batch (errata E3) ([200b950](https://github.com/equationalapplications/expo-llm-wiki/commit/200b9509c2405650d7a4fba327670e1a6620f6c2))
* **pr1:** Opus T3 fixes — partial-skip conservation, dual-match escalation gate, usage validity, test tightening ([b7872fd](https://github.com/equationalapplications/expo-llm-wiki/commit/b7872fda2e36af4f2277eabd2fb76dd6da614366))
* **pr1:** T1.5 r1 review fixes — segment-skip conservation, overflow cooldown stamp, classifier response validation ([41a08b8](https://github.com/equationalapplications/expo-llm-wiki/commit/41a08b8e42470f98f444cae78bfdba9359b43096))
* **pr1:** T1.5 r2 review fixes — all-skipped rethrow, recursive segmentation, merge dedupe, diagnostics cleanup ([a8e7fb1](https://github.com/equationalapplications/expo-llm-wiki/commit/a8e7fb1ad31a78772a187ba9ce5dfba7f6e6351a))
* **pr1:** T1.5 r3 review fixes — segment all-or-nothing hold, corpus alignment, estimate parity ([bf246ff](https://github.com/equationalapplications/expo-llm-wiki/commit/bf246ffe50b7576f49c33c9b7b1af3bea461c097))
* **pr1:** tokenBudget option meters the whole backfill pass; budgetStop on the result (errata E1) ([f00fad6](https://github.com/equationalapplications/expo-llm-wiki/commit/f00fad6271daab9c636f0e78b7613340eb77af7a))
* **pr428:** keep rate-limit wording out of config-error classification (CodeRabbit minor) ([e71b2fe](https://github.com/equationalapplications/expo-llm-wiki/commit/e71b2fefc4bdc17efb0df52770689cc986aab607))
* **pr428:** normalize model ontology_updates before split-path merge (CodeRabbit major) ([10f2ea6](https://github.com/equationalapplications/expo-llm-wiki/commit/10f2ea698c552a0f38989b1a04bd508bdfb3edf2))
* **pr428:** offset candidate indices by raw fact count (CodeRabbit minor) ([472c2c1](https://github.com/equationalapplications/expo-llm-wiki/commit/472c2c1574da05ed6c13d3fe03fa592bd6634826))
* **pr428:** rate-limit guard in overflow check, anchored 429 match, buffer resolve skip diagnostics (Haiku max review) ([c404914](https://github.com/equationalapplications/expo-llm-wiki/commit/c404914a1ca728b38e9bc8b2de92663f29328481))
* **pr428:** require context-window clause in overflow exceed-pattern; pin 429 negatives (Sonnet review minor 2) ([a91f98f](https://github.com/equationalapplications/expo-llm-wiki/commit/a91f98f8ab540cd9180339edaaf07a2a206d4af8))

## [9.5.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.5.0...v9.5.1) (2026-11-19)

### Bug Fixes

* **core:** review round 1 — non-exclusive catalog wording, honest provenance, retire E1 variant ([#381](https://github.com/equationalapplications/expo-llm-wiki/issues/381)) ([320fc75](https://github.com/equationalapplications/expo-llm-wiki/commit/320fc75c1d01727a6081cc63b9fd29621c1d305f))
* **core:** title catalog in the ontology-backfill classifier prompt ([#381](https://github.com/equationalapplications/expo-llm-wiki/issues/381)) ([d56a70d](https://github.com/equationalapplications/expo-llm-wiki/commit/d56a70d5ae01f6edea82f53e8035b8f1ef5f69a0))

## [9.5.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.4.3...v9.5.0) (2026-11-18)

### Features

* **core:** forget({ eventId }) — delete librarian facts by source-pointer event id (issue [#386](https://github.com/equationalapplications/expo-llm-wiki/issues/386)) ([b8b8824](https://github.com/equationalapplications/expo-llm-wiki/commit/b8b8824cc350aa06b5930858f8f8c786c237887b))

## [9.4.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.4.2...v9.4.3) (2026-11-18)

### Bug Fixes

* **core:** map expo-sqlite primary-code UNIQUE violations to SQLITE_CONSTRAINT_UNIQUE (issue [#403](https://github.com/equationalapplications/expo-llm-wiki/issues/403)) ([9424961](https://github.com/equationalapplications/expo-llm-wiki/commit/9424961f7017f1eef96f9c09d34c2c660bd95b1a))

## [9.4.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.4.1...v9.4.2) (2026-11-18)

### Bug Fixes

* **graphrag-core:** re-stamp proof example to schema 17 (review fold) ([333351c](https://github.com/equationalapplications/expo-llm-wiki/commit/333351c65ae228f8fdb37e512fa86da297eb1adc))
* **graphrag-core:** REQUIRED_SCHEMA_VERSION pin 11 → 17, parity test keeps it in lockstep (issue [#387](https://github.com/equationalapplications/expo-llm-wiki/issues/387)) ([ba12dcb](https://github.com/equationalapplications/expo-llm-wiki/commit/ba12dcbde97e38209786ee5e717b083ffef6be9d))

## [9.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.3.0...v9.4.0) (2026-11-18)

### Features

* **core:** erase() clears orphaned FTS5 surfaces on module-less and MiniSearch runtimes (spec D1-D4) ([8fc5d7a](https://github.com/equationalapplications/expo-llm-wiki/commit/8fc5d7ae60e1243b0d6dffa0d59bae144e10617d))
* **core:** EraseReport ftsOrphansCleared + strategy introspection for orphan remediation ([86cc97c](https://github.com/equationalapplications/expo-llm-wiki/commit/86cc97c971abcb4033813c7cf5bf6e623d0700e8))
* **core:** expire() — archive a fact by setting valid_to only (spec r5) ([d13e793](https://github.com/equationalapplications/expo-llm-wiki/commit/d13e793ea453aeb8b336adf72f8dae2f3ca2fe72))
* **core:** reject supersede of an expired fact — preserve the archive valid_to (D3b) ([96f405e](https://github.com/equationalapplications/expo-llm-wiki/commit/96f405ef88274b3ee7a268340d8660ea51ef38f7))
* **core:** widen WikiSupersedeReason (already_expired, invalid_interval) + optional error verb ([fa155b9](https://github.com/equationalapplications/expo-llm-wiki/commit/fa155b9dcc70259e1442fdba4d95796e4341e1f7))

### Bug Fixes

* **core:** convergence nits — diagnostics docs row, CI guard for bootstrap rebuild, tx-forwarding, guide wording ([219238d](https://github.com/equationalapplications/expo-llm-wiki/commit/219238d0b3b5cf946c273993c8c35a2ecabcb524))
* **core:** drop the stray closure left by the post-commit reporting move ([8fdfd44](https://github.com/equationalapplications/expo-llm-wiki/commit/8fdfd44cf84e6ca5582035f8091dae94de5c0ddd))
* **core:** erase Path A preserves fts5 structure/config rows so a capable re-open rebuilds (specs/erase-fts-remediation AC2, canary-verified) ([fc4b957](https://github.com/equationalapplications/expo-llm-wiki/commit/fc4b9574ce3e3cbf9735cebb149a0c17edd9c1b1))
* **core:** gate Path B on the configured strategy + Tier-3 folds (canary committed, comments/diagnostics corrected) ([069b877](https://github.com/equationalapplications/expo-llm-wiki/commit/069b877d936f9f82cbbd079737deb2dd89645513))
* **core:** guard D3b against now, not validFrom — back-dated supersede cannot rewrite an archive (Tier-4 fold) ([aaecfeb](https://github.com/equationalapplications/expo-llm-wiki/commit/aaecfeb29f84634bad663a7557332cc6de43dff7))
* **core:** narrow the supersede-after-expire guard to ended archives + review folds (Tier-3 M1/M2, CodeRabbit) ([aeb0830](https://github.com/equationalapplications/expo-llm-wiki/commit/aeb0830443cdf39bda2fc2adf646f08fb21bcaa0))
* **core:** probe wraps-cause classification, Path B atomicity, cleared-rows honesty + canary passage coverage (CodeRabbit round 2) ([a1a5f28](https://github.com/equationalapplications/expo-llm-wiki/commit/a1a5f28c8eaa747a901d634808f6e904ce47cc15))
* **core:** read a fresh clock for the already_expired guard inside the transaction (CodeRabbit fold) + guide future-start wording ([bca01ae](https://github.com/equationalapplications/expo-llm-wiki/commit/bca01ae7ff63f585f19327111bef329c6c146132))
* **core:** retire an unreadable post-erase vtab via writable_schema so a capable re-open rebuilds (specs/erase-fts-remediation AC2) ([765c46e](https://github.com/equationalapplications/expo-llm-wiki/commit/765c46efd06e6d55a18d6ac88b821790287f42f1))
* **core:** retired-table clear preserves fts5 internal rows + Tier-4 folds (step record, canary committed evidence ordering) ([775fe27](https://github.com/equationalapplications/expo-llm-wiki/commit/775fe27495f7e8ebb9334319308d2afe5a7f740b))

## [9.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.2.0...v9.3.0) (2026-11-18)

### Features

* **core:** 'erase' lock + universal fencing pre-check in JobManager (spec §2, ruling F) ([aa93ae8](https://github.com/equationalapplications/expo-llm-wiki/commit/aa93ae829d408144e1b93d90ae43511bacd19680))
* **core:** always-on secure_delete=FULL pragma foundation (spec §1, ruling B) ([810726e](https://github.com/equationalapplications/expo-llm-wiki/commit/810726e9452bd148c69740357939171896541219))
* **core:** chain forget — includeChain walk with truncation notice + dry-run lift (spec §3) ([99eb205](https://github.com/equationalapplications/expo-llm-wiki/commit/99eb205ee2f4e8e5268f79d5f335d89833cb2816))
* **core:** erase() FTS surfaces — chained drain, retired-table reclaim + module-less fallback, optimize (spec §2) ([6ce445b](https://github.com/equationalapplications/expo-llm-wiki/commit/6ce445b2a9019399237b0b0efbbbc537fe4bab15))
* **core:** erase() orchestration + honest report shape; public wiki.erase() (spec §2 composition) ([c681f7a](https://github.com/equationalapplications/expo-llm-wiki/commit/c681f7a6efdb0ab5778f0d41de8e5a0d1a695a1b))
* **core:** erase() prune core — pragma verify, per-entity prune, store-wide tombstone sweep (spec §2, rulings A/B/G) ([b974204](https://github.com/equationalapplications/expo-llm-wiki/commit/b9742041fbb5db80a9e0a48556b6c69ee8944ee6))
* **core:** erase() wrapped VACUUM + verified checkpoints + syncedIds tail (spec §2 steps 5/6/8) ([382945b](https://github.com/equationalapplications/expo-llm-wiki/commit/382945b8e7688b06b218c51f33817c461c3775cd))
* **core:** GDPR additions — includeForgotten exports, getRetentionPolicy, tombstone-wins import (spec §8) ([152f55f](https://github.com/equationalapplications/expo-llm-wiki/commit/152f55f2e30eaa2d585d1f041ea1432896fc471f))

### Bug Fixes

* **core:** fold CodeRabbit r1 — task tombstone-wins, fact-cache deleted_at, erase no-cutoff walk + step-9 tombstone gate, chain depth cap, step wraps, spread loops ([90f8aa5](https://github.com/equationalapplications/expo-llm-wiki/commit/90f8aa53adc6a8d145b10593a767174adbcb40b4))
* **core:** fold CodeRabbit r2 — replace-wipe exemption consumed on first accepted row (facts+tasks); docs truthfulness round 2 ([a7e7753](https://github.com/equationalapplications/expo-llm-wiki/commit/a7e7753e1b29a12b306a5f94edfcb32597e8ceb8))
* **core:** fold CodeRabbit r3 — embed only facts whose final accepted row is live ([6a16e45](https://github.com/equationalapplications/expo-llm-wiki/commit/6a16e450ef6434bfc499f2874798d61b9a97e606))
* **core:** fold Fable r1 — orphaned-FTS-content refusal, import/auto-heal erase fence, docs truthfulness (F-MAJOR-1/2, F-MINOR-1..7) ([d502452](https://github.com/equationalapplications/expo-llm-wiki/commit/d5024527e18d825afe02449dc35d331fc0ace465))
* **core:** fold Opus CR-r1 — step-9 gate documented everywhere, outbox payload stamps real deleted_at, docs precision round 3 ([7f4d127](https://github.com/equationalapplications/expo-llm-wiki/commit/7f4d1274402c9d72f64bd257beabf0591ca8a155)), closes [#278](https://github.com/equationalapplications/expo-llm-wiki/issues/278)
* **core:** fold Opus delta r2 — passages optimize on rebuild, unavailable-strategy drain guard, step naming, leftover check, test coverage, spec status (N1-N5, P1-P3) ([78907a0](https://github.com/equationalapplications/expo-llm-wiki/commit/78907a054947e6406ed3d551f02391df20f00c6e))
* **core:** fold Opus r1 whole-PR review — module-less reclaim, verified-on-holds, dual-ledger drain, rebuild ordering, checkpoint-restart safety, exports, docs (F1-F11) ([97b74b6](https://github.com/equationalapplications/expo-llm-wiki/commit/97b74b649073c756521ac9d43816e8d5250a6b40))
* **core:** fold Opus xHigh r1 — true no-cutoff erase walk (M1), embed per accepted row with accepted tags, failure-path tests ([caeb15b](https://github.com/equationalapplications/expo-llm-wiki/commit/caeb15b3fdb8ea75f9ad97ff6fd3091f2212d507))
* **core:** fold Sonnet delta r2 nits — emit erase_retired_read_failed diagnostic, finish == null normalization, LEDGER hash pin ([9c25e8f](https://github.com/equationalapplications/expo-llm-wiki/commit/9c25e8f957499e8f5654a7260d845c22eb0a3dc1))
* **core:** fold Sonnet xHigh r1 — gate failure-path test, WikiTransactionError docs contract, retired-read code split, report steps entry, guard normalization ([933c7f5](https://github.com/equationalapplications/expo-llm-wiki/commit/933c7f5cb935b00ea4d5a23e85a1b610795eb943))
* **core:** register erase_retired_remaining diagnostic (typed slug + detail.tables) — replaces T6's as-any emission ([c0e76b4](https://github.com/equationalapplications/expo-llm-wiki/commit/c0e76b4d7364184ee761bfdd32067470216e801f))

## [9.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.1.0...v9.2.0) (2026-11-16)

### Features

* **source-store:** add pure sha256 hasher and source_store diagnostic codes (spec §3, §9) ([77328e3](https://github.com/equationalapplications/expo-llm-wiki/commit/77328e3203df81c524c327d97c70017309044e53))
* **source-store:** add source_documents/source_passages schema and v17 migration (spec §3) ([ddd092d](https://github.com/equationalapplications/expo-llm-wiki/commit/ddd092d78fec1655d53b382c0a039edcdec7e9f7))
* **source-store:** add the store operation type and conflict wiring (spec §10) ([f72d0b5](https://github.com/equationalapplications/expo-llm-wiki/commit/f72d0b5423d3fc959d19e88d0271134f86f9467c))
* **source-store:** dump export/import of stored sources with skippedSources (spec §8, §9) ([ad26968](https://github.com/equationalapplications/expo-llm-wiki/commit/ad269686df2c95cc1aa0046bcb9a09325bae4cdc))
* **source-store:** getStoredSource/listStoredSources and the three-state listSourceRefs.stored (spec §4, §7) ([433ab9b](https://github.com/equationalapplications/expo-llm-wiki/commit/433ab9bc8af431ed80141251ae6af6c18392bb3d))
* **source-store:** passage index on both strategies + offset-tracking cutter (spec §3, §6) ([e4e8cbd](https://github.com/equationalapplications/expo-llm-wiki/commit/e4e8cbd10caff0a11fa60d9d0f8dcefbf17b6d52))
* **source-store:** resolve §4 forgotten-ref gap — real forget drops the ref from listSourceRefs (spec §4 + item 6 amended; t9b assertion) ([0b87c62](https://github.com/equationalapplications/expo-llm-wiki/commit/0b87c62180b72d150027daea8ea6c7ce74fa91e4))
* **source-store:** storeSource write path with refusals, budget and maintenance deletes (spec §5, §7, §9) ([ba86744](https://github.com/equationalapplications/expo-llm-wiki/commit/ba86744c6aad6b84d57375eced848d4816d0666d))
* **source-store:** the sources read option with windows, caps and per-entity groups (spec §7, §9) ([da65d81](https://github.com/equationalapplications/expo-llm-wiki/commit/da65d81ae193de7fae040f8b8f1bd6597dccfe50))
* **source-store:** WikiMemory public wiring, passage index sync and the Sources format group (spec §6, §7, §10) ([2bea042](https://github.com/equationalapplications/expo-llm-wiki/commit/2bea04250165a073b8bd9f81ed1dfc62f55b3b90))

### Bug Fixes

* **source-store:** ladder r1 fold — passage-init guard, shared store upsert helper, JSDoc/layout cleanups ([c9208d9](https://github.com/equationalapplications/expo-llm-wiki/commit/c9208d9a3dacc18011e8ec04f8fdcb09b251d4b1))
* **source-store:** ladder T3 fold — entity-scoped store queries, per-entity charBudget with widest-fit windows, buffered import diagnostics ([b22dadb](https://github.com/equationalapplications/expo-llm-wiki/commit/b22dadbc1212c3d46a94f08169dc7e8fdf649100))
* **source-store:** T3 delta fold — sources.query validated on every read path; budget-1 hard-cut never splits a surrogate pair ([4f67aca](https://github.com/equationalapplications/expo-llm-wiki/commit/4f67aca9e7a1a4241d8a5166c444d124b3e45645))
* **source-store:** T4 fold — trim spec claims to the delivered truth; typed sources-query terms rule; entity-scoped post-import sync; public result types exported ([bc29bf9](https://github.com/equationalapplications/expo-llm-wiki/commit/bc29bf91c0c4e13b30a43840db7681e8498550bf))

## [9.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v9.0.0...v9.1.0) (2026-11-14)

### Features

* **core:** source_pointer column (migration v16) + WikiSourcePointer type, diagnostics, dump parse report (plan step 1, spec §The pointer/§Diagnostics/§Export) ([806fe51](https://github.com/equationalapplications/expo-llm-wiki/commit/806fe513409ca82eff11153fa94cefea65358239))
* **librarian:** source pointers on ops writes — label resolution split (missing/unknown_label), named-event quote rule, source_pointer_unresolved diagnostics; legacy writes null + unsupported_strategy report (plan steps 2-3) ([cb5578e](https://github.com/equationalapplications/expo-llm-wiki/commit/cb5578e270de4f8ca2504a63dddef3bd67e9b93a))
* **okf:** source_pointer frontmatter on both fact builders + tolerant parse with dropped_pointer_values report (plan step 4, spec §Export/import/OKF) ([b011d1b](https://github.com/equationalapplications/expo-llm-wiki/commit/b011d1b581a140541ad5cdc679a43c104653c1ab))

### Bug Fixes

* **core:** preserve stored source_pointer on upsert conflicts + review fixes ([ec0d28a](https://github.com/equationalapplications/expo-llm-wiki/commit/ec0d28ac0bc7bfa87e7a1e107430a8f44ba42aa1)), closes [#386](https://github.com/equationalapplications/expo-llm-wiki/issues/386)
* **core:** review rung-1 fixes — drop debug scaffold, explicit heal null, guide codes ([5c6e068](https://github.com/equationalapplications/expo-llm-wiki/commit/5c6e068f4553864a1257ee563842840e596fd893))
* **core:** rung-3 fixes — JSON-semantics pointer presence, ops cross-entity pin, doc honesty ([d06beec](https://github.com/equationalapplications/expo-llm-wiki/commit/d06beec1078b4db0843175a25956eeedfb53fb1e))

## [9.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.5.0...v9.0.0) (2026-11-14)

### ⚠ BREAKING CHANGES

* **core-llm-wiki:** the prompts.librarianSystemPrompt config key is
removed (owner ruling 2026-11-13: fix now while adoption is near-zero).
* **schema-software-org:** the handoff and session_recap node types and the
handoffFor edge rows are removed from the manifest (owner ruling
2026-11-13: fix now while adoption is near-zero).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **benchmarks:** statement-kinds classification subcommand ([d0ded55](https://github.com/equationalapplications/expo-llm-wiki/commit/d0ded55500fa61369c76afdab2a18294d346c1b5))
* **schema-software-org:** statement kinds, area, attach edges; drop handoff types (9.0.0) ([6d933cd](https://github.com/equationalapplications/expo-llm-wiki/commit/6d933cdb6fbec567d8a52a7c2a7b3c8367bc7da9))

### Bug Fixes

* **benchmarks:** capture about edge-drop diagnostics; doc/spec accuracy (T3-Opus round) ([c1fc5bf](https://github.com/equationalapplications/expo-llm-wiki/commit/c1fc5bf3a683165a640c9ac337db3cac82115ce5))
* **benchmarks:** misalignment guard in statement-kinds runner; review nits ([987e4e9](https://github.com/equationalapplications/expo-llm-wiki/commit/987e4e9fdd3c00e8e10a8ff4dcf14ac07876111a))
* **core:** remove orphaned [@deprecated](https://github.com/deprecated) JSDoc left by the librarianSystemPrompt removal ([9d75af7](https://github.com/equationalapplications/expo-llm-wiki/commit/9d75af733d7b047435ec2ef1713ce654f94c5b5f)), closes [#380](https://github.com/equationalapplications/expo-llm-wiki/issues/380)
* upgrade-guide mode preservation, item-6 stub test, runner nits (T1.5-xhigh round) ([08cf0b0](https://github.com/equationalapplications/expo-llm-wiki/commit/08cf0b0269845b73fc50c1e9ba4ccc4c10d4eab9))

### Code Refactoring

* **core-llm-wiki:** remove prompts.librarianSystemPrompt; export buildOntologyPromptAppendix (9.0.0) ([7113900](https://github.com/equationalapplications/expo-llm-wiki/commit/7113900df9db0318b79ac778367c15758dedb6d1))

## [8.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.3.0...v8.4.0) (2026-11-12)

### Features

* **core:** forget delivers removals through the ledger (§5.5) ([8fee02f](https://github.com/equationalapplications/expo-llm-wiki/commit/8fee02f1d8fbe4d18f24c7b2d6a243572b24a499))
* **core:** heal, ingest, import and upsertGraph deliver removals through the ledger (§5.7) ([0d3395b](https://github.com/equationalapplications/expo-llm-wiki/commit/0d3395bf5bb741189210a7c747fe5fbc769b735c))
* **core:** runExternalDeletions, getPendingExternalDeletions, setup drain and maintenance job (§5.7, §5.9) ([19dee14](https://github.com/equationalapplications/expo-llm-wiki/commit/19dee14cee1abd4068e377295d4f7fc5dfe2c404))
* **core:** runPrune hard-deletes only confirmed removals and finishes before throwing (§5.6) ([eba33cb](https://github.com/equationalapplications/expo-llm-wiki/commit/eba33cb411b7dc9de60d93f4a182dde16b01c45e))
* **core:** vector_removals ledger filled by triggers on entries (spec durable-vector-removal §5.1-5.2) ([d9f9985](https://github.com/equationalapplications/expo-llm-wiki/commit/d9f9985d4f40fbb08a51512fba6f52f5402b971f))
* **core:** VectorRemovalService drain with hook gate, keyset paging and in-flight map (§5.3-5.4) ([9b37add](https://github.com/equationalapplications/expo-llm-wiki/commit/9b37add6e8f341825b16e684407e302b4056acd4))

### Bug Fixes

* **core:** a failing entity no longer starves an all-entity drain; prune accounts exactly under its guard; import vector calls get the embed-race check ([c8694a7](https://github.com/equationalapplications/expo-llm-wiki/commit/c8694a72888edaf80b627653d649da4da5b3a03f))
* **core:** a restored fact is re-embedded even with failure markers; no-ledger embed race ends with null ([1c61759](https://github.com/equationalapplications/expo-llm-wiki/commit/1c6175977c21bb7ffe8aaf154b14a9157af2ee2b))
* **core:** an embed that lands after its fact was deleted ends with a null call (§5.7 G10) ([96493d2](https://github.com/equationalapplications/expo-llm-wiki/commit/96493d2ed179de3bbbafb5ecc31fc15cf3936b34))
* **core:** bound setup-drain await by deadlineMs; setup writes marker once and clears it under force ([8ae0f67](https://github.com/equationalapplications/expo-llm-wiki/commit/8ae0f678e73427e62092a69c3a07dec01a21182f))
* **core:** callFor returns a discriminated outcome; joiners confirm resolved calls; forget names the timed-out id ([2aff687](https://github.com/equationalapplications/expo-llm-wiki/commit/2aff687f4260ac7fb6e40f18ff9e471a940f063d))
* **core:** deliverRemovals emits pending only under a hook (§5.3) ([c10655a](https://github.com/equationalapplications/expo-llm-wiki/commit/c10655acf1db8981e2fe44ead3a0a030c1e99cad))
* **core:** embed-race review fixes (§5.7 G10) ([aa5e5b5](https://github.com/equationalapplications/expo-llm-wiki/commit/aa5e5b5373d01ede480b89dcf53d3b0460b26e46))
* **core:** embed-race sends null only after a read shows the fact not live ([b6b354c](https://github.com/equationalapplications/expo-llm-wiki/commit/b6b354c02d18db80df6026f74650be26de492bfa))
* **core:** forget review fixes (§5.3, §5.5 rev 3b) ([ef94be7](https://github.com/equationalapplications/expo-llm-wiki/commit/ef94be7ac28454f604b1b02bef7b83dd56390d55))
* **core:** getPendingMaintenance lists removal-only entities only while a row is outside backoff ([21f5717](https://github.com/equationalapplications/expo-llm-wiki/commit/21f57177cf4699e5a8f753ea59e4c8b28f81494d))
* **core:** id-scoped ledger queries use the fact_id index; chunk backstop inserts; enqueueIfNotLive in own tx ([a4f06f9](https://github.com/equationalapplications/expo-llm-wiki/commit/a4f06f9406801061ffb3bcd9636de4f423a5c867))
* **core:** ledger delivery review fixes for heal, ingest, import and syncSearchIndex (§5.7) ([cd6a866](https://github.com/equationalapplications/expo-llm-wiki/commit/cd6a8666901108c098677acfb47166442fa40b22))
* **core:** ledger triggers survive upserts and hard deletes; bounded fallbacks; embed-race fallback ([e22cc18](https://github.com/equationalapplications/expo-llm-wiki/commit/e22cc180614924ac216c0f3ee5b1ef4de159921d)), closes [#372](https://github.com/equationalapplications/expo-llm-wiki/issues/372)
* **core:** prune outboxes only rows its DELETE removed; retry the embed-race record after a failed null call ([a75c2a2](https://github.com/equationalapplications/expo-llm-wiki/commit/a75c2a2e0ef4e460dd8dcd452eddc4d26fc2b9f9))
* **core:** prune reports expired-fact removal failures; outbox only rows soft-deleted ([252badb](https://github.com/equationalapplications/expo-llm-wiki/commit/252badbc4919378a13b07308bf16f2eb4559fd7c))
* **core:** public API review fixes (§5.7, §5.9) ([17a0f4b](https://github.com/equationalapplications/expo-llm-wiki/commit/17a0f4b6c1f9d430b905c143f049807ebaf4588e))
* **core:** public API review fixes, round 2 (§5.9) ([0fe1f9f](https://github.com/equationalapplications/expo-llm-wiki/commit/0fe1f9f7aabea05ef5479a800b2341e80811b4a1))
* **core:** re-embed a fact restored after its removal; no null for a pending row; prune keeps only owed ids ([6dab60a](https://github.com/equationalapplications/expo-llm-wiki/commit/6dab60ae4329919049834d5bf943c6cb9eadf8b9))
* **core:** runPrune validates the hook timeout before any write (§5.6.7) ([f434a8f](https://github.com/equationalapplications/expo-llm-wiki/commit/f434a8fd1cbb7d65abf6ed8b77bdfb6d6062ed97))
* **core:** setup drain off by default; prune keeps re-owed removals; per-entity drains; embed-race check on every path ([fe121a9](https://github.com/equationalapplications/expo-llm-wiki/commit/fe121a9b3db84ec89993f345ef2eac4304a1436a)), closes [#372](https://github.com/equationalapplications/expo-llm-wiki/issues/372)
* **core:** setup() sweeps removal-ledger rows whose fact a host hard-deleted ([52cbc34](https://github.com/equationalapplications/expo-llm-wiki/commit/52cbc34118637711cc32dcdd274cc4b96231594d))
* **core:** upsertGraph removals use their own stash, independent of the search strategy ([7b1f5a8](https://github.com/equationalapplications/expo-llm-wiki/commit/7b1f5a873a5bbac149969cd9aa3bc751240ee50b))
* **core:** VectorRemovalService review fixes (§5.4 rev 3) ([7f8075e](https://github.com/equationalapplications/expo-llm-wiki/commit/7f8075e32895861b88d37f751d181bf3421bd978))

## [8.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.2.0...v8.3.0) (2026-11-12)

### Features

* **core:** forget clearAll can wipe an entity's events; clearAll removes edges and source-ref rows (spec §6) ([c6a7e90](https://github.com/equationalapplications/expo-llm-wiki/commit/c6a7e90053bf31770259ab38712cb2a482085a2a))
* **okf:** deriveEventId for id-less log events (spec §3.3, §3.4, [#365](https://github.com/equationalapplications/expo-llm-wiki/issues/365)) ([31d99e8](https://github.com/equationalapplications/expo-llm-wiki/commit/31d99e8444e453ada0d3836ca3db662a92487d00))
* **react:** useWikiForget accepts includeEvents and returns deleted.events (spec §6) ([2eeaaaf](https://github.com/equationalapplications/expo-llm-wiki/commit/2eeaaafe5510bee2379ed1827b32ca381a72b3d5))

### Bug Fixes

* **core:** a derived event id already used in the log takes the next occurrence (spec §3.2 rev 2, [#365](https://github.com/equationalapplications/expo-llm-wiki/issues/365)) ([649a87c](https://github.com/equationalapplications/expo-llm-wiki/commit/649a87c3225ee7df9d4354a6d298be479f14d14a))
* **core:** derived-id count keys on the hashed summary, so crafted logs parse in linear time (spec §3.2, [#365](https://github.com/equationalapplications/expo-llm-wiki/issues/365)) ([7150daa](https://github.com/equationalapplications/expo-llm-wiki/commit/7150daa47b821e11611c31e8442d750108a0d390))
* **core:** forget clearAll hard-deletes the entity's source-ref index rows ([b0010bd](https://github.com/equationalapplications/expo-llm-wiki/commit/b0010bd697ff103b65bdfa225c7a433c74adc728))
* **core:** forget collects deleted ids without a spread ([f119c9e](https://github.com/equationalapplications/expo-llm-wiki/commit/f119c9eb7a4bf02ada1ef19ae8827c69cb858099))
* **core:** importDump reports a throwing no-vector hook as hook_failed (spec §1, [#367](https://github.com/equationalapplications/expo-llm-wiki/issues/367)) ([c131fb4](https://github.com/equationalapplications/expo-llm-wiki/commit/c131fb40d8be3c87d95b2a8a0fbaa72e9a3f196c))
* **core:** ops default valid_from is the newest batch date, never later than now (spec §2, [#366](https://github.com/equationalapplications/expo-llm-wiki/issues/366)) ([a573a22](https://github.com/equationalapplications/expo-llm-wiki/commit/a573a228d2bc6ef558f18de6fdbd7023f4ed04df))
* **core:** parseOkfBundle derives stable ids for id-less log lines and unescapes plain summaries (spec §3.1, §3.6, [#365](https://github.com/equationalapplications/expo-llm-wiki/issues/365)) ([f02cb02](https://github.com/equationalapplications/expo-llm-wiki/commit/f02cb02f610e17755ec545aaf09d60a30631a233))
* **okf,core:** derived-id walk hashes a line's shared fields once ([2cfac34](https://github.com/equationalapplications/expo-llm-wiki/commit/2cfac3419e43fa510b8a7e95c58e3147c56922a7))

## [8.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.1.0...v8.2.0) (2026-11-11)

### Features

* **core:** bundles carry the source librarian watermark ([096cba1](https://github.com/equationalapplications/expo-llm-wiki/commit/096cba1a15f6a31ebb55bb8caef2ef6cda30e945))
* **core:** merge import re-dates events behind the watermark and unusable dates ([2bea8e0](https://github.com/equationalapplications/expo-llm-wiki/commit/2bea8e060f498145dbc98c1238c9cbf9170c7ad9))

### Bug Fixes

* **core:** OKF dates a log entry by occurred_at only when it is not in the future ([8ddb6db](https://github.com/equationalapplications/expo-llm-wiki/commit/8ddb6db3f30bfa7461375aed5d0815586dbeb2ee))
* **core:** OKF export tolerates unusable occurred_at; import review fixes ([ecea223](https://github.com/equationalapplications/expo-llm-wiki/commit/ecea223e55e569556e8e57d3c4d87c99ddb54874))
* **core:** OKF log dates fall back to created_at outside years 0000-9999 ([63deecf](https://github.com/equationalapplications/expo-llm-wiki/commit/63deecf96a21cee5dd7d0d1389aff1fa42791557))
* **core:** OKF log entries are dated by occurred_at when set ([db877ff](https://github.com/equationalapplications/expo-llm-wiki/commit/db877ff6bfb2de19619b7f61de3d51841d20ef43))
* **core:** restamped diagnostic names cleared occurred_at; splitting guidance keeps facts with the watermark ([100923b](https://github.com/equationalapplications/expo-llm-wiki/commit/100923b7234d1d304ceb025c10d6dfea309c1ae5))

## [8.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.0.5...v8.1.0) (2026-11-11)

### Features

* **core:** import clamps future-dated event created_at ([292cc7f](https://github.com/equationalapplications/expo-llm-wiki/commit/292cc7f820cab577d4fa9e3da2c0ebbae170f438))

### Bug Fixes

* **core:** clamped import events land after a future watermark and never tie ([af18796](https://github.com/equationalapplications/expo-llm-wiki/commit/af187968e8282e3dd7502d675ecd00b60f83d871))
* **core:** import clamp reads only decimal strings and refuses an unsafe floor ([1e7f471](https://github.com/equationalapplications/expo-llm-wiki/commit/1e7f4710dcc352f4538bd4051b66737071cc129f)), closes [#358](https://github.com/equationalapplications/expo-llm-wiki/issues/358)
* **core:** import seeds legacy history before clamping, so a clamped event is not skipped ([8909747](https://github.com/equationalapplications/expo-llm-wiki/commit/89097471371a418bee48c392d9bfdafb106d7d40)), closes [#358](https://github.com/equationalapplications/expo-llm-wiki/issues/358)

## [8.0.5](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.0.4...v8.0.5) (2026-11-11)

### Bug Fixes

* **core:** busy rollback keeps a concurrent prune's checkpoint decrement ([2ea0710](https://github.com/equationalapplications/expo-llm-wiki/commit/2ea0710d5936c0063fb801e95f3032c21c02a27c))
* **core:** checkpoint drift re-reads on every path; heal writes never exceed the count ([0e382ae](https://github.com/equationalapplications/expo-llm-wiki/commit/0e382aea0b0bceea81e9ceb1a1a9b3dff8321e81))
* **core:** harden the ops start-of-log watermark and the token trigger ([b0f320b](https://github.com/equationalapplications/expo-llm-wiki/commit/b0f320bf2a26292257564106d36140f55f664d23))
* **core:** keep event created_at strictly increasing per entity ([ca8dcea](https://github.com/equationalapplications/expo-llm-wiki/commit/ca8dcea8146942603c973a75a1b6c17c390042ea))
* **core:** ops + auto first auto pass no longer skips the events that triggered it ([126eefc](https://github.com/equationalapplications/expo-llm-wiki/commit/126eefcba7c8e149ee03324f6f3f2fcf3a3e9cb7))
* **core:** prune lowers heal_checkpoint and write() refuses an unsafe created_at ([f8e74f5](https://github.com/equationalapplications/expo-llm-wiki/commit/f8e74f56b8b8fa0f7437ac6334f3b197c2cf82f4))
* **core:** prune lowers memory_checkpoint by the events it deletes ([52c551c](https://github.com/equationalapplications/expo-llm-wiki/commit/52c551c472387ee59efe3db67f11d605c5925062))

## [8.0.4](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.0.3...v8.0.4) (2026-11-11)

### Bug Fixes

* **benchmarks:** CodeRabbit review on [#357](https://github.com/equationalapplications/expo-llm-wiki/issues/357) ([7e34d4c](https://github.com/equationalapplications/expo-llm-wiki/commit/7e34d4cecf9684b84fd68dc61f775b1de19a2add))
* **benchmarks:** dry-run estimate models the legacy re-send window (spec §2.3) ([60fe6f8](https://github.com/equationalapplications/expo-llm-wiki/commit/60fe6f88ed56adbb00172ecdb70eb8d64ac61d87))
* **benchmarks:** gate decision log fails loudly on a sidecar miss ([7caf814](https://github.com/equationalapplications/expo-llm-wiki/commit/7caf8145646dd76fa7a05f0bde3193dc6eacf157))
* **benchmarks:** legacy-deferred ingest no longer runs as auto (spec §2.1) ([a42e1ea](https://github.com/equationalapplications/expo-llm-wiki/commit/a42e1eaef0b6b3d0f8aa61e2943a9c81f3184ef1))
* **benchmarks:** read guards.json without a check-then-read race ([d005d49](https://github.com/equationalapplications/expo-llm-wiki/commit/d005d49e375ab130564c514c6b66d838a5af9c39))
* **benchmarks:** retrieval attribution fails loudly on a sidecar miss; count keyword rescues ([ef373b5](https://github.com/equationalapplications/expo-llm-wiki/commit/ef373b572c7ccf2e1f9b3feb1442d1e59d612993))
* **benchmarks:** review on [#357](https://github.com/equationalapplications/expo-llm-wiki/issues/357) at a512a274 ([0c82087](https://github.com/equationalapplications/expo-llm-wiki/commit/0c82087ee21b2679cc60a98e33b6bf35b06c84a7))
* **benchmarks:** same maintenance sequence for both strategies; record gitDescribe (spec §2.2, §2.4) ([0b5d690](https://github.com/equationalapplications/expo-llm-wiki/commit/0b5d690a720d4dbb1dfe4244993955720ac984b9))

## [8.0.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.0.2...v8.0.3) (2026-11-10)

### Bug Fixes

* **core-llm-tools:** emit googleSearch, the key @google/genai reads ([195c6a5](https://github.com/equationalapplications/expo-llm-wiki/commit/195c6a51e0ca6adebdffaadba57395e7d8383ac6))
* **core-llm-tools:** keep google_search assignable on GeminiToolEntry ([d1d0164](https://github.com/equationalapplications/expo-llm-wiki/commit/d1d01640656cdfc00afe95bf6e6b26ffdd440ab3))
* **scopelab:** guard in-flight turns, sync the key ref after commit ([4b2303d](https://github.com/equationalapplications/expo-llm-wiki/commit/4b2303ded155dfa8be0f0134347597bba470b6a3))
* **scopelab:** return the real last_insert_rowid from the sql.js adapter ([cceb2e5](https://github.com/equationalapplications/expo-llm-wiki/commit/cceb2e5c9006230fd94e3b760bc4c5a385091051))
* **scopelab:** run the librarian on the developer's Gemini key ([831de7a](https://github.com/equationalapplications/expo-llm-wiki/commit/831de7a5ffab6dd42f878a06bff35e297f573639))
* **scopelab:** share one Gemini client and bound every call with a timeout ([40a1a93](https://github.com/equationalapplications/expo-llm-wiki/commit/40a1a93549f2e06742cdf87f609c7ad839a72d67))

## [8.0.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.0.1...v8.0.2) (2026-11-10)

### Bug Fixes

* **scopelab:** answer every parallel Gemini call and stop storing placeholders ([e12277b](https://github.com/equationalapplications/expo-llm-wiki/commit/e12277b56552580e55e09f5bb54fdaf105dea25c)), closes [#350](https://github.com/equationalapplications/expo-llm-wiki/issues/350)
* **scopelab:** contain a failing tool handler and align the stored contract ([40952ba](https://github.com/equationalapplications/expo-llm-wiki/commit/40952ba0d58ff19816f86f2134c0470cc70d70ce))
* **scopelab:** give WikiService a provider so chat stops throwing in the app ([beb7d1f](https://github.com/equationalapplications/expo-llm-wiki/commit/beb7d1fff332cefc00e369060848b30f1dc5603a)), closes [#350](https://github.com/equationalapplications/expo-llm-wiki/issues/350)
* **scopelab:** repair Gemini chat and tool calls found broken by the live smoke ([a17bd63](https://github.com/equationalapplications/expo-llm-wiki/commit/a17bd63b079d0ee2749f16c1bf3f20fa72e9f1a6))
* **scopelab:** write a chat turn to memory only once it has an answer ([916140c](https://github.com/equationalapplications/expo-llm-wiki/commit/916140cf7a3d216daf47426685ab478938249be3))

## [8.0.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v8.0.0...v8.0.1) (2026-11-10)

### Bug Fixes

* **core-llm-tools:** drop the removed wiki_read name from graph_traverse ([043a2c1](https://github.com/equationalapplications/expo-llm-wiki/commit/043a2c1bfc22fb1ea07d4c5b5fa4589eab83f6e8)), closes [#324](https://github.com/equationalapplications/expo-llm-wiki/issues/324)

## [8.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.18.0...v8.0.0) (2026-11-09)

### ⚠ BREAKING CHANGES

* **core:** default to the ops librarian and deferred maintenance
* **core-llm-tools:** remove deprecated wiki_* tool names (#324)

### Features

* **core-llm-tools:** remove deprecated wiki_* tool names ([#324](https://github.com/equationalapplications/expo-llm-wiki/issues/324)) ([9aa17a0](https://github.com/equationalapplications/expo-llm-wiki/commit/9aa17a0230449d2146247253206dce3656ffc3d2))
* **core:** default to the ops librarian and deferred maintenance ([d5317e3](https://github.com/equationalapplications/expo-llm-wiki/commit/d5317e31428cbe96c0f4847ce84c41db5ba97006))
* **core:** drop the 7.x defaults warning on the 8.0.0 line ([7e4b7ed](https://github.com/equationalapplications/expo-llm-wiki/commit/7e4b7ed5b6883c1a5eae614550c75c15f61c4d2a))

### Bug Fixes

* **core:** warn the legacy-pinned host about deferred, once per process ([9200e1f](https://github.com/equationalapplications/expo-llm-wiki/commit/9200e1f8f45edfacb2c7217b068a8fa0ea785d10))

## [7.18.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.17.2...v7.18.0) (2026-11-09)

### Features

* **core:** warn hosts that leave 8.0.0-affected options unset ([5050d44](https://github.com/equationalapplications/expo-llm-wiki/commit/5050d4428f3018118c1bfaf46e6b7ab378236788)), closes [#324](https://github.com/equationalapplications/expo-llm-wiki/issues/324)

## [7.17.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.17.1...v7.17.2) (2026-11-09)

### Bug Fixes

* **apps:** scrub provider errors and delimit search_memory results ([c62010e](https://github.com/equationalapplications/expo-llm-wiki/commit/c62010e41b392051466edb34a44ba6099680a8b4))

## [7.17.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.17.0...v7.17.1) (2026-11-02)

### Bug Fixes

* **mcp-server:** print a persisting auth --email remedy once and back off ([#326](https://github.com/equationalapplications/expo-llm-wiki/issues/326)) ([e56ec22](https://github.com/equationalapplications/expo-llm-wiki/commit/e56ec22b2b87680b7218d26d279b7d6e00626122))

## [7.17.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.16.0...v7.17.0) (2026-11-02)

### Features

* **core-llm-tools:** add graph_traverse, ontology_get, instructions_get; deprecate wiki_traverse_graph, wiki_get_ontology, wiki_get_instructions ([e57cff5](https://github.com/equationalapplications/expo-llm-wiki/commit/e57cff596006766b0395779a16f2c40c6317acaa)), closes [#151](https://github.com/equationalapplications/expo-llm-wiki/issues/151) [#324](https://github.com/equationalapplications/expo-llm-wiki/issues/324)

### Deprecated

* **core-llm-tools:** wiki_traverse_graph, wiki_get_ontology, wiki_get_instructions — use graph_traverse, ontology_get, instructions_get ([b6e8e48](https://github.com/equationalapplications/expo-llm-wiki/commit/b6e8e48b82cbd2accfeb359a6e20853b71d65bf0)), closes [#324](https://github.com/equationalapplications/expo-llm-wiki/issues/324)

## [7.16.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.15.2...v7.16.0) (2026-11-02)

### Features

* **mcp-server:** publish @equationalapplications/mcp-server through the release pipeline ([51443f3](https://github.com/equationalapplications/expo-llm-wiki/commit/51443f392d5072eccfe200ce21f017b42a45815f)), closes [#305](https://github.com/equationalapplications/expo-llm-wiki/issues/305) [post-#320](https://github.com/equationalapplications/post-/issues/320)

### Bug Fixes

* **mcp-server:** review fixes — quote the checklist CLI path; one Status line; npm-normalized bin and repository ([592a855](https://github.com/equationalapplications/expo-llm-wiki/commit/592a855ac83747482bfe1dfa79626e1af23fe956))

## [7.15.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.15.1...v7.15.2) (2026-11-02)

### Bug Fixes

* **core:** address PR review — version-boundary tests, docs accuracy (spec §3.3, §5) ([7c30652](https://github.com/equationalapplications/expo-llm-wiki/commit/7c306525c2bc769b6415ce5bff268a3f4d246ed7))
* **core:** forget() tolerates a missing source_ref_index before v9 (spec §3.1) ([89d4945](https://github.com/equationalapplications/expo-llm-wiki/commit/89d494543c1dfa5ec0085e167d8253120694c934)), closes [#316](https://github.com/equationalapplications/expo-llm-wiki/issues/316)
* **core:** scope v9 recovery to each duplicate group with sourceHash (spec §3.2, §3.3) ([e218512](https://github.com/equationalapplications/expo-llm-wiki/commit/e2185125cbe7366ed1170bd34d08e3a267879003))
* **core:** v9 error advises a recovery path that works (spec §3.2) ([b8d4c39](https://github.com/equationalapplications/expo-llm-wiki/commit/b8d4c39f8aed2791d89d4065f21fe2a9763b7b33)), closes [#316](https://github.com/equationalapplications/expo-llm-wiki/issues/316)

## [7.15.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.15.0...v7.15.1) (2026-11-02)

### Bug Fixes

* decouple docs build from release path; add docs-site spec (Opus T3) ([3c03cb7](https://github.com/equationalapplications/expo-llm-wiki/commit/3c03cb7ba5cbd90475635d3cba51c95fe6a88cad))

## [7.15.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.14.0...v7.15.0) (2026-11-01)

### Features

* **core:** remember() — store a fact directly without an LLM step ([e87245e](https://github.com/equationalapplications/expo-llm-wiki/commit/e87245e27898356911a0615e83ffc6a68f3d6fdf))
* **core:** RememberInput type and remember() input normalizer ([d88da97](https://github.com/equationalapplications/expo-llm-wiki/commit/d88da97aca2658d831814e3bd7acd6bd6db4a6d5))

### Bug Fixes

* **core:** remember() CodeRabbit round-1 resolutions ([89261d0](https://github.com/equationalapplications/expo-llm-wiki/commit/89261d0365a3104a0091bc3bc944daf079037e29))
* **core:** remember() review resolutions - reject explicit null for confidence and source_type ([486fe76](https://github.com/equationalapplications/expo-llm-wiki/commit/486fe76fbf11f2cbac29c284a382984b8ab50440))
* **core:** remember() Tier-4 Fable review resolutions ([f941111](https://github.com/equationalapplications/expo-llm-wiki/commit/f94111120b56bbc35b3174e7b2afab6fceb775cd))

## [7.14.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.13.1...v7.14.0) (2026-11-01)

### Features

* **mcp-server:** auth.md registration state machine ([6c434f3](https://github.com/equationalapplications/expo-llm-wiki/commit/6c434f3f84057f25e842e0e6dbb6a8c95fb70fc8))
* **mcp-server:** CLI with serve, auth, status and config commands; stdio smoke test ([fe6a781](https://github.com/equationalapplications/expo-llm-wiki/commit/fe6a7815f837dc02c1af21fc1af3610faf3bdd30))
* **mcp-server:** contract table from the vendored OpenAPI subset with D3 guards ([65185a3](https://github.com/equationalapplications/expo-llm-wiki/commit/65185a3b9393597d6d7aabcf0914410b5104d9f4))
* **mcp-server:** contract-driven HTTP client with retries, idempotency keys and typed errors ([7d951c2](https://github.com/equationalapplications/expo-llm-wiki/commit/7d951c21fa2b6c69fbeaed66f1d0dd134ba05df1))
* **mcp-server:** credentials and config files with atomic 0600 writes and env precedence ([3dcac90](https://github.com/equationalapplications/expo-llm-wiki/commit/3dcac90af248e939dbed77a735a7b0de875baf38))
* **mcp-server:** error types and the tool-error text mapping ([7725e34](https://github.com/equationalapplications/expo-llm-wiki/commit/7725e349eaf4bdf00beaf3809dbb0561d3a0bb03))
* **mcp-server:** MCP server registering the eight tools with mapped tool errors ([96c2d02](https://github.com/equationalapplications/expo-llm-wiki/commit/96c2d021e511a19830982417087ea8d85e6db09a))
* **mcp-server:** package skeleton, build, and version module ([238238c](https://github.com/equationalapplications/expo-llm-wiki/commit/238238cdc65cabe18ac331ae0d724c171f170c39))
* **mcp-server:** README, gated live test, and release wiring ([66cb196](https://github.com/equationalapplications/expo-llm-wiki/commit/66cb19655eee53a86ba24629c315ab14d38c6296))
* **mcp-server:** the eight memory tools with the request-fidelity contract guard ([645dbf4](https://github.com/equationalapplications/expo-llm-wiki/commit/645dbf42310611097876aabe03c97e5a8e995a88))

### Bug Fixes

* **mcp-server:** a surviving 429 from the token endpoint slows polling instead of aborting ([5153d68](https://github.com/equationalapplications/expo-llm-wiki/commit/5153d6806883eb68aa7e2692946d9d01b4712734))
* **mcp-server:** abort timer now covers the response body read ([8e31500](https://github.com/equationalapplications/expo-llm-wiki/commit/8e3150057db5737e1f19466ff90fce39d75429aa))
* **mcp-server:** auth --revoke revokes the stored credential before an exported env key ([9cd4dbe](https://github.com/equationalapplications/expo-llm-wiki/commit/9cd4dbe5df6f1f3711fa6e49778e2215fc8400b7))
* **mcp-server:** chmod 0700 only a config dir this process created ([84be874](https://github.com/equationalapplications/expo-llm-wiki/commit/84be8748ad096e45247701f4ec016bc0ae701e53))
* **mcp-server:** CI gate fixes and CodeRabbit review comments ([2af930f](https://github.com/equationalapplications/expo-llm-wiki/commit/2af930fb1e04cd5b32eded1ebb8dff763bb374e2))
* **mcp-server:** clear the abort timer when fetch rejects ([562b040](https://github.com/equationalapplications/expo-llm-wiki/commit/562b040e19d2a24d8dcf04ae4344b5b085a75e90))
* **mcp-server:** drop the generic mcp-server bin alias (owner ruling D2) ([268146f](https://github.com/equationalapplications/expo-llm-wiki/commit/268146f68ce6e71472330020764317398c345b91))
* **mcp-server:** keep polling through 408; clamp the poll interval to >= 1 s ([63c7284](https://github.com/equationalapplications/expo-llm-wiki/commit/63c7284ae625ab949104b94e5ce37bbed7d2a32f))
* **mcp-server:** malformed token responses map to invalid_response ([a3b3ff9](https://github.com/equationalapplications/expo-llm-wiki/commit/a3b3ff964994814c0d88680b2ec3a77132f47225))
* **mcp-server:** map mid-body failures to transient network errors; cap Retry-After ([2dbdc6b](https://github.com/equationalapplications/expo-llm-wiki/commit/2dbdc6bb65da0dd577da5d9019a5397d9cdff508))
* **mcp-server:** require https for non-loopback base URLs on every source ([5101a50](https://github.com/equationalapplications/expo-llm-wiki/commit/5101a5035e15ff4df6fd4f2d883f4f6c9d5b9303))
* **mcp-server:** rung-4 review fixes — single-attempt token poll, endpoint pinning, bounded pagination, live-test opt-in ([ca3390d](https://github.com/equationalapplications/expo-llm-wiki/commit/ca3390d42e1d54301752e64025834951b99eb5bd))
* **mcp-server:** shape-check the registration response ([197adf3](https://github.com/equationalapplications/expo-llm-wiki/commit/197adf3047f56a32c46d0d841a22049e9c7e43bd))
* **mcp-server:** Tier-4 delta-review resolutions ([c4cc2f2](https://github.com/equationalapplications/expo-llm-wiki/commit/c4cc2f229ffc81de6f7940b89305ae4683496853))
* **mcp-server:** Tier-4 Fable review resolutions ([aeb241d](https://github.com/equationalapplications/expo-llm-wiki/commit/aeb241d6d04ea1df984c346d8fd84c6a5ae415f3)), closes [#306](https://github.com/equationalapplications/expo-llm-wiki/issues/306)
* **mcp-server:** wrap the transport onclose instead of replacing it ([00b3fa3](https://github.com/equationalapplications/expo-llm-wiki/commit/00b3fa357aa3e091d050fe5ad1a9892beafec07e))

## [7.13.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.13.0...v7.13.1) (2026-10-28)

### Bug Fixes

* **expo:** widen expo-sqlite peer range to include ^58 ([31973f3](https://github.com/equationalapplications/expo-llm-wiki/commit/31973f33bda421f5303b804d657782352cd70e68))

## [7.13.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.12.0...v7.13.0) (2026-10-14)

### Features

* **core:** budgeted FTS drain modes, setupBudgetMs and schema v15 ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B1) ([17bc7ab](https://github.com/equationalapplications/expo-llm-wiki/commit/17bc7ab7b38b598d863575e18d21f5466cd19522))
* **core:** chunked FTS rebuild windows, fingerprint, orphan sweep and flip ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B3) ([9074cb5](https://github.com/equationalapplications/expo-llm-wiki/commit/9074cb5215ce245029b8b645a5815d6a09bb7133))
* **core:** FTS5 init state machine with keep-map re-arm, no single-tx rebuild ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B2) ([92cefd8](https://github.com/equationalapplications/expo-llm-wiki/commit/92cefd83acef010fd8ca48748bde57dbbb1d6288))
* **core:** in-process VACUUM restarts a rebuilding FTS index ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B6) ([c53237d](https://github.com/equationalapplications/expo-llm-wiki/commit/c53237da8e2e34472fccc7d8a766ebc2d5adf30e))
* **core:** rename-retire FTS resets, bounded reclamation, corruption-class repair ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B4) ([6e6abd4](https://github.com/equationalapplications/expo-llm-wiki/commit/6e6abd48dd0c51fb6e74ab315e3417ed964ebad9))
* **core:** thread upsertGraph and import ids into the FTS drain ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B5) ([57ed7bc](https://github.com/equationalapplications/expo-llm-wiki/commit/57ed7bc5a6a29c5dbf34824838b70e7db107fa75))

### Bug Fixes

* **core:** drain caller ids to completion; forward ids in full sync ([4be46a9](https://github.com/equationalapplications/expo-llm-wiki/commit/4be46a9a0cbaf9696564b1248f6cd27a599b155d))
* **core:** drain facts superseded by upsertGraph; keep the stash during an outage ([1837ff4](https://github.com/equationalapplications/expo-llm-wiki/commit/1837ff42c9191735cdfce0a5eb844ed8176026e2))
* **core:** enforce deadline in drain full mode ([b1634b5](https://github.com/equationalapplications/expo-llm-wiki/commit/b1634b5fba8117aab2b18ca9faee054c737cbcfc)), closes [#284](https://github.com/equationalapplications/expo-llm-wiki/issues/284)
* **core:** FTS rebuild progress, retired-table reclaim, probe bounds ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) final review) ([02e9fc2](https://github.com/equationalapplications/expo-llm-wiki/commit/02e9fc21ce3ad8a8e7284514b3e6f85287f451d1))
* **core:** harden FTS repair paths found by the PR [#284](https://github.com/equationalapplications/expo-llm-wiki/issues/284) max review ([270952e](https://github.com/equationalapplications/expo-llm-wiki/commit/270952e3b2233e6776bd0c733e07980dc32c4ad2))
* **core:** keep ids re-stashed during an in-flight drain ([0c28fc4](https://github.com/equationalapplications/expo-llm-wiki/commit/0c28fc4b118cecf02ca8f1c8d358e17452145307))
* **core:** keep stashed ids until their drain succeeds ([5ed3990](https://github.com/equationalapplications/expo-llm-wiki/commit/5ed3990bc09ddd9dc552e6863726bb8835f0f304))
* **core:** re-index the caller's ids after a corruption reset in drain ([de6c704](https://github.com/equationalapplications/expo-llm-wiki/commit/de6c7047290b146cbd27fa7943b17e9abbc5b983)), closes [#284](https://github.com/equationalapplications/expo-llm-wiki/issues/284)
* **core:** reset a corrupt FTS index found during a drain ([d43d42a](https://github.com/equationalapplications/expo-llm-wiki/commit/d43d42a7bb0e23eff0090acf908617999cf91d17))
* **core:** test FTS-only CORRUPT reset branch, make retired-table reclamation best-effort ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) B4) ([42a0165](https://github.com/equationalapplications/expo-llm-wiki/commit/42a0165fcf3b14287839113b0d5de08e751c3c7e))

## [7.12.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.11.2...v7.12.0) (2026-10-13)

### Features

* **core:** accept per-call setup({ migrations }); align plan with allow/refuse/auto API ([830e39e](https://github.com/equationalapplications/expo-llm-wiki/commit/830e39ec1077249b68375d9da70ebc30fee07fba))
* **core:** auto FTS init failures retry and degrade to UnavailableIndexStrategy, never detach ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) RC-6) ([ddff88e](https://github.com/equationalapplications/expo-llm-wiki/commit/ddff88efb846e850cec353fdb56a5b3c7f80aba6))
* **core:** pin keyword-outage behavior at all six search call sites ([#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) RC-6) ([8b9d081](https://github.com/equationalapplications/expo-llm-wiki/commit/8b9d081bc23a96a1f9b0740222593d171939a3f0))

### Bug Fixes

* **core:** add v14 legacy index, make normalizeSourceRef idempotent, tighten migration gate ([fcbf8ca](https://github.com/equationalapplications/expo-llm-wiki/commit/fcbf8caddc657f293f6b3dbd9e3c13a1478dd9ca)), closes [#281](https://github.com/equationalapplications/expo-llm-wiki/issues/281) [#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280)
* **core:** address PR [#281](https://github.com/equationalapplications/expo-llm-wiki/issues/281) review — fail-closed policy, VACUUM watermark reset ([33c9cf7](https://github.com/equationalapplications/expo-llm-wiki/commit/33c9cf77cb18a5884a74aeb807dc3f3214f8bd91))
* **core:** keyword-outage maintenance fixes from PR [#281](https://github.com/equationalapplications/expo-llm-wiki/issues/281) review ([3083d24](https://github.com/equationalapplications/expo-llm-wiki/commit/3083d24b92d39382b216b4aca0b015ee1001fd83))
* **core:** keyword-outage review fixes for PR [#281](https://github.com/equationalapplications/expo-llm-wiki/issues/281) ([a2b4fa3](https://github.com/equationalapplications/expo-llm-wiki/commit/a2b4fa3028261793f401ff32e19377422858dfcd))
* **core:** make fresh-store finalize atomic and gate entries-without-meta stores ([d761d9d](https://github.com/equationalapplications/expo-llm-wiki/commit/d761d9da5b7d61d521c481764afab80e835e5137)), closes [#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280)
* **core:** run migration gate before mutations, reuse stamped normalization, address PR [#281](https://github.com/equationalapplications/expo-llm-wiki/issues/281) review ([920f71d](https://github.com/equationalapplications/expo-llm-wiki/commit/920f71dc8c1b86cfa4921c5385e4a7d39c962e8d))
* **core:** third-pass PR [#281](https://github.com/equationalapplications/expo-llm-wiki/issues/281) review fixes for keyword-outage paths ([3d55b46](https://github.com/equationalapplications/expo-llm-wiki/commit/3d55b46798a7e823a689480c19d0a9a64c02d2f0))
* implement migration gate for issue [#280](https://github.com/equationalapplications/expo-llm-wiki/issues/280) ([d3d7430](https://github.com/equationalapplications/expo-llm-wiki/commit/d3d743013308815efe4604e3c2883020a3cbeb0a))
* implement migration gate tests and fix failing checks ([d001a1e](https://github.com/equationalapplications/expo-llm-wiki/commit/d001a1e58b2c3e6d87a6f79a4b4f3a50b2d9aede))

## [7.11.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.11.1...v7.11.2) (2026-10-08)

### Bug Fixes

* **benchmarks:** atomic private writes for CLI outputs ([35a6cd9](https://github.com/equationalapplications/expo-llm-wiki/commit/35a6cd9edcad4171dba28aa248f7bb17587ab4e9)), closes [#12](https://github.com/equationalapplications/expo-llm-wiki/issues/12)
* **benchmarks:** reject dataset-fetch redirects, clean temp on failed rename ([09974bb](https://github.com/equationalapplications/expo-llm-wiki/commit/09974bbbd51a36aa54a440de8891fa8dfa32e932))
* **benchmarks:** validate and atomically cache the LongMemEval dataset ([bc9ae69](https://github.com/equationalapplications/expo-llm-wiki/commit/bc9ae69b8063e2de7e67cd40dd0202cbefec2614)), closes [#13](https://github.com/equationalapplications/expo-llm-wiki/issues/13)
* **core:** linear-time OKF log-line parsing ([30c0b72](https://github.com/equationalapplications/expo-llm-wiki/commit/30c0b7289892560134cb72df83ee3852d72a5b19)), closes [#1](https://github.com/equationalapplications/expo-llm-wiki/issues/1)
* **core:** strip ontology placeholders before hydration ([91722a9](https://github.com/equationalapplications/expo-llm-wiki/commit/91722a995c59bfda8ac4e7266d9f1308db0d3934))
* **integration:** reject fetch-script redirects, clean temp on failed rename ([5b02bcf](https://github.com/equationalapplications/expo-llm-wiki/commit/5b02bcf92a3caac043e96d8a7a66955528a140ea))
* **integration:** validated, atomic fixture fetch writes ([2d95075](https://github.com/equationalapplications/expo-llm-wiki/commit/2d9507528c3adcd95d61051781d79be8c3e91a5c)), closes [14-#17](https://github.com/equationalapplications/14-/issues/17)
* **okf:** linear-time entity index parsing ([5bb406e](https://github.com/equationalapplications/expo-llm-wiki/commit/5bb406eb3db5c6fe60328c7045f82a2f17fb0655)), closes [#2](https://github.com/equationalapplications/expo-llm-wiki/issues/2) [#3](https://github.com/equationalapplications/expo-llm-wiki/issues/3) [#4](https://github.com/equationalapplications/expo-llm-wiki/issues/4)
* **okf:** linear-time log.md bullet and event-id parsing ([8260fd0](https://github.com/equationalapplications/expo-llm-wiki/commit/8260fd0142820dea68d81ec9eb22bcbc9a3eee3f)), closes [#5](https://github.com/equationalapplications/expo-llm-wiki/issues/5)
* **okf:** linear-time related-section link parsing ([e266bb3](https://github.com/equationalapplications/expo-llm-wiki/commit/e266bb340b34c15115f41654742a38fc3381a6ae))
* **okf:** unambiguous frontmatter number pattern ([1973430](https://github.com/equationalapplications/expo-llm-wiki/commit/1973430eb3e7cc89d61e8ef800200dd88c42a90a))

## [7.11.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.11.0...v7.11.1) (2026-10-08)

### Bug Fixes

* **deps:** bump fastembed to 3.0.0 and serialize-javascript to 7.1.2 ([#254](https://github.com/equationalapplications/expo-llm-wiki/issues/254)) ([a06ad2f](https://github.com/equationalapplications/expo-llm-wiki/commit/a06ad2f154a2e355509c4a0e11cb905d460e3d06)), closes [#141](https://github.com/equationalapplications/expo-llm-wiki/issues/141) [#258](https://github.com/equationalapplications/expo-llm-wiki/issues/258)
* **deps:** finish fastembed 3 cleanup and fix allowlist expiry days ([#254](https://github.com/equationalapplications/expo-llm-wiki/issues/254)) ([d7b2c57](https://github.com/equationalapplications/expo-llm-wiki/commit/d7b2c579195cb2a8bdbe8099dd17f90a7672c615))

## [7.11.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.10.1...v7.11.0) (2026-10-07)

### Features

* **core:** default keyword index to FTS5 when available ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([a1fd152](https://github.com/equationalapplications/expo-llm-wiki/commit/a1fd1526687ef2483919c21e26af7e9d358ce453))

### Bug Fixes

* **benchmarks:** cache prepared statements in the bench adapter ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([eed12c6](https://github.com/equationalapplications/expo-llm-wiki/commit/eed12c68f085af71940508a43aa1c551f783dbe3))
* **benchmarks:** evict one LRU statement instead of clearing the cache ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([e2cef7d](https://github.com/equationalapplications/expo-llm-wiki/commit/e2cef7d13440d7e4299fc4fe70025a3016a5ef5d))

## [7.10.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.10.0...v7.10.1) (2026-10-07)

### Bug Fixes

* **benchmarks:** capture fts5-memory dbMiB before close ([2a5c817](https://github.com/equationalapplications/expo-llm-wiki/commit/2a5c81708efc3849b42a92d3a80fde500d5e6b88))
* **benchmarks:** race-free WAL stat and forced NODE_ENV in fts5-memory ([#265](https://github.com/equationalapplications/expo-llm-wiki/issues/265)) ([aac366e](https://github.com/equationalapplications/expo-llm-wiki/commit/aac366eb0381884fba57a7afedb3989dda658bb5))
* **core:** compute bm25 once per row; count WAL in fts5-memory benchmark ([#265](https://github.com/equationalapplications/expo-llm-wiki/issues/265)) ([d22a887](https://github.com/equationalapplications/expo-llm-wiki/commit/d22a88755bb45f99972d6c32bcf1798105772cc2))

## [7.10.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.9.2...v7.10.0) (2026-10-06)

### Features

* **core:** add FTS5 ledger, drain and rebuild SQL ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([7a78c73](https://github.com/equationalapplications/expo-llm-wiki/commit/7a78c7384e75d60ea3d79d7709d9d8666311d602))
* **core:** add FTS5 MATCH query builder ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([b1fab9b](https://github.com/equationalapplications/expo-llm-wiki/commit/b1fab9bba71e6609b7a499b8b923f71f9090f3f0))
* **core:** add Fts5IndexStrategy init, rebuild and ledger drain ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([d550f54](https://github.com/equationalapplications/expo-llm-wiki/commit/d550f54ae76b796f55414095caf41f89ccb9e702))
* **core:** add Fts5IndexStrategy search and entity-scoped writes ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([41fb278](https://github.com/equationalapplications/expo-llm-wiki/commit/41fb278d04cf247fccd16d8c453c84762782293d))
* **core:** add indexStrategy config and resolve it in setup ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([42a8ea4](https://github.com/equationalapplications/expo-llm-wiki/commit/42a8ea47780c380565bbb31a9393b783eed0889b))
* **core:** resolve keyword-index strategy with FTS5 probe and detach ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([c0c37bf](https://github.com/equationalapplications/expo-llm-wiki/commit/c0c37bf24e5a9db39bc195c20b9ae6f178e03963))
* **core:** route search sync to the strategy ledger drain ([#257](https://github.com/equationalapplications/expo-llm-wiki/issues/257)) ([e5fbdb3](https://github.com/equationalapplications/expo-llm-wiki/commit/e5fbdb3a97053854abd51d1cf1e60d25e235396b))

### Bug Fixes

* **benchmarks:** capture reopen/query RSS peaks; regenerate fts5-memory result ([#265](https://github.com/equationalapplications/expo-llm-wiki/issues/265)) ([e7ce001](https://github.com/equationalapplications/expo-llm-wiki/commit/e7ce001cd258128ff931b60d864a8cc96e2320e4))
* **core:** handle FTS5 cross-entity doc and auto init fallback ([#265](https://github.com/equationalapplications/expo-llm-wiki/issues/265)) ([cd05393](https://github.com/equationalapplications/expo-llm-wiki/commit/cd05393db5af99efc354eba3a20875d644d72e91))

## [7.9.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.9.1...v7.9.2) (2026-10-06)

### Bug Fixes

* **ci:** register all 12 tar alerts as deferred, not fixed-awaiting-scan ([25d3861](https://github.com/equationalapplications/expo-llm-wiki/commit/25d38618338afaaf34e1707b420931c526e1af51))

## [7.9.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.9.0...v7.9.1) (2026-10-06)

### Bug Fixes

* **core:** drop implicit 100-result cap in getKeywordScores ([2ca2152](https://github.com/equationalapplications/expo-llm-wiki/commit/2ca21523e75be0255dd74cf0f7501833ae58eae7))
* **core:** make keyword-index writes atomic and drop non-finite scores ([410eb51](https://github.com/equationalapplications/expo-llm-wiki/commit/410eb514242622a5b629760e94c01c78a087abf8))
* **core:** make MiniSearchIndexStrategy register tracking and reject cross-entity writes ([c459fde](https://github.com/equationalapplications/expo-llm-wiki/commit/c459fde356b94d51a24f6cda8a7bf03048e8dea2)), closes [#258](https://github.com/equationalapplications/expo-llm-wiki/issues/258)
* **core:** restore raw keyword scores and entity-scoped discard ([6d1f9f2](https://github.com/equationalapplications/expo-llm-wiki/commit/6d1f9f25a8c613425eb7c3176417906b144772bd))

## [7.9.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.8.0...v7.9.0) (2026-09-30)

### Features

* **core:** add WikiMemory.syncSearchIndex() for hosts that write through upsertGraph ([62d1fd3](https://github.com/equationalapplications/expo-llm-wiki/commit/62d1fd336c81a9dbd1d1985794ebb7f95002b7da)), closes [#246](https://github.com/equationalapplications/expo-llm-wiki/issues/246)

## [7.8.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.7...v7.8.0) (2026-09-30)

### Features

* **benchmarks:** 30 supersession scenarios and live runner ([17fa528](https://github.com/equationalapplications/expo-llm-wiki/commit/17fa52859a02eec47bc86c9e4bed82d542a6d119))
* **benchmarks:** answer and judge prompts (adapted from LongMemEval) ([14ba943](https://github.com/equationalapplications/expo-llm-wiki/commit/14ba9434bc165c4a84bb70165bdda9f91797a2b5))
* **benchmarks:** Anthropic/OpenAI-compatible provider, usage instrumentation, local embedder ([356c1e5](https://github.com/equationalapplications/expo-llm-wiki/commit/356c1e53af4f0e0bbbee38fb00fbdfa98148033c))
* **benchmarks:** CLI with dry-run and spend confirmation; committed sample ids ([4f2ed47](https://github.com/equationalapplications/expo-llm-wiki/commit/4f2ed47e0bb3ede01e04ff507a6a8a4e8e4aa299))
* **benchmarks:** committed LongMemEval sample fixture (seed 20260929) ([56cc9ff](https://github.com/equationalapplications/expo-llm-wiki/commit/56cc9ff2f2797f72ba00b6b1cf4a3fbf466a3246))
* **benchmarks:** LongMemEval loader and seeded stratified sampler ([8fad72b](https://github.com/equationalapplications/expo-llm-wiki/commit/8fad72b1295a4749ccd5744bc268ee5545e690bc))
* **benchmarks:** LongMemEval replay ingestion with cache and quiescence ([87eed2b](https://github.com/equationalapplications/expo-llm-wiki/commit/87eed2b6b573fff83a2505e649d246d68b2a68da))
* **benchmarks:** offline gate threshold calibration ([a8abce9](https://github.com/equationalapplications/expo-llm-wiki/commit/a8abce9617f695696d9dcb882e5b21beab8bf0a6))
* **benchmarks:** per-question pipeline and report (BenchReport JSON) ([692f953](https://github.com/equationalapplications/expo-llm-wiki/commit/692f953e3c07acecd4742ddebd0ea1bc5886ce86))
* **benchmarks:** report comparison as Markdown ([d6cdc22](https://github.com/equationalapplications/expo-llm-wiki/commit/d6cdc22056d2afb043a01f2a942211bbd8eec35c))
* **benchmarks:** scaffold private benchmarks package ([8cde6f2](https://github.com/equationalapplications/expo-llm-wiki/commit/8cde6f25dbe1c2bb63d732fde4d8523c130a0c05))
* **benchmarks:** wire supersession CLI to the live runner; root-relative paths ([a7464da](https://github.com/equationalapplications/expo-llm-wiki/commit/a7464da4f3a4adae91162c7657dcd5ecb72b403d))
* **core:** callLlm gateway with generateTextWithUsage and opt-in llm_usage diagnostic ([e89e1a3](https://github.com/equationalapplications/expo-llm-wiki/commit/e89e1a3c3219fe2962420847af3b3a2b05e75c72))
* **core:** deferred maintenance public types ([28d05ce](https://github.com/equationalapplications/expo-llm-wiki/commit/28d05ced60a63b1a8779bc177685b9489454d5e6))
* **core:** deferred write mode, drain(), token-based auto trigger ([8866306](https://github.com/equationalapplications/expo-llm-wiki/commit/886630695f6108f66ed702933ec1fd7af4d678e6))
* **core:** EntryRepository temporal reads/writes (setTemporal, non-live ids, supersession chain) ([57a0182](https://github.com/equationalapplications/expo-llm-wiki/commit/57a01824903c31e90218d562924e1bc430651caa))
* **core:** formatContext compact mode; docs for token budgets ([9493ada](https://github.com/equationalapplications/expo-llm-wiki/commit/9493adae55f7f47689422ed0a6b8ea55627a20e4))
* **core:** getPendingMaintenance ([1f750a7](https://github.com/equationalapplications/expo-llm-wiki/commit/1f750a7b8b4f877cd3387e1c22019346d9b71440))
* **core:** heal/librarian context skip non-current facts; pruneSupersededAfter ([372e7b1](https://github.com/equationalapplications/expo-llm-wiki/commit/372e7b14d03ea19b121b6ab6004f5041bcae42cd))
* **core:** librarian seam returns EventCursor for processedThrough ([63bd7c5](https://github.com/equationalapplications/expo-llm-wiki/commit/63bd7c5e601b25ddf9fecfac5f3021be39a55162))
* **core:** librarian watermark advances after every committed pass; seed from checkpoint ([f02184f](https://github.com/equationalapplications/expo-llm-wiki/commit/f02184f1b51d37549ba0c533d053916870ffb018))
* **core:** migration 13 — temporal fact columns, event occurred_at, librarian watermark ([b087571](https://github.com/equationalapplications/expo-llm-wiki/commit/b087571741d63e6b869d13863baa169387414c76))
* **core:** ops extract/resolve prompts and text helpers ([261ca3c](https://github.com/equationalapplications/expo-llm-wiki/commit/261ca3c46e9bde74574790de78486fd9f8ef103c))
* **core:** ops librarian apply step and strategy registration ([4361fe2](https://github.com/equationalapplications/expo-llm-wiki/commit/4361fe267048c46c6b43d358e8fb50447a0f633e))
* **core:** ops librarian config and diagnostic codes ([f62eb2d](https://github.com/equationalapplications/expo-llm-wiki/commit/f62eb2d064451274000327772fd9e318c66e4678))
* **core:** ops librarian extract step ([1e92d83](https://github.com/equationalapplications/expo-llm-wiki/commit/1e92d83de79053a5e73607126303f4b15e275a79))
* **core:** ops librarian resolve step with per-candidate alias scoping ([ce1c2d2](https://github.com/equationalapplications/expo-llm-wiki/commit/ce1c2d2d5fd06a8f12b161c6bb8500de2c434e0b))
* **core:** ops librarian similarity gate ([82d6726](https://github.com/equationalapplications/expo-llm-wiki/commit/82d672632d95c106f4aad08bae7d69dfdbf2688a))
* **core:** persist occurred_at, watermark storage ([a962f49](https://github.com/equationalapplications/expo-llm-wiki/commit/a962f49930a296450ae50119f4553bcfcb90a0c7))
* **core:** prune keeps unprocessed events under deferred/ops ([68ab590](https://github.com/equationalapplications/expo-llm-wiki/commit/68ab5901ae269dec87b4e2741964acb728555110))
* **core:** pure value-per-token fact packer ([0e7f491](https://github.com/equationalapplications/expo-llm-wiki/commit/0e7f49163d4b46693b02f9e18d7165cb2e57f40a))
* **core:** read({ asOf }) and current-only default reads ([7d3603a](https://github.com/equationalapplications/expo-llm-wiki/commit/7d3603afe6282d8f50a31c81c255bfdb9eeaac9f))
* **core:** read({ tokenBudget }) with read_budget diagnostic ([c7511ef](https://github.com/equationalapplications/expo-llm-wiki/commit/c7511efec1b7470da73f3d44559dad5755e5b0fd))
* **core:** runBatched stops cleanly on budget exhaustion; heal stamps only attempted candidates ([9f85702](https://github.com/equationalapplications/expo-llm-wiki/commit/9f8570285df3564614329941c11e205ab9120f7a))
* **core:** runPendingMaintenance — budgeted, deadline-bounded, fair-share maintenance ([6d83126](https://github.com/equationalapplications/expo-llm-wiki/commit/6d83126563350f38ee8d02a872035437d8acfa29))
* **core:** supersede() and history() via TemporalService ([5143e74](https://github.com/equationalapplications/expo-llm-wiki/commit/5143e74d80b57647a678641df1048400d4604c78))
* **core:** temporal fields round-trip through dumps and OKF v2 ([1584b75](https://github.com/equationalapplications/expo-llm-wiki/commit/1584b75a68295634aa467d895d7c94e0fda964d6))
* **core:** temporal liveness predicate, fact/event temporal fields, WikiSupersedeError ([9a8f9c9](https://github.com/equationalapplications/expo-llm-wiki/commit/9a8f9c9be6dad1f76ed485066f09386607a404a3))
* **core:** token estimate, UsageMeter and internal budget error ([e6a0c51](https://github.com/equationalapplications/expo-llm-wiki/commit/e6a0c51ad157be96d939e8ec75eb9553c64f64f2))
* **core:** traverseGraph({ asOf }) — edges walkable only between live facts ([0179979](https://github.com/equationalapplications/expo-llm-wiki/commit/0179979fcb5d80c48c4617aa13aeed2d88bdbe4c))
* **core:** traverseGraph({ tokenBudget }) ([0b7a09f](https://github.com/equationalapplications/expo-llm-wiki/commit/0b7a09ffe7186cf22d6f6e7a5994e35c44cfd9df))

### Bug Fixes

* **benchmarks:** bold the entire warning line in compareReports ([1f670db](https://github.com/equationalapplications/expo-llm-wiki/commit/1f670dbbc8464064a4dd0654daad003ff4085008))
* **benchmarks:** drop WikiMemoryWithDeferred extension — methods now on WikiMemory ([1404c8c](https://github.com/equationalapplications/expo-llm-wiki/commit/1404c8ca9ab27f42d1ceb4a70adbf8e7dcb220bf))
* **benchmarks:** dry-run estimates the sample, not the dataset; 60 min idle budget ([3698a54](https://github.com/equationalapplications/expo-llm-wiki/commit/3698a549ab6273a35679e5db1f7ee26e21ba09ee))
* **benchmarks:** harden longmemeval CLI and correct gate calibration labels ([694478b](https://github.com/equationalapplications/expo-llm-wiki/commit/694478b6557f0ae5c25d2d60446f991bf7e85af1))
* **benchmarks:** per-request timeout so a hung connection cannot stall ingest ([cbf4443](https://github.com/equationalapplications/expo-llm-wiki/commit/cbf444360d0db3a7678d73767e595bfa49051881))
* **core:** apply-step titleIndex refresh; real ops diagnostic-code wiring test; EOF newline ([351396e](https://github.com/equationalapplications/expo-llm-wiki/commit/351396e9cea043fcb628c66e4df7398cafe676fc))
* **core:** calibrate ops gate defaults (0.89, 0.30) ([bee560f](https://github.com/equationalapplications/expo-llm-wiki/commit/bee560ff03b9387b47da45d24a960ced25bcca21))
* **core:** getPending healDue uses auto-heal's reset-to-zero clamp ([1e50817](https://github.com/equationalapplications/expo-llm-wiki/commit/1e508177b0e4bb635eabc3fe3850f7771206bf16))
* **core:** guard librarian strategy dispatch against inherited Object keys ([6cffade](https://github.com/equationalapplications/expo-llm-wiki/commit/6cffade2cf888326641cda7750f0251c80033d31))
* **core:** ops librarian and supersede review fixes for 7.8.0 ([2cde277](https://github.com/equationalapplications/expo-llm-wiki/commit/2cde2776e012ddabe94051eeb82cd596affb1349))
* **core:** re-check deadline before budget_exhausted stops in runPendingMaintenance ([526b89d](https://github.com/equationalapplications/expo-llm-wiki/commit/526b89db7a2cacec1df7eae5927fd0dcdcb905e4))
* **core:** trailing newlines + restore LibrarianConfig JSDoc (PR-B T1 fix round) ([4ea0975](https://github.com/equationalapplications/expo-llm-wiki/commit/4ea0975eb9c99bb6d019733e8fd124e7c4da8de0))
* **core:** widen LibrarianConfig.strategy to 'legacy' | 'ops' (forward-compat for PR-B) ([ed7e400](https://github.com/equationalapplications/expo-llm-wiki/commit/ed7e4007df27326826244922ad26259f034c0f03))
* **deps:** pin tar 6 for fastembed only; tar 7 breaks its ESM import ([0ce36b8](https://github.com/equationalapplications/expo-llm-wiki/commit/0ce36b8764230637d2da9f33e211609f145cd957))
* **deps:** raise brace-expansion floor to 5.0.11 (GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p) ([8d291cd](https://github.com/equationalapplications/expo-llm-wiki/commit/8d291cd348dcf119405aaa2d399c4f7fbcb9bf51))
* **deps:** raise undici advisory pin to 7.29.1 (GHSA-rfgv-xxqx-mfg5, GHSA-w293-vg96-wgc3) ([7e22762](https://github.com/equationalapplications/expo-llm-wiki/commit/7e22762278c63e5226591b82d530997bffdbfa91))
* **docs:** correct engine version label and §6 SIGABRT call chain in benchmarks.md ([e7f4879](https://github.com/equationalapplications/expo-llm-wiki/commit/e7f48797f1f7e89619fdbc9965b330c2d53ae43a))
* **docs:** correct MCP surface and calibration references in synapsetree guide ([d33ef53](https://github.com/equationalapplications/expo-llm-wiki/commit/d33ef5345fa0f35569b31cf6683bf60b863d09a0))
* **docs:** correct SynapseTree guide spec link + getPendingMaintenance shape ([25e392c](https://github.com/equationalapplications/expo-llm-wiki/commit/25e392cbc365750c647ef77cbf8077f25eb691a1))

## [7.7.7](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.6...v7.7.7) (2026-09-29)

### Bug Fixes

* **deps:** bump fast-uri override floor to 3.1.7 (GHSA-qw65-cvwx-89v3, GHSA-58mr-gqgx-xq4g) ([4b61e03](https://github.com/equationalapplications/expo-llm-wiki/commit/4b61e03568f6040c49a866b71947e88f562145c8))

### Performance Improvements

* **core:** convert MaintenanceService syncs to incremental syncEntries ([#235](https://github.com/equationalapplications/expo-llm-wiki/issues/235)) ([16e0aa6](https://github.com/equationalapplications/expo-llm-wiki/commit/16e0aa66169c07a8879559ccf593e2170fff7019))

## [7.7.6](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.5...v7.7.6) (2026-09-28)

### Bug Fixes

* **core:** empty-id syncEntries waits for rebuilds already on the chain ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([59c47c6](https://github.com/equationalapplications/expo-llm-wiki/commit/59c47c6e3d711a8f9bebc67b96f32fb76a792971))
* **core:** epoch-guard stale-flag clearing against mid-read markStale ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([633e918](https://github.com/equationalapplications/expo-llm-wiki/commit/633e9184e16bed2e2fabf0e3bcb0abd514770b87))
* **core:** guard incremental discards with miniSearch.has ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([13ec701](https://github.com/equationalapplications/expo-llm-wiki/commit/13ec7013ce55abd6624af7812747cde9d9d243ea))
* **core:** keep keyword scores and tie order stable under incremental sync ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([5366aa7](https://github.com/equationalapplications/expo-llm-wiki/commit/5366aa74f1fe1bfa2288ddead9d8fcd6ae543127))
* **core:** rebuild never-indexed entities on empty-id syncEntries ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([90a737e](https://github.com/equationalapplications/expo-llm-wiki/commit/90a737e61358ea413f42fcaf1e945407d48fe741))
* **core:** reset minisearch dirt counters in clearAll via fresh index ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([2b359e2](https://github.com/equationalapplications/expo-llm-wiki/commit/2b359e2d4c8da8a2d8312e7de16b482372e40b08))

### Performance Improvements

* **core:** index only the rows importDump and ingestDocument touch ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([5939bb3](https://github.com/equationalapplications/expo-llm-wiki/commit/5939bb3fd3f3e816bcea8a090a30fde1e7efd532))
* **core:** whole-entity rebuild for merge=false imports ([#232](https://github.com/equationalapplications/expo-llm-wiki/issues/232)) ([68ec370](https://github.com/equationalapplications/expo-llm-wiki/commit/68ec370ab4d0527042db99c449e703fc46238829))

## [7.7.5](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.4...v7.7.5) (2026-09-25)

### Bug Fixes

* **deps:** override image-size to ^2.0.3 (GHSA-5p2g-fcmc-qvqq / GHSA-w3rx-r6r6-pgpr; patched 2026-09-14, age-gate excluded) ([321b007](https://github.com/equationalapplications/expo-llm-wiki/commit/321b007d081e70c5a97a952940dc16fb5a1fe725))
* **okf:** decode \N/\L/\P/\xNN/\uXXXX escapes in unescapeFrontmatterString (CT [#231](https://github.com/equationalapplications/expo-llm-wiki/issues/231)) ([f104175](https://github.com/equationalapplications/expo-llm-wiki/commit/f104175412cafb5a0d70fa01f23b7e7b812fcbd0))

## [7.7.4](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.3...v7.7.4) (2026-09-22)

### Bug Fixes

* **core:** carry LLM-response locators into the partial-path dedup diagnostic ([761c199](https://github.com/equationalapplications/expo-llm-wiki/commit/761c1994522fc31b2a6988d83a2d506e4e9c6dea))
* **core:** flush LLM-pass diagnostics when an ingest write loses the hash race ([05545ee](https://github.com/equationalapplications/expo-llm-wiki/commit/05545ee78a498a7e027809e36c0ad0d11e10629d))
* **core:** flush the LLM-pass subset on any raced UNIQUE, not only a named winner ([82902d4](https://github.com/equationalapplications/expo-llm-wiki/commit/82902d4ee2967340f6de1d2712f4fef5dbd19673))

## [7.7.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.2...v7.7.3) (2026-09-22)

### Bug Fixes

* **deps:** raise mysql2 advisory pin to 3.23.1 ([d026803](https://github.com/equationalapplications/expo-llm-wiki/commit/d0268037f237dfcf40f2b711443e115fc9cfbb09))

## [7.7.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.1...v7.7.2) (2026-09-22)

### Bug Fixes

* **gitignore:** correct swapped root and app .gitignore content ([fb58379](https://github.com/equationalapplications/expo-llm-wiki/commit/fb5837908e33ff3fc96366c6fa2c20968a7d9e7b))

## [7.7.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.7.0...v7.7.1) (2026-09-22)

### Bug Fixes

* **core:** keep the best-grounded duplicate when ingest titles match ([cab5909](https://github.com/equationalapplications/expo-llm-wiki/commit/cab5909ca52b0c6267e59a00745ecf8d6f51b922)), closes [#214](https://github.com/equationalapplications/expo-llm-wiki/issues/214)

### Performance Improvements

* **core:** composite edges(entity_id, id) index for lint keyset paging ([d58f089](https://github.com/equationalapplications/expo-llm-wiki/commit/d58f089fc197f2a7bb42d91ee700801248e8942b)), closes [#217](https://github.com/equationalapplications/expo-llm-wiki/issues/217)

## [7.7.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.6.0...v7.7.0) (2026-09-22)

### Features

* **core:** add pendingSources batch status with a partial-ingest state ([da3678b](https://github.com/equationalapplications/expo-llm-wiki/commit/da3678b8d77d4502edad15451ca5a2c90d3f181e))
* **core:** add read-only lint report for dangling edges, manifest violations and review backlog ([e4744e5](https://github.com/equationalapplications/expo-llm-wiki/commit/e4744e50833ae381e79e3aa34fc1744f7d355faa))
* **core:** expose effective system prompts via getInstructions and wiki_get_instructions ([7bf7ff0](https://github.com/equationalapplications/expo-llm-wiki/commit/7bf7ff0a41bd11d12af52f326df23937a5837ac9))
* **core:** include the grounding block in getInstructions ([1b9f400](https://github.com/equationalapplications/expo-llm-wiki/commit/1b9f4005ecb380556326f891e0204bb71502b7af))

### Bug Fixes

* **core:** validate input shape in pendingSources, lint and getInstructions ([40ba077](https://github.com/equationalapplications/expo-llm-wiki/commit/40ba077143a5ac1f52b0b08d7f063138564ae74d))

## [7.6.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.5.0...v7.6.0) (2026-09-22)

### Features

* **core:** add grounding config, evidence validation and deterministic check ([9a2ae80](https://github.com/equationalapplications/expo-llm-wiki/commit/9a2ae80f2503967312f44e0cdb4fad0b48bbb355))
* **core:** append the evidence block for grounding writers and build the heal corpus ([66075d2](https://github.com/equationalapplications/expo-llm-wiki/commit/66075d201b2d981734a37fa3f337e3045a56d54b))
* **core:** ground heal facts against the events and non-draft anchor bodies each prompt showed ([30c09f0](https://github.com/equationalapplications/expo-llm-wiki/commit/30c09f099c15feef9b5bf7256105e3bc2bf544c1))
* **core:** ground ingest facts against their chunk and store ungrounded ones as drafts ([7ea01bc](https://github.com/equationalapplications/expo-llm-wiki/commit/7ea01bc1f4ab87735501bd05b8190f6bc3da9ea3))
* **core:** ground librarian facts against event summaries when opted in ([8a9a925](https://github.com/equationalapplications/expo-llm-wiki/commit/8a9a925f4587291223b308b197d78e1dd29760a8))

### Bug Fixes

* **core:** build each grounding corpus from only the sources its prompt shows ([d25bc9a](https://github.com/equationalapplications/expo-llm-wiki/commit/d25bc9af81850087e15831bea88f1d758298b934))
* **core:** ground each quote within a single corpus part ([156e765](https://github.com/equationalapplications/expo-llm-wiki/commit/156e76503b59b4816b64d9b47f5c61c02774e99f))
* **core:** keep off-mode heal candidates unchanged and ground the fallback PromptService ([ed2a4fd](https://github.com/equationalapplications/expo-llm-wiki/commit/ed2a4fd8ba07ad4ce7497ec2b627613394e4b912))

## [7.5.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.4.0...v7.5.0) (2026-09-21)

### Features

* **core:** add optional LLMProvider.classify types and answer validation ([e4e72dc](https://github.com/equationalapplications/expo-llm-wiki/commit/e4e72dcf509a998823cd5d6262d397e668742b06))
* **core:** classifier-mode ontology backfill behind backfillClassifier ([2c5fbc9](https://github.com/equationalapplications/expo-llm-wiki/commit/2c5fbc956bbcca71b3e8db6a84328e748effdf46))
* **core:** emit classification diagnostics from classifier backfill ([6c8836b](https://github.com/equationalapplications/expo-llm-wiki/commit/6c8836b05fc2b04236682ff9de574bdc8eaa1fdb))

### Bug Fixes

* **core:** call classify through the provider to keep its this binding ([021b577](https://github.com/equationalapplications/expo-llm-wiki/commit/021b577aca256a035e70e734b7f6291cd225f1e6))
* **core:** call embed through the provider and guard by callability ([bb2fd31](https://github.com/equationalapplications/expo-llm-wiki/commit/bb2fd31b7a83b3d8133c3195452ab45b9363853a))
* **core:** call llmProvider.embed with the provider as this ([6c847b6](https://github.com/equationalapplications/expo-llm-wiki/commit/6c847b69b2077c487cbfd1b7845909ed05715246))

## [7.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.3.0...v7.4.0) (2026-09-21)

### Features

* **core:** add draft options, WikiDraftNotFound and draft queries ([f725826](https://github.com/equationalapplications/expo-llm-wiki/commit/f7258262d78a440720067ee6870af3825a5a0143))
* **core:** add listDrafts and promoteDraft review API ([c917a78](https://github.com/equationalapplications/expo-llm-wiki/commit/c917a782871f4a37197c0a6a9cfba87a2ee4e96f))
* **core:** excludeDrafts dead-ends drafts in traverseGraph ([6474da3](https://github.com/equationalapplications/expo-llm-wiki/commit/6474da3c67b28c36a8dba5ceffaf3998df8632af))
* **core:** excludeDrafts on every read() path ([f91126a](https://github.com/equationalapplications/expo-llm-wiki/commit/f91126a4ce47d22715ff5260c20b961fb9faf21f))

### Bug Fixes

* **react:** refetch when excludeDrafts changes in read and traversal hooks ([defbf2a](https://github.com/equationalapplications/expo-llm-wiki/commit/defbf2a8fd0b20617a8fbea765a99703f25e265b))

## [7.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.2.1...v7.3.0) (2026-09-21)

### Features

* **core:** add onDiagnostic types, emitter and operation buffer ([8ab9b3f](https://github.com/equationalapplications/expo-llm-wiki/commit/8ab9b3fed234540f2cda91179e78efb4035d7f30))
* **core:** emit embedding and hook diagnostics ([d2e3bc3](https://github.com/equationalapplications/expo-llm-wiki/commit/d2e3bc37bc76f517b40c55d0b3c7dd37144cc7d9))
* **core:** emit ingest and upsertGraph diagnostics ([69f7e05](https://github.com/equationalapplications/expo-llm-wiki/commit/69f7e055fd3878ad8f50727de991bb94b188b245))
* **core:** emit librarian, heal and backfill diagnostics ([335fc09](https://github.com/equationalapplications/expo-llm-wiki/commit/335fc095c5b1d718e41d8f2e641d9bb551b93369))
* **core:** record rejection reasons and dropped edges for diagnostics ([aef52f3](https://github.com/equationalapplications/expo-llm-wiki/commit/aef52f3adceb806f1fc0739bd4e1e903cce1ae8d))
* **core:** report background job failures and tag auto-triggered runs ([e2af077](https://github.com/equationalapplications/expo-llm-wiki/commit/e2af077eaaad850cbb48f258770dc1c6c914c6a2))

### Bug Fixes

* **core:** number heal diagnostic itemIndex within its batch response ([1232c4c](https://github.com/equationalapplications/expo-llm-wiki/commit/1232c4c870c0c9a633dce9650d245518f1e58bf4))
* **core:** report importDump preserved-blob and soft-delete hook failures ([9925d72](https://github.com/equationalapplications/expo-llm-wiki/commit/9925d72f03cc9f1a1cc3372fc9607de54363ee13))

## [7.2.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.2.0...v7.2.1) (2026-09-21)

### Bug Fixes

* **deps:** override vulnerable deepmerge-ts <8 / mysql2 <3.22 pulled in by prisma 7 (GHSA-ggr8-5vv4-36mx, GHSA-3f6p-5ww8-9rcr) ([3c78ae3](https://github.com/equationalapplications/expo-llm-wiki/commit/3c78ae3f0d119736c562332f3106588317420ea3))

## [7.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.1.3...v7.2.0) (2026-09-18)

### Features

* **native:** bench-traversal harness scaffold (REQ-PERF-01) ([bb2698a](https://github.com/equationalapplications/expo-llm-wiki/commit/bb2698a6728e9c59e4b6d5883f46574b85e51af2))
* **native:** bounded BFS walk (REQ-SLICE-01) ([b4b33da](https://github.com/equationalapplications/expo-llm-wiki/commit/b4b33da0c710c0f074c0de34ee8e2c92a51af968))
* **native:** CI rust-test job for graphrag-core ([d517636](https://github.com/equationalapplications/expo-llm-wiki/commit/d5176361842adae6172167f10276a0fbb1786343))
* **native:** headless proof example + crate README (REQ-SLICE-03) ([5a5e5f2](https://github.com/equationalapplications/expo-llm-wiki/commit/5a5e5f26378b2da3a28c0c8a8aac2368e2f150ba))
* **native:** input validation matrix (REQ-INPUT-01) ([3679a7e](https://github.com/equationalapplications/expo-llm-wiki/commit/3679a7e1de05a5a882e8c092d38e7c7b7cfbad84))
* **native:** OKF trust-tier and staleness helpers (REQ-SLICE-01) ([62449aa](https://github.com/equationalapplications/expo-llm-wiki/commit/62449aad6142ccef8f711380169c2b07292eb079))
* **native:** ordered chunked hydration (REQ-SLICE-01) ([4344676](https://github.com/equationalapplications/expo-llm-wiki/commit/4344676259671ec0e960d3ad88068d70bb12febe))
* **native:** pinned DTO and option types (REQ-SLICE-01) ([400b578](https://github.com/equationalapplications/expo-llm-wiki/commit/400b5786fdd5610ec73c75ae28f5f845c64931f9))
* **native:** public engine with dual host entry paths (REQ-SQL-01) ([104a3cb](https://github.com/equationalapplications/expo-llm-wiki/commit/104a3cbdc8a53176fe11d0816b400e1486635069))
* **native:** scaffold graphrag-core crate (REQ-OWN-01) ([90abcb4](https://github.com/equationalapplications/expo-llm-wiki/commit/90abcb448e3e7a36555b20bff4fb5bbaa5c8bee5))
* **native:** schema contract check (REQ-SQL-04) ([bf75609](https://github.com/equationalapplications/expo-llm-wiki/commit/bf7560998a011a9e1c32526b5c78a2cd20d386e8))
* **native:** variable-limit-safe induced-edge fetch (REQ-SCALE-01) ([ccabaaf](https://github.com/equationalapplications/expo-llm-wiki/commit/ccabaaf2f02deacf7af685b842859b95900e405b))

### Bug Fixes

* **native:** accept camelCase keys on TraversalOptions (REQ-INPUT-01) ([8fda5c8](https://github.com/equationalapplications/expo-llm-wiki/commit/8fda5c8f12bf05928563ef81f31f8290e4413a13))
* **native:** edge-type filter sees all rows per neighbor; strict 2^63 cap bound (PR 191 review) ([2e9e8a8](https://github.com/equationalapplications/expo-llm-wiki/commit/2e9e8a8886664830de49a3b7a376ea95e540223e))
* **native:** separate baseline observations from native expectations in fixtures; opt-in regeneration + drift check; 2^53+1 literal (PR 191 review) ([dd8af19](https://github.com/equationalapplications/expo-llm-wiki/commit/dd8af19ccf3b3ce4b8efe69f6867434e0fd75ecc))

## [7.1.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.1.2...v7.1.3) (2026-09-18)

### Bug Fixes

* **core,docs:** withTransactionAsync README examples + JSDoc coverage ([5e2e063](https://github.com/equationalapplications/expo-llm-wiki/commit/5e2e063e69a86060e9e0a1551dde2968dbfff2a0))
* **core:** reject entry upsert that stored no row ([72653c7](https://github.com/equationalapplications/expo-llm-wiki/commit/72653c74a50c69d648d0752ee15236595ac09101))
* **core:** reject foreign-owned graph node writes ([1aa087c](https://github.com/equationalapplications/expo-llm-wiki/commit/1aa087c19a94e1d31762478c3457e91d521137b3))

## [7.1.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.1.1...v7.1.2) (2026-09-16)

### Bug Fixes

* **supply-chain:** restore @equationalapplications/* age-gate exclusion ([0da9d6c](https://github.com/equationalapplications/expo-llm-wiki/commit/0da9d6c60ccbe420122c480569f1d853a972c172))

## [7.1.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.1.0...v7.1.1) (2026-09-14)

### Bug Fixes

* **deps:** bump vitest to 4.1.11 across workspace for GHSA-82fw-gwwq-j7x9 ([a70f917](https://github.com/equationalapplications/expo-llm-wiki/commit/a70f917064e8bcafc820c312b5e2d8a5a7265fac))
* **deps:** raise js-yaml override to 4.3.2 for GHSA-2883-xcg3-v3hh ([d33249b](https://github.com/equationalapplications/expo-llm-wiki/commit/d33249bfdeb837fbe693cc90e2a20bb28d70c3fb))

## [7.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v7.0.0...v7.1.0) (2026-09-05)

### Features

* **core:** add JobManager.isAnyReembedActive() ([443f659](https://github.com/equationalapplications/expo-llm-wiki/commit/443f6597343e106b221c7192f85aabf104e892de)), closes [#134](https://github.com/equationalapplications/expo-llm-wiki/issues/134)

### Bug Fixes

* **core:** defer importDump dimension promotion during a reembed sweep ([04c4f75](https://github.com/equationalapplications/expo-llm-wiki/commit/04c4f751535bcac9b5b14ac33f17010c7bf69a1a)), closes [#134](https://github.com/equationalapplications/expo-llm-wiki/issues/134)
* **core:** refuse auto-heal locks while a reembed sweep is in flight ([a89c6e6](https://github.com/equationalapplications/expo-llm-wiki/commit/a89c6e68222d7a69d28476bac47bdbb70c5b98db)), closes [#134](https://github.com/equationalapplications/expo-llm-wiki/issues/134)

## [7.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.5.1...v7.0.0) (2026-09-05)

### ⚠ BREAKING CHANGES

* **release:** only), so 'refactor(core-llm-tools)!:' commits parse
as type-undefined and contribute nothing to the version computation —

### Build System

* **release:** recognize '!' breaking-change markers via conventionalcommits preset ([8985b52](https://github.com/equationalapplications/expo-llm-wiki/commit/8985b52d758d80bae002c54dafb0c2d06b678533)), closes [#138](https://github.com/equationalapplications/expo-llm-wiki/issues/138) [#138](https://github.com/equationalapplications/expo-llm-wiki/issues/138)

## [6.5.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.5.0...v6.5.1) (2026-09-05)


### Bug Fixes

* **ci:** retry release-phase detection through GitHub's merge-commit association lag ([30b2887](https://github.com/equationalapplications/expo-llm-wiki/commit/30b28877e989d4dcd22213543aa831eb02c38b3f)), closes [#140](https://github.com/equationalapplications/expo-llm-wiki/issues/140) [#140](https://github.com/equationalapplications/expo-llm-wiki/issues/140)

# [6.5.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.4.0...v6.5.0) (2026-09-05)


### Bug Fixes

* **ci:** merge release PRs with merge commits, not squashes ([4a1576d](https://github.com/equationalapplications/expo-llm-wiki/commit/4a1576d9101708e5365a6fbed0d3dd34c9d4fc56)), closes [#136](https://github.com/equationalapplications/expo-llm-wiki/issues/136) [pre-#137](https://github.com/pre-/issues/137) [0563fb3/#133](https://github.com/equationalapplications/expo-llm-wiki/issues/133) [#137](https://github.com/equationalapplications/expo-llm-wiki/issues/137)
* **ci:** name the specific corrupt tag in the stale-baseline error ([45094dc](https://github.com/equationalapplications/expo-llm-wiki/commit/45094dca4b8377b77062e28f2ca772a533c8b63b))
* **ci:** scope tag guard to release tags, fix missing-tag diagnosis ([1643d32](https://github.com/equationalapplications/expo-llm-wiki/commit/1643d3242233753e6266121d0a590841f3811036))
* **ci:** stop the orphan-tag guard from deleting real release tags ([f8020f6](https://github.com/equationalapplications/expo-llm-wiki/commit/f8020f6523b314cae2a332ff51a91428c0473bd2)), closes [#131](https://github.com/equationalapplications/expo-llm-wiki/issues/131) [#132](https://github.com/equationalapplications/expo-llm-wiki/issues/132) [#133](https://github.com/equationalapplications/expo-llm-wiki/issues/133) [#112](https://github.com/equationalapplications/expo-llm-wiki/issues/112)
* **core-llm-tools:** freeze AUTHORIZED_SCOPES so it cannot be widened at runtime ([ae08012](https://github.com/equationalapplications/expo-llm-wiki/commit/ae08012f9425c3ca15bdaae613fadf0820801815))
* **core:** clear stale embedding markers when an upsert brings a valid blob ([020cdaf](https://github.com/equationalapplications/expo-llm-wiki/commit/020cdafbe43d1ee83926268f34d470f6019f0cbf))
* **core:** commit the dimension promotion in one transaction ([8d86af9](https://github.com/equationalapplications/expo-llm-wiki/commit/8d86af9c8f44e87c8f7f07cc4de5072887fd3b0b))
* **core:** treat a non-callable embed as no_provider, not provider_error ([12b5de8](https://github.com/equationalapplications/expo-llm-wiki/commit/12b5de8f5c35554ed21797e1c6a5bc3abe31cbfa))
* **core:** type-narrow markEmbeddingFailure to marker-eligible kinds ([d12cf89](https://github.com/equationalapplications/expo-llm-wiki/commit/d12cf897721aae73ea7732c51d95a2f35f75922c))
* **scopelab:** resolve workspace deps to source in tests ([1cd088f](https://github.com/equationalapplications/expo-llm-wiki/commit/1cd088fe354fe2c61e6f52156344fd1f3eaf6c6b))
* **wiki-demo:** purge legacy plaintext keys once per page load ([ceb033e](https://github.com/equationalapplications/expo-llm-wiki/commit/ceb033ecb715fea0bc7e8ae01c249b566df63a05))


### Features

* **core-llm-tools:** export AUTHORIZED_SCOPES as single source of truth ([4d85359](https://github.com/equationalapplications/expo-llm-wiki/commit/4d8535963fa3ddc85ab0c733217031ad4adb6fc3))
* **core:** add clearEmbeddingFailureMarkers DAO method ([e689359](https://github.com/equationalapplications/expo-llm-wiki/commit/e689359c2677669c4f96b636e8fd65d8ac25935e))
* **core:** add embedding retry backoff policy ([5f621c6](https://github.com/equationalapplications/expo-llm-wiki/commit/5f621c610ef99dc5e0aed7af3654ab821d15f6c0))
* **core:** clear embedding failure markers on dimension promotion ([b3babae](https://github.com/equationalapplications/expo-llm-wiki/commit/b3babaef4c0c3ca318d4b8884354bf899391e12c))
* **core:** EntryRepository marks and clears embedding failure state ([4d944b6](https://github.com/equationalapplications/expo-llm-wiki/commit/4d944b628113ee7da79f3e59300b01d6e4319d21))
* **core:** migration v11 adds embedding failure marker columns ([4184b51](https://github.com/equationalapplications/expo-llm-wiki/commit/4184b51dcabb71843194c26d5f440deb12daa1c7))
* **core:** runReembed retries failures with backoff ([c530572](https://github.com/equationalapplications/expo-llm-wiki/commit/c53057225e8322335f911d2c56a10f7f0c7f53ec))
* **core:** tryEmbedFact classifies and persists embedding failures ([9c9ef58](https://github.com/equationalapplications/expo-llm-wiki/commit/9c9ef58624c96098b1d9bb52804181ada3789fa6))

# [6.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.3.0...v6.4.0) (2026-09-03)


### Bug Fixes

* **core:** address tierFloors review findings ([7c14bc6](https://github.com/equationalapplications/expo-llm-wiki/commit/7c14bc6836cc554f9607464f95a6c7f99d2485e0))
* **core:** clamp embedFact input to configurable maxEmbedChars (closes [#104](https://github.com/equationalapplications/expo-llm-wiki/issues/104)) ([ef740fc](https://github.com/equationalapplications/expo-llm-wiki/commit/ef740fc45ab8b742b3b573e6832eaa9f1610bdf2))
* **core:** close vectorRanker tierFloors gap (closes [#117](https://github.com/equationalapplications/expo-llm-wiki/issues/117)) ([c844176](https://github.com/equationalapplications/expo-llm-wiki/commit/c8441763e6545f991710cf9fdfb0c720ba39e058))
* **core:** make hybrid floor-reservation test actually reproduce the gap ([86fa686](https://github.com/equationalapplications/expo-llm-wiki/commit/86fa68673fb5aac2b6fde2eac0230f0ca928a442))


### Features

* **core:** add selectWithFloors reservation selection ([eb8207d](https://github.com/equationalapplications/expo-llm-wiki/commit/eb8207dda2b2c5ac6e0898c6dcfee13644e53ad4))
* **core:** add tierFloors, maxEmbedChars, and WikiInvalidReadOptions types ([5e2b7bb](https://github.com/equationalapplications/expo-llm-wiki/commit/5e2b7bb758b0791822678922f7efdd29cfea5b9f))
* **core:** add validateTierFloors option validation ([c614a0c](https://github.com/equationalapplications/expo-llm-wiki/commit/c614a0c2155c32a5a49c7f00adea42900dc63f11))
* **core:** honor tierFloors on both scored retrieval paths (closes [#109](https://github.com/equationalapplications/expo-llm-wiki/issues/109)) ([c83eeda](https://github.com/equationalapplications/expo-llm-wiki/commit/c83eeda66cfcda4867753c96b34743b5f502e88c))

# [6.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.2.0...v6.3.0) (2026-09-02)


### Bug Fixes

* **deps:** bump fast-uri override to 3.1.6 to clear high advisories ([bec2843](https://github.com/equationalapplications/expo-llm-wiki/commit/bec28439b4ebd7e77dd3487defe64d99cc606e59)), closes [hi#severity](https://github.com/hi/issues/severity)


### Features

* **core:** add setOntologyManifests, atomic across entities ([ca87dfa](https://github.com/equationalapplications/expo-llm-wiki/commit/ca87dfa022c15c48ecdefdba59b9f8a8fc6c6303))
* **core:** setManifest gains ifAbsent option and reports whether it wrote ([6ba333c](https://github.com/equationalapplications/expo-llm-wiki/commit/6ba333c1f1a0011ccf72adeb3e23338d0aa241d6))
* **core:** thread ifAbsent through setOntologyManifests for conflict-safe seeding ([c6be7bd](https://github.com/equationalapplications/expo-llm-wiki/commit/c6be7bd41bc5c6c02750d570772847e788e5a8ca))
* **core:** validate setOntologyManifests input before opening a transaction ([0e9cb69](https://github.com/equationalapplications/expo-llm-wiki/commit/0e9cb693dbf40578f71072007620c4dfe6eba0c3))

# [6.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.1.0...v6.2.0) (2026-08-30)


### Bug Fixes

* **ci:** skip publish_if_needed when package.json is missing on older tag checkouts ([dce4458](https://github.com/equationalapplications/expo-llm-wiki/commit/dce4458e2ec57d8f958b97fa48d30be672350bb6))
* **schema-software-org:** hoist descriptionOf helper + README trailing newline ([1c3cfc7](https://github.com/equationalapplications/expo-llm-wiki/commit/1c3cfc764ed8c7641b93b01f83f3cd5de8279eb1))
* **schema-software-org:** tighten 6.0.1 claim + add reverse parity length assertion ([64a4c1a](https://github.com/equationalapplications/expo-llm-wiki/commit/64a4c1ad6499d264d51952a10e12e2f650988029)), closes [#111](https://github.com/equationalapplications/expo-llm-wiki/issues/111)


### Features

* **schema-software-org:** add software-org types, edges, and drift guards ([4e74c24](https://github.com/equationalapplications/expo-llm-wiki/commit/4e74c24dbda6aa17ef55a2e0245d374ffe4e212a))
* **schema-software-org:** scaffold package with warm-agent rows and parity guard ([d988406](https://github.com/equationalapplications/expo-llm-wiki/commit/d9884060a85ab733ade087b82e95d2d0e1f58f0b))

# [6.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.0.1...v6.1.0) (2026-08-30)


### Bug Fixes

* **ontology:** preserve valid parent_type on merge, drop untrusted ones ([8e296b8](https://github.com/equationalapplications/expo-llm-wiki/commit/8e296b841e844b0dc4756ac4af9a087183434841))


### Features

* **ontology:** advertise optional parent_type in emergent prompt schema ([4ee03d3](https://github.com/equationalapplications/expo-llm-wiki/commit/4ee03d37a3fac4ca014ef3e44c5a0b82546583c4))
* **ontology:** optional parent_type with one-level manifest validation ([cd8e03a](https://github.com/equationalapplications/expo-llm-wiki/commit/cd8e03a45f0b578c5ee51c9a9a670fe340f34a3d))
* **ontology:** parent-aware source matching when persisting edges ([f4f4390](https://github.com/equationalapplications/expo-llm-wiki/commit/f4f4390d99ffd02b463d65980a69c579fa1223ba))

## [6.0.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v6.0.0...v6.0.1) (2026-08-25)


### Bug Fixes

* **scopelab,wiki-demo:** address CodeRabbit review findings ([d8b8874](https://github.com/equationalapplications/expo-llm-wiki/commit/d8b88740c8724b09a716b4cd6410f2c87e6a2fb3))
* **scopelab:** escape retrieved-memory delimiters to prevent prompt injection ([35532be](https://github.com/equationalapplications/expo-llm-wiki/commit/35532be1b2ea8e0149557067e5409e4c593e02a1))
* **scopelab:** send gemini key via x-goog-api-key header ([56755ea](https://github.com/equationalapplications/expo-llm-wiki/commit/56755eae19db91d32b551241e6db80fb270a139e))
* **wiki-demo:** session-only api key storage with opt-in persistence ([2e470c1](https://github.com/equationalapplications/expo-llm-wiki/commit/2e470c13dc330f5f3e2026b033a15ecb5dfdd275)), closes [#2](https://github.com/equationalapplications/expo-llm-wiki/issues/2)

# [6.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.5.1...v6.0.0) (2026-08-18)


### Bug Fixes

* **core:** heal bounded convergence ladder (closes [#101](https://github.com/equationalapplications/expo-llm-wiki/issues/101)) ([#102](https://github.com/equationalapplications/expo-llm-wiki/issues/102)) ([c7a4b2a](https://github.com/equationalapplications/expo-llm-wiki/commit/c7a4b2aaafad2345833107ca9a65f8a94566dfe8)), closes [#96](https://github.com/equationalapplications/expo-llm-wiki/issues/96)


### BREAKING CHANGES

* **core:** HealResult.skipped changes from number to
Array<{id: string, reason: 'non_convergent'}>. A new
HealResult.degraded field is added:
Array<{id: string, originalBodyChars: number, truncatedBodyChars: number}>.

## [5.5.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.5.0...v5.5.1) (2026-08-17)


### Bug Fixes

* **core:** harden eight Tier-A instanceof Error checks against hostile Proxy getPrototypeOf traps (closes [#96](https://github.com/equationalapplications/expo-llm-wiki/issues/96)) ([#97](https://github.com/equationalapplications/expo-llm-wiki/issues/97)) ([213d56e](https://github.com/equationalapplications/expo-llm-wiki/commit/213d56e1eeb3bf170a0d5b71da275ff22a9bed2d)), closes [hi#effort](https://github.com/hi/issues/effort)

# [5.5.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.4.0...v5.5.0) (2026-08-16)


### Features

* **core:** ingest parse resilience (closes [#92](https://github.com/equationalapplications/expo-llm-wiki/issues/92)) ([#93](https://github.com/equationalapplications/expo-llm-wiki/issues/93)) ([7f735c1](https://github.com/equationalapplications/expo-llm-wiki/commit/7f735c18660e652c278ba17731ac7365c81eba9d))

# [5.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.3.1...v5.4.0) (2026-08-15)


### Features

* OKF v0.1 → v0.2 upgrade (llm-wiki/2 conformance) ([#90](https://github.com/equationalapplications/expo-llm-wiki/issues/90)) ([b0fe903](https://github.com/equationalapplications/expo-llm-wiki/commit/b0fe90372ee8ac1793f343ce8dd6a085550821b1)), closes [hi#effort](https://github.com/hi/issues/effort) [body-#-Citations](https://github.com/body-/issues/-Citations)

## [5.3.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.3.0...v5.3.1) (2026-08-14)


### Bug Fixes

* **ci:** detect and recover from orphan tag pointing at HEAD ([#88](https://github.com/equationalapplications/expo-llm-wiki/issues/88)) ([4d39bd7](https://github.com/equationalapplications/expo-llm-wiki/commit/4d39bd7711b584d5dfcc52a403b3bbfb832c908d)), closes [#84](https://github.com/equationalapplications/expo-llm-wiki/issues/84)

# [5.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.2.1...v5.3.0) (2026-08-14)


### Bug Fixes

* **ci,core:** address /fix-pr review on PR [#84](https://github.com/equationalapplications/expo-llm-wiki/issues/84) ([7e8fce9](https://github.com/equationalapplications/expo-llm-wiki/commit/7e8fce9896b2b6076dadfbaf79ca7e557b706424))
* **ci:** address CodeRabbit review on release PR workflow ([38394a2](https://github.com/equationalapplications/expo-llm-wiki/commit/38394a2105cc8d11eb2a279bcc07b440f116ee9e))
* **ci:** use RELEASE_BOT_PAT for release PR creation to trigger Test workflow ([fe42ef0](https://github.com/equationalapplications/expo-llm-wiki/commit/fe42ef0e21f932cb044ff8e5ba5f6174f5967e71)), closes [#81](https://github.com/equationalapplications/expo-llm-wiki/issues/81)
* **core,ci:** address /fix-pr review on PR [#84](https://github.com/equationalapplications/expo-llm-wiki/issues/84) ([104ffad](https://github.com/equationalapplications/expo-llm-wiki/commit/104ffad79e87f768f082cb9405ea28aa5b4603a9))
* **core:** address CodeRabbit review on WikiMemory public-API extensions ([265a10f](https://github.com/equationalapplications/expo-llm-wiki/commit/265a10f66432067b88df4a7c22990298441cfc52))
* **core:** keep NULL source_ref rows in cross-sourceRef title index ([144cf97](https://github.com/equationalapplications/expo-llm-wiki/commit/144cf9781d100d2b5aa8e513be776f378e304ccf))
* **core:** preserve tags/confidence + cross-sourceRef edges + honest edgesWritten ([df8c236](https://github.com/equationalapplications/expo-llm-wiki/commit/df8c2364f46c0e0681c85268ff801b4a6df5bc35))


### Features

* **core:** add EdgeRepository.softDeleteBySourceFactIds for stale-edge cleanup ([6692d85](https://github.com/equationalapplications/expo-llm-wiki/commit/6692d85b01c904a89eefe550c32da6833992ffcc))
* **core:** add strict opt-in to validateAndNormalizeFact and validateInlineEdges ([dc02e81](https://github.com/equationalapplications/expo-llm-wiki/commit/dc02e8196f5ec3b479d1f5e7a42683831f1d12fc))
* **core:** add WikiMemory.listEntityIds public method ([fa7e608](https://github.com/equationalapplications/expo-llm-wiki/commit/fa7e6087f79a6a16c03b3aa2ac70b9ea40ec71e5))
* **core:** add WikiMemory.upsertGraph public method ([7041bdd](https://github.com/equationalapplications/expo-llm-wiki/commit/7041bdd48ff300fd3095ab8d53c89d50102163f5))
* **core:** add WikiStrictOntologyViolation and WikiSourceRefHashCollision error classes ([68d22e3](https://github.com/equationalapplications/expo-llm-wiki/commit/68d22e3db6010684932025220e42d22050953e04))
* **core:** widen MetadataRepository.getDistinctEntityIds to include orphaned entities ([a6f616c](https://github.com/equationalapplications/expo-llm-wiki/commit/a6f616ca04f2ecf0a49ef697a51c26fd4f42ee83))

## [5.2.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.2.0...v5.2.1) (2026-08-08)


### Bug Fixes

* **ci:** address CodeRabbit review feedback on PR [#80](https://github.com/equationalapplications/expo-llm-wiki/issues/80) ([587e58b](https://github.com/equationalapplications/expo-llm-wiki/commit/587e58b89f72629e4ec7a25a5e69aef95919df1e))
* **ci:** escape awk regex and rewrite audit step to avoid command substitution ([e55be5a](https://github.com/equationalapplications/expo-llm-wiki/commit/e55be5a521e014fb4b6ed348a5e983277978e959))
* **ci:** pin js-yaml 3.x to 3.15.1 and gate audit on fixable advisories only ([57846f4](https://github.com/equationalapplications/expo-llm-wiki/commit/57846f47bbe4fe819bc7cd97233bcad5fc5bebf0))
* **ci:** pipe gh pr list output to jq instead of gh --jq --arg ([37b29d1](https://github.com/equationalapplications/expo-llm-wiki/commit/37b29d118801b2d88a74504b3607fb055e84702a))
* **core:** disambiguate hash-lock key with NUL separator ([#80](https://github.com/equationalapplications/expo-llm-wiki/issues/80) review) ([f8dc235](https://github.com/equationalapplications/expo-llm-wiki/commit/f8dc235ce47e8c6b4ffd0938c6191adc8ac7d8c0))
* **core:** enforce unique live source hashes ([e303bdd](https://github.com/equationalapplications/expo-llm-wiki/commit/e303bdd223c0dba8050c4c6f54e693fe3b19e511)), closes [#79](https://github.com/equationalapplications/expo-llm-wiki/issues/79)
* **core:** move TOCTOU safety net to source_ref_index table ([4e9aa8d](https://github.com/equationalapplications/expo-llm-wiki/commit/4e9aa8d1c9c51136ec94771d9e8e4c08e8c0760b)), closes [#1](https://github.com/equationalapplications/expo-llm-wiki/issues/1)
* **core:** preserve sqlite unique constraint codes ([d30ac0c](https://github.com/equationalapplications/expo-llm-wiki/commit/d30ac0c77a5271f1199c47ec921077304f835fbe))
* **core:** serialize ingest locks by source hash ([b585328](https://github.com/equationalapplications/expo-llm-wiki/commit/b585328caca079ecf3898260b09e1d2324ea8c5f))
* **core:** translate racing duplicate hash writes ([3df4824](https://github.com/equationalapplications/expo-llm-wiki/commit/3df482433601c2a40811021db4f8fc0aaf2f372d))

# [5.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.1.1...v5.2.0) (2026-08-07)


### Bug Fixes

* **core:** address source-ref-lifecycle CodeRabbit review ([e4c40b2](https://github.com/equationalapplications/expo-llm-wiki/commit/e4c40b2a305ebc9bf081558427589fc9afe7fb3a))
* **core:** address source-ref-lifecycle Copilot review ([0bdb0e2](https://github.com/equationalapplications/expo-llm-wiki/commit/0bdb0e25463e0721cc0b29a5224e606b642afc8a))
* **core:** make isBlocked cover forget/import/ingest so lock-test assertions are meaningful ([5af5e3f](https://github.com/equationalapplications/expo-llm-wiki/commit/5af5e3fa65406d827c796d5203bc1a8617273405))
* **core:** tighten onDuplicateHash skip regression guards (Promise.race + outbox check) ([574d348](https://github.com/equationalapplications/expo-llm-wiki/commit/574d3486accd382963441e6ee02a83dc2c4bbeb2))
* **core:** tighten source-ref-lifecycle surface per review ([41a8f34](https://github.com/equationalapplications/expo-llm-wiki/commit/41a8f347c2050cd6bd32985b2cd53c45f1cdc57b))
* listSourceRefs SQL — hash from MAX(updated_at) row, not MAX(hash) ([d6bc3c9](https://github.com/equationalapplications/expo-llm-wiki/commit/d6bc3c9f6c7a3814535ab2b76a62da08c941a7b9))


### Features

* **core:** add batched hasChanged overload ([e324a1b](https://github.com/equationalapplications/expo-llm-wiki/commit/e324a1baf206c7a4211725c7532796c64e73aea6))
* **core:** add EntryRepository.findLatestSourceHashes (ROW_NUMBER() shape) ([a5b0de4](https://github.com/equationalapplications/expo-llm-wiki/commit/a5b0de407f6a6de12745f220f28bb23552847665))
* **core:** add EntryRepository.listSourceRefs with ROW_NUMBER() shape ([e949937](https://github.com/equationalapplications/expo-llm-wiki/commit/e949937bd93bb1c58adc706c033219d5e41eab6c))
* **core:** add forget({ dryRun: true }) read-only preview path ([cd8b20f](https://github.com/equationalapplications/expo-llm-wiki/commit/cd8b20f63259b9de87dced20af9a3bf187f649ab))
* **core:** add onDuplicateHash guard to ingestDocument ([50b72a1](https://github.com/equationalapplications/expo-llm-wiki/commit/50b72a104fc32b63a0d157567a59932ee69ebd50))
* **core:** expose WikiMemory.findSourceRefsByHash facade ([f745021](https://github.com/equationalapplications/expo-llm-wiki/commit/f74502161f040329c1a4a94f9a1418720b885bd0))
* **core:** expose WikiMemory.listSourceRefs facade ([e649cd2](https://github.com/equationalapplications/expo-llm-wiki/commit/e649cd228b285ded638c85ec408ea3a9888804da))
* **core:** widen forget opts bag and return metadataReset on clearAll ([9723ad2](https://github.com/equationalapplications/expo-llm-wiki/commit/9723ad2dc0b4d75fd8afc9833b41f90af7922e57))

## [5.1.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.1.0...v5.1.1) (2026-08-07)


### Bug Fixes

* move heal dedupe read inside transaction to close race with librarian ([#69](https://github.com/equationalapplications/expo-llm-wiki/issues/69)) ([7b278b5](https://github.com/equationalapplications/expo-llm-wiki/commit/7b278b593c6d3f01791f9aeb0f71763215658abf))

# [5.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v5.0.0...v5.1.0) (2026-08-06)


### Bug Fixes

* **core:** address CodeRabbit/Copilot review on chunkText public API ([edce8db](https://github.com/equationalapplications/expo-llm-wiki/commit/edce8db8f9a45eba229856fecd14b7139ca55685))


### Features

* **core:** export chunkText, safeSlice, and default chunking constants ([1182128](https://github.com/equationalapplications/expo-llm-wiki/commit/11821287f44054d461f12c9f0bd2d99de7a1816d))

# [5.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.23.1...v5.0.0) (2026-08-04)


### Bug Fixes

* **core:** address CodeRabbit review on heal bounding ([00a56fc](https://github.com/equationalapplications/expo-llm-wiki/commit/00a56fcc84d70198692269b130983cd077765509)), closes [#67](https://github.com/equationalapplications/expo-llm-wiki/issues/67)
* **core:** advance auto-heal checkpoint only on a converged pass ([e356f2a](https://github.com/equationalapplications/expo-llm-wiki/commit/e356f2ab52a720d097da3df059ca5ab72a9b220a))
* **core:** exclude same-pass deletions from heal dedupe; count skipped as scanned ([a2ba9ca](https://github.com/equationalapplications/expo-llm-wiki/commit/a2ba9ca6074208c38364ba76c4386f0cae7ee761))
* **core:** resolve verification failures from heal bounding ([cf06192](https://github.com/equationalapplications/expo-llm-wiki/commit/cf061927e524f6f6a3b3aefb13904e0c9980244c))
* **deps:** bump undici override to 7.29.0 for five advisories ([aa7bf8d](https://github.com/equationalapplications/expo-llm-wiki/commit/aa7bf8d40e9a0446aeb6efa8f3aa972549a3aec3))


### Features

* **api:** surface HealResult through WikiMemory, hook, and demo ([18012ff](https://github.com/equationalapplications/expo-llm-wiki/commit/18012fff051ffb187cfd1d74de1b18e58224cfaf))
* **core:** bound heal to HEAL_BATCH_SIZE candidates per pass ([040eee1](https://github.com/equationalapplications/expo-llm-wiki/commit/040eee1cee75b91abcced02d3cce5ab487287199))
* **core:** bounded heal candidate queries and cooldown constants ([30e300e](https://github.com/equationalapplications/expo-llm-wiki/commit/30e300e1cbdbdf8ddaba34eb0305d8862bdc9269))
* **db:** add heal_checked_at column and migration v8 ([8ebee30](https://github.com/equationalapplications/expo-llm-wiki/commit/8ebee3016b30827de27498300ff4fab78d73b4d9))


### BREAKING CHANGES

* **core:** MaintenanceService.doRunHeal now returns HealResult instead of
void, and takes (entityId, options?: { promptOverride?, batchSize? }) instead of
(entityId, promptOverride?). A single heal pass now covers at most
HEAL_BATCH_SIZE candidates rather than the whole entity; callers that relied on
one call sweeping the corpus must loop while result.remaining > 0.

## [4.23.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.23.0...v4.23.1) (2026-08-04)


### Bug Fixes

* **ci:** remove hardcoded pnpm versions from action-setup steps ([965fa36](https://github.com/equationalapplications/expo-llm-wiki/commit/965fa367f97f046a4ac47e014ef2a7d4a1e3b5ac))

# [4.23.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.22.0...v4.23.0) (2026-08-04)


### Bug Fixes

* bound split sub-batch prompts, chunk anchor reads, restore React version ([6f11846](https://github.com/equationalapplications/expo-llm-wiki/commit/6f11846ae7b3a65a6f81a9846e5601d2dcda47a6))
* **core:** bound heal output with relevance-scoped anchors and batching ([e67e6b8](https://github.com/equationalapplications/expo-llm-wiki/commit/e67e6b81c5c93f3e90609e5435256f14050ee7af)), closes [#63](https://github.com/equationalapplications/expo-llm-wiki/issues/63)
* **core:** bound ontology backfill output with batched LLM calls ([7e3d6db](https://github.com/equationalapplications/expo-llm-wiki/commit/7e3d6dbcfa96536103fdd36b5cc8c04124dd2b97)), closes [#65](https://github.com/equationalapplications/expo-llm-wiki/issues/65)
* **core:** exclude max-tokens config errors from truncation detection ([2a9177b](https://github.com/equationalapplications/expo-llm-wiki/commit/2a9177b41fd81a6f20146112c20d9ec0d266372a))
* **core:** report committed work on abort, cheapen prompt trimming, harden sync chain ([17c2213](https://github.com/equationalapplications/expo-llm-wiki/commit/17c2213e05e0eb819a3eb16df30ab1f5dde6b3c3)), closes [#63](https://github.com/equationalapplications/expo-llm-wiki/issues/63) [#64](https://github.com/equationalapplications/expo-llm-wiki/issues/64) [#65](https://github.com/equationalapplications/expo-llm-wiki/issues/65)
* **core:** serialize search index rebuilds and vacuum explicitly ([f94bf5d](https://github.com/equationalapplications/expo-llm-wiki/commit/f94bf5da88e25580a39de95884e3db75ff09c18d)), closes [#64](https://github.com/equationalapplications/expo-llm-wiki/issues/64)
* **deps:** consolidate pnpm overrides into pnpm-workspace.yaml ([acef3f2](https://github.com/equationalapplications/expo-llm-wiki/commit/acef3f2d646d4727607fdf4b5147816f64ddf04a))


### Features

* **core:** add heal candidate and anchor repository queries ([d43c5f4](https://github.com/equationalapplications/expo-llm-wiki/commit/d43c5f438c7f411fff8a06f517d915922dac132f)), closes [#63](https://github.com/equationalapplications/expo-llm-wiki/issues/63)
* **core:** add LLMProvider.maxOutputTokens and OntologyBackfillResult.skipped ([199df2e](https://github.com/equationalapplications/expo-llm-wiki/commit/199df2e2938bc5f1d8a19057d2dad7d068dca39f)), closes [#63](https://github.com/equationalapplications/expo-llm-wiki/issues/63) [#65](https://github.com/equationalapplications/expo-llm-wiki/issues/65)
* **core:** add runBatched for bounded LLM calls ([573ac84](https://github.com/equationalapplications/expo-llm-wiki/commit/573ac84a0c850b36726d6b4ed782bd48edf64867)), closes [#63](https://github.com/equationalapplications/expo-llm-wiki/issues/63) [#65](https://github.com/equationalapplications/expo-llm-wiki/issues/65)

# [4.22.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.21.0...v4.22.0) (2026-07-14)


### Bug Fixes

* **ontology:** enforce canonical casing per edge type name ([5cfb8fb](https://github.com/equationalapplications/expo-llm-wiki/commit/5cfb8fb77bbfe00a611c3a174744cba20d3bbc64))


### Features

* add curated schema.org warm-agent ontology manifest ([fb6f3e1](https://github.com/equationalapplications/expo-llm-wiki/commit/fb6f3e194bc38ee807ff61319f7120e6f9fce4ec))
* document polymorphic edge rows in ontology prompt appendix ([fb04603](https://github.com/equationalapplications/expo-llm-wiki/commit/fb046033c2dbeb316af442be2fea2c205b744a55))
* export validateManifest for consumer manifest validation ([459d0e6](https://github.com/equationalapplications/expo-llm-wiki/commit/459d0e6ba42605706bb972b7dc85c39de53f4a72))
* key ontology edge validation by (type, source, target) triple ([803208c](https://github.com/equationalapplications/expo-llm-wiki/commit/803208c80676b8aa9617f3ab35728e59d0392e3f))
* merge emergent ontology edge updates by triple key ([b88d51b](https://github.com/equationalapplications/expo-llm-wiki/commit/b88d51b17ec9df1f3efae06d34af5ea24215d5d9))
* resolve all ontology edge definitions matching a property name ([8b87667](https://github.com/equationalapplications/expo-llm-wiki/commit/8b8766773c94ec1f61687bb4422a5d5816939b4d))
* select ontology edge definition by target type among polymorphic rows ([adaf016](https://github.com/equationalapplications/expo-llm-wiki/commit/adaf01690ff4d5cfbd4f183f7c6478461cf9cb5b))

# [4.21.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.20.0...v4.21.0) (2026-07-14)


### Bug Fixes

* address CodeRabbit review on ontology backfill ([d667838](https://github.com/equationalapplications/expo-llm-wiki/commit/d6678387c104c0de9f1dad6fb0dd22956a1c3a73))
* address Copilot review on ontology backfill ([8b2cefb](https://github.com/equationalapplications/expo-llm-wiki/commit/8b2cefb7c3c0d734c7a31d120c8e4c30f5d60980))


### Features

* **core:** add ontology_checked_at column (migration v7) ([701b913](https://github.com/equationalapplications/expo-llm-wiki/commit/701b91368b5abc8f69d8a3cd3eb1f72acb1b3edc))
* **core:** edge persistence reports inserted counts ([58260f6](https://github.com/equationalapplications/expo-llm-wiki/commit/58260f6fdd99a40de93bb262626b661896b26d30))
* **core:** EntryRepository ontology backfill queries ([70034b4](https://github.com/equationalapplications/expo-llm-wiki/commit/70034b409516cb64241f7f3f8e6b7db89e7001ca))
* **core:** expose runOntologyBackfill on WikiMemory ([807220b](https://github.com/equationalapplications/expo-llm-wiki/commit/807220beb3eb97cf4dc065ec47c8562756e507a9))
* **core:** ontology backfill maintenance pass ([24fdb02](https://github.com/equationalapplications/expo-llm-wiki/commit/24fdb02b5e9032c651c3fdfb706274912e9bd62a))
* **core:** ontology backfill pass for untyped facts ([ed8520d](https://github.com/equationalapplications/expo-llm-wiki/commit/ed8520d0b03724444b12f7e758ed394d2380dd43))
* **core:** ontology backfill prompt and PromptService builder ([4de6fce](https://github.com/equationalapplications/expo-llm-wiki/commit/4de6fcec394cbc0ddc0656265a7fc248a1b51206))
* **core:** ontologyBackfill JobManager lock ([19d0255](https://github.com/equationalapplications/expo-llm-wiki/commit/19d0255c2bcfd92d75ef8423e9e6783b07ac0875))

# [4.20.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.19.0...v4.20.0) (2026-07-09)


### Bug Fixes

* **core:** address CodeRabbit review on PR [#60](https://github.com/equationalapplications/expo-llm-wiki/issues/60) ([fc8dddb](https://github.com/equationalapplications/expo-llm-wiki/commit/fc8dddb677c430f56e61d10fc637ff7a106d5a81))
* **core:** address Copilot review on PR [#60](https://github.com/equationalapplications/expo-llm-wiki/issues/60) ([0a02f9a](https://github.com/equationalapplications/expo-llm-wiki/commit/0a02f9ac3a5e382e67fe6cffe0ac2415782160c7)), closes [#private](https://github.com/equationalapplications/expo-llm-wiki/issues/private)
* **core:** guard rollback so a failed BEGIN never masks the original error ([2cd7fe1](https://github.com/equationalapplications/expo-llm-wiki/commit/2cd7fe1b36e5654efb0fd906d87adf9db5094714))
* **core:** serialize transactions on the shared connection ([aa14bfe](https://github.com/equationalapplications/expo-llm-wiki/commit/aa14bfe6e51210aed86d2d239d293139fd07ad79))


### Features

* **core:** add reentrancy guard for nested transactions ([3df1fce](https://github.com/equationalapplications/expo-llm-wiki/commit/3df1fcedc1f0343618b782988d35997c782b796f))
* **core:** add SQLite driver-error classification helpers ([572c1a9](https://github.com/equationalapplications/expo-llm-wiki/commit/572c1a9bca08172239bda3019248ad88343832d7))
* **core:** add WikiTransactionError with lifted sqliteErrorCode ([dbe9042](https://github.com/equationalapplications/expo-llm-wiki/commit/dbe9042b0dd423662d4d664dab8f03401bcbf809))
* **core:** serialize transactions with a promise-chain mutex ([ca86ef6](https://github.com/equationalapplications/expo-llm-wiki/commit/ca86ef69f98d7f87bd28b99b147dc8df8212a8b6))

# [4.19.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.18.1...v4.19.0) (2026-07-06)


### Features

* **core:** persist OKF entity summary through import/export ([4278043](https://github.com/equationalapplications/expo-llm-wiki/commit/427804369c3d74f5b321e8ca7706886ced9e8f7c))

## [4.18.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.18.0...v4.18.1) (2026-07-06)


### Bug Fixes

* **core:** preserve OKF edge order and align summary test with profile 1 ([8da82b9](https://github.com/equationalapplications/expo-llm-wiki/commit/8da82b978933bc28856f89bfa08f5172803db455))

# [4.18.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.17.3...v4.18.0) (2026-07-06)


### Bug Fixes

* **okf:** address PR review for profile-1 conformance ([33e30c5](https://github.com/equationalapplications/expo-llm-wiki/commit/33e30c58c46000348ec80cbfb3b9f49513d06105))


### Features

* **core:** add optional entity summary to MemoryBundle for OKF profile ([919430e](https://github.com/equationalapplications/expo-llm-wiki/commit/919430eea5f968aae688873ef9623fece1a236ca))
* **core:** emit and parse profile-1 OKF bundle features ([6630675](https://github.com/equationalapplications/expo-llm-wiki/commit/6630675c3758112bf4f076063379e1979be26368))
* **okf:** add ## Related section append and split helpers ([c748087](https://github.com/equationalapplications/expo-llm-wiki/commit/c748087820d78ade1c6070c544c55aaecb1c877a))
* **okf:** add entity index summary block builder and parser ([147303d](https://github.com/equationalapplications/expo-llm-wiki/commit/147303d3413743023fa61f2e7527bb894b64dd0f))
* **okf:** add event id comment helpers for log.md lines ([e524423](https://github.com/equationalapplications/expo-llm-wiki/commit/e524423b6f760c1ccffc7a20e1aeb664f287c45d))
* **okf:** add profile §1 path allow-list helper ([ba11edc](https://github.com/equationalapplications/expo-llm-wiki/commit/ba11edcb70d9c43e1d371627bcb547da6721bcbe))
* **okf:** add profile key to root index builder and parser ([43bd5c5](https://github.com/equationalapplications/expo-llm-wiki/commit/43bd5c5a3679e5ee0bbe99e905338e3f0672416e))

## [4.17.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.17.2...v4.17.3) (2026-07-04)


### Bug Fixes

* **deps:** update esbuild lockfiles ([d60f9b7](https://github.com/equationalapplications/expo-llm-wiki/commit/d60f9b79a7b1905d25da885472683dd7d21f1bda))

## [4.17.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.17.1...v4.17.2) (2026-07-04)


### Bug Fixes

* remediate dependency advisories ([3cf6b59](https://github.com/equationalapplications/expo-llm-wiki/commit/3cf6b5918dccae822e4fa41b6eca8a8de46ffc2c))

## [4.17.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.17.0...v4.17.1) (2026-06-25)


### Bug Fixes

* **core:** widen configureRandomSource return type to void ([3b93574](https://github.com/equationalapplications/expo-llm-wiki/commit/3b93574bab70a8880520603ba9061f203d69e1aa))
* **expo:** inject expo-crypto random source for Hermes/RN ([a2431a5](https://github.com/equationalapplications/expo-llm-wiki/commit/a2431a5e2cd84ced3e22766ddf330ddc72ea1e0f))

# [4.17.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.16.0...v4.17.0) (2026-06-23)


### Bug Fixes

* address Copilot review on graph traversal PR [#52](https://github.com/equationalapplications/expo-llm-wiki/issues/52) ([0876529](https://github.com/equationalapplications/expo-llm-wiki/commit/0876529de7b77098c8bc4cff6951cbd7f7dc0a41))
* harden graph traversal review feedback for PR [#52](https://github.com/equationalapplications/expo-llm-wiki/issues/52) ([fc2a86e](https://github.com/equationalapplications/expo-llm-wiki/commit/fc2a86e6654cc0d447b1a052611594e79c16a1f6))


### Features

* add knowledge graph traversal API ([bd5f2ee](https://github.com/equationalapplications/expo-llm-wiki/commit/bd5f2ee642d8f7b52cd6969dd4d8450303ea05be))

# [4.16.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.15.3...v4.16.0) (2026-06-23)


### Bug Fixes

* address CodeRabbit review on ontology hooks and prompts ([6d69b8b](https://github.com/equationalapplications/expo-llm-wiki/commit/6d69b8b87550ad6b11c583c117ba522c09f19809))
* **core:** address Copilot review on ontology cache and edge matching ([5fd4e63](https://github.com/equationalapplications/expo-llm-wiki/commit/5fd4e6309fc19cde813733c600c3a7cf32a851b4))
* **core:** address PR review feedback on ontology governance ([2dfba16](https://github.com/equationalapplications/expo-llm-wiki/commit/2dfba167e4cf5fd542d770679a9f60a2a70d614d))


### Features

* **core:** add per-entity seeded ontology for typed LLM extraction ([5212553](https://github.com/equationalapplications/expo-llm-wiki/commit/5212553fa9d769c9164384528ca472399124b4c1))
* **react:** add ontology manifest hooks ([ebf3ced](https://github.com/equationalapplications/expo-llm-wiki/commit/ebf3cedc211ac24aea60fba593fdfa6878fa4f41))

## [4.15.3](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.15.2...v4.15.3) (2026-06-23)


### Bug Fixes

* **docs:** link ecosystem rows and add OKF to expo/react READMEs ([6f5b500](https://github.com/equationalapplications/expo-llm-wiki/commit/6f5b500270707ba649e23a60e2c64056d4aec37d))

## [4.15.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.15.1...v4.15.2) (2026-06-23)


### Bug Fixes

* **ci:** add workflow_dispatch to republish missing package versions ([f381783](https://github.com/equationalapplications/expo-llm-wiki/commit/f381783f4e24a5fb04489453ab4d2c230f97c56d))

## [4.15.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.15.0...v4.15.1) (2026-06-23)


### Bug Fixes

* **ci:** migrate pnpm overrides to pnpm-workspace.yaml for pnpm 11 ([089290a](https://github.com/equationalapplications/expo-llm-wiki/commit/089290af88632c401e9ba3ceb040b6786f3f6883))
* **docs:** use absolute links in ecosystem tables for npm ([414fa25](https://github.com/equationalapplications/expo-llm-wiki/commit/414fa25c82159c8d702a6175ae9c0fe0386eef12))
* **release:** bump pnpm to 11.5.0 and drop npm token env for OIDC trusted publishing ([f7a3c24](https://github.com/equationalapplications/expo-llm-wiki/commit/f7a3c2404bbd09edd08545083ed23295feb7f9b8))

# [4.15.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.14.1...v4.15.0) (2026-06-23)


### Bug Fixes

* address Copilot review on OKF import edge cases ([991b316](https://github.com/equationalapplications/expo-llm-wiki/commit/991b3168084eb523cb3414eec09fba7652eee64b))
* address PR review feedback for OKF import ([acb45db](https://github.com/equationalapplications/expo-llm-wiki/commit/acb45db3beb542f9346551510a915b4ab25f0b33))
* address PR review feedback on OKF parsing ([d5aedc1](https://github.com/equationalapplications/expo-llm-wiki/commit/d5aedc1a83a6c2926701832bdab30c7eec4917ae))
* align migration test labels and cover OKF edge review fixes ([8097cf0](https://github.com/equationalapplications/expo-llm-wiki/commit/8097cf024500c448c1dc424fa987155dcc4edb59))
* scope edge uniqueness per entity and harden OKF import ([1fc0ee3](https://github.com/equationalapplications/expo-llm-wiki/commit/1fc0ee3504de33ed49260fd8267be92ad17426ef))
* skip invalid log dates, remove no-op migration v6, unquote single-quoted frontmatter ([7016267](https://github.com/equationalapplications/expo-llm-wiki/commit/7016267e86f1b2e1d29e47891a53a7a1ec97c23a))


### Features

* add OKF import path with parseOkfBundle and graph edges ([092c518](https://github.com/equationalapplications/expo-llm-wiki/commit/092c518ae058ec2f245f9eff2b50b9e5cea3ab41))

## [4.14.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.14.0...v4.14.1) (2026-06-22)


### Bug Fixes

* **core:** address PR review feedback on hardening phase 2 ([e195e17](https://github.com/equationalapplications/expo-llm-wiki/commit/e195e177c543e16305825ede7644c122101f5397))
* **core:** harden related_entry_id validation and align tablePrefix docs ([0f28da5](https://github.com/equationalapplications/expo-llm-wiki/commit/0f28da5e1d175e275f553b19ff4a9b30f5544893))
* **core:** security hardening phase 2 ([5e04bad](https://github.com/equationalapplications/expo-llm-wiki/commit/5e04bad5ff69096e915c47c8810a202d532a8e47))

# [4.14.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.13.1...v4.14.0) (2026-06-22)


### Bug Fixes

* **react:** avoid stale entity status on entityId change ([3731a9c](https://github.com/equationalapplications/expo-llm-wiki/commit/3731a9c0cbcac8dc58230479d89592c109188f19))


### Features

* **react:** add useEntityStatus hook ([605fa13](https://github.com/equationalapplications/expo-llm-wiki/commit/605fa1395a87f022910b3f0a8be6c82837c08eaa))

## [4.13.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.13.0...v4.13.1) (2026-06-18)


### Bug Fixes

* **ci:** add okf to hardcoded publish list in release workflow ([608cfe0](https://github.com/equationalapplications/expo-llm-wiki/commit/608cfe08f5ee0f74c0b963463e007b406ed9c28d))

# [4.13.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.12.0...v4.13.0) (2026-06-18)


### Bug Fixes

* address CodeRabbit review on OKF export PR ([6c932eb](https://github.com/equationalapplications/expo-llm-wiki/commit/6c932eb712978716e20ed03754f397b3326ebf15))
* **core:** append hash suffix at end of sanitizeForFilename ([01c454d](https://github.com/equationalapplications/expo-llm-wiki/commit/01c454dd9960a8a4c54625bc772d5de8ffe50304))
* **okf:** align types, path docs, and release versioning ([89046a2](https://github.com/equationalapplications/expo-llm-wiki/commit/89046a23e8a7798bba7af28a723d8afb5792b99e))
* **okf:** harden frontmatter YAML quoting for keys and control chars ([aecdf4e](https://github.com/equationalapplications/expo-llm-wiki/commit/aecdf4e4f30d8c1d8552ed19a26d3c32e35c2c91))
* **okf:** harden root index YAML and Windows filename sanitization ([73fe71a](https://github.com/equationalapplications/expo-llm-wiki/commit/73fe71abccc5a31244ee01899e82a6bfce34a521))
* **okf:** sanitize concept ids and add carriage-return test ([7964f65](https://github.com/equationalapplications/expo-llm-wiki/commit/7964f6540e92907e0d512bad8584ebc97c6f9327))


### Features

* add OKF v0.1 export via core-okf package ([8bf6671](https://github.com/equationalapplications/expo-llm-wiki/commit/8bf66712a787d5e2eca2b5dbbd8d5c67dc3dfe03))

# [4.12.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.11.0...v4.12.0) (2026-06-18)


### Bug Fixes

* **core-llm-tools:** preserve AgentToolManifest as function-only type ([3e597de](https://github.com/equationalapplications/expo-llm-wiki/commit/3e597de43dba61c7a0616563096e1e209bc73e76))


### Features

* **core-llm-tools:** add google_search built-in tool support ([d950454](https://github.com/equationalapplications/expo-llm-wiki/commit/d95045496426fae8c617a62a428ef990f875aa7c))

# [4.11.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.10.1...v4.11.0) (2026-06-05)


### Bug Fixes

* **ci:** address CodeRabbit review comments ([6436f08](https://github.com/equationalapplications/expo-llm-wiki/commit/6436f08d1d86fca9fca319023a020ce6851e70b6))
* **ci:** address CodeRabbit review comments in deploy workflows ([faf8fd9](https://github.com/equationalapplications/expo-llm-wiki/commit/faf8fd9d6e86ae28bbca5d530460c8975ffcf8ae))
* pnpm caching and sql-wasm path resolution ([f615ccb](https://github.com/equationalapplications/expo-llm-wiki/commit/f615ccbff4b4d2f26f641b24b3093c1547463695))
* replace broken playground deploy with scopelab and wiki-demo workflows ([d7c5ca8](https://github.com/equationalapplications/expo-llm-wiki/commit/d7c5ca84302731e5494a33761aabde67bc5fec5d))
* **scopelab:** address PR 41 findings ([50897bf](https://github.com/equationalapplications/expo-llm-wiki/commit/50897bfac7f8cb49f85a155e9465842409177c3e)), closes [#41](https://github.com/equationalapplications/expo-llm-wiki/issues/41)
* **scopelab:** make PWA manifest icon path base-aware ([47d5b48](https://github.com/equationalapplications/expo-llm-wiki/commit/47d5b48f5c1e1b6779765aa93f28cdd25b06d6d5))
* **scopelab:** prevent WASM stmt leaks, handle API HTTP errors ([7ae0421](https://github.com/equationalapplications/expo-llm-wiki/commit/7ae0421365bbb155f916ffe330b0d5282df18f23))
* update actions/cache from deprecated commit hash to v4 ([bee4d0c](https://github.com/equationalapplications/expo-llm-wiki/commit/bee4d0cb8f4db21816a0c2f8dbcb873c2c772c45))


### Features

* add support for Expo SDK 56 ([a41ba66](https://github.com/equationalapplications/expo-llm-wiki/commit/a41ba66e2bfc8205f7c48ddf9f8e3cd0f367bf6e))
* **scopelab:** scaffold new Vite app and move existing playground into apps/wiki-demo ([c92f9a9](https://github.com/equationalapplications/expo-llm-wiki/commit/c92f9a965593ac3a0d2311929e53a2dcccb45a2f))

## [4.10.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.10.0...v4.10.1) (2026-05-28)


### Bug Fixes

* **docs:** address Copilot review — absolute link and BYO adapter wording ([6612579](https://github.com/equationalapplications/expo-llm-wiki/commit/661257961bfde43e2004d0b906456efeb8377cc9))

# [4.10.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.9.0...v4.10.0) (2026-05-28)


### Bug Fixes

* **core-llm-tools:** add LICENSE, wire into release pipeline ([dd195c3](https://github.com/equationalapplications/expo-llm-wiki/commit/dd195c394135a0a39180705aefbe82128a37cc4c))
* **core-llm-tools:** narrow AgentToolSchema parameters type to object ([ed19b22](https://github.com/equationalapplications/expo-llm-wiki/commit/ed19b22184af33b57371d503482a17433bbcc04a))
* **playground:** add security warnings for both providers ([7323cdf](https://github.com/equationalapplications/expo-llm-wiki/commit/7323cdf2e576a142620b4c84dd5c5fc33d03767c))
* **playground:** address Copilot review — provider error handling, race guard, config validation ([2464287](https://github.com/equationalapplications/expo-llm-wiki/commit/24642877f450a7fdd14fd5aae8256fbf0169fc33))
* **playground:** address Copilot review findings ([dad8cf0](https://github.com/equationalapplications/expo-llm-wiki/commit/dad8cf09594398ec74a2bceaede2c22fba86de0b))
* **playground:** address Copilot review findings ([9fafea1](https://github.com/equationalapplications/expo-llm-wiki/commit/9fafea1c415c5f6404f7b09eb522875ca5d24aad))
* **playground:** address Copilot review findings from PR [#38](https://github.com/equationalapplications/expo-llm-wiki/issues/38) ([5b6b0e6](https://github.com/equationalapplications/expo-llm-wiki/commit/5b6b0e6f2ceec5eea4a06fc62f0de40860c5dee1))
* **playground:** resolve lint errors from Copilot review ([b5c455e](https://github.com/equationalapplications/expo-llm-wiki/commit/b5c455eb02f17b448d330044759dfb61dc9b9606))


### Features

* **core-llm-tools:** add AgentScope and AgentToolManifest types ([6383070](https://github.com/equationalapplications/expo-llm-wiki/commit/6383070ecc1284720eb388fc08c044f426e04aa2))
* **core-llm-tools:** add buildAuthorizedSchemaArray injector ([04586af](https://github.com/equationalapplications/expo-llm-wiki/commit/04586afec799c3de06f0233067c58f1938eb1a1c))
* **core-llm-tools:** add Core-tier tool manifests ([f7ea7ec](https://github.com/equationalapplications/expo-llm-wiki/commit/f7ea7ecdb1c66a913d6e6340cc1668600ee0bb00))
* **core-llm-tools:** wire public exports, root tsconfig reference, and vitest ([affcdee](https://github.com/equationalapplications/expo-llm-wiki/commit/affcdeee376f1595467f245988a70ab2a0545805))

## [4.9.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.9.0...v4.9.1) (2026-05-27)


### Bug Fixes

* **playground:** add security warnings for both providers ([7323cdf](https://github.com/equationalapplications/expo-llm-wiki/commit/7323cdf2e576a142620b4c84dd5c5fc33d03767c))
* **playground:** address Copilot review — provider error handling, race guard, config validation ([2464287](https://github.com/equationalapplications/expo-llm-wiki/commit/24642877f450a7fdd14fd5aae8256fbf0169fc33))
* **playground:** address Copilot review findings ([dad8cf0](https://github.com/equationalapplications/expo-llm-wiki/commit/dad8cf09594398ec74a2bceaede2c22fba86de0b))
* **playground:** address Copilot review findings ([9fafea1](https://github.com/equationalapplications/expo-llm-wiki/commit/9fafea1c415c5f6404f7b09eb522875ca5d24aad))
* **playground:** address Copilot review findings from PR [#38](https://github.com/equationalapplications/expo-llm-wiki/issues/38) ([5b6b0e6](https://github.com/equationalapplications/expo-llm-wiki/commit/5b6b0e6f2ceec5eea4a06fc62f0de40860c5dee1))
* **playground:** resolve lint errors from Copilot review ([b5c455e](https://github.com/equationalapplications/expo-llm-wiki/commit/b5c455eb02f17b448d330044759dfb61dc9b9606))

# [4.9.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.8.0...v4.9.0) (2026-05-17)


### Bug Fixes

* **core:** narrow enableOutbox doc; add rowid tie-breaker to fetchPending ([7a9ad96](https://github.com/equationalapplications/expo-llm-wiki/commit/7a9ad9667ea994b3ff16b65585967f563f543a85))
* **core:** pass enableOutbox: true in outbox-related tests ([bc86fbb](https://github.com/equationalapplications/expo-llm-wiki/commit/bc86fbbd8b90ed885d3b8bcf68909865c3ea759a))
* normalize batchSize; guard non-positive limit; add missing index to spec ([64a002b](https://github.com/equationalapplications/expo-llm-wiki/commit/64a002b10d31154bb24c79b230df6f491bc8560d))
* **prisma-outbox:** add composite true to tsconfig for project references ([f01acdb](https://github.com/equationalapplications/expo-llm-wiki/commit/f01acdb96cb2266d5e4001408f387903b279875c))
* **prisma-outbox:** add tsconfig, concurrency guard, root references ([06602ca](https://github.com/equationalapplications/expo-llm-wiki/commit/06602caa044faddb1eab58e88514bb682280e110))
* **prisma-outbox:** address final Copilot review — index, singleton doc, spec ordering ([aa1efc3](https://github.com/equationalapplications/expo-llm-wiki/commit/aa1efc33385385e970c1b0a7804ea65361e62775))
* **prisma-outbox:** address final Copilot review — LICENSE, generic types, spec table_name ([b79648a](https://github.com/equationalapplications/expo-llm-wiki/commit/b79648a1bf4d9b6e0429d7eeb20630c1fc6cef0f))
* **prisma-outbox:** address PR [#36](https://github.com/equationalapplications/expo-llm-wiki/issues/36) review — tests, poison-pill, lockfile, release ([c0fef25](https://github.com/equationalapplications/expo-llm-wiki/commit/c0fef25c63a13a4757a09552aebd8953e286e208))
* **prisma-outbox:** address PR [#36](https://github.com/equationalapplications/expo-llm-wiki/issues/36) review — tests, poison-pill, lockfile, release ([a9219eb](https://github.com/equationalapplications/expo-llm-wiki/commit/a9219eb6b4b0990575ac34c848be1d8c73ea5887))
* **prisma-outbox:** catch syncBatch rejections to prevent unhandled promise rejections ([544625d](https://github.com/equationalapplications/expo-llm-wiki/commit/544625d5c08d41c545c49425b86d7fdcdcf0e5e7))
* **prisma-outbox:** clear stale backlog handle before scheduling; chunk acknowledge IDs ([5ef3360](https://github.com/equationalapplications/expo-llm-wiki/commit/5ef33606b3bddc126ad1ad28d530b08208ee3f24))
* **prisma-outbox:** guard onError throws; fix OutboxRepository comment ([4be514e](https://github.com/equationalapplications/expo-llm-wiki/commit/4be514e96aa956f69b3b785c0937545e899ff9db))
* **prisma-outbox:** normalize pollIntervalMs; use idempotent upsert in examples ([3535a79](https://github.com/equationalapplications/expo-llm-wiki/commit/3535a7986c859376a29cec2d407fb116ce34b6f7))
* **prisma-outbox:** remove composite from tsconfig to restore DTS build ([545864d](https://github.com/equationalapplications/expo-llm-wiki/commit/545864d8fefdda550e16f1e26c34c0e26e71c294))
* **prisma-outbox:** route worker-level errors to onWorkerError callback ([0e97885](https://github.com/equationalapplications/expo-llm-wiki/commit/0e97885b62577f4310ec2d583ce31b217d3d7f54))
* release workflow by adding files array to root tsconfig ([0a9a5cd](https://github.com/equationalapplications/expo-llm-wiki/commit/0a9a5cdb4f77ba626e28e2f8f24f0da08c382542))


### Features

* **core:** add transactional outbox consumer API ([b150aee](https://github.com/equationalapplications/expo-llm-wiki/commit/b150aee18a2dcba609303b836a4b39880b0a919d))
* **prisma-outbox:** add new @equationalapplications/prisma-outbox package ([1aa123d](https://github.com/equationalapplications/expo-llm-wiki/commit/1aa123d2f5da6de19231ca1c72e3fd0a3d034f7c))

# [4.8.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.7.0...v4.8.0) (2026-05-16)


### Bug Fixes

* **core:** address Copilot review — narrow prompts JSDoc and fix invalid JSON in docs ([4b059c3](https://github.com/equationalapplications/expo-llm-wiki/commit/4b059c39a3766047840753f7476a45253d5b12bd))
* **core:** address Copilot review — PromptService correctness and docs accuracy ([aef9b78](https://github.com/equationalapplications/expo-llm-wiki/commit/aef9b787cb6da9116113193b4a17526f94105306))
* **core:** address PR review — test access, setup inline, heal timing ([73d3538](https://github.com/equationalapplications/expo-llm-wiki/commit/73d353886917535ff9a7b0573598a5ce00ff981b))
* **core:** align ImportExportService style and clarify async tick in tests ([d76c85c](https://github.com/equationalapplications/expo-llm-wiki/commit/d76c85c3c7c5293d069a03588e13a148cb37caf5)), closes [#33](https://github.com/equationalapplications/expo-llm-wiki/issues/33)
* **core:** avoid ingest lock collisions for colon-containing entity IDs ([641ab2f](https://github.com/equationalapplications/expo-llm-wiki/commit/641ab2f5842743767afe723bfcc27732952b4c33))
* **core:** correct FIFO cache naming and add negative-cosine clamp test ([21d3b81](https://github.com/equationalapplications/expo-llm-wiki/commit/21d3b81e59381fc09fac0f86389758667b386c90))
* **core:** correct ingest lock matching and robust embedding hook handling ([af45f76](https://github.com/equationalapplications/expo-llm-wiki/commit/af45f764ae2cca80096adcc1baa6829bee701e7f))
* **core:** fix heal template detection for all variables, export PromptService from index ([43a430a](https://github.com/equationalapplications/expo-llm-wiki/commit/43a430ac6f6aa945cdaa423a7cdbf33da1781d0a))
* **core:** hoist embedFn guard before lock; rollback checkpoint on lock race ([bfdba50](https://github.com/equationalapplications/expo-llm-wiki/commit/bfdba504f7a73c654ce6c6627edc443c9a095f68))
* **core:** make promptService optional with config fallback, restore heal anchor protection sentence ([426e7a3](https://github.com/equationalapplications/expo-llm-wiki/commit/426e7a30e1717ab961d066bc9b60888e5834336b))
* **core:** narrow blockingOperation type; fix spec typo ([364800e](https://github.com/equationalapplications/expo-llm-wiki/commit/364800ea358b170071ccdcc90a1737833289e3a4))
* **core:** remove duplicate SearchService from src root; canonical path is services/ ([4b449e5](https://github.com/equationalapplications/expo-llm-wiki/commit/4b449e5c4573ef628df46ee1345844cf450acd55))
* **core:** remove redundant evictCache() calls preceding sync() ([043f93c](https://github.com/equationalapplications/expo-llm-wiki/commit/043f93c1cb2e7071910cdcf3b033995b79954211))
* **core:** restore auto-trigger lock semantics in JobManager wiring ([50435ae](https://github.com/equationalapplications/expo-llm-wiki/commit/50435ae824513634d78016ede6f4137ea51ec748))
* **core:** restore task import cache updates for in-bundle LWW ([28a9202](https://github.com/equationalapplications/expo-llm-wiki/commit/28a920249d99c8a33d02537520f64cfa885a3ca6))
* **core:** tighten WikiMemory review follow-ups ([d7886c1](https://github.com/equationalapplications/expo-llm-wiki/commit/d7886c104d0e08e6a27b11686f47b925eb822bbd))
* **core:** use config.prompts in PromptService fallback, strengthen ingest test assertion ([d42862d](https://github.com/equationalapplications/expo-llm-wiki/commit/d42862dfc01f30b527d093f83e463e453295a2c7))
* **pr-35:** address final copilot review issues ([6eadd2f](https://github.com/equationalapplications/expo-llm-wiki/commit/6eadd2f32d911224eb438796166b9d06db840752))
* **pr-35:** address final review issues ([67b51aa](https://github.com/equationalapplications/expo-llm-wiki/commit/67b51aa21fb2cddab550dc58f38c0a2a7ec3126d))
* **pr-35:** address review feedback ([e2f8b4f](https://github.com/equationalapplications/expo-llm-wiki/commit/e2f8b4f513d4c305724b2f966c14ad9b9c81982e)), closes [#35](https://github.com/equationalapplications/expo-llm-wiki/issues/35)
* **pr-35:** address review issues ([d3822f3](https://github.com/equationalapplications/expo-llm-wiki/commit/d3822f3523f53a53a24c490b91bacafe50f04297))
* **pr:** trim Phase 3.5 spec and add core testing exports ([4a0fe17](https://github.com/equationalapplications/expo-llm-wiki/commit/4a0fe1702084d9cc485dda6c4c9ca356f5bc70aa))
* **react,core:** guard options forwarding in useWikiMaintenance; add write-triggered prompt test ([4f33d19](https://github.com/equationalapplications/expo-llm-wiki/commit/4f33d199052994a8c1de22b126b7b0caf9fee43a))
* resolve PR [#35](https://github.com/equationalapplications/expo-llm-wiki/issues/35) review issues ([76d1146](https://github.com/equationalapplications/expo-llm-wiki/commit/76d1146208ae9cc32db9fbe99788299bc02b21a3))
* **spec:** close template literal in phase 3 heal prompt example ([9974bb7](https://github.com/equationalapplications/expo-llm-wiki/commit/9974bb7d413241ad53abbcd7c83f5f44668fe473))


### Features

* **core:** add PromptService with mustache hydration and PromptOverrides type ([944bf8a](https://github.com/equationalapplications/expo-llm-wiki/commit/944bf8abd95c1b9d28826ad833dd0fe5fa4c15bb))
* **core:** add SearchService with keyword/vector/cache logic (PR 1) ([0985880](https://github.com/equationalapplications/expo-llm-wiki/commit/0985880bdad0ee4d37d7951592942a5c23516a76))
* **core:** extract IngestionService and MaintenanceService (phase-3 PR2) ([89aecdf](https://github.com/equationalapplications/expo-llm-wiki/commit/89aecdf8fa826524a241c1ca0038ebe425d4ffcb))
* **core:** extract pure utilities and JobManager (phase-3 PR1) ([35f422f](https://github.com/equationalapplications/expo-llm-wiki/commit/35f422f2c1569ba9f53d965fd0c63587f3d4c526))
* **core:** extract WikiMemory services and test __testAccess ([1a21a0c](https://github.com/equationalapplications/expo-llm-wiki/commit/1a21a0c68b5017385711a72b87f7d35b859f0e21))
* **core:** wire PromptService in WikiMemory facade, expose promptOverride on public API ([db470a0](https://github.com/equationalapplications/expo-llm-wiki/commit/db470a04e9f4f9d280fa067daa94f59bb9842137))
* **core:** wire PromptService into IngestionService with promptOverride support ([046e978](https://github.com/equationalapplications/expo-llm-wiki/commit/046e978ef0ed051e74a6693904c376503265484a))
* **core:** wire PromptService into MaintenanceService with promptOverride on runLibrarian/runHeal ([01a2dc3](https://github.com/equationalapplications/expo-llm-wiki/commit/01a2dc3f6c50fe045a56f89f0f7d7e58151a9fa9))
* **core:** wire SearchService into WikiMemory (Phase 2.5 PR 2) ([4a6964a](https://github.com/equationalapplications/expo-llm-wiki/commit/4a6964abca8b134a44675b1a02004171fa7d8c19))

# [4.7.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.6.1...v4.7.0) (2026-05-15)


### Bug Fixes

* address PR [#28](https://github.com/equationalapplications/expo-llm-wiki/issues/28) review comments ([842f4d0](https://github.com/equationalapplications/expo-llm-wiki/commit/842f4d0538d3f94f335b2505d3a547bb5f3058ae))
* address PR [#28](https://github.com/equationalapplications/expo-llm-wiki/issues/28) review comments — correctness and performance ([308c16b](https://github.com/equationalapplications/expo-llm-wiki/commit/308c16ba34488dd309c52204a19ac07b8209f877))
* address PR [#28](https://github.com/equationalapplications/expo-llm-wiki/issues/28) review threads ([416d5d2](https://github.com/equationalapplications/expo-llm-wiki/commit/416d5d21883746cd5c7889e30008ac4a3eb576e4))
* **core:** make EventRepository.add/addIgnoreDuplicate tx optional ([76dfae7](https://github.com/equationalapplications/expo-llm-wiki/commit/76dfae7f7d94424f893fa4a1d8637af89fe033fd))
* **core:** pass tx to withTransactionAsync callbacks; harden outbox ops ([df438c9](https://github.com/equationalapplications/expo-llm-wiki/commit/df438c9305c382226442914aaa4f89e87f99a98f))
* **core:** stage outbox for all entry mutation paths and normalize MetadataRepository setMeta conflict handling ([d1843ed](https://github.com/equationalapplications/expo-llm-wiki/commit/d1843ed8f03c7057ca1478eef8c5e1faef913af7))
* **core:** update migration2 tests for schema version 4 ([ea91532](https://github.com/equationalapplications/expo-llm-wiki/commit/ea915323f343149dad8aa868352c7c2cd55d96e4))
* **repos:** enforce tx, fix INSERT/UPDATE, share generateId ([9943c2b](https://github.com/equationalapplications/expo-llm-wiki/commit/9943c2b8fd827a2546e9cc9235c68b553172cafd))
* resolve type errors in WikiMemory.ts ([a9e32a7](https://github.com/equationalapplications/expo-llm-wiki/commit/a9e32a7deb5fecbbc9df834a91b87307289228ae))


### Features

* **core:** add EventRepository ([8d49884](https://github.com/equationalapplications/expo-llm-wiki/commit/8d498841ecd24003f95bec8ad76e3315e17bd18c))
* **core:** add MetadataRepository for meta and checkpoints tables ([3387cf6](https://github.com/equationalapplications/expo-llm-wiki/commit/3387cf64e4bea73d6bae1580b2134004332345e8))
* **core:** add migration v4 for outbox table ([059eac9](https://github.com/equationalapplications/expo-llm-wiki/commit/059eac9c9e1c6c5850c48d9b025a563549a4519a))
* **core:** add OutboxRepository dual-write to EntryRepository ([0975144](https://github.com/equationalapplications/expo-llm-wiki/commit/097514479b66019dba6fd83d1b5d2f06a256265d))
* **core:** add OutboxRepository with push/fetchPending/acknowledge ([ceb9d73](https://github.com/equationalapplications/expo-llm-wiki/commit/ceb9d73fa8936a691ec36d100f314c8727d659a7))
* **core:** add TaskRepository with dual-write support ([aecf6b5](https://github.com/equationalapplications/expo-llm-wiki/commit/aecf6b506ea5d17416d00e70ee0afd01fb6edc07))
* **core:** wire repositories into WikiMemory, replace raw SQL ([9d9a39c](https://github.com/equationalapplications/expo-llm-wiki/commit/9d9a39c6156ba6fea5daaef68db8dbc8badeda2d))
* repository phase 2 ([d4b6e57](https://github.com/equationalapplications/expo-llm-wiki/commit/d4b6e57dc7f51855388fa7e39d19ba4489ff15eb))

## [4.6.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.6.0...v4.6.1) (2026-05-14)


### Bug Fixes

* **core:** add deleted_at to upsert and align spec with implementation ([8f9eb4d](https://github.com/equationalapplications/expo-llm-wiki/commit/8f9eb4daed8c126ff94be34522c8be2d520298e3))
* **core:** address Copilot review feedback on EntryRepository ([68797a7](https://github.com/equationalapplications/expo-llm-wiki/commit/68797a762998cdcb0327c94104e916bf18f3df88))
* **core:** address remaining Copilot review feedback on EntryRepository ([8b2b297](https://github.com/equationalapplications/expo-llm-wiki/commit/8b2b2976bf31537e85c19ee91a0b83d55e2ce4c2))
* **core:** align ingest mock with upsert parameter order ([6d6e4df](https://github.com/equationalapplications/expo-llm-wiki/commit/6d6e4dfef485c0d64a60301e65244995fce0e465))
* **core:** guard JSON.parse in read() empty-query branch; drop unused test locals ([f40de42](https://github.com/equationalapplications/expo-llm-wiki/commit/f40de42565db9106ad09bbdc6417bf1b7bb0fa68))
* **core:** resolve typecheck and test errors in EntryRepository ([8fe29bc](https://github.com/equationalapplications/expo-llm-wiki/commit/8fe29bcde4921677b7cc23544698fd2b3d9ac9d4))

# [4.6.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.5.1...v4.6.0) (2026-05-13)


### Bug Fixes

* **integration:** address Copilot review on FinanceBench benchmark ([a1e15a9](https://github.com/equationalapplications/expo-llm-wiki/commit/a1e15a9ccffd434bf215467e5385f634d1c0917f))
* **integration:** align financebench test with tuning doc final config ([b935700](https://github.com/equationalapplications/expo-llm-wiki/commit/b935700b5c6bcedc2cce183f45f6ddd37d19c3dd))
* **integration:** guard infinite loop and improve embedding error diagnostics ([312f763](https://github.com/equationalapplications/expo-llm-wiki/commit/312f7637a58a3be98e1b57be78f8d581a21eec36))


### Features

* **integration:** add FinanceBench retrieval benchmark scaffold ([5d5f92f](https://github.com/equationalapplications/expo-llm-wiki/commit/5d5f92f57a898560e31bf0f8474543edbe82a572))
* update WikiMemory structural retrieval and multi-entity tests ([68bcc55](https://github.com/equationalapplications/expo-llm-wiki/commit/68bcc5506fe4d3adcb716157719f7741465ea258))

## [4.5.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.5.0...v4.5.1) (2026-05-13)


### Bug Fixes

* **react:** align normalizeReadOptionsKey dep key with core behavior ([f5bafd6](https://github.com/equationalapplications/expo-llm-wiki/commit/f5bafd6e0b68a3beca0bdb31fbb20e61af5f86b8))
* **react:** harden tierWeights dep key - Object.create(null), drop default 1.0 weights, fix README ([762e0fb](https://github.com/equationalapplications/expo-llm-wiki/commit/762e0fbcf236fd8b5fb9b08a4c449bb981fcc313))
* **react:** normalizeReadOptionsKey tierWeights empty-object and sanitization ([9708c16](https://github.com/equationalapplications/expo-llm-wiki/commit/9708c16d5e932e8409e224976a5885685d3a66d2))
* **react:** stabilize entityId dep key; fix sanitization test coverage ([fb92e81](https://github.com/equationalapplications/expo-llm-wiki/commit/fb92e814ac34153ab05dd33b06c9d594c0c6258a))

# [4.5.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.4.0...v4.5.0) (2026-05-13)


### Bug Fixes

* **core:** address Copilot review feedback on librarian prompt contract ([a81c014](https://github.com/equationalapplications/expo-llm-wiki/commit/a81c014c299bff23f39a48ef8d46159e97e85edc))


### Features

* **core:** add librarian prompt contract ([ed1d817](https://github.com/equationalapplications/expo-llm-wiki/commit/ed1d817ba3ba3ba5d55b62b94ea1b3886be9c9bd))

# [4.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.3.0...v4.4.0) (2026-05-13)


### Bug Fixes

* **core:** restore O(K) candidateMap in keyword fallback path ([a900f74](https://github.com/equationalapplications/expo-llm-wiki/commit/a900f74e6e43f85482c4cac0eaa1fe08a70b2076))
* **core:** skip empty-candidate entity ranker calls; scope metadata map to scored IDs ([1509f27](https://github.com/equationalapplications/expo-llm-wiki/commit/1509f277b74ceb3b9358e30cced524ee54583842))


### Features

* **core:** support multi-entity ranker retrieval ([fb0c363](https://github.com/equationalapplications/expo-llm-wiki/commit/fb0c36328a996f47367179764c20b6304b5059e2))

# [4.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.2.0...v4.3.0) (2026-05-13)


### Bug Fixes

* **core:** address Copilot review 2 feedback on multi-entity weighted read ([e82c961](https://github.com/equationalapplications/expo-llm-wiki/commit/e82c9613ee65038f0fc6be8ab76b8654a3e6f6fa))
* **core:** address Copilot review 3 feedback on multi-entity weighted read ([3145594](https://github.com/equationalapplications/expo-llm-wiki/commit/314559477ff88389788ab16164f3c79db5bdc222))
* **core:** address Copilot review 4 feedback on multi-entity weighted read ([fba9129](https://github.com/equationalapplications/expo-llm-wiki/commit/fba9129865c2929c3a84a84e7a3ba47d041b1506))
* **core:** address Copilot review feedback on multi-entity weighted read ([99cdedf](https://github.com/equationalapplications/expo-llm-wiki/commit/99cdedf02c1d92bec336d5f3292328036037ff98))
* **core:** address Copilot review threads (round 5) ([53db2c5](https://github.com/equationalapplications/expo-llm-wiki/commit/53db2c51c12d330aeaa07b507d695feeea0cf591))
* **core:** address PR [#21](https://github.com/equationalapplications/expo-llm-wiki/issues/21) review feedback - JSDoc, empty tierWeights, events fairness, dedup filter, redundant normalization ([62c81c9](https://github.com/equationalapplications/expo-llm-wiki/commit/62c81c995fa9f6b889b3cff741aa6173502a8b2f)), closes [hi#volume](https://github.com/hi/issues/volume)
* **core:** address PR [#21](https://github.com/equationalapplications/expo-llm-wiki/issues/21) review feedback - Number.isNaN, empty scoredEntityIds fast-path, spec factScores docs, test comment accuracy ([81dc7df](https://github.com/equationalapplications/expo-llm-wiki/commit/81dc7df15ebd93f54d0217f54a86d1749cece65d))
* **core:** address remaining Copilot review threads ([b9a465c](https://github.com/equationalapplications/expo-llm-wiki/commit/b9a465cdce3122d73a4d80459b68b7e3fd5827db))
* **core:** drop unused shouldExposeReadMetadata param, cap tasks LIMIT ([6d98f97](https://github.com/equationalapplications/expo-llm-wiki/commit/6d98f97b8089f68f86506b81818bd94981dd36a9))
* **core:** limit ranker candidateIds to multi-entity and prefiltered reads ([64ec888](https://github.com/equationalapplications/expo-llm-wiki/commit/64ec888f1cb7d49527f71fe66425e83ed9e317b2))
* **core:** preserve candidate filtering for vector ranker ([bcdee61](https://github.com/equationalapplications/expo-llm-wiki/commit/bcdee61cf316ce0132fdc681596e8fc141cb678b))
* **core:** preserve unbounded tasks for single-entity, skip no-op tier sort ([083659c](https://github.com/equationalapplications/expo-llm-wiki/commit/083659c3908c289efdeae33572eaa2c2a6263eb0))
* **core:** re-indent scoredEntityIds else block, fix tierWeights guard, clarify zero-weight comment ([3d4691b](https://github.com/equationalapplications/expo-llm-wiki/commit/3d4691b7955cbe75e9e44cf0186756eac4729b1c))
* **core:** realign catch keyword indentation with try ([f3548bc](https://github.com/equationalapplications/expo-llm-wiki/commit/f3548bcd11f459cd97e9a70182aaa0bb055bc006))
* **core:** remove dead usedKeywordFallback var, clarify tieBreakSort comment ([5b36481](https://github.com/equationalapplications/expo-llm-wiki/commit/5b364810b0725aa433e8383a392175ae8189eefc))


### Features

* **core:** read weighted multi-entity memory ([8f9a54f](https://github.com/equationalapplications/expo-llm-wiki/commit/8f9a54f7e8a44fb8a52a35e1f41a1d911e83b68b))

# [4.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.1.0...v4.2.0) (2026-05-12)


### Bug Fixes

* address PR review feedback for multi-entity contracts ([81f9599](https://github.com/equationalapplications/expo-llm-wiki/commit/81f95993b84c5b7baad2a5af8d6e1f63d19e9e0c))


### Features

* **core:** add multi-entity read contracts ([6e38474](https://github.com/equationalapplications/expo-llm-wiki/commit/6e38474b5449475610406bafb6321eaf6a421b9b))

# [4.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v4.0.0...v4.1.0) (2026-05-09)


### Bug Fixes

* **core:** add context to status callback errors ([0c3eb84](https://github.com/equationalapplications/expo-llm-wiki/commit/0c3eb84695d133fbec978d16effe2846ddd05c6c))
* **core:** harden subscribeEntityStatus delivery ([5c76300](https://github.com/equationalapplications/expo-llm-wiki/commit/5c76300dd4a3a808c1c463471172a4ace4833159))
* **core:** notify entity status on manual librarian/heal ([c03a60b](https://github.com/equationalapplications/expo-llm-wiki/commit/c03a60bf1409e1d28e0950f59052ae0649694cce))
* **core:** preserve re-entrant status transitions in subscribeEntityStatus ([ed87a0b](https://github.com/equationalapplications/expo-llm-wiki/commit/ed87a0b79bcb4df6c84e904ad65a5c23b1c8a08d))
* **core:** subscribeEntityStatus review — always initial, copy status ([103146c](https://github.com/equationalapplications/expo-llm-wiki/commit/103146ce2dd8a7b779e0342ffa54e53f06ff0fdb))
* **test:** use flag instead of length check to avoid race in re-entrancy test ([e85a7dc](https://github.com/equationalapplications/expo-llm-wiki/commit/e85a7dca95823bdf85d1eb123e1ebe71e3afcdd0))


### Features

* **core:** add subscribeEntityStatus initial emission scaffold ([2ee33ae](https://github.com/equationalapplications/expo-llm-wiki/commit/2ee33ae69c5f26e80d70f6a1f101911761bc6e91))
* **core:** isolate listener errors and re-entrant subscribe/unsubscribe ([3bb90f8](https://github.com/equationalapplications/expo-llm-wiki/commit/3bb90f83292d27e5c3fe83e8403ec4dac9c470c6))
* **core:** notify entity-status subscribers on auto-heal transitions ([05b1325](https://github.com/equationalapplications/expo-llm-wiki/commit/05b1325de222a0781941dd2318baaf1b93266ca7))
* **core:** notify entity-status subscribers on auto-librarian transitions ([ad9cd04](https://github.com/equationalapplications/expo-llm-wiki/commit/ad9cd04139ed41645a6f3138c45a66712ca97a01))
* **core:** notify entity-status subscribers on ingest transitions ([9ff5a24](https://github.com/equationalapplications/expo-llm-wiki/commit/9ff5a24682f318ad40022fa9652dd240c8d69530))

# [4.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v3.2.0...v4.0.0) (2026-05-09)


* refactor(core)!: rename source_type enum values for clarity ([f399091](https://github.com/equationalapplications/expo-llm-wiki/commit/f3990911eda2a7c71b63263a9a51ee4e079be2ae))


### Bug Fixes

* address PR [#18](https://github.com/equationalapplications/expo-llm-wiki/issues/18) Copilot follow-ups ([77ca0dd](https://github.com/equationalapplications/expo-llm-wiki/commit/77ca0dd3ccf9333198ec136b4413b50d5d14f289))
* **core:** address PR [#18](https://github.com/equationalapplications/expo-llm-wiki/issues/18) review feedback ([d217b47](https://github.com/equationalapplications/expo-llm-wiki/commit/d217b47302ade993b819f19ff2c717b2ff6d3bbe))
* **core:** close importDump lock race and align spec ([9c966df](https://github.com/equationalapplications/expo-llm-wiki/commit/9c966dffe63ba6aee85e3222030ddbba73e7aa90))
* **core:** export parseEmbedding for public consumers ([1644c88](https://github.com/equationalapplications/expo-llm-wiki/commit/1644c881d3d243290438ff6b83115d051f85a7e0)), closes [#18](https://github.com/equationalapplications/expo-llm-wiki/issues/18)
* **core:** handle legacy source_type in importDump ([4204bcc](https://github.com/equationalapplications/expo-llm-wiki/commit/4204bcc2023c71c3d1bc139a534ab7fc58240f95))
* **core:** include entity and fact id in importDump source_type errors ([4bc6f30](https://github.com/equationalapplications/expo-llm-wiki/commit/4bc6f305f179dfa9d415888cd7c61301ca8fcbf2))
* **core:** preflight legacy source_type before importDump writes ([5ae457f](https://github.com/equationalapplications/expo-llm-wiki/commit/5ae457fadd141ffb3cd2c77f03a7aebd24d16266))
* **core:** run legacy source_type probe before source_ref pass ([4e8b6df](https://github.com/equationalapplications/expo-llm-wiki/commit/4e8b6df53990c58b335c8282bae738ad0116b535))
* **core:** use <= instead of < for soft-delete pruning to handle zero retention ([07a2198](https://github.com/equationalapplications/expo-llm-wiki/commit/07a219898401ea87ac7d17f100d4fce08f00f71b))
* **embed-scifact:** read embeddings from embedding_blob ([b4a3c87](https://github.com/equationalapplications/expo-llm-wiki/commit/b4a3c876b63bf44ad1da4516a7788f2d909d4d74)), closes [#18](https://github.com/equationalapplications/expo-llm-wiki/issues/18)
* **integration:** avoid formatMemoryDump in fixture export; restore blobs in benchmark ([865193d](https://github.com/equationalapplications/expo-llm-wiki/commit/865193d7a5359aa5288d0dac49d4f6f296a90e71))
* **integration:** strip embedding blobs in scifact fixture export ([9f1560f](https://github.com/equationalapplications/expo-llm-wiki/commit/9f1560f778eae829b6cc01ab8abc9a3aad26cf1f))
* **integration:** tighten embed-scifact dump/strip and blob parse ([abe85c7](https://github.com/equationalapplications/expo-llm-wiki/commit/abe85c7b7b1cca92a605be71b1d6def6de0cf1bb))


### Performance Improvements

* **core:** probe legacy source_type before COUNT in setup guard ([6495553](https://github.com/equationalapplications/expo-llm-wiki/commit/6495553717c21c2da1405321917a822ac39e77cf))


### BREAKING CHANGES

* Existing databases use the old enum string values
and are incompatible without manual SQL migration. See migration
guide in docs/superpowers/specs/2026-05-08-source-type-rename-design.md.

Run to migrate (adjust tablePrefix if customized):
  UPDATE llm_wiki_entries SET source_type = 'immutable_document'
    WHERE source_type = 'user_document';
  UPDATE llm_wiki_entries SET source_type = 'librarian_inferred'
    WHERE source_type = 'agent_inferred';

# [3.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v3.1.0...v3.2.0) (2026-05-08)


### Bug Fixes

* **core:** address Copilot review feedback on prune/docs ([83d0164](https://github.com/equationalapplications/expo-llm-wiki/commit/83d0164547e208ff2ab344b590c3ae45f9c985ca))
* **core:** address Copilot review feedback on sanitization and chunking ([15090f3](https://github.com/equationalapplications/expo-llm-wiki/commit/15090f3553078358a58bd7e8fa16dbe9c021aa17))
* **core:** address Copilot review on argument parsing, timeout validation, and docs ([6a17ed3](https://github.com/equationalapplications/expo-llm-wiki/commit/6a17ed3e392f9f0b45dc6259f154ce4db178f15c))
* **core:** address Copilot review on DELETE race condition and version drift ([4ed0d24](https://github.com/equationalapplications/expo-llm-wiki/commit/4ed0d242584e72010fd294400eb9767c8cb2b9df))
* **core:** address Copilot review on ES2022 Error.cause and brittle error parsing ([959b920](https://github.com/equationalapplications/expo-llm-wiki/commit/959b9208fa162964a2e03f837a376ac343a8e627))
* **core:** address Copilot review on runPrune and forget error handling ([477a68d](https://github.com/equationalapplications/expo-llm-wiki/commit/477a68d0536a49d1e543e1260d244a23f9184d96))
* **core:** address remaining Copilot review feedback on VectorRanker ([94e002c](https://github.com/equationalapplications/expo-llm-wiki/commit/94e002cd3e97bd4421689701a01dcf254a02ea2f))


### Features

* **core:** add _notifyEmbeddingPersistedOrThrow helper with timeout ([a8182ab](https://github.com/equationalapplications/expo-llm-wiki/commit/a8182ab248929a93a619ab4d7f04772ab48aea4b))
* **core:** add sanitizeRankerErrors, deletionHookTimeoutMs, forceDeleteIgnoreRankerHook options ([8bba512](https://github.com/equationalapplications/expo-llm-wiki/commit/8bba512379d4f841490c9867856fd11dd5de0030))
* **core:** defensive copy of embedding vector before onEmbeddingPersisted hook ([f22ef5b](https://github.com/equationalapplications/expo-llm-wiki/commit/f22ef5b19596c2798ac76cbcdacb670eaf043a2b))
* **core:** defensive copy of queryVec at ranker and JS-cosine entry points ([367777c](https://github.com/equationalapplications/expo-llm-wiki/commit/367777c78331257a3aa845d5d8594e1df7f443f5))
* **core:** sanitize VectorRanker errors before mirroring via error.cause ([91975be](https://github.com/equationalapplications/expo-llm-wiki/commit/91975be1c84c957303518813ba80bcd0938859c0))

# [3.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v3.0.0...v3.1.0) (2026-05-08)


### Bug Fixes

* address PR review comments ([f77aed9](https://github.com/equationalapplications/expo-llm-wiki/commit/f77aed9c3c4c6039ac2c7fe5c1101221493743c0))
* **core:** address PR [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16) code review - type safety and performance ([0cb35a5](https://github.com/equationalapplications/expo-llm-wiki/commit/0cb35a50a367ba9a88d4e1d5872b1fa11701b996))
* **core:** address PR [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16) code review feedback ([f0dd13d](https://github.com/equationalapplications/expo-llm-wiki/commit/f0dd13d378fdf8947f71d9c2b5df3c9ef1f2a6de))
* **core:** address PR [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16) review - onRetrievalFallback docs and replace-mode vector cleanup ([5ac8bcf](https://github.com/equationalapplications/expo-llm-wiki/commit/5ac8bcfb5f06b31bafd7ceda2fdf47e8a189c45c))
* **core:** address PR [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16) review comments ([756f1a1](https://github.com/equationalapplications/expo-llm-wiki/commit/756f1a13ffd7c35a7fb2737b83ea316cb24d60b9))
* **core:** address remaining PR [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16) review comments ([e249f3c](https://github.com/equationalapplications/expo-llm-wiki/commit/e249f3c4a4f6b97ad57edf345d32cd215b014266))
* **core:** clarify vector ranker oversampling comment ([e4d434a](https://github.com/equationalapplications/expo-llm-wiki/commit/e4d434aeb9b82a7f13fd6de518f77c519cefd61f))
* **core:** defer onRetrievalFallback until after Phase 2 hydration ([ea6a837](https://github.com/equationalapplications/expo-llm-wiki/commit/ea6a8373295e662bac59ba0c85da2c9b84504b86)), closes [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16)
* **core:** enable oversampling for vectorRanker and defer embedding load ([9fb4207](https://github.com/equationalapplications/expo-llm-wiki/commit/9fb42079dbb020fe9e34036b5d74ec761c4f724a))
* **core:** hybrid backfill, fallback constraints, soft-delete notification filter ([0711968](https://github.com/equationalapplications/expo-llm-wiki/commit/0711968be3560f1483ae921c212693c115c64ae9)), closes [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16)
* **core:** isolate hook failures, fix entity_id consistency, optimize keyword fallback ([a244082](https://github.com/equationalapplications/expo-llm-wiki/commit/a24408248de0d049953fbcb8b3f0e7e6e8fdc11c)), closes [#8](https://github.com/equationalapplications/expo-llm-wiki/issues/8)
* **core:** notify external index for preserved-blob imports ([7206ec5](https://github.com/equationalapplications/expo-llm-wiki/commit/7206ec5b89a1cc64bcee3b67ba1c000ed89011ca))
* **core:** optimize ranker performance and clarify onRetrievalFallback scope ([88eff32](https://github.com/equationalapplications/expo-llm-wiki/commit/88eff32e39ec53e0e53e8a5b170d96680d2c071a)), closes [#16](https://github.com/equationalapplications/expo-llm-wiki/issues/16)
* **core:** replace sentinel with local boolean, add pure-semantic fallback test ([e653249](https://github.com/equationalapplications/expo-llm-wiki/commit/e6532493a1970f5aa9b8fa7495bd0147151157d0))
* **core:** sort before slice in _rankWithVectorRanker, backfill omitted ids, fix README distance semantics ([416ed38](https://github.com/equationalapplications/expo-llm-wiki/commit/416ed3851d5a9c85fc486f65c3982ef340c4b103))
* **core:** store aligned blob copy to prevent Float32Array alignment errors ([6b3b8f8](https://github.com/equationalapplications/expo-llm-wiki/commit/6b3b8f856b02f054cd0bfa002a6c106cab0e0228))
* notify vector hook on soft deletes ([c035198](https://github.com/equationalapplications/expo-llm-wiki/commit/c03519835275776fe92df580647b965d8aa291ee))
* optimize vector-ranker backfill and refresh lockfile ([93bfaae](https://github.com/equationalapplications/expo-llm-wiki/commit/93bfaae7516433ef8c4a17351cac33a19bb2a439))
* **react:** resolve vitest React hooks test failures ([0ee2068](https://github.com/equationalapplications/expo-llm-wiki/commit/0ee2068201fd31ffa6253baf3cdff2c37f41bca5))


### Features

* **core:** add VectorRanker failure policies and fallback callbacks ([15554d6](https://github.com/equationalapplications/expo-llm-wiki/commit/15554d68d35fb0db562f16bf7a67a361c1742051))
* **core:** add VectorRanker option types and fallback policy surface ([5f0c13e](https://github.com/equationalapplications/expo-llm-wiki/commit/5f0c13e12e689ea7bc19d31df6dee343841ce38d))
* **core:** delegate semantic ranking via optional VectorRanker ([31ecbcf](https://github.com/equationalapplications/expo-llm-wiki/commit/31ecbcf8590c76b50be2c56e3ab0ed7d3b7f9a31))
* **core:** notify VectorRanker on embedding persistence changes ([85e9975](https://github.com/equationalapplications/expo-llm-wiki/commit/85e99755e60a8d558a9c9b036861ab20794b6ed3))

# [Unreleased]

### Features

* **core:** add `VectorRanker` interface for pluggable semantic ranking (sqlite-vec, sqlite-vss, external ANN) with fallback policies and eventual consistency hook; closes #15
* **core:** add `sanitizeRankerErrors`, `deletionHookTimeoutMs`, `forceDeleteIgnoreRankerHook` config options for VectorRanker security and GDPR compliance
* **core:** defensive copy of `queryVec` at ranker and JS-cosine entry points to prevent mutation of WikiMemory's internal vector cache
* **core:** defensive copy of embedding `vector` before `onEmbeddingPersisted` hook to prevent adapter mutations
* **core:** sanitize VectorRanker errors before mirroring via `error.cause` (credential scrubbing)
* **core:** add `_notifyEmbeddingPersistedOrThrow` helper with configurable timeout for deletion hook reliability

### BREAKING CHANGES

* **core:** `forget()` now rethrows `onEmbeddingPersisted` hook failures instead of silently continuing. This ensures GDPR right-to-erasure compliance by preventing "forgotten" facts from remaining retrievable in external ANN indexes. Applications MUST handle deletion failures with retry or reconciliation queues. Set `forceDeleteIgnoreRankerHook: true` ONLY when the ANN backend is permanently decommissioned.
* **core:** `_doPrune()` awaits deletion hook before executing DELETE. Partial failures (some rows deleted, others failed) now throw `PrunePartialFailureError` with structured properties: `deleted` (number of successfully deleted rows), `failedAt` (fact ID where failure occurred), `remaining` (number of unprocessed rows), and `cause` (sanitized underlying error). Callers should catch this error type, access the structured properties for retry logic, log/queue failed rows, then resume or abort.

### Documentation

* **docs:** add comprehensive `SECURITY.md` with VectorRanker adapter security guidance (SQL injection, entity isolation, credential scrubbing, resource limits) and host application security best practices
* **docs:** add Security sections to root and core package READMEs covering input sanitization, data integrity, GDPR compliance, and VectorRanker security

# [3.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.6.0...v3.0.0) (2026-05-06)


### Bug Fixes

* address importDump mismatch flag and runReembed accuracy issues ([0e7eb5f](https://github.com/equationalapplications/expo-llm-wiki/commit/0e7eb5f53434f07e021f4832c581f926d4dd4b6b))
* address review — exportDump blobs, runReembed force, Float32 alignment, mismatch detection, WikiBusyOperation type ([ae04a33](https://github.com/equationalapplications/expo-llm-wiki/commit/ae04a332f5adb0f8a2c9932695fefba8e49b3713))
* address review-4231397290 — remove debug log, fix runReembed/canCache/blob-validation/importDump atomicity ([8c8f391](https://github.com/equationalapplications/expo-llm-wiki/commit/8c8f391080c70222f7b25a9d94c3228854a48b6a))
* apply review feedback — hybrid scoring, ReadOptions forwarding, runReembed hook, README corrections ([e7e8b84](https://github.com/equationalapplications/expo-llm-wiki/commit/e7e8b84ee8329c6f69bb01cf3c986ddb1d05c13d))
* clarify miniSearchScores safety, document options ref pattern in useMemoryRead ([01f3287](https://github.com/equationalapplications/expo-llm-wiki/commit/01f3287d47bcfdea7d9798f6786f8d559c2f8603))
* **core/react:** review 4228558241 — forget import guard, write() import skip, null maxResults/hybridWeight key ([1c5b0f6](https://github.com/equationalapplications/expo-llm-wiki/commit/1c5b0f668d67c4cec3e6a294c5d7aa24c18fb47e))
* **core:** add forget busy key — importDump throws when forget is in-flight ([bd68375](https://github.com/equationalapplications/expo-llm-wiki/commit/bd683751ef87273616a2492ef22a014e538227ea))
* **core:** add post-loop vectorCache flush in importDump to prevent stale-cache race ([4ecaa88](https://github.com/equationalapplications/expo-llm-wiki/commit/4ecaa885c353e435eeac81785fa54db6aa414b75))
* **core:** apply review 4230242346 — runReembed, runHeal cache, importDump blob, WikiBusyError docs, fastembed alias, README URLs ([d53eb0d](https://github.com/equationalapplications/expo-llm-wiki/commit/d53eb0d332d6fea7d4bd77bf6434387fa796004e))
* **core:** clamp non-finite hybridWeight; update README API label/comment ([f75b468](https://github.com/equationalapplications/expo-llm-wiki/commit/f75b4689e30f710965649f0d8e9beaccbe14ead5))
* **core:** clear stale embeddings on importDump failure; fix embedFact comment ([5b93563](https://github.com/equationalapplications/expo-llm-wiki/commit/5b93563dcf7988d5a05c5f148d98879cd47a9e54))
* **core:** runReembed() second vectorCache flush in finally so it runs on error too ([b2a2f40](https://github.com/equationalapplications/expo-llm-wiki/commit/b2a2f406025138c782ba7e072150ad244d22f2bd))
* **core:** scope import lock check globally, per-entity mismatch skip, fix stale mismatch before reconcile ([d563588](https://github.com/equationalapplications/expo-llm-wiki/commit/d5635888ac5f3b6a5a6f3b169949a63d85e9d34e))
* **core:** validate JSON array in parseEmbedding TEXT path; add non-numeric test ([bbbff8d](https://github.com/equationalapplications/expo-llm-wiki/commit/bbbff8d76f1fd0e6667f964231c33a56b40899d2))
* correct blob copy, import mismatch reconciliation, and runReembed test coverage ([181319c](https://github.com/equationalapplications/expo-llm-wiki/commit/181319ce74d1b63c77593b7c75844abea9c352dd))
* **docs:** address code review nits — JSDoc wording, hyphenation, cache eviction docs ([8190b8f](https://github.com/equationalapplications/expo-llm-wiki/commit/8190b8f67d736560ca60638a912fd6f009d6f7d7))
* double-invalidate cache in runReembed, fix flowcharts in core/expo READMEs, add cache boundary tests ([991b954](https://github.com/equationalapplications/expo-llm-wiki/commit/991b954b0438e34306241e9149bc816f34c876b8))
* forget busy-key for all mutators, chunk keyword-only IN queries, optimize Array.from, enable react tests ([778256f](https://github.com/equationalapplications/expo-llm-wiki/commit/778256f424c62e9360d626ce4bb1ea10f7bc6437))
* gate dimension promotion on full reconciliation, copy export blobs, widen embedding_blob type, add manifest-strip test, update spec breaking changes ([ac93915](https://github.com/equationalapplications/expo-llm-wiki/commit/ac93915f035d093ec3b2b56ffa2d35a2e654814f))
* global import lock for meta race, unembedded score in pure-semantic, revert version to 2.6.0 ([6cb5217](https://github.com/equationalapplications/expo-llm-wiki/commit/6cb5217f46d3bd7deef1475edcca0b74c2cabd5e))
* **importDump:** busy-key checks, move rebuildMiniSearch before embed loop, clear stale embeddings in UPDATE SQL ([41395dd](https://github.com/equationalapplications/expo-llm-wiki/commit/41395ddb43f16657d1f91f9ba7503f8b58201630))
* **integration:** fix prune timing bug and fastembed alias ([15aa85f](https://github.com/equationalapplications/expo-llm-wiki/commit/15aa85f3f0cc56062db33458101283d213d17338))
* **integration:** resolve test skipping by mocking fastembed and preserving embedding blobs ([8bcd0ca](https://github.com/equationalapplications/expo-llm-wiki/commit/8bcd0ca12aa10f5f5b2614293131911a4510babd))
* JSON-safe blob roundtrip, mixed-dim rejection, auto-force on mismatch, react force option ([acc9347](https://github.com/equationalapplications/expo-llm-wiki/commit/acc9347a6a2b093dc0bb11d92713c97a7a38721e))
* make DB spy assertion more robust with explicit destructuring and type checks ([4ff271c](https://github.com/equationalapplications/expo-llm-wiki/commit/4ff271c45ae9e4d5c3c9d9366560dd6374df0149))
* non-breaking MaintenanceResult, re-enable react hook tests, fix assertions ([068d53a](https://github.com/equationalapplications/expo-llm-wiki/commit/068d53aebe05a148e601dcb0b0951b0835e3addf))
* normalizeReadOptionsKey includes non-finite overrides; maxResults=0 skips embed ([7d0dd7e](https://github.com/equationalapplications/expo-llm-wiki/commit/7d0dd7eca65542a9649fa0bd79c24ce7bade1fb4))
* per-entity mismatch check, cosine clamp, README hook sig, spec return shape, skipExisting docs ([46c0556](https://github.com/equationalapplications/expo-llm-wiki/commit/46c055638b664dad16c258d9da74d2088a695682))
* preserve import blob dimensions, bump core to v3.0.0, clean docs examples ([9c6089d](https://github.com/equationalapplications/expo-llm-wiki/commit/9c6089dcb8595fcd5aa8bd1d284c4da3e871dcee))
* prevent dimension mismatch deadlock in importDump ([61f8658](https://github.com/equationalapplications/expo-llm-wiki/commit/61f8658177554380f6d49167a9dede1b9fba74fe))
* probe-based model-switch detection, partial-reconcile safety, reembed lock in write(), MiniSearch-before-embed order ([5115ecf](https://github.com/equationalapplications/expo-llm-wiki/commit/5115ecf9ce6a7b8d47a446544c858f0f7f68c7f5))
* re-embed all by default, Buffer JSON blobs, strip blobs from formatMemoryDump, preserve mixed-dim blobs ([f535713](https://github.com/equationalapplications/expo-llm-wiki/commit/f5357137041864e640306667690797f997dda4da))
* **react,core:** auto-refetch on options value change; clear importDump cache before embed loop ([44c5d61](https://github.com/equationalapplications/expo-llm-wiki/commit/44c5d6114631aae7322f23e0f0378c8325114b22))
* **react/docs:** revert react test re-enable; correct importDump() cache docs to per-entity ([ce84695](https://github.com/equationalapplications/expo-llm-wiki/commit/ce8469532d82feeac54faa6026dfe82f09037b83))
* **react:** normalize ReadOptions before stringifying; add importDump cache-invalidation test ([7657929](https://github.com/equationalapplications/expo-llm-wiki/commit/7657929b116c8cffa674d7d1a2fa3599172956d2))
* **react:** remove unnecessary eslint-disable from useMemoryRead effect ([b28b111](https://github.com/equationalapplications/expo-llm-wiki/commit/b28b111ecbe9232bb6a5a30050103a73e1a14807))
* **react:** stable options serialization — sort keys before JSON.stringify; update lifecycle docs ([31d6a64](https://github.com/equationalapplications/expo-llm-wiki/commit/31d6a644000fea3e00ce4469fbf04dac3fbd0d67))
* reconcile all stale vectors before clearing mismatch flag, restore runPrune < cutoff, clarify import blob and runReembed docs ([bc5ea70](https://github.com/equationalapplications/expo-llm-wiki/commit/bc5ea70a0895d63aba387a4bdbfea7693cda2f35))
* runReembed clears lastResult, zero-preFilterLimit safe SQL, js read() forwrds options, Expo README absolute URL ([02d03a0](https://github.com/equationalapplications/expo-llm-wiki/commit/02d03a035d80c1e8ab925d5188fb25b83cf37006))
* runReembed invalidates cache before loop, per-entity cache cap, no-refetch test, README flowchart/doc fixes ([6ca96ff](https://github.com/equationalapplications/expo-llm-wiki/commit/6ca96ffff2551ef2228163cf822f6aff26c8d28b))
* six retrieval-tuning review corrections ([65eaa78](https://github.com/equationalapplications/expo-llm-wiki/commit/65eaa788d4d302e53cec1d4b9cadcb8b57b8047b))
* skip mixed-dim storeEmbeddingDimension on import, rebuild MiniSearch before heal embed loop, deduplicate README runReembed example ([888644f](https://github.com/equationalapplications/expo-llm-wiki/commit/888644f5d9023d0af6536d1957a89b03833be4ed))
* strip embedding_blob from public outputs, record dim on blob import, fix docs/tests ([c32f339](https://github.com/equationalapplications/expo-llm-wiki/commit/c32f339782fe5e3158f0ed239c0343ae8393c787))
* **tests:** update vectorCache boundary tests to match actual caps, add BLOB adapter test, fix react README flowchart ([773ebef](https://github.com/equationalapplications/expo-llm-wiki/commit/773ebeffeec084a0f5d3fe2f2523904d70ad2296))
* tighten WikiMemory locking, vector cache bounds, and export/import embedding blob handling ([8c5431b](https://github.com/equationalapplications/expo-llm-wiki/commit/8c5431b3b7e2bc3d581778437d483e3a161e56a0))
* use act() instead of setTimeout in no-refetch test, remove duplicate README comment ([9defef1](https://github.com/equationalapplications/expo-llm-wiki/commit/9defef17e7a26adae5540354cbc487b656b0d289))
* use logic-based comment instead of line numbers for miniSearchScores invariant ([5839b96](https://github.com/equationalapplications/expo-llm-wiki/commit/5839b965bed9a4b767f6cc9e19eca2eaed0e5758))
* vector cache size cap, stronger tests, hybridWeight docs, README redeclaration fix ([5c08e59](https://github.com/equationalapplications/expo-llm-wiki/commit/5c08e598bfbb116ad0bd7f77e431c103e63198ee))


### Features

* **core:** add parseEmbedding utility, widen cosineSimilarity to ArrayLike ([7671dde](https://github.com/equationalapplications/expo-llm-wiki/commit/7671dde9ac7c0f6e75b160a89ac080feefa5d363))
* **core:** add ReadOptions per-call overrides to read() ([714d80c](https://github.com/equationalapplications/expo-llm-wiki/commit/714d80c62b42eb906dd398ef1687e8ec143cca35))
* **core:** add ReadOptions, WikiConfig.preFilterLimit/hybridWeight, embedding_blob schema and migration v3 ([21586fa](https://github.com/equationalapplications/expo-llm-wiki/commit/21586fac8dd6b263d1b9d1638420dbc3c63bf5ce))
* **core:** add vector cache and embedding_blob parsing to read() cosine path ([a84398e](https://github.com/equationalapplications/expo-llm-wiki/commit/a84398ec200085666ae53e169764dc96f993cd46))
* **core:** embedFact writes BLOB, clears TEXT; add blobEmbeddings tests ([dec46e2](https://github.com/equationalapplications/expo-llm-wiki/commit/dec46e230602f301d43ca1e857d3b4619b9239cb))
* **core:** implement hybridWeight scoring and hybridWeight:0 embed skip fast-path ([6e42621](https://github.com/equationalapplications/expo-llm-wiki/commit/6e42621699e3fc08117601eeee3fb26970a69996))
* **core:** implement preFilterLimit — MiniSearch pre-filter before cosine scan ([8d272b6](https://github.com/equationalapplications/expo-llm-wiki/commit/8d272b6346bdcd440c5f0c4cda626bf0711622a3))
* **core:** invalidate vector cache on all fact mutations; add vectorCache invalidation tests ([64762e8](https://github.com/equationalapplications/expo-llm-wiki/commit/64762e85b5c8fc934544e0269dd57356c5a9d6cc))


### BREAKING CHANGES

* **core:** WikiBusyOperation union now includes 'import' and 'forget'. TypeScript consumers that exhaustively switch on WikiBusyError.operation without a default arm must add cases for both new values or add a default arm to compile without errors.
* WikiBusyError.operation now includes 'import' and 'forget' in addition to the
previous five values. TypeScript consumers with exhaustive switches must add a default arm or
update to the new WikiBusyOperation type alias.

# [2.6.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.5.0...v2.6.0) (2026-05-05)


### Bug Fixes

* **ci:** resolve lockfile mismatch and remove private root from publish ([d21b341](https://github.com/equationalapplications/expo-llm-wiki/commit/d21b341ea98e0a6aba105a5db64dd8ff1db6ec63))
* tighten mutex assertion to WikiBusyError + operation; override tar to >=7 ([803137c](https://github.com/equationalapplications/expo-llm-wiki/commit/803137c57d3cae7ffab2e216067d5620341b0d70))
* update BLOB wording to dim-3 embeddings in maintenance test comments ([ceb10fe](https://github.com/equationalapplications/expo-llm-wiki/commit/ceb10fec403ea3ca5ef3e3de487377fef0a9b8b8))


### Features

* add root-level integration-test and benchmark scripts ([730aa5b](https://github.com/equationalapplications/expo-llm-wiki/commit/730aa5bfc9987d88f03beb9e3a3bc633366c7ee5))
* **integration:** add db, llm, and wiki test helpers ([aec5ab1](https://github.com/equationalapplications/expo-llm-wiki/commit/aec5ab11ad0eefb698eadb70df7554b37dcbd67e))
* **integration:** scaffold integration test package ([852c79d](https://github.com/equationalapplications/expo-llm-wiki/commit/852c79d0655de7b38e5834e6174bc332050b6c0e))

# [2.5.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.4.0...v2.5.0) (2026-05-04)


### Bug Fixes

* add reciprocal reembed conflict checks in runPrune() and ingestDocument() ([8f537f4](https://github.com/equationalapplications/expo-llm-wiki/commit/8f537f4a1f578dd7e7ecade32771461dcfcd8d01))
* address PR review feedback - embedding quality, read() correctness, locking, migrations, README ([c363347](https://github.com/equationalapplications/expo-llm-wiki/commit/c363347118fb7c22bc7ba4a393623f0f4adc0dea))
* **core:** cast MiniSearch filter result to access storeFields at runtime ([e56a692](https://github.com/equationalapplications/expo-llm-wiki/commit/e56a692c99ea2f5cb238231251f933e0d83d7e98))
* **core:** correct ALTER TABLE transaction comment in migration 2 ([6294131](https://github.com/equationalapplications/expo-llm-wiki/commit/6294131b2540ea8636a271d7697fdb9021a270b7))
* **core:** remove FTS5/synonymMap tests; update migration version assertions to v2 ([66f9046](https://github.com/equationalapplications/expo-llm-wiki/commit/66f9046b0c04981d0bee5ff79ffa26039a23adfc))
* detect embedding dimension mismatch in read() and fall back to MiniSearch ([e5d9b2f](https://github.com/equationalapplications/expo-llm-wiki/commit/e5d9b2f34664041a4d86b87caea82c5ecf79ec9f))
* entity/global runReembed() cross-check, two-phase embedding retrieval, strip embedding from bundle/LLM paths ([56b2a6b](https://github.com/equationalapplications/expo-llm-wiki/commit/56b2a6beac06662857852b05e0438bfef32e38f9))
* fix global prune check and add librarian/heal/ingest blocking in runReembed() ([a771ef2](https://github.com/equationalapplications/expo-llm-wiki/commit/a771ef209904534a994ba6bd0538bc52babd9ded))
* reconcile embedding_dimension after runReembed() completes ([8e72fd9](https://github.com/equationalapplications/expo-llm-wiki/commit/8e72fd9cb09ec9fc09b74822b9abeb033b2d7670))
* reject empty/invalid vectors in read() and embedFact() ([c3a2252](https://github.com/equationalapplications/expo-llm-wiki/commit/c3a2252223bc7c2d42c97952adcd29b5223992f6))
* use accurate type annotation for phase-2 full-row fetch in read() ([a421dcb](https://github.com/equationalapplications/expo-llm-wiki/commit/a421dcb94cee9421d5486099c8deb68054637193))
* validate embedding vectors before cosine scoring; add reembed guards to librarian/heal ([aff8d72](https://github.com/equationalapplications/expo-llm-wiki/commit/aff8d72a63df7d028056a1e1329bacccc75604b7))
* validate queryVec from embed(); update onRetrievalFallback docs ([468300b](https://github.com/equationalapplications/expo-llm-wiki/commit/468300b168c4f2cbe0c432e15411daf9bc515dec))


### Features

* **core:** add cosineSimilarity utility with tests ([4b718e5](https://github.com/equationalapplications/expo-llm-wiki/commit/4b718e57ce88a05f8a9afd42fde8f0c9d17cc186))
* **core:** add embed/onRetrievalFallback to types; add minisearch dep ([4ffec9f](https://github.com/equationalapplications/expo-llm-wiki/commit/4ffec9f061d3135a806b15c77fc3287316a08418))
* **core:** add embedFact and storeEmbeddingDimension private methods ([5771424](https://github.com/equationalapplications/expo-llm-wiki/commit/577142487764e55c0c4840530bebc9f72c792a83))
* **core:** add MiniSearch field and rebuildMiniSearchIndex to WikiMemory ([ec1ee96](https://github.com/equationalapplications/expo-llm-wiki/commit/ec1ee9627f0b5481de0857f1f86e606c8c53f82a))
* **core:** add runReembed() public method with concurrency guard ([5c8faad](https://github.com/equationalapplications/expo-llm-wiki/commit/5c8faad1bae491a0d48411c23c6ed07b2d7c465a))
* **core:** remove FTS5 schema; add embedding column; migration 2 ([1fa4ac8](https://github.com/equationalapplications/expo-llm-wiki/commit/1fa4ac8e84664a424bba31842ada82c8ca588207))
* **core:** replace FTS5 read() with cosine similarity + MiniSearch fallback ([4b101f8](https://github.com/equationalapplications/expo-llm-wiki/commit/4b101f8f333914e508a1e9b04b1559fadf76c82a))
* **core:** wire embed+MiniSearch rebuild into ingest, importDump, forget, prune ([5c37db8](https://github.com/equationalapplications/expo-llm-wiki/commit/5c37db8b6bf6a74b9578bbd38b9204f335dc4742))
* **core:** wire embed+MiniSearch rebuild into setup, librarian, heal ([a430a3a](https://github.com/equationalapplications/expo-llm-wiki/commit/a430a3a228955349e5e86cdbe9eb54d1c039e06b))

# [2.4.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.3.0...v2.4.0) (2026-05-02)


### Bug Fixes

* ./react entrypoint re-exports @eq/wiki-expo; remove @eq/wiki-react optional peer ([a2c85e3](https://github.com/equationalapplications/expo-llm-wiki/commit/a2c85e3b4d2ba3a0a21325b7d84d683d7b9c4ada))
* address code review issues [#1](https://github.com/equationalapplications/expo-llm-wiki/issues/1)-5 (round 2) ([dc142f2](https://github.com/equationalapplications/expo-llm-wiki/commit/dc142f2ea18eb081d933646b8511c7e81ff11bdf)), closes [#1-5](https://github.com/equationalapplications/expo-llm-wiki/issues/1-5)
* address code review issues [#1](https://github.com/equationalapplications/expo-llm-wiki/issues/1)-6 ([1317e56](https://github.com/equationalapplications/expo-llm-wiki/commit/1317e56b09befc8ed7bb538d0a1fc5e53365901f)), closes [#1-6](https://github.com/equationalapplications/expo-llm-wiki/issues/1-6) [#6](https://github.com/equationalapplications/expo-llm-wiki/issues/6)
* address pr review issues [#1](https://github.com/equationalapplications/expo-llm-wiki/issues/1)-6 (adapter claims, type fields, react re-export, examples) ([e3111c3](https://github.com/equationalapplications/expo-llm-wiki/commit/e3111c3e2b5253306c0e6390a56cd6d69d64dd65)), closes [#1-6](https://github.com/equationalapplications/expo-llm-wiki/issues/1-6)
* address review feedback - expo re-exports react hooks, correct README examples ([0a2020b](https://github.com/equationalapplications/expo-llm-wiki/commit/0a2020ba20440e81ac4644bdf77bf122b9715ef2))
* backward-compat createWiki, optional react peer, full hook tests, fix vitest glob ([6ec8825](https://github.com/equationalapplications/expo-llm-wiki/commit/6ec882568ef19944f4bdfa25ee9d97c3837ba056))
* **ci:** clarify shell var expansion in workspace publish step ([c4a255e](https://github.com/equationalapplications/expo-llm-wiki/commit/c4a255e4d09ca1e03b3665b74c2a1eada51d947c))
* **ci:** include workspace versions in release tag; add expo adapter tests ([53af260](https://github.com/equationalapplications/expo-llm-wiki/commit/53af2602daad8040613464969dae20c7dfed7bfe))
* **ci:** publish all workspace packages in release workflow ([f8586cc](https://github.com/equationalapplications/expo-llm-wiki/commit/f8586ccb6e44eca990dd881b04ebffc61aa0df6f))
* **ci:** publish packages in dependency order, fix quoting, fix react peer ([aebc1b2](https://github.com/equationalapplications/expo-llm-wiki/commit/aebc1b2e55721845894c810547eab99303cb9b1a))
* clean up workspace root package.json ([140fd7e](https://github.com/equationalapplications/expo-llm-wiki/commit/140fd7e3b1780455645e7cebe3d4434ec6d0658c))
* **core:** align dep versions and fix tsconfig rootDir conflict ([18ea207](https://github.com/equationalapplications/expo-llm-wiki/commit/18ea207e199f98a04a3bd6bf66f563fd5faf1183))
* **core:** remove expo-sqlite references from test suite ([2a73b20](https://github.com/equationalapplications/expo-llm-wiki/commit/2a73b200067b1fc92ebdedbdf5468e301ec6088c))
* decouple ./react from expo, fix README heading and sourceRef examples ([0bbb493](https://github.com/equationalapplications/expo-llm-wiki/commit/0bbb493bdf2009a6b22f27c623987c22267dfa00))
* disable React hook tests due to vitest 4.1.5 + React 19 + jsdom incompatibility ([b6366e5](https://github.com/equationalapplications/expo-llm-wiki/commit/b6366e5f47a1d0331da14211944de71cd14209cc))
* expo/factory subpath for React-free createWiki, README headings, vitest env isolation ([31ec862](https://github.com/equationalapplications/expo-llm-wiki/commit/31ec86203c4163dfc9a60bf84436277245950eaf))
* **expo:** remove type casts from withTransactionAsync adapter ([4f3cb90](https://github.com/equationalapplications/expo-llm-wiki/commit/4f3cb905e5762dacc9ce8a435da311fbcbc6249d))
* extract RELEASE_VERSION once with empty-string guard in publish step ([276ef62](https://github.com/equationalapplications/expo-llm-wiki/commit/276ef62b881e0dd4625f79b5869787b9f77a70c0))
* generateText return in expo README; move @eq/wiki-react to optional peerDep ([44143bd](https://github.com/equationalapplications/expo-llm-wiki/commit/44143bdc3a09ac341cfb0a00e07bf1c1da7a88da))
* narrow ./react subpath to React hooks only; fix release version from git tag ([cb39f32](https://github.com/equationalapplications/expo-llm-wiki/commit/cb39f32fa8e160549ee08bbe1f6db6bf8bba2d8a))
* patch on-disk package.json version to RELEASE_VERSION before pnpm publish ([7f15ae3](https://github.com/equationalapplications/expo-llm-wiki/commit/7f15ae3660a8489d883c91eb4e76151767006ea7))
* react README setup example, root entry React isolation, add react hook tests ([f87599c](https://github.com/equationalapplications/expo-llm-wiki/commit/f87599c135d075c82808811d9cc80e25a43675dd))
* **react:** put types first in exports field for Node16 compat ([b40b63d](https://github.com/equationalapplications/expo-llm-wiki/commit/b40b63d80835aee2c008f52b4ead4401cd3d718b))
* readme doc fixes and release workflow pnpm upgrade ([9bf50d1](https://github.com/equationalapplications/expo-llm-wiki/commit/9bf50d1c971741f504b494108505593d02fc17f8))
* remove runtime deps from workspace root ([d26dead](https://github.com/equationalapplications/expo-llm-wiki/commit/d26dead3d3d6463197a1eff938156daf1f259d6c))
* use sql.js getRowsModified() in runAsync adapter example ([83d3dfd](https://github.com/equationalapplications/expo-llm-wiki/commit/83d3dfd8b9b85102336bc6dd68abc946f46f507a))


### Features

* **core:** add SQLiteAdapter interface and core types ([d728921](https://github.com/equationalapplications/expo-llm-wiki/commit/d728921de1c66ce437fe0c235132ed5b3cea712f))
* **core:** add utils and index — @eq/wiki-core buildable ([8825405](https://github.com/equationalapplications/expo-llm-wiki/commit/882540509cc64ea36d7158f9a1e3971d630afc0f))
* **core:** move db schema and migrations to @eq/wiki-core ([445f437](https://github.com/equationalapplications/expo-llm-wiki/commit/445f437fc66149716a7d653823618a39abfa71b3))
* **core:** move WikiMemory to @eq/wiki-core with SQLiteAdapter ([9b0481f](https://github.com/equationalapplications/expo-llm-wiki/commit/9b0481f7552013b1053eb32e1e1d86ac4e4a9630))
* **expo:** add @eq/wiki-expo with expo-sqlite adapter ([6c5fa8f](https://github.com/equationalapplications/expo-llm-wiki/commit/6c5fa8faedfd7beb850e0cb19103ce0f9ac8688b))
* make root a backward-compat alias pointing to workspace packages ([bc4c6a7](https://github.com/equationalapplications/expo-llm-wiki/commit/bc4c6a7bcbb2ed346e88d6de55c48e58f9fb0c45))
* **react:** add @eq/wiki-react hooks package ([2ed2727](https://github.com/equationalapplications/expo-llm-wiki/commit/2ed2727cf370d0685071bbc7855204b884970e63))

# [2.3.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.2.0...v2.3.0) (2026-05-01)


### Bug Fixes

* address code review feedback on v2.2.0 ([b3da2e6](https://github.com/equationalapplications/expo-llm-wiki/commit/b3da2e678eac84901a23a93aac27a99473368eca))
* derive CURRENT_SCHEMA_VERSION from MIGRATIONS and assert strictly-increasing order ([d1f3a87](https://github.com/equationalapplications/expo-llm-wiki/commit/d1f3a87832b20ecb7e39e1bb0bf328136667792f))
* indent multi-line body/description/summary continuation lines in markdown renders ([836bab4](https://github.com/equationalapplications/expo-llm-wiki/commit/836bab4fbec333167f9f7eeb0945edde27c93792))
* **package:** use npx tsc in typecheck script to avoid global tsc v4 ([49562a0](https://github.com/equationalapplications/expo-llm-wiki/commit/49562a0b77ebf6e34839262c07cc03cd3fa043f3))
* re-export MaintenanceResult from src/react/index.ts barrel ([9a424db](https://github.com/equationalapplications/expo-llm-wiki/commit/9a424db11c57c54f7ae10fd4051017fec21b8b37))
* remove redundant npx from typecheck script ([0d4c391](https://github.com/equationalapplications/expo-llm-wiki/commit/0d4c391439f4b95bd3b4a994a1d04ef9f24f00d4))
* **test:** disambiguate indexOf for priority tie-break; suppress moduleResolution deprecation warning ([921d56d](https://github.com/equationalapplications/expo-llm-wiki/commit/921d56d1915bf4a17ec113c1bba5abf422bceec9))
* **tsconfig:** upgrade moduleResolution to node16 ([364a9b3](https://github.com/equationalapplications/expo-llm-wiki/commit/364a9b3299a6dd429819af67e110ac28216809fb))
* **tsconfig:** use moduleResolution bundler for ESNext/Expo compatibility ([1f5c998](https://github.com/equationalapplications/expo-llm-wiki/commit/1f5c998c250583b66f1de36598d63bd40aaa4b4b))
* update sourceHash error message and validate runPrune option values ([4a0f4c2](https://github.com/equationalapplications/expo-llm-wiki/commit/4a0f4c20d7e4b9ca2422166b0b4b49836e4726e4))
* use undefined instead of void in MaintenanceResult discriminated union ([05f7fc4](https://github.com/equationalapplications/expo-llm-wiki/commit/05f7fc4322e1ff5cad034d57bed89beb8aa09f3b))
* WikiBusyError reports blocking operation, not requested operation ([827e7f8](https://github.com/equationalapplications/expo-llm-wiki/commit/827e7f8031514847d1d6f773a72fe5847c41af93))


### Features

* **db:** add meta table and migration registry; refactor setup() to version-driven migrations ([fa70c22](https://github.com/equationalapplications/expo-llm-wiki/commit/fa70c2286bb0642b92679f8dfdf639826677ea03))
* **react:** add useWikiHasChanged hook; extend useWikiMaintenance with runPrune ([c01a8f0](https://github.com/equationalapplications/expo-llm-wiki/commit/c01a8f0ed71c17ddb53ab3e3ad3cc9ed59a15890))
* **utils:** add formatContext for LLM prompt injection ([0a44f6e](https://github.com/equationalapplications/expo-llm-wiki/commit/0a44f6ee66aec38aa0fd4afce4b1b1dd956848e9))
* validate maxFacts/maxTasks/maxEvents in formatContext; throw for negative/non-finite values ([9793e25](https://github.com/equationalapplications/expo-llm-wiki/commit/9793e25e5b9bf8dada4d1588563b942a8568134f))
* **wiki:** add hasChanged() for skip-ingest on unchanged sources ([d1e2899](https://github.com/equationalapplications/expo-llm-wiki/commit/d1e28996fca8e2eb5dabf655ea4f300e6af96798))
* **wiki:** add runPrune() for hard-delete of aged soft-deleted rows and events ([db22dd4](https://github.com/equationalapplications/expo-llm-wiki/commit/db22dd49fdeb7fdbdbb0eb56626c5a8277ffec62))

# [2.2.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.1.0...v2.2.0) (2026-05-01)

### Features

* **utils:** add `formatContext(bundle, options?)` for LLM prompt injection with confidence/recency/access-count ranking
* **wiki:** add `hasChanged(entityId, sourceRef, sourceHash)` to skip re-ingest of unchanged documents
* **wiki:** add `runPrune(entityId, options?)` to hard-delete aged soft-deleted entries/tasks and old events; activates previously dead `pruneEventsAfter` config key
* **db:** schema versioning via `{prefix}meta` table; migrate porter rebuild to numbered migration registry
* **react:** add `useWikiHasChanged` hook
* **react:** extend `useWikiMaintenance` with `runPrune`; `lastResult` now carries `{ entries, tasks, events }` counts after a prune
* **types:** add `FormatContextOptions`, `pruneRetainSoftDeletedFor` config key, extend `WikiBusyError` operation union with `'prune'`

### Bug Fixes

* **wiki:** `runPrune` used `SELECT COUNT` + conditional `DELETE` per table; replaced with single `DELETE` using `result.changes` — eliminates 3 extra round-trips and closes a soft-delete/hard-delete race between the two statements
* **wiki:** prune lock was one-way; `runLibrarian`, `runHeal`, auto-librarian, and `ingestDocument` now block when a prune is active for the same entity, making the mutex fully bidirectional
* **utils:** `formatContext` plain mode emitted no section labels, making facts/tasks/events indistinguishable; restored `KNOWN FACTS:` / `OPEN TASKS:` / `RECENT EVENTS:` headings
* **utils:** `formatContext` markdown mode lacked blank lines between `## Memory` and each `###` section; blank line separators restored
* **utils:** `Date.now()` was called inside the fact sort comparator (O(N log N) times); captured once before sort

### Internal

* **tsconfig:** `moduleResolution` flipped from `node` to `bundler` to support `import type * as SQLite` from `expo-sqlite`

# [2.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.0.2...v2.1.0) (2026-05-01)


### Bug Fixes

* align FTS rebuild to match trigger behavior; drop lint from plan; clean imports ([e7ed13f](https://github.com/equationalapplications/expo-llm-wiki/commit/e7ed13fa083fd9931651b1b602a73c12bf72eaa6))
* **import:** deduplicate synonym values; batch-load updated_at for LWW; cache after write for intra-bundle dupes ([23d3004](https://github.com/equationalapplications/expo-llm-wiki/commit/23d300434fdad9ae770e0edd9514b20571fa68ef))
* **import:** guard LWW updated_at against NaN/non-finite; add regression tests ([84ce5e9](https://github.com/equationalapplications/expo-llm-wiki/commit/84ce5e96d76c6129f8eb753a22cddee98599394b))
* normalize updated_at once per row; persist safe value (0) not NaN to DB ([5de01b3](https://github.com/equationalapplications/expo-llm-wiki/commit/5de01b32a53bc0fd766e622f165c9bb28678d733))
* sanitize synonym values via normalizeTokens; guard with Array.isArray and typeof string ([f8de488](https://github.com/equationalapplications/expo-llm-wiki/commit/f8de488fc868f65e13ebc28000f0eb225e7be1e6))
* **setup:** use regex for porter tokenizer detection to prevent false positives ([3a076c1](https://github.com/equationalapplications/expo-llm-wiki/commit/3a076c13f140af5a9a96fa7bdf71de86243b0375))


### Features

* **fts:** add porter tokenizer to entries_fts ([8e03fa7](https://github.com/equationalapplications/expo-llm-wiki/commit/8e03fa760e4a656b2b101d5ebe8ede7e52786817))
* **import:** row-level LWW merge for facts and tasks by updated_at; lock event append-only dedup contract ([7a8b77e](https://github.com/equationalapplications/expo-llm-wiki/commit/7a8b77e0d5ef5f874d5e72545fc941a3912a0226))
* **search:** synonymMap expansion with 12-token cap ([c2a877a](https://github.com/equationalapplications/expo-llm-wiki/commit/c2a877aab335843f56c6d16f3e4ba375e7bd3614))
* **setup:** rebuild pre-porter FTS5 table inside transaction ([aac7e8b](https://github.com/equationalapplications/expo-llm-wiki/commit/aac7e8bbceac884cc24129d96fb83e13eb2e40fd))
* **types:** add WikiConfig.synonymMap ([fde85e8](https://github.com/equationalapplications/expo-llm-wiki/commit/fde85e8f37213109314937e60d200726e45f3075))


### Performance Improvements

* break synonym inner loop when pushNormalized returns false (cap reached) ([2b2b7f0](https://github.com/equationalapplications/expo-llm-wiki/commit/2b2b7f029b17a84e88a82b60348d3a904b3c2f9a))
* use pushNormalized return value to skip synonym lookup when cap reached ([b8d21f9](https://github.com/equationalapplications/expo-llm-wiki/commit/b8d21f9b9ec74fefff8e5e334d49af4d10384184))

## [2.0.2](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.0.1...v2.0.2) (2026-04-30)


### Bug Fixes

* add registry to publishConfig ([386aff2](https://github.com/equationalapplications/expo-llm-wiki/commit/386aff2df6bcd114c5f3f57b49b0796633147760))
* **ci:** add explicit repositoryUrl to semantic-release config ([4a5d07d](https://github.com/equationalapplications/expo-llm-wiki/commit/4a5d07d602cf9c610801fa7607a578405973fbc2))
* **ci:** retrigger release with updated NPM_TOKEN ([17556c7](https://github.com/equationalapplications/expo-llm-wiki/commit/17556c70b1c91a638158eae07ed1e48ed02babbd))

## [2.0.1](https://github.com/equationalapplications/expo-llm-wiki/compare/v2.0.0...v2.0.1) (2026-04-30)


### Bug Fixes

* **ci:** pass NPM_TOKEN to semantic-release publish step ([752fdd9](https://github.com/equationalapplications/expo-llm-wiki/commit/752fdd93c023a5df8d611ca760bfe66df4551997))

# [2.0.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v1.1.0...v2.0.0) (2026-04-30)


### Bug Fixes

* add cross-entity collision warnings, fix comment accuracy ([7bf0b04](https://github.com/equationalapplications/expo-llm-wiki/commit/7bf0b0493e60f8ed2d36b56928d4ec581c374cab))
* auto-heal mutex, full event export, useWikiExport hook contract ([2f99606](https://github.com/equationalapplications/expo-llm-wiki/commit/2f99606f7c2c6c44a5872948dfd9a31129feba2e))
* coerce fact.tags to array before JSON.stringify in importDump ([f795a6d](https://github.com/equationalapplications/expo-llm-wiki/commit/f795a6d2bbe3e912de87064a664ae5250cf61691))
* correct reserved-chars comment to ~20, document merge-skips-soft-deleted intent ([11067cf](https://github.com/equationalapplications/expo-llm-wiki/commit/11067cf5e6888b6d62168603da1038acdcb7ba12))
* exportDump concurrency limit, importDump PK safety, 64-bit shortHash, filename length cap ([fabeb50](https://github.com/equationalapplications/expo-llm-wiki/commit/fabeb507f3d1eb5948c237c5d796db62579a54d4))
* move MockSQLiteDatabase inside vi.mock factory, use dynamic imports for WikiMemory ([b8d10d3](https://github.com/equationalapplications/expo-llm-wiki/commit/b8d10d3cabbd1f5dd4eee88e9385c7e1bce98c05))
* remove chunkText public export, clamp chunkOverlap, expand expo-sqlite peer range ([8ac595c](https://github.com/equationalapplications/expo-llm-wiki/commit/8ac595cddc244e4ce89db149e95744e2115838c3))
* use slice().reverse() to avoid mutating DB result array ([9345228](https://github.com/equationalapplications/expo-llm-wiki/commit/9345228c70596e2e7dff10e9b6ee9255fd99e8a8))
* **wiki:** abort withConcurrency on first error, normalize chunkConcurrency ([6a23781](https://github.com/equationalapplications/expo-llm-wiki/commit/6a237818719044ed0852f0b9a15443ad0eb50449))
* **wiki:** getEntityStatus key scanning and exportDump ordering ([7eefeed](https://github.com/equationalapplications/expo-llm-wiki/commit/7eefeeddfeeb1e75e988864130aab9f626b32163))


### Documentation

* add badges, update defaults, and attribution footer ([765b54c](https://github.com/equationalapplications/expo-llm-wiki/commit/765b54c81c38c1d276f15b321f8a66d7aef391d4))


### Features

* **react:** add useWikiExport hook ([b5a6f00](https://github.com/equationalapplications/expo-llm-wiki/commit/b5a6f00829ed2260c78798605d1ea4b13aab5542))
* **wiki:** add chunkText helper with paragraph-first splitting and overlap ([57e228e](https://github.com/equationalapplications/expo-llm-wiki/commit/57e228e095b521be548836823d361f223fc64727))
* **wiki:** add formatMemoryDump pure helper ([3f6e72a](https://github.com/equationalapplications/expo-llm-wiki/commit/3f6e72a0fe90daa8e04b08d445dd5eb26fde5e4c))
* **wiki:** add getEntityStatus snapshot ([b0c7b16](https://github.com/equationalapplications/expo-llm-wiki/commit/b0c7b16ad1d114d9eb05260514dc1c16b7173391))
* **wiki:** add importDump method ([12a39db](https://github.com/equationalapplications/expo-llm-wiki/commit/12a39db2fd381d64fc9caafeca204069933877b6))
* **wiki:** add MemoryDump type and exportDump method ([995bc75](https://github.com/equationalapplications/expo-llm-wiki/commit/995bc75f0b57ec3e97cd206c5b67ab57462aab39))
* **wiki:** add type definitions and prompt annotations ([03a625a](https://github.com/equationalapplications/expo-llm-wiki/commit/03a625a34e95efe56971c70923b7d5a3df78ab2d))
* **wiki:** add WikiConfig.chunkOverlap ([52ebe12](https://github.com/equationalapplications/expo-llm-wiki/commit/52ebe122b4bde0b7ee2f0925eca9edd5c8b19d9b))
* **wiki:** parallel ingest, chunkText integration, cross-chunk dedup, ingest job guard ([58b7357](https://github.com/equationalapplications/expo-llm-wiki/commit/58b73576a27000228446c67fbbc742eee19927d7))
* **wiki:** raise fact body budget 200 -> 800 chars ([a89b596](https://github.com/equationalapplications/expo-llm-wiki/commit/a89b59625f5b25e568def2ab45aed829e687718c))
* **wiki:** split librarian/heal mutex keys, add WikiBusyError ([6956182](https://github.com/equationalapplications/expo-llm-wiki/commit/6956182e2f9e39afbe7cf43ed431af81b384b78b))


### BREAKING CHANGES

* runLibrarian() and runHeal() now throw WikiBusyError when a run is already active for that entity and operation, instead of silently returning.

# [1.1.0](https://github.com/equationalapplications/expo-llm-wiki/compare/v1.0.0...v1.1.0) (2026-04-30)


### Bug Fixes

* **db:** fix backslash JS escape in source_ref migration SQL ([bae3306](https://github.com/equationalapplications/expo-llm-wiki/commit/bae3306d5a6189f0a34c591d396dad6fdd8dcae7))
* **db:** improve migration comment clarity in setupDatabase ([bc09984](https://github.com/equationalapplications/expo-llm-wiki/commit/bc099844655157bafbcc9af1654e3bc00e6f1aa8))
* **db:** migrate existing source_ref values on setup to match normalizeSourceRef ([32b855d](https://github.com/equationalapplications/expo-llm-wiki/commit/32b855d02ca8a57248df65f307f49bfa74c7fe34))
* **deps:** bump react to 19, add expo/react-native dev deps ([d1e854d](https://github.com/equationalapplications/expo-llm-wiki/commit/d1e854d5258025aa6df06b99c3f0bf6dede28699))
* ensure scoped package publishes to npm ([d58aa66](https://github.com/equationalapplications/expo-llm-wiki/commit/d58aa6621fad1e8485c26fbf279fbc42e88b3e51))
* **hooks:** rethrow errors in useWikiMaintenance runLibrarian/runHeal ([1cb4787](https://github.com/equationalapplications/expo-llm-wiki/commit/1cb47877325d354b0b3bf1061f6352878a561c90))
* **ingest:** include actual type in documentChunk validation error message ([04c69e1](https://github.com/equationalapplications/expo-llm-wiki/commit/04c69e1f44776415075edcc810ccb64748177710))
* **ingest:** validate documentChunk is a string before chunking loop ([e1c5401](https://github.com/equationalapplications/expo-llm-wiki/commit/e1c5401d23ac33af30c1724107c9725223bc42aa))
* update parseJsonResponse errors and README sourceRef normalization notes ([22f9252](https://github.com/equationalapplications/expo-llm-wiki/commit/22f925268a1cddb58b11dcd30f4aa922eb5a7cf7))
* use Array.isArray guards for LLM result arrays; add string check to normalizeSourceHash ([b63eb8b](https://github.com/equationalapplications/expo-llm-wiki/commit/b63eb8b9f03eebf1b08ca32a9fb2955dda5265ba))
* widen normalizeSourceHash param to unknown to match runtime validation ([369afeb](https://github.com/equationalapplications/expo-llm-wiki/commit/369afebf3b12ac6a005a0cabf90b90c7069a2b6a))
* **wiki:** address PR review feedback on memory hardening ([b9e57c7](https://github.com/equationalapplications/expo-llm-wiki/commit/b9e57c78495245ec5559c8a6c51b4da39d4a8747))
* **wiki:** address second PR review feedback ([6f3df98](https://github.com/equationalapplications/expo-llm-wiki/commit/6f3df98faf8625471f28aa28ebe43e149c8ae85f))
* **wiki:** align normalizeSourceRef to allowlist and migrate existing rows via JS ([d8a5a4b](https://github.com/equationalapplications/expo-llm-wiki/commit/d8a5a4b92a87675c67586f6a812157b2a8d2b446))
* **wiki:** align normalizeSourceRef with hardening spec ([1b2d6a0](https://github.com/equationalapplications/expo-llm-wiki/commit/1b2d6a0e887d0662942312763332ef56423eeb4f))
* **wiki:** apply PR hardening review feedback ([b0c9992](https://github.com/equationalapplications/expo-llm-wiki/commit/b0c9992a235d3daa59a8c836ebeba93cdd23d60e))
* **wiki:** fix chunking boundary, execute return types in hooks ([4a5afc2](https://github.com/equationalapplications/expo-llm-wiki/commit/4a5afc2695eecda49cae74f84a9b1c30bfbcd12a))
* **wiki:** fix GLOB pattern to include space in allowlist; use per-row timestamp ([78150a1](https://github.com/equationalapplications/expo-llm-wiki/commit/78150a1d46f8049bd983f9f4be2b6fa98d022771))
* **wiki:** merge duplicate safeSlice into single implementation ([5d2f926](https://github.com/equationalapplications/expo-llm-wiki/commit/5d2f926d67c2261a099916227bf8eff40dda500f))
* **wiki:** move hyphen to end in GLOB class; wrap migration updates in transaction ([70898d2](https://github.com/equationalapplications/expo-llm-wiki/commit/70898d24b25ff3b2b66e5c244896dd281460a1d5))
* **wiki:** remove definite assignment assertions in parseJsonResponse ([56664ca](https://github.com/equationalapplications/expo-llm-wiki/commit/56664ca8241dd07dc5ec7a554f5ab69415a55723))
* **wiki:** use stack-based JSON extraction in parseJsonResponse to handle trailing braces ([9f48747](https://github.com/equationalapplications/expo-llm-wiki/commit/9f4874703a515717aa0a4820d2ba5d18372e8e7d))
* **wiki:** use unambiguous [^-A-Za-z0-9._ ] GLOB char class for migration pre-filter ([0b7292d](https://github.com/equationalapplications/expo-llm-wiki/commit/0b7292d6611512b6c5db794694ca416bf2f3232f))


### Features

* implement memory hardening spec ([c37c22b](https://github.com/equationalapplications/expo-llm-wiki/commit/c37c22bfd6c7b6727663b76a0f6252d62dbf36d6))


### Performance Improvements

* **wiki:** add WHERE pre-filter to source_ref migration to avoid scanning all rows ([d84dc13](https://github.com/equationalapplications/expo-llm-wiki/commit/d84dc13cc4ab18b1a9d0d5aeb9d5bac423b1fa12))
