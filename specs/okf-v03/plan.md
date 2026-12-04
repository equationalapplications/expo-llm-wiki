# OKF v0.2 → v0.3 adoption — plan (PR #505)

Spec: `specs/okf-v03/spec.md` (rev: **Reviewed**, owner-approved 2026-12-03).
Branch `spec/okf-v03` · baseline `872ac071` · one PR, draft until implemented.
Executor: `superpowers:executing-plans` or `superpowers:subagent-driven-development`; spec wins on every conflict.

Two owner hygiene notes carried from the approval (2026-12-03), folded into the tasks below:

1. **T6** — `buildRootIndexMd` (§A5/§B7) explicitly strips the reserved `x-llm-wiki-raw` slot when emitting `llm-wiki/1` or `/2`, so it is never serialized as a literal YAML key on older profiles.
2. **T16** — `importDump` (§B12) applies the same `raw_block_invalid` structural + §A3e anchor check to `bundleMetadata["x-llm-wiki-raw"]` as to `okf_extra["x-llm-wiki-raw"]` (excluding `okf_version`/`profile` keys), so an untrusted JSON dump cannot inject arbitrary frontmatter lines into root `index.md`.

## Global constraints (every task)

- **pnpm only**; never `npm install`, never a stray lockfile. 14-day `minimumReleaseAge` gate is binding — no new deps are added anywhere in this plan (INTENT rule 8: `packages/okf` stays zero-runtime-dep, all parsers hand-rolled).
- **No `feat!`, no `BREAKING CHANGE` footer**, and no body line may *start* with `BREAKING CHANGE` (it parses as a footer and publishes 8.0.0). Releases: `feat(okf):` minor + `feat(core):` minor; other packages ride the shared version with no API change.
- **Never edit `CHANGELOG.md` or any `"version"` field.** `packages/*/package.json` edits in this plan are `description` only (T7, T26).
- **Merge commits only** on PR #505; conventional commits name the spec section they fulfill; tick a ledger box only after that task's verification passes.
- Exact pinned values used across tasks: stamp actor string `process:llm-wiki`; `okf_extra` serialized cap **16,000 chars**; `stale_after_raw` clip **`IMPORT_TITLE_MAX`** (`ImportExportService.ts:22`); `skippedFiles` cap **100** with `skippedFilesOmitted` count; reserved slots `okf_extra["x-llm-wiki-raw"]` and `okf_extra.generated`; meta key `okf_bundle_metadata:${entityId}` in `{prefix}meta`; migration **v20**; Rust pin **20**.
- Golden-v1, golden-v2, legacy-profile-0 fixtures stay byte-identical for `llm-wiki/1`//`2` paths; both new fixtures hold only validity that ended before the fixture date.

## Review focus (inputs no task's happy path covers)

1. **A foreign-edited bundle** (edited-v3 shapes): comments, indented keys, block forms, `FP&A`-style scalars — parser must read upstream's own Appendix A file with its own `title`, no hoisted keys, and never emit anchors it consumed.
2. **Present-but-unreadable values** (`stale_after: garbage`, offset-less datetimes, block-scalar `status`, non-scalar `status`) — never fresh, never `stable`, never a crash; the tier can only go down.
3. **Untrusted JSON dump fields** (`okf_extra`, `bundleMetadata`, `stale_after_raw` of any JSON type) — validated, clipped or dropped with content-free diagnostics; `formatOkfBundle` must never throw on a stored extra.
4. **Entity-id leakage**: re-importing a bundle under a new `entityId` must leave no trace of the old id in `okf_extra` (mapped-key constants include `id`/`entity_id`).
5. **Old readers**: every `llm-wiki/1`//`2` emission path byte-unchanged; a core older than this release reading `llm-wiki/3` fails soft (§F notes for the release PR body).

---

## Phase 1 — packages/okf primitives

### Task 1: T1 — `parseOkfTimestamp` + §5.5-conformant `isStaleAfter` (spec §A1)

**Files:** Create `packages/okf/src/v03-helpers.ts`; modify `packages/okf/src/v02-helpers.ts`, `packages/okf/src/index.ts`; test `packages/okf/__tests__/v03-helpers.test.ts` (new), `packages/okf/__tests__/v02-helpers.test.ts`.

**Interfaces (produces):**
- `parseOkfTimestamp(value: unknown): number | null` — RFC 3339 date-time **with explicit offset** or date-only `YYYY-MM-DD` (UTC midnight); quoted-vs-native equivalence (both arrive as strings); epoch ms or `null` (offset-less date-time, e.g. `2026-01-01T00:00:00`, garbage → `null`).
- `isStaleAfter(staleAfter: string | number | null, now: number): boolean` — same signature; `null`/`undefined`/empty/whitespace → not stale; finite number or parseable string → `now >= cutoff`; anything else → **stale**.
- `parseStaleAfter` becomes private, delegating to `parseOkfTimestamp` (date-only path and calendar-invalid rejection unchanged); `latestVerified` / `formatVerifiedJson` read `at` through `parseOkfTimestamp` (unparseable sorts last by the lexical tiebreak, never "latest").

**Test:** `v03-helpers.test.ts` — date-only (UTC midnight; `2025-02-29` rejected), `…Z`, `…+05:30`, fractional seconds, offset-less datetime rejected, garbage rejected, quoted/native equivalence. `v02-helpers.test.ts` — `isStaleAfter`: `null`, `''`, `'  '` not stale; date, offset date-time, finite number compare; `'garbage'`, offset-less, `NaN` stale.
**Verify:** `pnpm -C packages/okf test`.
**Commit:** `feat(okf): parseOkfTimestamp helper and §5.5-conformant isStaleAfter (spec §A1)`

### Task 2: T2 — `deriveTrustTier(verified, generatedAt?)` (spec §A2, ruling R2)

**Files:** `packages/okf/src/v02-helpers.ts`; test `v02-helpers.test.ts`.

**Interfaces:** `deriveTrustTier(verified: OkfVerified | undefined, generatedAt?: number | string): TrustTier` — second optional param (epoch ms or parseable string); when provided, only events whose parsed `at >= generatedAt` are current; an event whose `at` does not parse is ignored for tiering; when absent/null all events are current (1-arg results identical to today); a `generatedAt` string that does not parse → no event current. `verified` accepts a bare mapping (`parseVerifiedFlexible` semantics) — today a mapping throws.

**Test:** current human ⇒ `human-reviewed`; pre-rewrite human + post-rewrite process ⇒ `machine-confirmed` (§5.3 example); 1-arg calls reproduce today's sticky results exactly (regression); unparseable event `at` ignored; bare mapping accepted; unparseable `generatedAt` string ⇒ down-tiered.
**Verify:** `pnpm -C packages/okf test`.
**Commit:** `feat(okf): deriveTrustTier currency window (spec §A2, ruling R2)`

### Task 3: T3 — Frontmatter parser: comments, indentation, raw/issues, anchors, inexact scalars (spec §A3a/b/d/e/f)

**Files:** `packages/okf/src/frontmatter.ts`; tests `frontmatter.test.ts`, `v02-frontmatter.test.ts`.

**Interfaces (produces):** `parseFrontmatter(content): { frontmatter: OkfFrontmatter; rest: string; raw: Record<string, string>; issues: Array<{ key: string; reason: string }> }` — two additive fields. Behavior: full-line comments skipped; a `#` after whitespace outside quotes starts a comment (URL fragments and `#` in quotes are data); a line starting with whitespace is never a top-level key (belongs to the nearest preceding key; an inline value continued on indented lines ⇒ unrepresentable, reason `multiline_scalar`, first line never stored); keys whose value the parser cannot represent are handed back in `raw` (lines verbatim, key line included, trailing blanks excluded) with an `issues` entry (`nested_too_deep`, `block_scalar`, `multiline_scalar`, `malformed`) and are absent from `frontmatter`; anchors/aliases (`&`/`*` at the start of a node, outside quotes) are rejected to `issues` only (`anchor_or_alias`) — never kept as raw lines, mapped or unmapped — replacing today's key-with-null; inexact plain scalars (`1.10`, `1234567890123456789`, `True`, `~`) parse as today AND place their line in `raw` with no issue. No key is ever stored as `null` anymore.

**Test (one case per rule):** full-line comment skipped; `status: stable   # note` reads `stable`; `"2026-12-31T00:00:00Z"   # note` reads the quoted value; `https://x/y#frag` and `"a # b"` keep `#`; `title: R&D notes` reads whole; `&a`/`*a` at node start rejected to `issues` only; indented continuation ⇒ `raw` + `multiline_scalar`; `x-id: 1234567890123456789` and `x-v: 1.10` parse + raw-line. Regression: every frontmatter block in golden-v1, golden-v2, legacy-profile-0 parses to today's values.
**Verify:** `pnpm -C packages/okf test`.
**Commit:** `feat(okf): hand-rolled frontmatter comment/indentation rules with raw+issues hand-back (spec §A3)`

### Task 4: T4 — Frontmatter parser: one bounded block level + `rawBlocks` emission (spec §A3c, §A7)

**Files:** `packages/okf/src/frontmatter.ts`, `packages/okf/src/concept.ts`; tests `frontmatter.test.ts`, `concept.test.ts`.

**Interfaces:**
- Block structure (one level): a top-level key with no inline value opens a block mapping (indented `k: v` at one indentation) or block list (`- ` items: scalars, single-line flow collections, or `- k: v` + aligned continuation lines — v0.3 §5.2's form). Key/value separator inside a block: colon + space or end of line (so `- http://x/y` is a scalar). Value: scalar or single-line flow collection; `executor:` with `receipt: [a, b]` reads; `x: { a: { b: 1 } }` ⇒ whole key to `raw` (`nested_too_deep`). Key with no value and no block ⇒ `[]` as today. Block without one indentation ⇒ `raw`. Empty key list + `key:` + block-scalar indicator (`|`/`>`) ⇒ `raw` (`block_scalar`).
- `serializeFrontmatter(fm, options?: { rawBlocks?: string[] })` and `buildConceptDocument(fm, body, options?)`: `rawBlocks` entries written verbatim after serialized keys, before closing `---`; without the option output byte-identical to today.
- `parseConcept(content)` passes `raw` and `issues` through.

**Test:** block mapping / block list of flow mappings / block list of block mappings each parse to the same value as their flow form; block scalar, over-deep block, multi-line flow ⇒ `raw` + issue, no frontmatter key; `serializeFrontmatter` `rawBlocks` written verbatim; no-option output byte-identical (golden fixtures); upstream Appendix A `computations/revenue.md` (composite per refinement 45) parses with its own `title`, no top-level `resource`, `status: stable`, parseable `stale_after`, two `sources` mappings, `executor`/`attester` mappings, `parameters` list of one mapping, no hoisted keys.
**Verify:** `pnpm -C packages/okf test`.
**Commit:** `feat(okf): one-level block structure in frontmatter parser; rawBlocks emission (spec §A3c, §A7)`

### Task 5: T5 — `parseSourcesFlexible` + type surface (spec §A4, §A6)

**Files:** `packages/okf/src/v02-helpers.ts`, `packages/okf/src/types.ts`, `packages/okf/src/index.ts`; test `v02-helpers.test.ts`.

**Interfaces:** `parseSourcesFlexible(value: unknown): { sources: OkfSource[]; ignored: number }` — bare mapping ⇒ one-item list (§11.2 rule 2); an entry kept only when it is a mapping with a non-empty string `resource` (§5.1 REQUIRED); `ignored` counts the rest. `OkfFrontmatter` documents optional `superseded_by?: string` (§5.4/§6.2, doc-only). `index.ts` exports the new helpers. Nested families keep index signatures; `formatSourcesJson`/`formatVerifiedJson`/`latestVerified` serialize full objects (no retyping — refinement 47).

**Test:** bare mapping ⇒ one source; string entry and entry without `resource` ignored + counted; `[]` stays empty; exports resolve (`pnpm -C packages/okf exec tsc --noEmit`).
**Verify:** `pnpm -C packages/okf test && pnpm -C packages/okf typecheck`.
**Commit:** `feat(okf): parseSourcesFlexible and v0.3 surface exports (spec §A4, §A6)`

### Task 6: T6 — Root-index metadata parse/emit (spec §A5, §B7; owner hygiene note 1)

**Files:** `packages/okf/src/index-md.ts`; test `index-md.test.ts`.

**Interfaces:**
- `buildRootIndexMd(okfVersion, sections, options?: { profile?: string; bundleMetadata?: Record<string, OkfFrontmatterValue>; rawBlocks?: string[] })` — `bundleMetadata` keys emitted verbatim after `okf_version`/`profile`; reserved slot `x-llm-wiki-raw` (a `Record<key, lines>` inside `bundleMetadata`) is written **only when `profile` is `llm-wiki/3`**, as verbatim lines after the metadata keys, and is **stripped explicitly on `llm-wiki/1`//`2`** so it can never serialize as a literal key on older profiles (owner note 1). `okf_version`/`profile` themselves are never taken from `bundleMetadata`.
- `parseRootIndexMd(content): { okf_version?: string; profile?: string; metadata: Record<string, OkfFrontmatterValue>; raw: Record<string, string>; issues: Array<{ key: string; reason: string }> }` — `metadata` holds every key except `okf_version`/`profile` and the synthesized empty `type`; unparsed keys' lines kept under `metadata["x-llm-wiki-raw"]`; anchors dropped + reported.

**Test:** metadata round-trip incl. `x-` keys; a root `description: >` round-trips byte-equal via the raw slot on v3; no `type` key in stored metadata or re-export; `/1`//`2` emission with a `bundleMetadata` carrying `x-llm-wiki-raw` contains no `x-llm-wiki-raw` line; v3 emission writes it.
**Verify:** `pnpm -C packages/okf test`.
**Commit:** `feat(okf): root-index frontmatter metadata round-trip (spec §A5, §B7; owner note 1)`

### Task 7: T7 — Fixtures + README (spec §B10)

**Files:** Create `packages/okf/fixtures/golden-v3/**`, `packages/okf/fixtures/edited-v3/**`; modify `packages/okf/fixtures/SHA256SUMS`, `packages/okf/fixtures/README.md`, `packages/okf/README.md` (conformance section → v0.3, links → `open-knowledge-format/open-knowledge-format`), `packages/okf/package.json` (**description only**).

**Content:** `golden-v3` = serializer output covering the Test plan's golden-v3 line: extras (top-level + nested), bundle metadata, `/`-rooted + relative links, unknown status, unparseable + RFC 3339 `stale_after`, deprecated concept with `superseded_by` path, `team:` verifier, an ended supersession and an `expire()` archive projected as `status: deprecated` + `x-llm-wiki-lifecycle`. `edited-v3` = one of our bundles as another tool would leave it: Appendix A frontmatter on a `facts/` file, `FP&A reporting handbook` source title, scalar `tags`, a `1.10` extra, folded two-line scalar, commented `status`/`stale_after`, full-line comments, block-form `generated`/`verified`/`sources`, `description: >`, a block nested past the bound, an anchor, a type-less file. Both fixtures: validity ended before fixture date only. `SHA256SUMS` gains entries for both (drift guard enforced by `sha256.test.ts`); final round-trip validation lands with the core tests (T15, T19, T20) — fixture bytes may still be adjusted by those tasks, so re-run `sha256.test.ts` after any edit.

**Test:** `pnpm -C packages/okf test` (SHA guard green); README states v0.1–v0.3.
**Verify:** `pnpm -C packages/okf test`.
**Commit:** `test(okf): golden-v3 and edited-v3 fixtures with SHA guard; README to v0.3 (spec §B10)`

## Phase 2 — packages/core storage and import

### Task 8: T8 — Migration v20 + Rust pin + row shape (spec §F, §B11 hydration)

**Files:** `packages/core/src/db/schema.ts` (fresh-install `CREATE TABLE` columns **and** `MIGRATIONS` entry — the v10 pattern), `packages/core/src/db/migrations.ts`, `crates/graphrag-core/src/schema_check.rs` (`REQUIRED_SCHEMA_VERSION = 20` + comment), `packages/core/src/types.ts`, `packages/core/src/repositories/EntryRepository.ts` + `TaskRepository.ts` (hydration + INSERT bindings for the two new columns), tests: new `packages/core/__tests__/migrationV20.test.ts`, `repositories/EntryRepository.test.ts`.

**Content:**
```sql
ALTER TABLE {prefix}entries ADD COLUMN stale_after_raw TEXT;
ALTER TABLE {prefix}entries ADD COLUMN okf_extra TEXT;      -- JSON object
ALTER TABLE {prefix}tasks  ADD COLUMN stale_after_raw TEXT;
ALTER TABLE {prefix}tasks  ADD COLUMN okf_extra TEXT;
```
No indexes. `WikiFact`/`WikiTask` gain `stale_after_raw?: string | null` and `okf_extra?: Record<string, unknown> | null`; `lifecycle_status` widens to `'draft' | 'stable' | 'deprecated' | (string & {})` on both (input APIs keep the three-value union). Hydration: `mapRowToFact`/`mapRowToTask` parse the new columns and pass `generatedAt` to `deriveTrustTier` as `generated_by != null ? updated_at : null` (§B11). `upsert`/`upsertForImport` INSERT lists bind the two new columns (SET-clause policy is T15's).

**Test:** fresh install gets columns; v19→v20 upgrade preserves rows; `cargo test` in `crates/graphrag-core` passes; hydration round-trips both columns.
**Verify:** `pnpm -C packages/core test -- migrationV20` then `cd crates/graphrag-core && cargo test`.
**Commit:** `feat(core): migration v20 — stale_after_raw + okf_extra; Rust schema pin 20 (spec §F)`

### Task 9: T9 — Detection branches (spec §B1)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`; tests `parseOkfBundleV3.test.ts` (new), `parseOkfBundleV2.test.ts` (regression).

**Content:** `okf_version: '0.3'` branches mirroring the v0.2 set: explicit `profile: 'llm-wiki/3'`; version-only (`profile` undefined + `0.3`); unknown profile + `0.3` (best-effort). Versions compare as `<major>.<minor>` integers; a declared `0.4` reads as v0.3 best-effort; a non-conforming value counts as no version. `summaryEligible` unchanged for ≤0.2 branches. Four gates hang off "is a v0.3 bundle": strict paths (T14), no `# Citations` fallback (T12), type-less skip (T18), `x-llm-wiki-lifecycle` restore (T20) — introduced here as booleans, wired by their tasks.

**Test:** the three 0.3 branches produce a v0.3-eligible dump; each existing branch (golden-v1, golden-v2, legacy-profile-0, version-only 0.1/0.2, unknown-profile 0.2) unchanged.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle`.
**Commit:** `feat(core): OKF v0.3 bundle detection branches (spec §B1)`

### Task 10: T10 — `status` vocabulary: stop coercing (spec §B4 storage, refinement 34)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`; tests `parseOkfBundleV3.test.ts`, `parseOkfBundle.test.ts`.

**Content:** facts and tasks store the raw string when outside `draft|stable|deprecated`; empty string/`null` ⇒ `stable`; non-string scalar ⇒ string form; list/mapping ⇒ compact JSON text + (T18's) report. v0.1 rule: under `usesV1StatusRule` (llm-wiki/1, profile 0) wire `status` stays execution state, lifecycle `stable`. v0.2/v0.3 task route: absent `execution_status` + execution-valued wire `status` ⇒ execution state + lifecycle `stable` (today's fallback); any other out-of-vocabulary value stored raw. Export emits the stored value (T19); write API stays three-value (`setLifecycleStatus`/`setLifecycleStatusTask`).

**Test:** `status: wip` imports with `lifecycle_status: 'wip'`; `status: ""`/null ⇒ `stable`; list status ⇒ JSON text; golden-v1/profile-0 task with `status: pending` ⇒ lifecycle `stable`, execution `pending`; v0.2 task with `status: pending`, no `execution_status` ⇒ same.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle`.
**Commit:** `feat(core): store unknown OKF status values verbatim (spec §B4, refinement 34)`

### Task 11: T11 — `stale_after` pair on import (spec §B3, owner fix 5)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`, `packages/core/src/db/okf-trust-writes.ts` (`setStaleAfter`, `setStaleAfterTask`); tests `parseOkfBundleV3.test.ts`, `okfTrustWrites.test.ts`.

**Content:** import: `YYYY-MM-DD` and offset-bearing RFC 3339 ⇒ epoch into `stale_after` (`stale_after_raw` NULL); present-but-unparseable ⇒ verbatim into `stale_after_raw` (epoch NULL); absent ⇒ both NULL. Non-string values: `null`/`''`/empty list absent; other scalar ⇒ string form; list/mapping ⇒ compact JSON text; parser-unreadable `stale_after` ⇒ fixed text `unreadable` (T15 wires that; the rule is defined here). Writers (`setStaleAfter`/`setStaleAfterTask`): a valid cutoff sets `stale_after_raw = NULL`; clearing NULLs both. Import replaces the pair wholesale.

**Test:** `2026-09-23T18:00:00Z` imports to that instant (raw NULL); `garbage` stores raw verbatim; valid `setStaleAfter` clears a prior raw; clearing NULLs both; absent key ⇒ both NULL.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle okfTrustWrites`.
**Commit:** `feat(core): stale_after epoch/raw pair with writer exclusivity (spec §B3)`

### Task 12: T12 — Scalar `tags`, single-item `sources`, `# Citations` gate (spec §B5)

**Files:** `packages/core/src/utils/parseOkfBundle.ts` (both routes `:230`, `:355`); tests `parseOkfBundleV3.test.ts`, `parseOkfBundleV2.test.ts`.

**Content:** scalar string `tags` ⇒ one-element list; `''` ⇒ `[]`. Both routes switch to `parseSourcesFlexible` (T5): bare mapping ⇒ one source; a non-mapping entry or missing `resource` is ignored, counted for the report (`sources_entry_invalid:<n>`), and never cast into `okf_sources`. `# Citations` fallback: fires only when the `sources` key is absent **and** the bundle declares 0.2-or-earlier or no version (refinement 50); a parser-unreadable `sources` counts as present (rule defined here, wired with T15's issues).

**Test:** scalar `tags` imports as one tag; bare-mapping `sources` one source on both routes; entry without `resource` ignored (count visible via the dump once T18 lands — assert the kept rows here); `sources: []` still suppresses the fallback; fallback fires on a v0.2 bundle and not on v0.3.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle`.
**Commit:** `feat(core): scalar tags and single-item sources; citations fallback gated to ≤0.2 (spec §B5)`

### Task 13: T13 — `generated.at` through `parseOkfTimestamp` + fallback chain (spec §B11, refinements 18/24)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`; tests `parseOkfBundleV3.test.ts`, `parseOkfBundle.test.ts`.

**Content:** on both routes, `generated.at` parses via `parseOkfTimestamp` (not `parseFrontmatterTimestamp`'s `Date.parse`); offset-less datetime ⇒ not used. Legacy keys (`timestamp`, `updated_at`, `created_at`, …) keep `parseFrontmatterTimestamp`. `updated_at` precedence stays `generated.at → timestamp → legacy updated_at → now`; with `by` and no usable `at`: `timestamp`, then legacy `updated_at`, then import time (pinned by test). `generated` with no `by` ⇒ no actor stored, every event current.

**Test:** offset-less `generated.at` ignored with identical result under two `TZ` settings; `{ by, at: '2025-…' }` imports with `updated_at` in 2025 (historical test); `{ by }` alone takes `timestamp`; with neither takes import time and keeps the actor; `{ at }` alone stores no actor.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle`.
**Commit:** `feat(core): generated.at parsed per OKF v0.3 §5; fallback chain pinned (spec §B11)`

### Task 14: T14 — One path resolver, v0.3 strict vs legacy (spec §B2, refinements 14f/25/41)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`; tests `parseOkfBundleV3.test.ts`, `okfVersionInterop.test.ts` (new), `parseOkfBundleV2.test.ts` (regression).

**Content:** one resolver serves the edge builder and the `log.md` link (`related_entry_id`). `/`-prefixed target ⇒ strip slash, exact bundle-root lookup. Bare ⇒ file-directory resolution. v0.3 bundle: those are the **only** forms (every legacy pre-match gated off: direct map lookup of full path/`./`-form/entity-relative aliases, and the §12.1 bundle-root fallback). ≤0.2-or-no-version bundles: current order and results byte-identical for edges; log links additionally gain the `/`-rooted exact-root pre-lookup in front of today's resolution (`/facts/x.md` keeps resolving there). `/facts/x.md` never names `entities/demo/facts/x.md` (refinement 25). Log caller's facts-only filter stays. URI schemes stay excluded.

**Test (v0.3):** `/entities/demo/facts/x.md` resolves from a sibling file; entity-relative bare link and bare full-path link produce **no** edge; `/facts/x.md` resolves nowhere in body or log links. **Test (≤0.2):** golden-v1/v2 + legacy-profile-0 edges identical to today; log link `/facts/x.md` still resolves; the §12.1 bundle-root fallback still fires on a miss.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle okfVersionInterop`.
**Commit:** `feat(core): §6 path resolution — /-rooted and file-relative; strict on v0.3 bundles (spec §B2)`

### Task 15: T15 — `okf_extra` extraction and storage (spec §B8)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`, `packages/core/src/repositories/EntryRepository.ts` + `TaskRepository.ts` (`upsertForImport` SET columns; `upsert` INSERT-only), tests `parseOkfBundleV3.test.ts`, `okfProfileConformance.test.ts`, `repositories/EntryRepository.test.ts`.

**Content:** the two route constants (mapped keys = export-emitted ∪ import-read, verbatim lists in spec §B8 — `id`/`entity_id` included). Import computes `okf_extra` = every parsed top-level key not in the route constant (spec-known keys with no column included: `description`, §10.2 keys), plus reserved slots: `x-llm-wiki-raw` (raw lines of unparsed **unmapped** keys), `generated` (unknown nested keys of `generated`, `by`/`at` excluded). Unmapped wire key literally named `x-llm-wiki-raw` ⇒ dropped + reported. Unparsed **mapped** keys: value dropped + reported, with the three exceptions — `stale_after` ⇒ `stale_after_raw = 'unreadable'`; `status` ⇒ `lifecycle_status = 'unreadable'`; `sources` counts as present for the Citations rule. Mapped key with wrong-typed value (`title: [a]`, `generated: "x"`) ⇒ dropped + reported (`wrong_type`). Nested extras stored inline in `okf_sources`/`okf_verified`/`okf_usage_window`; `usage_window` extras inline. `upsertForImport` (both repos) sets `okf_extra` + `stale_after_raw` `= excluded.<col>`; `upsert` binds INSERT-only (preserves on conflict, per §C3).

**Test:** passthrough breadth — a concept with `description`, §10.2 keys, an `x-` key keeps all through parse (flow and block forms); no mapped key lands in `okf_extra` on either route (incl. `id`, `entity_id`); importing under a different `entityId` leaves no old-id trace; a hand-built `okf_extra` cannot shadow mapped keys on export (asserted fully in T19); block-scalar `stale_after` ⇒ `'unreadable'`; block-scalar `status` ⇒ `'unreadable'`; `generated` nested extras land in the reserved slot and re-attach on export (asserted in T19); in-place engine `upsert` leaves both columns as they were.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle okfProfileConformance`.
**Commit:** `feat(core): okf_extra passthrough with reserved raw/generated slots (spec §B8)`

### Task 16: T16 — `importDump` forwarding + checks + diagnostics (spec §B12, refinements 23/39/49; owner hygiene note 2)

**Files:** `packages/core/src/services/ImportExportService.ts`, `packages/core/src/utils/diagnostics.ts`, `packages/core/src/types.ts` (the two codes in the `WikiDiagnosticCode` union at `:1035`); tests `services/ImportExportService.test.ts`, new `okfImportChecks.test.ts`.

**Content:** the field-by-field fact/task rebuilds (`:495-520`, `:612-628`) forward `okf_extra` and `stale_after_raw`. Checks before write, drop emits a content-free `warn` diagnostic (ids + reason slug, never a value), codes registered beside `source_pointer_invalid` (`:460`) with severity/text in `diagnostics.ts` (`:67`, `:131`):
- `okf_extra` must be a plain JSON object (`generated`/`x-llm-wiki-raw` plain objects too; raw slot values strings) else NULL — `okf_extra_invalid` / `not_object`.
- Serialized `okf_extra` ≤ 16,000 chars else NULL — `okf_extra_invalid` / `too_large`.
- Every value serializable within the §A3c bound else NULL — `okf_extra_invalid` / `not_serializable`.
- Each `x-llm-wiki-raw` entry: key outside the route constant, first line `key:`, later lines blank/indented, passes the §A3e anchor test; else the entry alone is dropped — `okf_extra_invalid` / `raw_block_invalid`.
- `stale_after_raw`: string clipped to `IMPORT_TITLE_MAX`; non-string kept as string form / compact JSON, clipped; a finite `stale_after` stores no raw value.
- `bundleMetadata` same plain-object + size checks ⇒ `okf_bundle_metadata_invalid`; its `x-llm-wiki-raw` slot gets the same `raw_block_invalid` structural + anchor check as `okf_extra`'s, excluding `okf_version`/`profile` keys (**owner note 2**); an invalid `bundleMetadata` is treated as absent (so `merge: false` deletes the stored key, §D).

**Test:** extras + raw survive `exportDump` → `importDump` for facts and tasks; string/array/>16k `okf_extra` ⇒ NULL + one diagnostic naming id + reason, no part of the value; same for `bundleMetadata`; both-finite-and-raw ⇒ no raw stored; malicious `bundleMetadata.x-llm-wiki-raw` entry (unindented continuation line / anchor) dropped with `raw_block_invalid`, clean entry kept.
**Verify:** `pnpm -C packages/core test -- ImportExport okfImportChecks`.
**Commit:** `feat(core): importDump forwards and validates okf_extra, stale_after_raw, bundleMetadata (spec §B12)`

### Task 17: T17 — Bundle metadata round-trip + wipe lists (spec §B7, §D partial, refinement 11)

**Files:** `packages/core/src/utils/parseOkfBundle.ts`, `packages/core/src/utils/formatOkfBundle.ts`, `packages/core/src/repositories/MetadataRepository.ts` (`bundleMetadataMetaKey(entityId)` → `okf_bundle_metadata:${entityId}`), `packages/core/src/services/MaintenanceService.ts` (`forget({ clearAll })` wipe list `:1353-1357`), `packages/core/src/services/ImportExportService.ts` (summary-rule write/delete `:286-293`); tests `okfProfileConformance.test.ts`, `services/MaintenanceService.test.ts`.

**Content:** `parseOkfBundle` copies root-index `metadata` onto the dump's entity object as `bundleMetadata` (beside `summary`). Import persists in `{prefix}meta` per entity — set when the dump carries metadata, delete when it does not and `merge: false`, keep otherwise (the summary's exact rule); re-import overwrites (latest bundle wins); only the entity-level field is read (top-level dump `bundleMetadata` ignored on import). Export reads it back onto the entity object. `formatOkfBundle` emits it on the bundle-root index for **every** profile (MUST is not version-gated), excluding `okf_version`/`profile`; emission order: top-level `dump.bundleMetadata` override wins; else emit only when the dump holds exactly one entity carrying one; multi-entity without override ⇒ none.

**Test:** import → reopen → `exportDump` re-emits the root-index frontmatter; multi-entity dump emits none; override wins; `forget({ clearAll: true })` removes the key; `importDump(merge: false)` without metadata removes it; `/2` export still emits stored metadata.
**Verify:** `pnpm -C packages/core test -- okfProfileConformance MaintenanceService`.
**Commit:** `feat(core): bundle-metadata round-trip in {prefix}meta with wipe coverage (spec §B7, §D)`

### Task 18: T18 — Parse report + type-less skip (spec §B13, §B6 import side, refinement 40)

**Files:** `packages/core/src/types.ts` (`MemoryDump.okf_parse_report`), `packages/core/src/utils/parseOkfBundle.ts`; tests `parseOkfBundleV3.test.ts`, `parseOkfBundleV2.test.ts`.

**Content:** `okf_parse_report` present only when it has entries; `importDump` ignores it. `skippedFiles`: type-less/empty-`type` `.md` under `facts/`/`tasks/` in a **v0.3 bundle** (`no_type`, skipped in alias pass + row pass), files outside the allow-list (`path_not_allowed`), capped at 100 with `skippedFilesOmitted` count. `droppedValues` (bundle-path keyed, covers root `index.md`): unreadable mapped keys (reason from parser `issues`), anchor/alias drops, reserved `x-llm-wiki-raw` wire key, non-scalar `status`, `sources_entry_invalid:<n>` (one entry per concept), `wrong_type`, `verified_entry_invalid:<n>`, `generated_without_by`, `x-llm-wiki-lifecycle` where not restored (`not_applicable`). Never a value. ≤0.2 bundles keep today's type-less behavior (`okf_type: ''`).

**Test:** v0.3 type-less file skipped, no link resolves to it, listed in report; v0.2 file imports as today; foreign-layout bundle lists its files with `path_not_allowed` and the 101st is counted; `verified` entries without `by`/`at` counted; `generated` without `by` reported; report absent when nothing dropped; `importDump` ignores it.
**Verify:** `pnpm -C packages/core test -- parseOkfBundle`.
**Commit:** `feat(core): okf_parse_report and v0.3 type-less skip (spec §B13, §B6)`

## Phase 3 — packages/core export

### Task 19: T19 — Export: extras/raw re-emission, `stale_after` precision, `okf_type` fallback, default flip (spec §B3/§B6/§B8 export sides, §F)

**Files:** `packages/core/src/utils/formatOkfBundle.ts`; tests `formatOkfBundleV3.test.ts` (new), `formatOkfBundleV2.test.ts` (regression), `okfProfileConformance.test.ts`.

**Content:** `OkfFormatProfile` gains `'llm-wiki/3'`; `DEFAULT_PROFILE` flips to it (v0.1/v0.2 paths remain via `options.profile`; `timestamp` back-compat duplicate keeps riding along). Extras, nested extras and raw lines emitted on `llm-wiki/3` only, filtered by the route's mapped-key constant (a hand-built `okf_extra` key in the constant is never written; the two reserved slots never spread as keys; `generated` slot written only inside an emitted `generated`); raw slot entries pass to `buildConceptDocument` as `rawBlocks`, skipping every key in the **route's mapped-key constant** — the same filter `okf_extra` uses, not merely the keys the builder happens to emit for this row — so a hand-built `okf_extra["x-llm-wiki-raw"]` cannot smuggle an omitted mapped key (`verified`, `stale_after`, …) onto the wire. `stale_after`: emit `stale_after_raw` verbatim when set; else epoch at stored precision (`YYYY-MM-DD` iff exactly UTC midnight, else full RFC 3339 UTC); `isoDateOrOmit` unchanged for `/2`. All four builders fall back on empty `okf_type` as well as null (every profile). `generated.at` stays full ISO (`isoOrFallback`) — already correct.

**Test:** golden-v3 round-trip lossless across the fidelity table; a hand-built `okf_extra` with `verified` key writes no `verified`; raw block with an unindented second line dropped with `raw_block_invalid` (diagnostic via export-side check or import of own output); `2026-09-23T18:00:00Z` re-exports as date-time, `2026-09-23` as date; `/2` output for a row with extras unchanged; stored row with `okf_type = ''` exports `type: fact`/`task` in every profile and survives a v0.3 round-trip; `&`/`*` as data — `FP&A reporting handbook` source and `{ note: Q&A }` extra survive `formatOkfBundle` → `parseOkfBundle`; `x-id: 1234567890123456789`/`x-v: 1.10` re-export with the same text; folded two-line `x-note` byte-equal; wire key named `x-llm-wiki-raw` dropped + reported.
**Verify:** `pnpm -C packages/core test -- formatOkfBundle okfProfileConformance`.
**Commit:** `feat(core): llm-wiki/3 export — extras, raw lines, stale_after precision, default flip (spec §B3/§B6/§B8/§F)`

### Task 20: T20 — `superseded_by` path form + wire status projection (spec §B9, refinements 17/42)

**Files:** `packages/core/src/utils/formatOkfBundle.ts`, `packages/core/src/utils/parseOkfBundle.ts`; tests `formatOkfBundleV3.test.ts`, `okfProfileConformance.test.ts`.

**Content:** `/3` emission: successor in dump ⇒ `/`-rooted bundle path; absent ⇒ stored value verbatim. Projection: `ended = valid_to != null && valid_to <= dump.generatedAt` (non-finite `generatedAt` projects nothing); when `ended` and stored lifecycle ≠ `deprecated` ⇒ emit `status: deprecated` + `x-llm-wiki-lifecycle: <stored>`; else stored status, no key. Import (v0.3): wire `deprecated` + non-empty `x-llm-wiki-lifecycle` ⇒ row lifecycle is that string (§B4 rules); any other wire status wins and the key is ignored; key is mapped (never in `okf_extra`); reported `not_applicable` where not restored (T18). `/1`//`2` unchanged (raw id verbatim). No edges from `superseded_by`; reads don't follow it.

**Test:** stable fact superseded in the past exports `deprecated` + `x-llm-wiki-lifecycle: stable` + `/`-rooted path, re-imports `stable`, `reopen()` leaves it live and `stable`; `expire()` archive exports the pair with no `superseded_by`, re-imports `stable` (no `reopen()` — it throws `not_superseded`); scheduled future end exports stored status; stored `deprecated` exports without the key; status edited to `stable` beside a leftover key imports `stable`; same dump formats to same bytes twice; successor outside dump written verbatim and stored verbatim after re-import; `/2` output unchanged.
**Verify:** `pnpm -C packages/core test -- formatOkfBundle okfProfileConformance`.
**Commit:** `feat(core): superseded_by path form and reversible wire status projection (spec §B9)`

## Phase 4 — engine write paths

### Task 21: T21 — Gated upserts + shared write instant (spec §C2, §C5, refinements 9/10/27/32)

**Files:** `packages/core/src/repositories/EntryRepository.ts` (`upsert` `:257`, ON CONFLICT `:302-321`; `hasChanged` note at `:1474-1477`), `TaskRepository.ts` (`upsert` `:113`); tests `repositories/EntryRepository.test.ts`, `repositories/TaskRepository.test.ts`, `daoDiscipline.test.ts`, new `upsertNoop.test.ts`.

**Content:** entries SET computes one `unchanged` predicate — null-safe `IS` over `title, body, tags (serialized), confidence` — gating
`updated_at = CASE WHEN unchanged THEN entries.updated_at ELSE excluded.updated_at END` and
`generated_by = CASE WHEN unchanged THEN entries.generated_by ELSE COALESCE(entries.generated_by, excluded.generated_by) END`.
`okf_type`/`source_*` still update; `okf_extra`/`stale_after_raw` stay out of SET (T15 split). `upsert` gains optional internal `at` bound as `updated_at` in place of its own clock read (§C5); `TaskRepository.upsert` already takes `updatedAt?` — §C5 uses it. Task mirror tuple: `description, priority, status, resolved_at` (deletion tombstone excluded). Outbox payloads report the **persisted** `updated_at`/`generated_by`. Note added beside the `hasChanged` comment: `source_hash` may now change while `updated_at` stays put; any future in-place re-hash caller must be checked. Scope note: `upsertGraph` replays still advance `updated_at` (deliberate; DELETE-then-UPDATE outbox shape unchanged).

**Test:** byte-identical re-upsert (entries and tasks) leaves `updated_at`/`generated_by` untouched and does not de-current `trustTier`; `confidence`-only change bumps + stamps (COALESCE from NULL); source-only change writes `source_ref`/`source_hash`/`source_type` but leaves both; `pending → done` task change advances; a write carrying a same-pass verification (`at` param equal to the event's `at`) stays current (`>=`); outbox payload carries persisted values; NULL column on either side causes no phantom bump (null-safe `IS`).
**Verify:** `pnpm -C packages/core test -- upsertNoop daoDiscipline EntryRepository TaskRepository`.
**Commit:** `feat(core): content-gated upsert no-op and shared write instant (spec §C2, §C5)`

### Task 22: T22 — Engine authorship stamping + heal downgrade discipline (spec §C1, §C4, refinements 12/14g/18)

**Files:** `packages/core/src/services/librarian/legacy.ts` (`:225` fact insert, `:256-262` task insert), `librarian/ops/apply.ts` (`insert()` helper `:169-181`, contradicts draft `:290`, supersede replacement `:297`, in-place UPDATE `:262`, task insert `:327-332`), `MaintenanceService.ts` (heal new facts `:2175`; `doRunHeal` writes), `IngestionService.ts` (partial path `:1213`; `upsertGraphCore` `:656` gains internal `authoredByEngine` flag — `true` from `ingestDocument` `:1058`, `false` from host `upsertGraph`, `WikiMemory.ts:1389`), `EntryRepository.ts` (`downgradeStaleInferred`, `downgradeByIds`); tests new `authorshipStamping.test.ts`, `services/MaintenanceService.test.ts`, `healBudget.test.ts`.

**Content:** every engine-authored content write sets `generated_by = COALESCE(generated_by, 'process:llm-wiki')` when it would be NULL — the listed sites, both librarian task inserts included; host-authored paths (`remember()`, host `supersede()` replacement, `WriteService`, host `upsertGraph`) never stamped; explicit actors and imported foreign actors never overwritten. §C4: both downgrade paths set the same COALESCE beside the `updated_at` bump; `downgradeByIds` gains the not-already-`tentative` filter and `RETURNING` so outbox UPDATEs publish only for changed rows; `heal_downgraded` receipts keep their meaning (verdict applied) even when the row write is skipped. §C5 site wiring: grounding writes (librarian, heal, ingest) read the clock once and pass it to `upsert`/`updatedAt` and the event's `at`/`last_verified_at` (list each from `groundingOutcome`'s callers, `utils/grounding.ts:107`).

**Test:** `ingestDocument` rows carry `process:llm-wiki`; host `upsertGraph` rows carry none; librarian facts/tasks stamped; ops-apply ADD/supersede-replacement/contradicts stamped; heal downgrades stamp a NULL actor and de-current a prior human verification; second sweep on already-tentative rows writes nothing and publishes no outbox UPDATE, receipt still emitted; grounded fact reads `machine-confirmed` and survives export → import; a human verification made before a heal rewrite is not current after it.
**Verify:** `pnpm -C packages/core test -- authorshipStamping MaintenanceService healBudget`.
**Commit:** `feat(core): engine authorship stamping and heal downgrade discipline (spec §C1, §C4, §C5)`

### Task 23: T23 — Trust-append extras preservation (spec §C landmine, refinement 29)

**Files:** `packages/core/src/db/okf-trust-writes.ts` (`writeOkfTrust` `:66-80`, `writeOkfTrustTask`); tests `okfTrustWrites.test.ts`, `daoDiscipline.test.ts`.

**Content:** replace the `json_object('by', …, 'at', …)` projection with a per-element patch (`json_patch(old_entry, json_object('by', …, 'at', …))`) so appended histories keep their `x-` extras; task variant symmetric. Trust/provenance/lifecycle/freshness writes still never touch `updated_at`; only `setGeneratedBy` touches `generated_by` (DAO table row recorded in profile §13, T26).

**Test:** append to a history whose entries carry `x-` keys preserves them; `by`/`at` of the appended entries correct; `last_verified_*` updated; no `updated_at` in any SET clause (regression).
**Verify:** `pnpm -C packages/core test -- okfTrustWrites daoDiscipline`.
**Commit:** `feat(core): extras-preserving OKF trust append via json_patch (spec §C landmine)`

### Task 24: T24 — Reads: `excludeDrafts` excludes unknown statuses (spec §B4 reads, refinement 16)

**Files:** `packages/core/src/repositories/EntryRepository.ts` (`findRecentByEntityIds` `:1790`; `findDraftIdsByEntityIds` `:1801-1811` — **renamed `findNotCurrentIdsByEntityIds`** to say what it returns; caller `RetrievalService.ts:213` updated), `EdgeRepository.ts` (`getNeighborhood` `:185`), `PromptService.ts` (`:344` heal corpus; anchor read without the column `:839` treated as today), `LintRepository.ts` + `services/LintService.ts` (`unknownStatus` count; typed-fact scan `:69` untouched), `packages/core/src/types.ts` (`WikiLintReport.unknownStatus`; `excludeDrafts` doc comments `:487-490`, `:578-582`, `:797-799`); tests `draftRepository.test.ts`, `repositories/EdgeRepository.test.ts`, `lint.test.ts`, `groundingPrompt.test.ts`.

**Content:** one definition — a fact passes `excludeDrafts` when `lifecycle_status IN ('stable','deprecated')`. Applied at the four sites. Draft list/count/promote queries and the lint typed-fact scan stay `= 'draft'` / pinned to the edge-violation query. `lint()` gains `unknownStatus` (live facts with none of the three), counted in `countFactHealth`; the documented way out is `setLifecycleStatus(id, entityId, 'stable')`.

**Test:** a live `status: wip` fact returns from a default read with raw value; absent from recency read, scored search, traversal, heal corpus under `excludeDrafts`; `deprecated` still passes; `lint().unknownStatus` counts it, `drafts` does not; typed-fact scan still includes it; `setLifecycleStatus(…, 'stable')` restores visibility.
**Verify:** `pnpm -C packages/core test -- draftRepository lint groundingPrompt EdgeRepository`.
**Commit:** `feat(core): excludeDrafts covers unknown statuses; lint unknownStatus count (spec §B4)`

### Task 25: T25 — Erasure coverage composite (spec §D)

**Files:** tests new `packages/core/__tests__/okfEraseCoverage.test.ts` (no production code expected — wipe lists landed in T16/T17).

**Test:** import a bundle carrying `okf_extra`, an unparseable `stale_after` and root-index metadata → `forget({ clearAll: true })` → `erase()` ⇒ zero rows with non-NULL `okf_extra`/`stale_after_raw`, no `okf_bundle_metadata:${entityId}` key, report verified; second case: `importDump(merge: false)` of a dump without metadata removes the key; single-fact and source-scoped `forget()` leave the record.
**Verify:** `pnpm -C packages/core test -- okfEraseCoverage`.
**Commit:** `test(core): erase coverage for okf_extra, stale_after_raw, bundle metadata (spec §D)`

## Phase 5 — documentation and release

### Task 26: T26 — Profile doc + docs site + READMEs (spec §E, refinement 28)

**Files:** `docs/okf-profile.md` (new §13, §14; §8 + §11.4 rewritten to the §A3 grammar; §11.6 updated-not-deleted; §9 fidelity rows + fixtures paragraph; changelog entry `llm-wiki/3 (2026-12-03): …` verbatim from spec §E); `apps/docs/src/content/docs/guides/okf.md`, `guides/diagnostics.md` (two new codes), `guides/drafts-and-grounding.md` (`excludeDrafts`), `concepts/trust-and-provenance.md`, `reference/types.md` (`lifecycle_status`, `okf_extra`, `stale_after_raw`, `unknownStatus`, `okf_parse_report`), `reference/wiki-memory.md`, `packages/core-okf.md`; `README.md` (`:22`, `:74`), `packages/core/README.md` (`:24`, `:60`), `packages/schema-software-org/README.md` (`:181`), `packages/core/package.json` (**description only**).

**Content:** §13 carries the mapped-key list, both reserved slots, the stamping rule, `superseded_by` path-form + projection, the /1//2 deviation note, the extension-key policy, and the six limits verbatim from spec §E. Line numbers in the spec's Files-touched section are the survey of 2026-12-03 — re-check each anchor at write time; docs describe the latest version only (owner ruling 2026-11-11).

**Test:** `pnpm -C apps/docs build` green; grep guard — no "v0.2-only" claims that v0.3 falsifies (`grep -rn "llm-wiki/2" apps/docs/src/content/docs/guides/okf.md` reviewed manually).
**Verify:** `pnpm -C apps/docs build`.
**Commit:** `docs: OKF v0.3 conformance — profile §13/§14, parser grammar, docs site, READMEs (spec §E)`

### Task 27: T27 — Full verification + release-shape notes (spec §F)

**Files:** none (verification + PR body content).

**Content:** release-shape notes for the PR body (refinement 30): widened `lifecycle_status` type (exhaustive switches need a default arm; inputs do not widen), the four result-changing fixes, `WikiLintReport.unknownStatus`, and the old-core-reads-llm-wiki/3 paragraph (export with `profile: 'llm-wiki/2'` for pinned older readers; Curated Thoughts schema_guard bump happens on the CT side — filed there, never here).

**Test:** root `pnpm test` green (integration excluded as usual — no embedding suites); golden-v1/golden-v2/legacy-profile-0 byte-unchanged (`git diff --stat packages/okf/fixtures/golden-v1 packages/okf/fixtures/golden-v2 packages/okf/fixtures/legacy-profile-0` empty); `pnpm -r typecheck` green.
**Verify:** `pnpm test && pnpm -r typecheck && (cd crates/graphrag-core && cargo test) && pnpm -C apps/docs build` — all three suites at the final gate (the parenthesized subshell keeps the docs build out of the crate directory).
**Commit:** n/a (any fix commits name the section they repair).

## Execution order

T1 → T2 → T3 → T4 → T5 → T6 → T7 (okf complete; fixtures may gain bytes from T19/T20 validation — re-run the SHA guard after any edit) →
T8 → T9 → T10 → T11 → T12 → T13 → T14 → T15 → T16 → T17 → T18 (import complete) →
T19 → T20 (export complete) → T21 → T22 → T23 → T24 → T25 (engine complete) → T26 → T27.

Parallelizable: none across phases (each consumes the previous phase's interfaces); within phase 2, T10–T13 touch the same two functions and stay serial; T24 is independent of T21–T23 and may interleave.
