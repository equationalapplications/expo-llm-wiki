# graphrag-core reads schema v20 by the OKF v0.3 rules — ledger

In flight: task 7 (okf-profile doc fold)

- [x] 1. Test DDLs gain `stale_after_raw` and `okf_extra` (§5) — evidence: c09fb739; controller gate 2026-12-04: `cargo test --locked` RC=0 (136 passed, 0 failed across 9 suites), `cargo run --locked --example proof` RC=0, `cargo run --locked --bin bench-traversal` RC=0
- [x] 2. Helper port in `okf.rs` (§1, tests 0-5) — evidence: 8cc974d5 + controller fmt fixup 75860f58; controller gate 2026-12-04: `cargo test --locked --lib okf` RC=0 (54 passed, 14 filtered), full `cargo test --locked` RC=0 (167 passed, 0 failed), `cargo fmt --check` RC=0 after fixup
- [x] 3. Mapper port in `hydrate.rs` (§2, tests 6-11, 13) — evidence: tests 50423e07 + impl 46b7866b + fmt fixup; RED gate at 50423e07: 15 passed / 8 FAILED (blob_stale_after_reads_stale_without_value, actor_row_counts_only_events_at_or_after_updated_at, empty_generated_by_restricts_and_null_stays_sticky, empty_stale_after_raw_reads_stale, non_finite_real_stale_after_reads_stale_without_value, raw_only_stale_after_reads_stale_at_every_clock, stale_after_raw_overrides_future_stale_after, text_stale_after_reads_stale_without_value); null_verified_element_under_restriction_does_not_panic keep-passing. GREEN gate after 46b7866b: hydrate_tests 23/23, full `cargo test --locked` 176/176 RC=0, fmt clean after fixup. Discrepancy note: invalid-UTF-8 TEXT in stale_after_raw/generated_by would panic via rusqlite Value conversion — outside the spec's enumerated input classes (spec lines 81/218 scope no-panic to listed storage classes/vectors); pre-existing behavior for stale_after; flagged for the review rung.
- [x] 4. Schema check, warnings removed, crate README (§3, §4, tests 14-15) — evidence: tests be1166bf + impl 2e18e919; RED gate at be1166bf: missing_stale_after_raw_fails_without_mutation FAILED (9 passed/1 failed), missing_okf_extra_passes keep-passing. GREEN gate after 2e18e919: lifecycle_tests 10/10, full `cargo test --locked` 178/178 RC=0, proof RC=0, bench RC=0, `cargo fmt --check` RC=0 (no fixup), divergence grep prints nothing
- [x] 5. Generator scenario and fixture (§6.1, §6.2, tests 16-17) — evidence: 4ad0b494; update-mode run touched only okf_v03_read_rules.json; fixture expectedNodeIds [a, confirmed, reverified, sticky, rewritten, raw] and 6 projections match §6 table (controller spot-check: anchor isStale=false/unverified); test 16 default-mode drift passes; test 17 (manual): fixture moved aside → drift-assertion failure, NOT ENOENT; sha256 restore byte-exact (187ccab6…); controller core-suite gate 283/283 files, 3771/3771 tests EXIT=0
- [x] 6. Rust replays of the new fixture (§6.3, test 12) — evidence: 6fd1b015; controller gate: hydrate_tests 24/24, walk_tests 28/28, full `cargo test --locked` 180/180 RC=0, `cargo fmt --check` RC=0 (no fixup) — Rust replay matches the TS-generated fixture first try
- [ ] 7. OKF profile doc: raw-only downgrade note (§7) — evidence: <commit SHA; grep results>
- [ ] 8. Full gate run — evidence: <cargo three-command results; drift check; `pnpm test` result; CI run link>
- [ ] 9. Cleanup commit: Status Implemented, plan and ledger deleted — evidence: <recorded in the PR thread, because this commit deletes the ledger>
- [ ] 10. Ready flip: `gh pr ready 509` — evidence: <recorded in the PR thread>

## Discrepancies

