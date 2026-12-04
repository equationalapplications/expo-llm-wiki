# graphrag-core reads schema v20 by the OKF v0.3 rules — plan

Spec: `specs/graphrag-v20-read-rules/spec.md` (Status: Reviewed)
Branch: `spec/506-graphrag-v20-read-rules` (PR #509, draft)
Issue: #506

## Rules for the implementer

- The spec is the authority. "§N" below means "Proposed change §N" in the spec. "Test N" means test N in the spec's Test plan.
- When the spec is silent, stop and ask the owner. Never invent behavior.
- At session start, reconcile `LEDGER.md` with the disk. If the ledger claims work the disk lacks, trust the disk, roll back, and log it.
- Tick a ledger box only after that task's verification passes. Record the commit SHA and the command result as evidence.
- Set the ledger's "In flight" line when a task starts. Reset it to "nothing" when the task is ticked.
- Do tasks in order. Each task must leave `cargo test --locked` green, so every commit builds.
- Crate commits use `fix(graphrag-core):`. The generator commit uses `test(core):`. Each subject must name the spec section it fulfills.
- No commit carries a `BREAKING CHANGE` footer or uses `feat!`.
- Never edit `CHANGELOG.md`, any `"version"` field, `Cargo.toml`, `Cargo.lock` or `rust-toolchain.toml`.
- Never write `crates/graphrag-core/tests/fixtures/parity/okf_v03_read_rules.json` by hand. Only the generator writes it.
- Run every `cargo` command from `crates/graphrag-core`. Run every `pnpm` command from the repository root.
- Commit `LEDGER.md` after every tick, in a small `docs(specs):` commit named after the task. The ledger is tracked in git at all times; its evidence must reach PR #509.

## Tasks

1. **Test DDLs gain the two v20 columns (§5).**
   - Files: `crates/graphrag-core/tests/hydrate_tests.rs`, `crates/graphrag-core/tests/engine_tests.rs`, `crates/graphrag-core/tests/lifecycle_tests.rs`, `crates/graphrag-core/tests/walk_tests.rs`, `crates/graphrag-core/examples/proof.rs`, `crates/graphrag-core/src/bin/bench-traversal.rs`.
   - Edit all seven `llm_wiki_entries` DDL strings. Six are `const ENTRIES_DDL` strings. The seventh is the relaxed `CREATE TABLE llm_wiki_entries` inside `nullability_coercions_match_maprowtofact` in `tests/hydrate_tests.rs`.
   - In each DDL, add a comma after the current last column. Then append `stale_after_raw TEXT,` and `okf_extra TEXT` as the last two columns.
   - Keep `stale_after_raw TEXT,` on its own line with that exact text. Task 4 removes it with `str::replace`.
   - Add no other column. The spec keeps the other omitted columns omitted.
   - Verify: `cargo test --locked`, `cargo run --locked --example proof` and `cargo run --locked --bin bench-traversal` all pass. Behavior is unchanged at this point.
   - Commit: `fix(graphrag-core): test DDLs carry the v20 entries columns (spec §5)`.

2. **Helper port in `okf.rs` (§1, tests 0-5).**
   - Files: `crates/graphrag-core/src/okf.rs`, plus a two-line compile fix in `crates/graphrag-core/src/hydrate.rs`.
   - Add `pub fn parse_okf_timestamp(value: &serde_json::Value) -> Option<f64>` exactly as §1.1 and §1.2 define it.
   - Port source: `parseOkfTimestamp` and its helpers in `packages/okf/src/v03-helpers.ts`.
   - Trim with the spec's "JS whitespace" set, not `str::trim`. Hand-match the byte shapes; add no crate.
   - The calendar check must reject a year below 100, then keep the `utc_ms_from_civil` / `civil_from_utc_days` round-trip.
   - Rewrite `is_stale_after` to §1.3. The number branch is `Some(v) if v.is_finite() => now as f64 >= v, _ => true`.
   - Change `derive_trust_tier` to the §1.4 signature: `(verified: &serde_json::Value, generated_at: Option<&serde_json::Value>)`.
   - Apply the spec's "JS-falsy" definition for `verified`. Wrap any other non-array value as a one-element list.
   - Remove `parse_stale_after` and `parse_stale_after_date` (§1.5). Keep both calendar helpers.
   - Rewrite the module comment and delete the "Task 9 hydration" note (§1.6).
   - Compile fix in `hydrate.rs`, to be replaced in task 3: call `derive_trust_tier(&okf_verified, None)`, and map a TEXT `stale_after` to `None`.
   - `None` keeps today's sticky tier for every row. The TEXT interim matches the final §2.3 DTO value.
   - Unit tests in the `#[cfg(test)]` block of `okf.rs`, per tests 0-5:
     - Test 0: map TS `undefined` to `Value::Null`. Map one-argument TS calls to `generated_at = None`. Drop the two `NaN` vectors.
     - Test 1: one Rust twin per vector in `packages/okf/__tests__/v03-helpers.test.ts`, with the same expected value.
     - Test 2: the port-specific vectors, listed verbatim in the spec.
     - Test 2 also: retarget every old `parse_stale_after` vector at `parse_okf_timestamp`, with `Some(f64)` expectations. Keep all calendar cases.
     - Test 3: twins of the `isStaleAfter` block in `packages/okf/__tests__/v02-helpers.test.ts`. Rename `stale_unparseable_is_false` to `stale_unparseable_is_true` and flip it. Add the new vectors. Skip the `latestVerified` case at line 111; it does not exercise `isStaleAfter`.
     - Test 4: twins of the `deriveTrustTier` block, lines 13-77 of that file.
     - Test 4 also: rename `trust_tier_non_array_is_unverified` to a name that says bare mapping, expecting `HumanReviewed`.
     - Test 5: the restriction edge vectors.
   - Verify: `cargo test --locked --lib okf` passes, then the full `cargo test --locked` passes.
   - Commit: `fix(graphrag-core): okf helpers follow the OKF v0.3 read rules (spec §1)`.

3. **Mapper port in `hydrate.rs` (§2, tests 6-11 and 13).**
   - Files: `crates/graphrag-core/src/hydrate.rs`, `crates/graphrag-core/tests/hydrate_tests.rs`.
   - Append `stale_after_raw` to `FACT_COLUMNS` as index 23 (§2.1). Do not move indexes 0-22. Do not select `okf_extra`.
   - Read column 23 as `Option<rusqlite::types::Value>`. Any non-NULL storage class makes `is_stale` true (§2.2).
   - Otherwise decide by the `stale_after` storage class, as §2.2 lists.
   - Send INTEGER and finite REAL through `is_stale_after(&json!(v), now_ms)`. NULL gives false. Non-finite REAL, TEXT and BLOB give true.
   - Set the `stale_after` DTO value per §2.3: INTEGER `Some(i)`, finite REAL `Some(f as i64)`, everything else `None`.
   - Read column 17 as a raw `rusqlite::types::Value` for the tier rule (§2.4).
   - Non-NULL `generated_by` of any storage class, empty text included, passes `Some(&json!(updated_at))`. NULL passes `None`.
   - `updated_at` here is the same `i64` the mapper hydrates into `WikiFact.updated_at`. Add no second coercion.
   - Leave the `WikiFact.generated_by` DTO coercion as it is.
   - Remove the task 2 compile fix; the rules above replace it.
   - Comments (§2.5): cite `EntryRepository.ts` `mapRowToFact` at lines 60-142, and state both v0.3 rules.
   - Replace the stale `findByIds` citations in `hydrate.rs:3-5` and `tests/hydrate_tests.rs:3-4` the same way.
   - Add hydration tests 6-11 to `tests/hydrate_tests.rs`. Each must name its spec test number in a comment.
   - Red-first: before the mapper change, run tests 6-11 and record in the ledger which fail on the pre-change code.
   - Test 8 rows must use raw SQL: `X'05'` and `9e999` cannot pass through `seed_row`.
   - Tests 9-11 need `updated_at = 1767225600000`. `seed_row` pins `updated_at = 1`, so use raw SQL or extend `seed_row` with an override.
   - Test 13: the three named existing tests must pass unchanged. Do not edit them.
   - Verify: `cargo test --locked --test hydrate_tests` passes, then the full `cargo test --locked` passes.
   - Commit: `fix(graphrag-core): hydration reads stale_after_raw and the generated_by currency cutoff (spec §2)`.

4. **Schema check, warnings removed, crate README (§3, §4, tests 14-15).**
   - Files: `crates/graphrag-core/src/schema_check.rs`, `crates/graphrag-core/README.md`, `crates/graphrag-core/tests/lifecycle_tests.rs`.
   - Append `"stale_after_raw"` to `REQUIRED_ENTRIES_COLUMNS` (§3.1). Do not add `okf_extra`.
   - Delete the divergence comment, `schema_check.rs` lines 22-27 (§3.2). Keep `REQUIRED_SCHEMA_VERSION = 20` and its doc comment (§3.3).
   - README: delete the "Read-rule divergence (schema v20)" note at lines 7-10 (§4.1).
   - README: add the §4.2 sentence to "Schema contract (REQ-SQL-04)".
   - README: add the spec's three "Declared differences" items to "Declared differences vs the TS baseline" (§4.3).
   - Test 14 in `tests/lifecycle_tests.rs`: build entries from `ENTRIES_DDL.replace("stale_after_raw TEXT,", "")`, with marker 20.
   - Test 14 must assert `SchemaMismatch` and a message that contains `stale_after_raw`.
   - Test 14 must also show the store unchanged after the failure. Follow `failed_validation_does_not_mutate_file_db` for the checksum pattern.
   - Test 15: build entries from a copy of `ENTRIES_DDL` without the `okf_extra TEXT` column. The edit must also drop the comma before it, so the SQL stays valid.
   - Test 15 must first assert the DDL string no longer contains `okf_extra`. Without this, a whitespace-mismatched `str::replace` can silently no-op and the test passes while testing nothing.
   - Test 15 must pass `validate_schema_conn` with marker 20.
   - Verify: `cargo test --locked --test lifecycle_tests` passes. Then `cargo test --locked`, `cargo run --locked --example proof` and `cargo run --locked --bin bench-traversal` pass.
   - Verify: `grep -n "Read-rule divergence\|Diverges from core" crates/graphrag-core/src/schema_check.rs crates/graphrag-core/README.md` prints nothing.
   - Red-first: before the `schema_check.rs` change, run tests 14 and 15. Record that test 14 fails and test 15 passes. Test 15 is a keep-passing guard that must still pass after the change.
   - Commit: `fix(graphrag-core): schema check requires stale_after_raw; divergence warnings removed (spec §3, §4)`.

5. **Generator scenario and fixture (§6.1, §6.2, tests 16-17).**
   - Files: `packages/core/__tests__/traversalFixtures.generator.test.ts`, `crates/graphrag-core/tests/fixtures/parity/okf_v03_read_rules.json` (new, generator output).
   - Precondition, before any generator work and unconditional: from the repository root, run `pnpm install --frozen-lockfile`, then `pnpm run build`. The generator imports `@equationalapplications/core-okf` from `dist/`, so a stale build would resolve fine and apply the old v0.2 rules, producing a wrong fixture. Do not make this build conditional on a resolve failure.
   - Harness first (§6.2). In the write loop (lines 527-534), check `existsSync(f.path)` before `readFileSync`.
   - In update mode, a missing file must be written. In default mode, a missing file must fail the existing drift `expect` with its existing message.
   - Change `expect(counts.parity).toBe(22)` to `23`, and `expect(total).toBe(27)` to `28` (§6.1).
   - Add the `okf_v03_read_rules` parity scenario right after `time_derived_fact_fields`, then `counts.parity++`.
   - Envelope: `category: 'parity'`, `entityId: 'entity1'`, `sourceId: 'a'`, `config: {}`, `captureFactProjections: true`.
   - Envelope options: `{ sourceId: 'a', maxDepth: 1, direction: 'outbound' }`, as in `one_hop_outbound`. Pass `edgesExpected` as `true`.
   - Leave `expectedNodeIds` unset. The parity path fills it from the baseline run.
   - The `description` must say the scenario pins the v0.3 read rules: raw-stale and the `generated_by` currency cutoff.
   - The `notes` must name issue #506 and `specs/graphrag-v20-read-rules` §6, and say each row's purpose in one clause.
   - Seed with `seedEntry(db, { id, updated_at })` for each of the six nodes in the §6 table. The anchor `a` keeps `updated_at: 1`.
   - Then one `UPDATE llm_wiki_entries SET ... WHERE id = ?` per node. Set `generated_by`, `okf_verified`, `stale_after` and `stale_after_raw` exactly as the table lists.
   - Write `okf_verified` with `JSON.stringify([...])`. Set `'[]'` explicitly for `a` and `raw`.
   - Event `by` values are `human:reviewer-1` and `process:llm-wiki`. Event `at` values are the table's strings, verbatim.
   - Seed five edges with `seedEdge(db, 'e_<id>', 'entity1', 'a', '<id>')`: one per depth-1 node, default type `mentions`.
   - Write the fixture: `UPDATE_FIXTURES=1 pnpm --filter @equationalapplications/core-llm-wiki exec vitest run __tests__/traversalFixtures.generator.test.ts`.
   - After the update-mode run, run `git status --short crates/graphrag-core/tests/fixtures/`. It must list only `okf_v03_read_rules.json`. If any other fixture changed, stop and report; update mode must not rewrite unrelated fixtures.
   - Check the fixture against the spec. `expectedNodeIds` must be `a`, `confirmed`, `reverified`, `sticky`, `rewritten`, `raw`.
   - Each `expectedFactProjections` entry must match the table's "Expected" column. If any differs, stop and report to the owner. The spec is then wrong.
   - Verify (test 16): the default-mode run passes the drift check, with 23 parity scenarios and 28 files: `pnpm --filter @equationalapplications/core-llm-wiki exec vitest run __tests__/traversalFixtures.generator.test.ts`.
   - Verify (test 17, manual): move the new fixture aside and run the default-mode command. It must fail the drift assertion, not throw `ENOENT`.
   - After test 17, restore the file and compare `sha256sum` against the value recorded before the test. It must match, proving the restore is byte-exact.
   - Record the test 17 output in the ledger evidence. It leaves no committed artifact.
   - Commit: `test(core): okf_v03_read_rules parity fixture and missing-fixture guard (spec §6)`.

6. **Rust replays of the new fixture (§6.3, test 12).**
   - Files: `crates/graphrag-core/tests/hydrate_tests.rs`, `crates/graphrag-core/tests/walk_tests.rs`.
   - Requires task 5: both tests load `tests/fixtures/parity/okf_v03_read_rules.json`.
   - Test 12 in `hydrate_tests.rs`: seed the six rows value for value, as the task 5 generator seed does.
   - Use raw SQL or the extended `seed_row` from task 3, since `updated_at` must vary.
   - A comment must name the generator scenario `okf_v03_read_rules` in `packages/core/__tests__/traversalFixtures.generator.test.ts` as the seed source.
   - Hydrate the fixture's `expectedNodeIds` with entity scope `entity1`. Assert `id`, `isStale` and `trustTier` for each `expectedFactProjections` entry.
   - Follow `replays_time_derived_fact_fields_fixture` for the loop shape.
   - `walk_tests.rs`: add a `("parity", "okf_v03_read_rules")` arm to `seed_fixture_graph`.
   - The arm seeds `eu(conn, id, updated_at)` for the six nodes, with the table's `updated_at` values. Only `updated_at` affects order.
   - The arm seeds edges `ed(conn, "e_<id>", "a", "<id>")` for the five depth-1 nodes.
   - Add `replay_okf_v03_read_rules`. It must call `run_fixture("parity", "okf_v03_read_rules")` and assert `out.node_ids == expected_ids(&fx)`.
   - Verify: `cargo test --locked --test hydrate_tests` and `cargo test --locked --test walk_tests` pass, then the full `cargo test --locked` passes.
   - Commit: `fix(graphrag-core): replay the okf_v03_read_rules fixture in hydration and walk tests (spec §6.3)`.

7. **OKF profile doc: the raw-only downgrade note (§7).**
   - File: `docs/okf-profile.md`, the §13.8 Limits bullet at line 413 ("A raw-only `stale_after` loses its freshness signal on `/2` export").
   - Replace its closing words "(owner ruling owed)" with the §7.1 text, verbatim.
   - Append the §7.2 sentence to the same bullet, verbatim.
   - Add no `graphrag-core` mention to the file.
   - Verify: `grep -n "owner ruling owed" docs/okf-profile.md` prints nothing.
   - Verify: `grep -n "owner ruling 2026-12-04" docs/okf-profile.md` prints line 413.
   - Verify: `git show --stat HEAD` shows only `docs/okf-profile.md` changed in this commit.
   - Commit: `docs(okf): record the 2026-12-04 raw-only downgrade ruling (spec §7)`.

8. **Full gate run (spec "Verification commands").**
   - From the repository root: `pnpm install --frozen-lockfile`, then `pnpm run build`, unconditionally. CI runs the build before `pnpm test` (`test.yml:121-140`); the local gate must match.
   - From `crates/graphrag-core`: `cargo test --locked`, `cargo run --locked --example proof`, `cargo run --locked --bin bench-traversal`. All three must pass.
   - From the repository root: the default-mode generator drift check from task 5 must pass.
   - From the repository root: `pnpm test` must pass. It runs the generator and every package except the embedding-model suites.
   - Run `git fetch origin`. Then confirm `git diff --stat origin/main...HEAD` lists no file under "Not changed, by decision" in the spec.
   - In particular, `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`, `src/types.rs`, `CHANGELOG.md` and every `"version"` field must be untouched.
   - Push the branch. CI on PR #509 must be green.
   - Record the run results and the CI link in the ledger, then commit the ledger (`docs(specs): ledger: task 8 gate run done`).

9. **Cleanup commit (`specs/README.md` lifecycle step 4).**
   - Precondition: tasks 1-8 are ticked, and the tiered review loops on PR #509 have converged.
   - Flip the spec Status line from `Reviewed` to `Implemented`. Change nothing else in `spec.md`.
   - Delete `specs/graphrag-v20-read-rules/plan.md` and `specs/graphrag-v20-read-rules/LEDGER.md`.
   - This commit deletes the ledger, so record its evidence in the PR thread.
   - Verify: `ls specs/graphrag-v20-read-rules` prints only `spec.md`. `grep -n "Status:" specs/graphrag-v20-read-rules/spec.md` shows `Implemented`.
   - Commit: `docs(specs): graphrag-v20-read-rules implemented; plan and ledger removed`. Push it.

10. **Ready flip.**
    - Precondition: the task 9 commit is pushed, and CI is green on it.
    - Run `gh pr ready 509`.
    - Merge stays with the owner, as a merge commit, never squash.
    - Record the flip in the PR thread.
