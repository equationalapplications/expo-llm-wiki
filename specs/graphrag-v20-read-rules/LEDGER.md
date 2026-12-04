# graphrag-core reads schema v20 by the OKF v0.3 rules — ledger

In flight: task 3 (hydrate.rs mapper port)

- [x] 1. Test DDLs gain `stale_after_raw` and `okf_extra` (§5) — evidence: c09fb739; controller gate 2026-12-04: `cargo test --locked` RC=0 (136 passed, 0 failed across 9 suites), `cargo run --locked --example proof` RC=0, `cargo run --locked --bin bench-traversal` RC=0
- [x] 2. Helper port in `okf.rs` (§1, tests 0-5) — evidence: 8cc974d5 + controller fmt fixup 75860f58; controller gate 2026-12-04: `cargo test --locked --lib okf` RC=0 (54 passed, 14 filtered), full `cargo test --locked` RC=0 (167 passed, 0 failed), `cargo fmt --check` RC=0 after fixup
- [ ] 3. Mapper port in `hydrate.rs` (§2, tests 6-11, 13) — evidence: <commit SHA; `cargo test --locked --test hydrate_tests` and full suite results>
- [ ] 4. Schema check, warnings removed, crate README (§3, §4, tests 14-15) — evidence: <commit SHA; lifecycle_tests, full suite, proof, bench, grep results>
- [ ] 5. Generator scenario and fixture (§6.1, §6.2, tests 16-17) — evidence: <commit SHA; update-mode and drift-check runs; test 17 manual output>
- [ ] 6. Rust replays of the new fixture (§6.3, test 12) — evidence: <commit SHA; hydrate_tests, walk_tests and full suite results>
- [ ] 7. OKF profile doc: raw-only downgrade note (§7) — evidence: <commit SHA; grep results>
- [ ] 8. Full gate run — evidence: <cargo three-command results; drift check; `pnpm test` result; CI run link>
- [ ] 9. Cleanup commit: Status Implemented, plan and ledger deleted — evidence: <recorded in the PR thread, because this commit deletes the ledger>
- [ ] 10. Ready flip: `gh pr ready 509` — evidence: <recorded in the PR thread>

## Discrepancies

