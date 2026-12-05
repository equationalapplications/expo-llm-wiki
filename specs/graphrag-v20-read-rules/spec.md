# graphrag-core reads schema v20 by the OKF v0.3 rules

**Status:** Implemented
**Date:** 2026-12-04
**Branch:** spec/506-graphrag-v20-read-rules
**Priority:** Medium. The crate projects wrong freshness and trust values for v20 stores. The production read path does not use the crate today, and an in-tree warning contains the risk. The owner ruled the fix (issue #506).
**Intent check:** Rule 6 (honest reporting): the crate stops reporting fresh or human-reviewed where core reports stale or unverified. Rule 11 (benchmarks gate the native engine): the change moves the crate toward parity with core. It does not route the production read path through the crate. It runs no adoption gate and claims no performance number. Rule 8 (dependency surface): the crate keeps its four dependencies. The timestamp parser is hand-rolled, with no date or regex crate. Rule 2 (your database stays yours): the crate stays read-only; the schema check adds one required column and writes nothing. Rule 9 (supply chain): `Cargo.toml`, `Cargo.lock` and `rust-toolchain.toml` do not change. Rule 10 (spec first, status lines): this spec carries the Status line and flips it in the implementing PR. Rules 1, 3, 4, 5, 7, 12 and 13 are not touched. No conflict with `INTENT.md` on intent.

## Problem

`crates/graphrag-core` is the Rust port of the core TypeScript read path for graph traversal. It hydrates each fact it returns, and it derives two values per fact: `isStale` and `trustTier`. PR #505 adopted Open Knowledge Format (OKF) v0.3 (`specs/okf-v03`) and moved the crate's schema pin to v20. The crate's derivation rules stayed at OKF v0.2. A v20 store therefore reads through two sets of rules: core uses v0.3, and the crate uses v0.2.

Issue #506 names two visible results:

1. **A raw-stale fact reads fresh.** Core keeps an unparseable wire `stale_after` value verbatim in `stale_after_raw`. It reads that fact as stale at every clock. The crate never reads `stale_after_raw`, so the same fact reads fresh forever.
2. **A rewritten fact keeps a stale trust tier.** When the row carries an actor (`generated_by`), core counts only verification events at or after the row's `updated_at`. The crate counts every event. A fact that a human verified and an agent later rewrote reads `human-reviewed` in the crate and `unverified` in core.

Discovery for this spec found a third gap that the fix depends on:

3. **The crate cannot parse an RFC 3339 date-time.** Its parser accepts a number or a strict `YYYY-MM-DD` string only. Core's v0.3 parser also accepts an RFC 3339 date-time with an explicit offset. Verification `at` values are date-times, so a currency check without this parser marks every event non-current.

The crate carries an in-tree warning for items 1 and 2 at `crates/graphrag-core/src/schema_check.rs:22-27` and `crates/graphrag-core/README.md:7-10`. `specs/okf-v03` (§Out of scope) scoped the crate out as an "unused experiment… noted for a future cleanup". This spec is that cleanup. The owner ruled the fix over documentation (issue #506 allows either).

### Current-state evidence (commit `39836746`)

| Behavior | Core (v0.3) | Crate (v0.2) |
|---|---|---|
| `stale_after_raw` non-NULL | `isStale = true` (`packages/core/src/repositories/EntryRepository.ts:77`, `:117`) | column not selected (`crates/graphrag-core/src/hydrate.rs:33-37`); `isStale` from `stale_after` only |
| `stale_after` NULL, raw NULL | `isStale = false` | `isStale = false` (same) |
| Text in the `stale_after` column | `Number(text)` is `NaN` for a date string, so `isStale = true` (`EntryRepository.ts:74`, `packages/okf/src/v02-helpers.ts:66-67`) | a `YYYY-MM-DD` text parses to a cutoff (`hydrate.rs:145-147`) |
| Trust tier, actor on the row | `deriveTrustTier(okf_verified, updated_at)` (`EntryRepository.ts:83`, `:118`) | `derive_trust_tier(&okf_verified)`, no cutoff (`hydrate.rs:151`) |
| No event is current | `unverified` (`v02-helpers.ts:46-47`) | not modeled; any event gives at least `machine-confirmed` (`crates/graphrag-core/src/okf.rs:39-52`) |
| Unparseable `stale_after` value passed to the helper | stale (`v02-helpers.ts:64-74`) | fresh (`okf.rs:140-145`) |
| RFC 3339 date-time with offset | parsed (`packages/okf/src/v03-helpers.ts:13-14`, `:52-87`) | `None` (`okf.rs:68-75`, `:81-105`) |

The crate's unit test `stale_unparseable_is_false` (`okf.rs:314-317`) asserts the v0.2 helper result that v0.3 reverses.

## Root cause (with evidence)

The crate is a port of a TypeScript read path, and the port did not move when the source moved. PR #505 changed the TypeScript helpers in place and changed core's row mapper. It changed only one constant in the crate.

1. **The helpers changed in place.** `packages/okf/src/v02-helpers.ts` kept its file name but now holds the v0.3 rules. `deriveTrustTier` takes an optional `generatedAt` (`v02-helpers.ts:22-55`). `isStaleAfter` reads an unparseable value as stale (`v02-helpers.ts:64-74`). `parseStaleAfter` no longer exists; `parseOkfTimestamp` in `packages/okf/src/v03-helpers.ts:52-87` replaces it. The crate's module comment still names the v0.2 functions as its source (`okf.rs:1-5`).
2. **Core's row mapper gained two inputs.** `mapRowToFact` reads `stale_after_raw` (`EntryRepository.ts:77`). It forces `isStale` to `true` when that column is non-NULL (`EntryRepository.ts:117`). It passes `generatedAt = generated_by != null ? Number(updated_at) : null` to the tier helper (`EntryRepository.ts:83`, `:118`).
3. **The crate's mapper kept the v0.2 inputs.** `FACT_COLUMNS` lists 23 columns and omits `stale_after_raw` (`hydrate.rs:33-37`). `map_row_to_fact` calls `derive_trust_tier(&okf_verified)` with one argument (`hydrate.rs:151`). It derives `is_stale` through `is_stale_after`, which maps an absent or unparseable cutoff to `false` (`hydrate.rs:183-188`, `okf.rs:140-145`).
4. **The crate's parser lacks the v0.3 date-time branch.** `parse_stale_after` accepts a JSON number or a 10-character `YYYY-MM-DD` string (`okf.rs:68-75`, `:81-105`). Core's `parseOkfTimestamp` also accepts `YYYY-MM-DDTHH:MM:SS[.fraction]` with `Z` or a `±HH:MM` offset (`v03-helpers.ts:13-14`).
5. **PR #505 scoped the crate out.** `specs/okf-v03` §F moved only the pin (`schema_check.rs:20`). Its §Out of scope bullet deferred the parity port. Review on #505 then added the divergence marker (`schema_check.rs:22-27`) and the README note (`README.md:7-10`). `REQUIRED_ENTRIES_COLUMNS` (`schema_check.rs:30-54`) does not list `stale_after_raw`.

### Why the parser gap is part of this fix

Core's currency rule parses each event's `at` through `parseOkfTimestamp` (`v02-helpers.ts:38`). Engine-written `at` values are RFC 3339 date-times. The grounding pass writes `new Date(now).toISOString()` (`packages/core/src/utils/grounding.ts:107`), and the fixture generator seeds `2026-01-01T00:00:00.000Z` (`packages/core/__tests__/traversalFixtures.generator.test.ts:440`). The crate's parser returns `None` for that string. A currency check built on it would mark every event non-current, and every row with an actor would read `unverified`. The RFC 3339 branch is therefore a prerequisite of item 2, not a separate minor fix.

### Two parser details that the old port also missed

- **Years below 100.** ECMAScript `Date.UTC` maps a year from 0 to 99 to 1900 plus that year. Core's `utcDayValid` round-trip (`v03-helpers.ts:44-50`) then sees a different year and returns `null`. The crate's own arithmetic (`okf.rs:109-118`) has no such mapping, so it accepts `0050-01-01`.
- **Whitespace.** Core trims the string with ECMAScript `String.prototype.trim` (`v03-helpers.ts:55`). The crate does not trim. Rust's `str::trim` uses a different whitespace set from ECMAScript. Rust trims U+0085, and ECMAScript does not. ECMAScript trims U+FEFF, and Rust does not.

## Approach

Remove the divergence: mirror the current TypeScript read rules in the crate. The crate keeps its convention: each Rust helper mirrors one TypeScript helper by name and by result.

1. **Mirror the helpers as they are today.** `okf.rs` gains `parse_okf_timestamp`, a port of `parseOkfTimestamp`. It replaces `parse_stale_after`. `is_stale_after` takes the v0.3 rules. `derive_trust_tier` takes an optional `generated_at`.
2. **Close the RFC 3339 gap now.** The currency rule depends on it (Root cause, "Why the parser gap is part of this fix").
3. **Mirror the mapper's two new inputs.** `hydrate.rs` reads `stale_after_raw` and the raw `generated_by` value. It applies core's read rule for each.
4. **Make the schema check name the new input.** `REQUIRED_ENTRIES_COLUMNS` gains `stale_after_raw`. A store without it fails with `SchemaMismatch` before any query runs.
5. **Keep the output shape.** `WikiFact` gains no field. Only the values of `isStale`, `trustTier` and `stale_after` change.
6. **Remove the warnings.** The divergence comment in `schema_check.rs` and the README note go away in the same change that removes the divergence.
7. **Prove parity against the real baseline.** A new fixture comes from the TypeScript fixture generator. Rust unit tests mirror the TypeScript helper tests vector for vector.

### Interaction with `specs/okf-v03`

`specs/okf-v03` scoped the crate out of its own cycle and said a later cleanup would handle it. This spec is that cleanup. The okf-v03 §Out of scope bullet stays unchanged: it records that cycle's scope, which was true when written. This spec does not change any okf-v03 behavior, so the okf-v03 Status line does not change.

### Rejected alternatives

- **Document the divergence and do not fix it.** Issue #506 allowed this. We rejected it because the owner ruled the fix.
- **Defer the RFC 3339 branch to a later minor fix.** We rejected this because the currency rule cannot work without it. Every row with an actor would read `unverified`.
- **Change only `hydrate.rs` and leave the helpers at v0.2.** We rejected this because the helpers are public. The crate would then carry two rule sets, and a direct caller would get the v0.2 results.
- **Keep `parse_stale_after` beside the new parser.** We rejected this because TypeScript has no `parseStaleAfter` now. A Rust name with no TypeScript twin breaks the port's naming convention.
- **Return `Option<i64>` from `parse_okf_timestamp`.** We rejected this because core's `parseOkfTimestamp` returns a JavaScript number, which is an IEEE 754 double. A finite non-integer JSON number must compare as it does in TypeScript.
- **Add `stale_after_raw` and `okf_extra` to `WikiFact`.** We rejected this for this cycle. The data transfer object (DTO) already omits seven core keys from schema v18 and earlier. These are `valid_from`, `valid_to`, `superseded_by`, `superseded_at`, `prior_valid_to`, `source_pointer` and `derived_events`. The key-set test asserts that subset (`crates/graphrag-core/src/types.rs:240-278`). DTO parity is a separate change with its own scope.
- **Return an error when a `null` element sits in `okf_verified` on a row with an actor.** Core throws a `TypeError` in that case (Declared differences, item 1). We rejected that behavior because one bad row would fail a whole traversal. The crate's helpers never panic (`okf.rs:32-34`).
- **Mirror JavaScript `Number()` coercion for TEXT and BLOB values in the `stale_after` column.** We rejected this because no engine writer puts either storage class there. Every such value reads stale instead, which is the safe direction under v0.3 §5.5.
- **Amend the okf-v03 §Out of scope bullet.** We rejected this because that bullet records a closed cycle's scope. This spec is the forward record.
- **Use a date crate (`chrono`, `time`) or the `regex` crate for the parser.** We rejected this because INTENT rule 8 fixes the crate at four dependencies. The existing calendar arithmetic (`okf.rs:107-134`) already covers the date part.
- **Write the new expected values by hand in Rust only.** We rejected this because the README fixture contract requires expected values from the real TypeScript baseline (`crates/graphrag-core/README.md`, "Compatibility fixtures"). Hand-written unit vectors still mirror the TypeScript helper tests.

## Proposed change

This section defines two terms.

- **JS-falsy** means a JSON value that JavaScript treats as false: `null`, `false`, `0`, `-0` and `""`. A `Value::Number` counts as `0` when its `f64` value equals `0.0`; this covers integer `0`, `0.0` and `-0.0` across `serde_json`'s internal `PosInt`, `NegInt` and `Float` variants.
- **JS whitespace** means the ECMAScript WhiteSpace and LineTerminator code points. These are U+0009, U+000A, U+000B, U+000C, U+000D, U+0020, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF.

### 1. `crates/graphrag-core/src/okf.rs` — helper port

1. **`parse_okf_timestamp(value: &serde_json::Value) -> Option<f64>` (new, public).** It must return the value core's `parseOkfTimestamp` returns, as epoch milliseconds in an `f64`.
   - A JSON number must return its `f64` value: `n.as_f64().filter(|f| f.is_finite())`. A number whose `f64` value is not finite must return `None`. This mirrors the `Number.isFinite` guard (`v03-helpers.ts:53`). With the crate's settings a well-formed JSON number is always finite (`1e400` fails to parse); the guard pins the mapping if feature unification ever enables `serde_json`'s `arbitrary_precision`.
   - A JSON string must first lose leading and trailing JS whitespace. An empty result must return `None`.
   - A date-only string must match `DDDD-DD-DD`, where `D` is an ASCII digit. It must pass the calendar check (item 2). It must return UTC midnight of that day.
   - A date-time string must match `DDDD-DD-DD`, then `T` or `t`, then `DD:DD:DD`. An optional fraction (`.` and one or more ASCII digits) may follow. The string must end with `Z`, `z`, or `+DD:DD` or `-DD:DD`.
   - A date-time must pass the calendar check. The hour must be at most 23, the minute at most 59, and the second at most 60. A numeric offset must have hours at most 23 and minutes at most 59.
   - The parser must compute a date-time result in three steps. It takes UTC midnight of the date. It adds the hours, minutes, seconds and fraction milliseconds. It subtracts the signed offset.
   - The fraction milliseconds are the first three fraction digits, padded on the right with `0`. The parser must drop later digits.
   - A second of 60 must roll into the next minute through this sum (`v03-helpers.ts:16-21`).
   - Every other value (`null`, a boolean, an array, an object, an unmatched string) must return `None`.
2. **Calendar check.** The check must reject a year below 100. This mirrors the `Date.UTC` two-digit-year mapping (Root cause). For other years, the existing round-trip through `utc_ms_from_civil` and `civil_from_utc_days` stays (`okf.rs:96-103`).
3. **`is_stale_after(stale_after: &serde_json::Value, now: i64) -> bool` (changed).** It must return core's `isStaleAfter` result (`v02-helpers.ts:64-74`).
   - `null` must return `false`.
   - A `Value::Number` must go through `as_f64()`: `Some(v) if v.is_finite()` gives `now as f64 >= v`; every other result (`None`, or a non-finite value) must give `true`. This mirrors core's number branch (`Number.isFinite(staleAfter) ? now >= staleAfter : true`, `v02-helpers.ts:68-69`) directly and fails stale cleanly if a dependency ever enables `serde_json`'s `arbitrary_precision`.
   - A string that is empty after JS-whitespace trimming must return `false`.
   - A string that `parse_okf_timestamp` parses must return `now as f64 >= cutoff`.
   - Every other value must return `true`. This covers an unparseable string, a boolean, an array and an object.
4. **`derive_trust_tier(verified: &serde_json::Value, generated_at: Option<&serde_json::Value>) -> TrustTier` (changed).** It must return core's `deriveTrustTier` result (`v02-helpers.ts:34-69`).
   - The event list is empty for a JS-falsy `verified`. For an array it is the elements that are JSON objects — every other element (`null`, a scalar, an array) is absent and dropped, on BOTH restriction branches (#510, owner pin 2026-12-04: the plain-object guard, exact predicate `v !== null && typeof v === 'object' && !Array.isArray(v)`). For any other value the list is one element when `verified` itself is a JSON object (a bare mapping is the expected case, OKF v0.3 §11.2 rule 2), otherwise empty.
   - An empty event list must return `Unverified`.
   - A restriction applies when `generated_at` is `Some` and not `null`. The cutoff is then `parse_okf_timestamp(generated_at)`.
   - Without a restriction, every event is current.
   - With a restriction, an event is current only when two conditions hold (events are JSON objects by construction after the #510 guard):
     - its `at` value parses through `parse_okf_timestamp`;
     - the parsed `at` is `>=` the cutoff.
   - A cutoff of `None` makes no event current.
   - No current event must return `Unverified`.
   - A current event whose `by` is a string that starts with `human:` must return `HumanReviewed`.
   - Otherwise the result must be `MachineConfirmed`.
   - INTENDED (owner predicate pin, do not "fix" one engine only): a stored `{}` — a plain object without `by`/`at` — still counts as an event and reads `machine-confirmed` on the unrestricted branch on both engines. Only NON-object elements are absent.
5. **Remove `parse_stale_after` and `parse_stale_after_date`.** `parse_okf_timestamp` replaces both. The calendar helpers stay.
6. **Module comment.** The comment at `okf.rs:1-5` must name the current sources. These are `packages/okf/src/v02-helpers.ts` (`deriveTrustTier`, `isStaleAfter`) and `packages/okf/src/v03-helpers.ts` (`parseOkfTimestamp`). The obsolete "Task 9 hydration" note at `okf.rs:36-38` must go.

### 2. `crates/graphrag-core/src/hydrate.rs` — mapper port

1. **Projection.** `FACT_COLUMNS` must append `stale_after_raw` as column index 23. The existing indexes 0 to 22 must not move. `okf_extra` is not selected.
2. **`is_stale` rule.** It must mirror `EntryRepository.ts:74`, `:77` and `:117`.
   - A non-NULL `stale_after_raw` value of any storage class must give `true`.
   - Otherwise the `stale_after` storage class decides. NULL gives `false`. INTEGER `i` gives `now_ms >= i`. A finite REAL `f` gives `now_ms as f64 >= f`. A non-finite REAL gives `true`. TEXT gives `true`. BLOB gives `true`.
   - The INTEGER and finite REAL branches must go through `is_stale_after(&json!(v), now_ms)`. This keeps the one-helper-per-TS-helper convention and leaves no helper import unused.
3. **`stale_after` DTO value.** INTEGER gives `Some(i)`. A finite REAL gives `Some(f as i64)`, as today. A non-finite REAL, TEXT, BLOB and NULL give `None`. TEXT changes from a parsed date to `None`. This matches core's JSON output, where `NaN` serializes as `null`. Declared differences, item 2, names the TEXT and BLOB values where core returns a number.
4. **`trust_tier` rule.** It must mirror `EntryRepository.ts:83` and `:118`.
   - The mapper must read `generated_by` (index 17) as a raw SQLite value for this rule.
   - A non-NULL value of any storage class, including empty text, applies the restriction. A NULL value applies no restriction.
   - Under the restriction, the mapper must pass `generated_at = updated_at`. The value is the `i64` that the mapper hydrates into `WikiFact.updated_at`.
   - The `WikiFact.generated_by` DTO coercion decodes TEXT lossily, so an actor that restricts the tier is also present on the DTO. INTEGER, REAL and BLOB actors turn the currency cutoff on but leave the DTO `None` (Declared differences, item 4).
5. **Comments.** The module and mapper comments must cite `EntryRepository.ts` `mapRowToFact` by its current lines (60-142). They must state both v0.3 rules. The stale `findByIds` citations in the module comment (`hydrate.rs:3-5`, which cite lines 115-146 and "line 109") must move to the current `mapRowToFact` lines, and the same stale citations at the top of `tests/hydrate_tests.rs:3-4` must move with them.

### 3. `crates/graphrag-core/src/schema_check.rs`

1. `REQUIRED_ENTRIES_COLUMNS` must append `"stale_after_raw"`. It must not list `okf_extra`, because the crate does not read it.
2. The change must delete the divergence comment at lines 22-27.
3. `REQUIRED_SCHEMA_VERSION` stays `20`. Its doc comment at line 17 stays.

### 4. `crates/graphrag-core/README.md`

1. The change must delete the "Read-rule divergence (schema v20)" note at lines 7-10.
2. The "Schema contract (REQ-SQL-04)" section must gain one sentence. The sentence must say that hydration applies core's v0.3 read rules: a raw `stale_after` is never fresh, and trust tiers count current events only.
3. The "Declared differences vs the TS baseline" list must gain the items in this spec's "Declared differences" section that remain — the first was retired when #510 landed (PR #512), leaving three.

### 5. Test schemas

Each of the seven `llm_wiki_entries` data definition language (DDL) strings in the crate must gain `stale_after_raw TEXT` and `okf_extra TEXT`. The seven are in `tests/hydrate_tests.rs` (two), `tests/engine_tests.rs`, `tests/lifecycle_tests.rs`, `tests/walk_tests.rs`, `examples/proof.rs` and `src/bin/bench-traversal.rs`. The other columns those DDLs omit stay omitted; the crate never reads them.

### 6. Parity fixture

`packages/core/__tests__/traversalFixtures.generator.test.ts` must gain one parity scenario, `okf_v03_read_rules`, with `captureFactProjections: true`. The scenario must increment `counts.parity`. Its seed must give the anchor `a` five neighbors through outbound `mentions` edges. "Human" and "machine" events use `by` values `human:reviewer-1` and `process:llm-wiki`.

| Node | `generated_by` | `updated_at` | `okf_verified` | `stale_after` | `stale_after_raw` | Expected (core) |
|---|---|---|---|---|---|---|
| `a` | NULL | `1` | `[]` | NULL | NULL | fresh, `unverified` |
| `raw` | NULL | `2` | `[]` | NULL | `'next tuesday'` | stale, `unverified` |
| `rewritten` | `'llm-wiki/9.21.0'` | `1767225600000` (2026-01-01T00:00:00Z) | human at `2025-06-01T00:00:00Z` | NULL | NULL | fresh, `unverified` |
| `sticky` | NULL | `1767225600001` | human at `2025-06-01T00:00:00Z` | NULL | NULL | fresh, `human-reviewed` |
| `reverified` | `'llm-wiki/9.21.0'` | `1767229200000` (2026-01-01T01:00:00Z) | human at `2026-01-01T06:30:00+05:30` | NULL | NULL | fresh, `human-reviewed` |
| `confirmed` | `'llm-wiki/9.21.0'` | `1767232800000` (2026-01-01T02:00:00Z) | human at `2026-01-01T01:00:00Z`, machine at `2026-01-01T03:00:00Z` | NULL | NULL | fresh, `machine-confirmed` |

The table must hold these properties:

- **Distinct `updated_at`.** The five depth-1 nodes carry five distinct `updated_at` values. The baseline orders a depth by `updated_at` DESC with no tiebreak (`packages/core/src/repositories/EdgeRepository.ts:193`). The generator header requires distinct values for parity scenarios (`traversalFixtures.generator.test.ts:21-24`). The baseline order is therefore `confirmed`, `reverified`, `sticky`, `rewritten`, `raw`.
- **The `>=` boundary.** The `reverified` event's `at` (`06:30+05:30`) is the same instant as the row's own `updated_at` (`01:00Z`). The row therefore tests the `>=` boundary and the offset branch at once.
- **Each tier once under the restriction.** `rewritten` keeps no current event, `reverified` keeps a current human event, and `confirmed` keeps only a current machine event. `confirmed` mirrors the OKF v0.3 §5.3 example in `packages/okf/__tests__/v02-helpers.test.ts:48-58`.
- **`sticky` ignores its `updated_at`.** It carries no actor, so its tier does not depend on that value.

The "Expected" column is this spec's prediction. The generator's committed output is the authority. If the two differ, the implementer must stop and report; the spec is then wrong.

The generator also needs two harness changes:

1. **Counts.** The invariant `expect(counts.parity).toBe(22)` (`traversalFixtures.generator.test.ts:518`) must become `23`. The on-disk total `expect(total).toBe(27)` (`:551`) must become `28`.
2. **A missing fixture file.** The write loop reads each fixture before it checks `updateMode` (`:527-534`). A new fixture therefore throws `ENOENT` and is never written. The loop must check `existsSync(f.path)` before `readFileSync`. In update mode, a missing file must be written. In the default mode, a missing file must fail the drift assertion with the existing message. Nobody creates the fixture file by hand, not even as a placeholder.
3. **A Rust replay.** `crates/graphrag-core/tests/walk_tests.rs` must gain an `okf_v03_read_rules` arm in `seed_fixture_graph`, plus a replay test that walks the graph and checks node order. The plain `eu()` order suffices, because only `updated_at` affects order (`packages/core/src/repositories/EdgeRepository.ts:193`). Without this arm the "Distinct `updated_at`" property is checked only on the TypeScript side.

### 7. `docs/okf-profile.md` — the raw-only downgrade note

The owner ruled on 2026-12-04 (thread 1578057465407213717) that this edit belongs in this lane, so PR #509 carries it. The §13.8 Limits bullet "A raw-only `stale_after` loses its freshness signal on `/2` export" (`docs/okf-profile.md:413`) needs two changes.

1. Its closing words "(owner ruling owed)" must become "(owner ruling 2026-12-04: keep raw-only export; emitting an already-past cutoff stays deferred)".
2. The bullet must gain this sentence: "A `/2` round-trip into a fresh database drops the raw string, because the `/2` wire carries neither `stale_after_raw` nor `okf_extra`; callers that need fail-stale semantics and raw preservation must use the default `llm-wiki/3` profile."

The file mentions `graphrag-core` nowhere today, so no parity note is needed or added.

## Data flow

The traversal pipeline does not change: validate schema, validate request, walk, induced edges, hydrate, re-filter edges, assemble (`README.md`, "Public surface"). Only two steps change.

```text
validate_schema_conn
  └─ entries must also have stale_after_raw            (new required column)

hydrate_facts → map_row_to_fact(row, now_ms)
  ├─ col 16 stale_after      ─┐
  ├─ col 23 stale_after_raw  ─┴─► is_stale   (raw non-NULL ⇒ true; else by storage class)
  ├─ col 17 generated_by (raw value) ─┐
  ├─ col 10 updated_at (i64)          ├─► generated_at = Some(updated_at) iff generated_by non-NULL
  └─ col 19 okf_verified (JSON array) ┴─► derive_trust_tier(&okf_verified, generated_at)
```

The clock stays a caller parameter (`now_ms`). The currency cutoff does not use the clock: it comes from the row's own `updated_at`, as in core (`EntryRepository.ts:80-83`).

## Error handling

- **New failure: missing column.** Consider a store whose marker reads 20 and whose `entries` table lacks `stale_after_raw`. `validate_schema_conn` must fail on it with `SchemaMismatch`. Under the default prefix the message is `missing required column llm_wiki_entries.stale_after_raw` (`schema_check.rs:105-107`). Only a hand-built store can reach this state, because migration v20 adds the column. Without the check, the hydrate query would fail later with a raw SQL error.
- **No new error from row values.** Every value in the new inputs maps to a defined result. No helper panics. No helper returns an error.
- **Unchanged.** The `chunk_size == 0` rejection, the snapshot transaction handling and the marker check do not change.

## Declared differences

This investigation found four places where the crate's `isStale`, `trustTier` or `stale_after` results must differ from core's after this change. Three remain; the first was retired when #510 landed (see below). The remaining three enter the README's "Declared differences vs the TS baseline" list. Each needs a column value that this investigation found no engine write path to produce. Out of scope names the coercions this spec does not audit.

1. **RETIRED (#510, PR #512) — a `null` element in `okf_verified` on a row with an actor.** At investigation time core's filter evaluated `v.at` with no null guard and threw a `TypeError` (`mapRowToFact`), while the crate treated that element as a non-current event and continued. #510 (owner ruling 2026-12-04) fixed core instead of documenting: both engines now drop every non-object `okf_verified` element — `null`, a scalar, an array — on both restriction branches (the plain-object guard), the trust-append path keeps only object stored elements (filtered on `json_each`'s `type` column, gated on `json_valid` + array-ness; the append reports its drops through `okf_verified_corrupt_dropped`), and the import path sanitizes through the same rule. The README entry was removed; the parity fixture pins the corrupt shapes (`okf_v03_read_rules` rows `corrupt_*`).
2. **TEXT or BLOB in the `stale_after` column.** Core reads the column
   through `Number(value)` (`EntryRepository.ts:74`). The crate must read
   every TEXT and every BLOB value as stale, with a `stale_after` value of
   `None` (Proposed change §2). No engine writer puts either storage class
   in this column.
   - *TEXT.* A date string or prose gives `NaN` in core. `NaN` reads stale
   and serializes as `null`, so both crate results match for those values. A
   text that JavaScript reads as a finite number differs in two ways. Core
   returns that number as `stale_after`, where the crate returns `None`. If
   the number is in the future, core also reads the fact fresh, where the
   crate reads it stale. Hexadecimal such as `0xFFFFFFFFFFFF` is one
   example, because SQLite's INTEGER affinity keeps it as text.
   - *BLOB.* Core's `Number(blob)` converts the blob through its string
   form, and the result depends on the driver's return type. A driver that
   returns a `Uint8Array` stringifies by joining the bytes, so a one-byte
   blob holding `5` becomes the number `5`: core returns `5` as
   `stale_after` and compares `now >= 5`. A driver that returns a Node
   `Buffer` (as `better-sqlite3` does) decodes the bytes as UTF-8 text, so
   the same blob gives `NaN`. The crate returns `None` and reads the fact
   stale either way. Where the string form is not a number, core gets
   `NaN` and both results match.
3. **A non-INTEGER `updated_at` on a row with an actor.** The column is
   `INTEGER NOT NULL` (`packages/core/src/db/schema.ts:16`). Core passes
   `Number(updated_at)` as the cutoff. The crate passes the hydrated DTO
   value, which is `0` for any REAL, TEXT or BLOB value (computed in
   `map_row_to_fact`). With a cutoff of `0`, every event with a parseable
   `at` ≥ epoch 0 is current. An event dated before 1970 stays non-current.
   Core gets a fractional cutoff from a REAL value, and a `NaN` cutoff from
   most text, which makes no event current. The crate must not add a second
   `updated_at` coercion for this rule.
4. **A non-TEXT `generated_by` on a row with an actor.** Core passes
   `row.generated_by ?? null` through unchanged, so an INTEGER, REAL or BLOB
   actor stays on the fact with its own type
   (`packages/core/src/repositories/EntryRepository.ts:107`). The crate's
   DTO is `Option<String>`: any non-NULL `generated_by` turns the currency
   cutoff on, but only TEXT decodes (lossily) into the DTO — INTEGER, REAL
   and BLOB actors restrict the tier while `generated_by` reads `None`. No
   engine writer puts a non-TEXT storage class in this column.

One existing difference stays as it is: a finite REAL `stale_after` hydrates into the `i64` DTO field by truncation (computed in `map_row_to_fact`). Its `is_stale` result now matches core, because the comparison uses the `f64` value.

## Files touched

Changed:

- `crates/graphrag-core/src/okf.rs` — `parse_okf_timestamp` (new), `is_stale_after` and `derive_trust_tier` (v0.3), `parse_stale_after` removed, module comment, unit tests (Proposed change §1)
- `crates/graphrag-core/src/hydrate.rs` — `stale_after_raw` projection, `is_stale` and `trust_tier` rules, comments (§2)
- `crates/graphrag-core/src/schema_check.rs` — required column, divergence comment removed (§3)
- `crates/graphrag-core/README.md` — note removed, schema-contract sentence, four declared differences (§4)
- `crates/graphrag-core/tests/hydrate_tests.rs` — both DDLs (§5), new hydration tests, fixture replay (Test plan)
- `crates/graphrag-core/tests/engine_tests.rs` — DDL (§5)
- `crates/graphrag-core/tests/lifecycle_tests.rs` — DDL (§5), missing-column test (Test plan)
- `crates/graphrag-core/tests/walk_tests.rs` — DDL (§5), `okf_v03_read_rules` arm in `seed_fixture_graph` + replay test (§6)
- `crates/graphrag-core/examples/proof.rs` — DDL (§5)
- `crates/graphrag-core/src/bin/bench-traversal.rs` — DDL (§5)
- `packages/core/__tests__/traversalFixtures.generator.test.ts` — `okf_v03_read_rules` scenario, parity count 22 → 23, on-disk total 27 → 28, `existsSync` guard in the write loop (§6)
- `docs/okf-profile.md` — §13.8 downgrade bullet rewording (§7; owner ruling 2026-12-04, this lane)
- `crates/graphrag-core/tests/fixtures/parity/okf_v03_read_rules.json` — new, written by the generator, never by hand (§6)
- `specs/graphrag-v20-read-rules/spec.md`, `plan.md`, `LEDGER.md` — this cycle (`specs/README.md` lifecycle)

Not changed, by decision:

- `crates/graphrag-core/Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml` — no dependency or toolchain change (INTENT rules 8 and 9)
- `crates/graphrag-core/src/types.rs` — no DTO field change (Approach, item 5)
- `specs/okf-v03/spec.md` — its §Out of scope bullet stays as the record of that cycle (Approach)
- `docs/ROADMAP.md` — issue #506 is not a roadmap step, so no done mark applies
- `CHANGELOG.md` and every `"version"` field — semantic-release owns them

## Test plan

Each test below must fail on commit `39836746`, or assert a value that this change keeps. Each must pass after the change.

### Unit tests in `okf.rs`

0. **Vectors with no direct twin.** `serde_json::Value` holds neither JavaScript `undefined` nor `NaN`. Each TypeScript vector that passes `undefined` must map to `Value::Null` in Rust, with the same expected value. Each one-argument TypeScript call maps to `generated_at = None` (`packages/okf/__tests__/v02-helpers.test.ts:15-41` and `:70-71`). Each vector that passes `NaN` has no Rust twin and is dropped. These are `v03-helpers.test.ts:57` and `v02-helpers.test.ts:108`. The storage-layer non-finite REAL test (test 8) covers the stale direction of `isStaleAfter(NaN)`. Every other vector in tests 1, 3 and 4 must have a Rust twin.
1. **`parse_okf_timestamp` mirrors `packages/okf/__tests__/v03-helpers.test.ts`.** Every vector in that file, apart from those test 0 names, must have a Rust twin with the same expected value. The vectors cover these cases:
   - accepted: the date-only form, `Z`, `+05:30` and `+23:59` offsets, fractions, lowercase `t` and `z`, nine fraction digits, a finite number;
   - rejected: `2025-02-29`, `+99:99`, an offset-less date-time, garbage, `""`, and non-scalar values.
2. **Port-specific vectors.** `0050-01-01` and `0099-12-31T00:00:00Z` must return `None`; `0100-01-01` must parse. `2026-01-01T23:59:60Z` must equal `2026-01-02T00:00:00Z`. `"\u{FEFF} 2026-01-01 \u{FEFF}"` must parse. `"\u{0085}2026-01-01"` must return `None`. `"2026-01-01T24:00:00Z"` and `"2026-01-01T00:60:00Z"` must return `None`. Every `parse_stale_after` vector in the existing `#[cfg(test)]` block (`okf.rs:218-275`) must be retargeted at `parse_okf_timestamp`, with `Some(f64)` expectations; the block must not lose its calendar coverage (`2025-13-01`, `2025-04-31`, `2025-00-10`, `2025-01-00`, `"2025-2-1"`, and the leap-day accept).
3. **`is_stale_after` mirrors the `isStaleAfter` block of `packages/okf/__tests__/v02-helpers.test.ts`.** The test `stale_unparseable_is_false` (`okf.rs:314-317`) must become `stale_unparseable_is_true`. New vectors: `""` and `"   "` are not stale; an offset date-time compares at its instant; `true`, `[]` and `{}` are stale.
4. **`derive_trust_tier` mirrors the `deriveTrustTier` block of `v02-helpers.test.ts` (lines 13-77).** The vectors cover these cases:
   - an event at the cutoff (`>=`), and a human event before the cutoff;
   - an unparseable `at`;
   - an unreadable and a parseable `generated_at` string;
   - a bare mapping.

   The test `trust_tier_non_array_is_unverified` (`okf.rs:203-209`) must change to expect `HumanReviewed` for `{"by":"human:x"}`, under a name that says so.
5. **Restriction edge vectors.** `Some(&Value::Null)` must behave as `None`. A `null` element under a restriction must be non-current, with no panic (Declared differences, item 1). `0`, `false` and `""` as `verified` must return `Unverified`.

### Hydration tests in `tests/hydrate_tests.rs`

6. A row with only `stale_after_raw = 'next tuesday'` must read `is_stale == true` at `now_ms` values `0` and `i64::MAX`.
7. A row with `stale_after_raw = ''` must read stale. A row with a future `stale_after` epoch and a non-NULL `stale_after_raw` must read stale.
8. A row with TEXT `'2999-01-01'` in `stale_after` must read stale, with `stale_after == None`. A row with a non-finite REAL in `stale_after` (a `9e999` insert stores ±Infinity) must also read stale (Proposed change §2, the `is_stale` rule). A row with the one-byte BLOB `X'05'` in `stale_after` must read stale, with `stale_after == None` (Declared differences, item 2). These rows must be written with raw SQL: `seed_row` (`hydrate_tests.rs:67-98`) renders values through `serde_json::Value`, so it cannot express `X'05'` or `9e999`.
9. A row with `generated_by` set, `updated_at = 1767225600000`, and a human event before that instant must read `unverified`. The same row with the event at the instant must read `human-reviewed`.
10. A row with `generated_by = ''` must be restricted. A row with `generated_by` NULL must keep the sticky tier.
11. A row with `generated_by` set and `okf_verified = '[null, {"by":"human:x","at":"2026-06-01T00:00:00Z"}]'` must hydrate without a panic. With `updated_at = 1767225600000`, it must read `human-reviewed`.
12. **Fixture replay.** A test must seed the `okf_v03_read_rules` rows value for value, as the generator seeds them. It must hydrate them and assert each `expectedFactProjections` entry. A comment must name the generator scenario as the seed source. The test must write these rows with raw SQL or with an extended `seed_row`: `seed_row` pins `updated_at = 1` and cannot override it, and test 12 needs the `1767225600000` family.
13. The existing tests `derived_fields_from_stale_after_and_okf_verified`, `now_ms_parameter_is_respected_by_caller` and `replays_time_derived_fact_fields_fixture` must pass unchanged. Their rows carry no actor and no raw value.

### Schema test in `tests/lifecycle_tests.rs`

14. A store with marker 20 and an `entries` table without `stale_after_raw` must fail with `SchemaMismatch`. The message must name `stale_after_raw`. The store must be unchanged after the failure.
15. A store with marker 20 whose `entries` table has `stale_after_raw` but not `okf_extra` must pass `validate_schema_conn`. This proves `okf_extra` is intentionally unrequired (Proposed change §3).

### TypeScript generator

16. The `okf_v03_read_rules` scenario must produce the committed fixture. The run with `UPDATE_FIXTURES=1` must create the file when it does not exist. The drift check must pass in the default mode. The count invariants must read 23 parity scenarios and 28 fixture files.
17. With the fixture file deleted, a default-mode run must fail the drift assertion and must not throw `ENOENT`. This test is a manual check during implementation; it leaves no committed artifact.

### Verification commands

Run from `crates/graphrag-core`:

```sh
cargo test --locked
cargo run --locked --example proof
cargo run --locked --bin bench-traversal
```

Run from the repository root:

```sh
UPDATE_FIXTURES=1 pnpm --filter @equationalapplications/core-llm-wiki exec vitest run __tests__/traversalFixtures.generator.test.ts   # creates the new fixture (needs the existsSync guard, §6)
pnpm --filter @equationalapplications/core-llm-wiki exec vitest run __tests__/traversalFixtures.generator.test.ts                    # drift check
pnpm test
```

## Release shape

- The crate commits use `fix(graphrag-core):`, as earlier crate fixes did (for example "fix(graphrag-core): proof example stamps schema 18"). The generator scenario uses `test(core):`.
- semantic-release cuts a patch release from a `fix` commit. No published npm package changes behavior.
- The crate is not published. Continuous integration (CI) runs `cargo test`, the proof example and the bench smoke. It never runs `cargo publish` (`.github/workflows/test.yml:254-287`). The removal of `parse_stale_after` and the new `derive_trust_tier` parameter therefore carry no semver obligation.
- No commit carries a `BREAKING CHANGE` footer, and no commit uses `feat!`.

## Out of scope

- **New `WikiFact` fields.** `stale_after_raw`, `okf_extra`, and the seven schema-v18-and-earlier keys stay off the native DTO (Approach, rejected alternatives).
- **Reading `okf_extra`.** It has no effect on `isStale` or `trustTier`.
- **The `tasks` table.** The crate reads only `entries` and `edges` (`schema_check.rs:80-81`), so core's `mapRowToTask` rules have no crate twin.
- **Export behavior.** The crate has no export path. This spec does not change the owner's 2026-12-04 export ruling. Under that ruling, raw-only rows export with no `stale_after` key on `llm-wiki/1` and `llm-wiki/2`. No export writes a synthetic past cutoff (INTENT rule 6).
- **Routing the production read path through the crate.** INTENT §Out of scope forbids it until the adoption gates pass (rule 11). This spec moves no gate.
- **Re-syncing the test DDLs to the full v20 schema.** Each DDL gains the two v20 columns only (Proposed change §5).
- **Other pre-existing coercion differences** for values outside the schema, apart from those in "Declared differences" (four found; the first was retired by #510). This spec does not audit them.

## Open questions

Both open questions are resolved by owner ruling (2026-12-04, thread 1578057465407213717); none remain.

1. **The `llm-wiki/2` downgrade doc edit** belongs in this lane (owner ruling). It is Proposed change §7 and a Files-touched entry; the plan gains one task for it.
2. **Core's `TypeError` on a `null` `okf_verified` element** is tracked as `equationalapplications/expo-llm-wiki#510` (owner ruling: separate issue; PR #509 does not touch `packages/okf`). RESOLVED by #510 (PR #512, 2026-12-04 owner ruling: fix, not document): both engines now drop non-object `okf_verified` elements on both branches; declared difference 1 is retired (see "Declared differences").
