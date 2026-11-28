# Source store: paged listing and point existence probe (issue #491)

**Status:** Implemented (2026-11-28). Approved 2026-11-28 by owner
ruling in thread (msg 1576339514610426137 — verbatim ruling recorded as
a PR comment and in Errata); implemented on this branch the same day
(T1-T4 RED-first on the GLM rail, gates controller-verified each task).
Review history: R1 (rung 1, haiku depth-high): 2 MAJOR + 6 MINOR
folded, commit `e4aa561c`. R2 (rung 2, sonnet depth-xhigh, reviewed head
`e4aa561c`): 2 MAJOR + 4 MINOR, all adjudicated REAL (doc cites verified
live), folded commit `b99a7e37`. R3 (rung 3, haiku depth-max, reviewed
head `b99a7e37`): 1 MAJOR (lossy-normalization contract, probe + cursor)
+ 4 MINOR, all adjudicated REAL, folded this revision. R4 (delta rung,
haiku depth-high over r3, reviewed head `070cb82f`): MAJOR confirmed
FIXED; residual test-plan completions folded — named `Invalid limit`
message + assertions for all three throws, lossy-cursor page test,
unknown-key test, facade `assertEntityId` tests. R5 (T3 Opus doc gate,
APPROVE WITH NITS, 0 blockers/0 majors, reviewed head `c98dc63e`): 6
nits folded — banner honesty (this line), rule-2 cite scoped to schema
with API additivity on semver, `null` keys defined-and-throwing + tests,
Test plan §4 deduped with spy proof, default-limit test names its
cursor, perf test declared record-only.
**Date:** 2026-11-28.
**Stage:** implementation complete on this PR (2026-11-28). `plan.md`
and `LEDGER.md` lived in this folder during implementation and were
deleted at the cleanup commit per `specs/README.md` step 4 — auditable
in this PR's own history (opened `776ea934`, ticked per task, deleted
`b6c4dbd7`).
**Base:** `17cf61d5` (branch `spec/491-source-store-paging`).
**Intent check:** INTENT rule 2 ("Your database stays yours") is touched
only in its own domain: no schema change — no new table, column, or
index; migrations are untouched. The API-additivity claim (two new
methods, one new optional parameter object, no change to any existing
call or result type) rests on semver, not on rule 2: nothing existing
changes, so no BREAKING CHANGE. Rule 3 is met: both new queries filter
`entity_id` in the `WHERE` clause (source-store §10). Source-store
§4/§7 extend; §6 and §10 stay true.

## Problem

`WikiMemory.listStoredSources(entityId)` returns the whole namespace. A host
that wants one page, or that only asks "does this ref exist?", must list
every stored source. At large stores that read is linear in the store size
for a point question. SynapseTree today answers both questions with direct
SQL against `llm_wiki_source_documents` / `llm_wiki_source_passages`
(keyset paging on `source_ref`, a point `(entity_id, source_ref)` lookup).
Issue #491 asks for the supported API that retires that workaround.

## Root cause (with evidence)

The API surface has no paged variant and no existence probe. The live tree
at `17cf61d5` verifies every line below.

1. **The listing is all-or-nothing.** `listStoredSources(entityId)` takes
   no options and runs one unbounded query
   (`packages/core/src/services/SourceStoreService.ts:112-124`); the SQL
   orders by `d.source_ref COLLATE BINARY` and carries no `LIMIT`
   (`SourceStoreService.ts:22-29`). The passthrough sits at
   `packages/core/src/WikiMemory.ts:1198-1201`.
2. **No existence probe exists.** The closest read is
   `getStoredSource(entityId, sourceRef)`, which returns the full text or
   `null` (`SourceStoreService.ts:88-110`). A probe through it transfers
   the whole document text to answer one bit.
3. **The index the paging needs already exists.** The schema carries a
   plain UNIQUE index on `(entity_id, source_ref)`:
   `CREATE UNIQUE INDEX IF NOT EXISTS ${prefix}idx_source_documents_ref ON
   ${prefix}source_documents (entity_id, source_ref)`
   (`packages/core/src/db/schema.ts:358`; the v17 migration creates the
   same index, `packages/core/src/db/migrations.ts:428-429`; the table DDL
   is `schema.ts:71-82`). Keyset paging on `source_ref` can seek this index.
4. **The point lookup already plans on that index.** A
   `SELECT … WHERE entity_id = ? AND source_ref = ?` plans as
   `SEARCH source_documents USING INDEX idx_source_documents_ref
   (entity_id=? AND source_ref=?)` (EXPLAIN QUERY PLAN, scratch in-memory
   SQLite with the repo's schema DDL and indexes, better-sqlite3,
   2026-11-28 — see Evidence).
5. **Normalization applies at the boundary.** `normalizeSourceRef` deletes
   every character outside `[A-Za-z0-9._\- ]` and truncates at 255
   (`packages/core/src/utils/pure.ts:907-911`); a null return means the
   input named nothing. `storeSource` throws on a normalized-away
   `sourceRef` (`SourceStoreService.ts:61-64`); `getStoredSource` returns
   `null` (`SourceStoreService.ts:93-94`).
6. **One row per `(entity_id, source_ref)` is a schema guarantee.** The
   UNIQUE index in 3 forbids a second row for the same pair, so a ref
   cannot be stored twice under two hashes; a changed copy replaces the
   row (source-store §5). A hash-blind existence probe is therefore
   unambiguous.

## Evidence

Line citations in this section anchor to base `17cf61d5`.
Scratch in-memory SQLite (better-sqlite3), schema DDL and all three store
indexes mirrored from `schema.ts`, 2026-11-28, on this machine:

- Paged listing shape
  `… WHERE d.entity_id = ? AND d.source_ref > ? … LIMIT ?` plans as
  `SEARCH d USING INDEX idx_source_documents_ref (entity_id=? AND
  source_ref>?)`, with the correlated count still on
  `idx_source_passages_doc (document_id=?)`. The keyset predicate seeks
  the index; it does not scan past it.
- Point probe `SELECT id FROM … WHERE entity_id = ? AND source_ref = ?`
  plans as `SEARCH source_documents USING INDEX idx_source_documents_ref
  (entity_id=? AND source_ref=?)`.
- The unchanged full listing keeps its plan
  (`idx_source_documents_ref (entity_id=?)` for the outer probe). The
  shipped plan-pin test
  (`packages/core/__tests__/sourceStoreRead.test.ts:133-146`) must keep
  passing unmodified: it pins the `+p.entity_id` unary term in
  `listStoredSourcesSql` (`SourceStoreService.ts:19-21,25`) — a
  load-bearing plan pin from the #489 lane. This cycle must not touch it.

This scratch run is planning-session evidence. The in-repo proof is Test
plan §2, which runs `EXPLAIN QUERY PLAN` through the repo's own test
harness and pins the same plans; that test is the durable receipt.
Repo-run timings for both new queries against a seeded scratch database were
promised in the Test plan and are recorded in Errata (the durable home
rule; source-store-passage-count followed the same pattern).

## Proposed change

Line citations in this section anchor to base `17cf61d5`.
Two additive read methods on `SourceStoreService`, passed through
`WikiMemory`. No schema change. No change to any existing call.

### 1. Paged listing: `listStoredSources(entityId, opts?)`

Signature: `listStoredSources(entityId: string, opts?: {
afterSourceRef?: string; limit?: number }): Promise<StoredSourceSummary[]>`.
The result element type stays `StoredSourceSummary`
(`packages/core/src/types.ts:1301-1308`) unchanged.

- **Predicate form.** Keyset paging: `AND d.source_ref > ?` appended to the
  existing `WHERE d.entity_id = ?`, with `LIMIT ?`. The predicate is
  present only when `afterSourceRef` is present; a first-page call (no
  cursor) omits it and keeps `LIMIT ?`. The compared value is
  the previous page's last `sourceRef`. `source_ref` values are already
  normalized, so the SQL text order (`COLLATE BINARY`) is the only order
  in the table, and `>` reproduces the listing's order exactly. The
  Evidence section pins this shape on `idx_source_documents_ref`.
- **Normalization of `afterSourceRef`.** The value normalizes through
  `normalizeSourceRef` first. Normalization is lossy: it deletes
  characters, so `'a/b.md'` normalizes to `'ab.md'`. The cursor answers
  for its normalized form — the same rule every boundary call follows,
  because stored refs are normalized at write time, so only normalized
  forms exist in the table. `null` is a defined value, not absent: a
  `null` cursor throws `new Error('Invalid afterSourceRef')` before any
  query, exactly like any other non-string. A non-string value, or one
  that normalizes to empty, throws the same error before any query. Rationale:
  a paging cursor is a value the host read from a previous page; a cursor
  that names nothing is a programming error, not a state. This matches
  `storeSource`'s throw-on-invalid-ref convention, not
  `getStoredSource`'s null convention — a silently empty page would read
  as "past the end" and stop a host's walk one page early.
  → Ruled by owner, 2026-11-28: invalid `afterSourceRef`, `limit`, or
  `opts` throw loudly rather than silently falling back.
- **`limit` validation.** `limit` must satisfy `Number.isSafeInteger`
  and be at least 1; `null` is a defined value and fails this check —
  options built from JSON carry `null` for "unset", and the answer is a
  loud `Invalid limit`, not a silent mode switch.
  → Ruled by owner, 2026-11-28: `null` option keys throw
  (`Invalid limit` / `Invalid afterSourceRef`); only omitted or
  `undefined` counts as absent. This one check subsumes every bad shape — 0,
  negative, `NaN`, `Infinity`, `1e20`, `Number.MAX_VALUE`, a non-number —
  because none is a safe integer of at least 1. No floor, no clamp, no
  upper bound beyond safe-integer range: a value beyond int64 range would
  surface as an opaque driver error on `LIMIT ?`, so it throws
  `new Error('Invalid limit')` here as an invalid argument instead. Rationale: a paging call with an unusable
  limit must not silently degrade to the full listing the call exists to
  avoid, and must not die in the driver.
- **`opts` must be `undefined` or a non-array object.** `null`, arrays,
  and non-object values throw `new Error('Invalid opts')` before any
  query —
  destructuring a `null` would otherwise surface a raw `TypeError`. Unknown keys are
  ignored: forward compatibility for future options, pinned by a test
  that an extra key does not change the result.
- **Absent or empty options keep the current contract byte-identical.**
  When `opts` is absent or `{}`, the method runs the exact shipped SQL —
  the same `listStoredSourcesSql(prefix)` string, unmodified — and returns
  the full listing. No `LIMIT`, no cursor predicate. This is additive
  under semver: a host on today's API sees no change. A page over a whole namespace
  must be reachable only by passing a `limit`.
- **`undefined` counts as absent — one rule, stated once.** Paging mode
  turns on exactly when `afterSourceRef` or `limit` is a value other than
  `undefined`. In paging mode `limit` defaults to 200. Every other shape
  of absent options runs the full listing: `{}`, `{ afterSourceRef:
  undefined }`, `{ limit: undefined }`, and
  `{ afterSourceRef: undefined, limit: undefined }` all return the
  complete namespace row for row. A host that spreads a partially filled
  options object cannot silently truncate a full listing: dropping the
  only defined key turns the call back into a full listing.
- **Default limit.** `limit` defaults to 200 when `opts` carries paging
  but omits `limit`. Rationale and rejected alternatives below.
- **No snapshot across pages.** Each page is a separate read. The engine
  takes no snapshot: a ref inserted above the cursor between pages appears
  in the walk; a ref inserted below the cursor is missed by that walk.
  Walk-level guarantees (duplicate-free total coverage) hold on a
  quiescent store only, and the tests pin them that way.
- **`passage_count` stays.** Paged rows keep the correlated
  `passageCount`. It is a shipped §4 result contract
  (`specs/source-store/spec.md` §7 lists it in the result shape), and the
  #489 lane already made it cheap: the count probes
  `idx_source_passages_doc` per returned row, and `LIMIT` bounds the
  number of probes. Dropping it would break the result shape or force a
  second type.

Implementation shape: extend `listStoredSourcesSql(prefix)` with optional
paging arguments that append the cursor predicate and `LIMIT`. With no
paging arguments the builder must return the byte-identical shipped
string, so the existing plan-pin test passes without edits. The builder
stays exported from `SourceStoreService.ts`, not `src/index.ts`.

### 2. Point probe: `hasStoredSource(entityId, sourceRef)`

Signature: `hasStoredSource(entityId: string, sourceRef: string):
Promise<boolean>`.

- **Normalize first.** `normalizeSourceRef` applies at the boundary. A
  non-string value or one that normalizes to empty returns `false` — the
  `getStoredSource` convention (`SourceStoreService.ts:93-94`). A ref that
  names nothing is not stored; `false` is the truthful answer, and the
  probe exists to be called in bulk, so it must not throw per-ref.
  Normalization is lossy, and the probe answers for the normalized form:
  `hasStoredSource(E, 'a/b.md')` returns `true` when the normalized form
  `'ab.md'` is stored — the truthful answer for what the engine keys on,
  identical to `getStoredSource(E, 'a/b.md')`.
- **Probe the document row only.** One query:
  `SELECT id FROM ${prefix}source_documents WHERE entity_id = ? AND
  source_ref = ?`. Existence of the document, not of passages. The plan
  seeks `idx_source_documents_ref` (Evidence).
- **Hash-blind by design.** The probe takes no hash and answers `true` for
  the ref under whatever hash is stored. The UNIQUE index on
  `(entity_id, source_ref)` (`schema.ts:358`) makes one row per pair the
  only possible state, so the answer is unambiguous: a ref whose copy was
  replaced by a changed copy is still stored. A host that needs the hash
  must use `getStoredSource` or the listing.
- **No write lock.** A plain read, like `getStoredSource`. No
  `acquireLock('store', …)` call; reads never take the store lock
  (source-store §10 guards writes only).
- **Passthrough guards.** Both `WikiMemory` passthroughs call
  `assertEntityId(entityId)` first, matching every neighboring
  passthrough (`WikiMemory.ts:1193-1201`). A bad `entityId` throws at
  the facade; it never degrades to a silent `false` or a truncated
  listing. Tests pin the throw for both new entry points.

### Additivity (semver)

Both additions are new optional parameters on one method and one new
method. `listStoredSources(entityId)` with one argument behaves exactly as
shipped. A host compiled against today's types sees no change, no new
required field, and no schema migration.

## Scope ruling

The owner ruled 2026-11-28 (issue #491): the #489 PR shipped the SQL index
fix only; the API additions here need their own source-store spec cycle
against `specs/source-store/` §4 and §7. This spec is that cycle's spec.
Nothing here reopens the #489 query shape: the `+p.entity_id` term stays
exactly as shipped, and this cycle must not edit it.

## INTENT alignment

Rule 2 ("Your database stays yours"): no table, no
column, no index changes — rule 2 governs schema only. The API additions
(two new methods and one optional parameter object) are additive under
semver, not under rule 2; the opts-absent path must stay byte-identical
(Proposed change pins it).
Rule 3 (entity isolation): both new queries filter `entity_id` in the
`WHERE` clause — the paged query keeps `WHERE d.entity_id = ?` and the
probe carries `entity_id = ?` — so source-store §10's letter ("every query
on them filters by it in the `WHERE` clause") stays literally true for
both. Rules 1 and 7: neither addition makes a model call or spends tokens.
The probe's normalize-to-`false` path is a content-free answer, not a
diagnostic. The paging path's invalid-argument throws follow the
source-store §7 convention: a policy refusal returns a result carrying
the diagnostic and does not throw; only an invalid argument throws
(`specs/source-store/spec.md` §7). A busy lock cannot arise because no
lock is taken. No rule contradicts the change.

## Files touched

- `packages/core/src/services/SourceStoreService.ts` — extend
  `listStoredSourcesSql(prefix)` with optional paging arguments (no-args
  output byte-identical); add the paging logic and validation to
  `listStoredSources`; add `hasStoredSource`.
- `packages/core/src/WikiMemory.ts` — passthroughs: optional `opts` on
  `listStoredSources`, new `hasStoredSource` (next to
  `WikiMemory.ts:1193-1201`).
- `packages/core/src/types.ts` — new exported `ListStoredSourcesOptions`
  interface (`{ afterSourceRef?: string; limit?: number }`);
  `StoredSourceSummary` unchanged.
- `packages/core/__tests__/sourceStoreRead.test.ts` — the paging and probe
  tests below, added beside the existing suites; no existing assertion
  edited. The perf fixture's `beforeAll` gains a facade handle
  (`wikiPublic`) so the record-only timing test reaches the public API.
- `apps/docs/src/content/docs/reference/wiki-memory.md` — the
  `listStoredSources(entityId)` API row (line ~95) gains the `opts?`
  parameter and a new `hasStoredSource` row.
- `apps/docs/src/content/docs/reference/types.md` — document
  `ListStoredSourcesOptions` beside `StoredSourceSummary` (~line 160).
- `apps/docs/src/content/docs/guides/source-store.md` — the usage example
  (~line 63) gains a paging example and a probe example.
- `specs/source-store/spec.md` §7 — the durable parent spec's
  `listStoredSources(entityId)` line is amended by the completing PR, with
  the amendment recorded in this spec's Errata per the
  source-store-passage-count precedent.

No dependency is added. `package.json` is untouched.

## Test plan

1. **Existing plan pin stays intact.** The shipped plan-pin test
   (`sourceStoreRead.test.ts:133-146`) must pass unmodified: the
   `+p.entity_id` term and the `idx_source_passages_doc` probe are the
   #489 lane's load-bearing pins. The no-args builder output must stay
   byte-identical. A NEW test inlines the shipped SQL string as a literal
   constant and asserts the builder's no-args output equals it exactly;
   the existing plan-pin test (`sourceStoreRead.test.ts:133-146`) stays
   untouched — it keeps importing `listStoredSourcesSql`.
2. **Paged plan pin.** Build the store through the test file's `setup()`
   helper; seeding is not required for the plan check (the plan depends
   on the schema, not the rows). Run `EXPLAIN QUERY PLAN`
   over the paged builder output with `['E', 'cursor', LIMIT]` bindings.
   Assert the plan names `idx_source_documents_ref` with both
   `(entity_id=? AND source_ref>?)` terms. Assert the correlated count
   still names `idx_source_passages_doc`. Assert no detail line contains
   `TEMP B-TREE`: the `ORDER BY` must be index-satisfied, not sorted
   post-hoc. Assert no detail line names `idx_source_passages_entity`,
   mirroring the shipped test's negative assertion
   (`sourceStoreRead.test.ts:143`) — the paged builder must not regress
   to the pre-#489 count probe.
3. **Paging semantics.** All through the public method:
   - First page: `limit` rows in `source_ref COLLATE BINARY` order.
   - Exact boundary: N stored rows, `limit = N` → one page, all N rows.
   - Past the end: `afterSourceRef` = the last ref of the full listing →
     empty array, not an error.
   - `limit = 1` walk over N rows in normalized order: each page's first
     ref is strictly greater than the previous page's last ref under
     `COLLATE BINARY`; the walk terminates.
   - Duplicate-free total coverage on a quiescent store: the
     `limit = 1` walk's refs, joined, equal the full listing's refs
     exactly. A companion test stores a new source between pages and
     asserts the documented non-snapshot behavior (insert below the
     cursor is missed; insert above the cursor appears).
   - Opts absent: full listing identical, row for row, to a fixture built
     from `storeSource` calls — the byte-identical additivity pin.
   - `opts = {}`: same as absent.
   - Unknown key: `{ cursor: 'x' }` returns the full listing, row for
     row identical to `{}` — the ignore rule above is pinned.
   - Default-limit pin: seed 251 documents named `d0000.md`…`d0250.md`,
     call with only `afterSourceRef: '-'` (no `limit`) — a hyphen (0x2D)
     sorts before every digit and letter and survives normalization —
     and assert exactly 200 rows in order starting at `d0000.md`. The
     default exists and applies.
   - `undefined`-key shapes over a store of at least 201 documents:
     `{ limit: undefined }` and `{ afterSourceRef: undefined }` each
     return every row, not a 200-row page — the absent rule is real,
     not a truncation in disguise.
   - Lossy cursor: store `'ab.md'`, page with
     `afterSourceRef: 'a/b.md'`, and assert the page starts at the row
     after `'ab.md'` — the cursor answered for its normalized form.
4. **Invalid arguments.** One list, one clause: `limit` of 0, −1,
   `NaN`, `Infinity`, `1e20`, `Number.MAX_VALUE`, and `'10'` assert
   `Invalid limit`; `afterSourceRef` of `''`, `'///'`, and `42` assert
   `Invalid afterSourceRef`; `opts` of `null` and `42` assert
   `Invalid opts`; `{ afterSourceRef: null }` and `{ limit: null }`
   throw (`null` is defined, not absent) — one test covering both null
   keys. "Before any query" is proved by a spy on the adapter's read
   method with a zero-calls assertion after the throw cases. This follows the
   engine's rule-6 convention (source-store §7): policy refusals return
   results, invalid arguments throw — and a paging cursor or limit is an
   argument, not a policy question.
5. **`hasStoredSource` behavior and the passthrough guards.** Stored ref → `true`. Never-stored ref →
   `false`. Blank or normalizes-away ref (`''`, `'///'`) → `false`, no
   throw. Lossy-but-non-empty input answers for its normalized form:
   store `'ab.md'`, probe `'a/b.md'` → `true` — and assert the probe
   equals `getStoredSource`'s behavior on the same input. Facade-level:
   both `WikiMemory` passthroughs throw on a bad `entityId` — the
   `assertEntityId` guard the Proposed change pins is under test, not
   prose. Ref stored under a different entity → `false`. A changed copy
   (same ref, new hash, re-stored) → `true` — pinned by the schema: the
   UNIQUE index on `(entity_id, source_ref)` (`schema.ts:358`) makes one
   row per pair the only possible state, so a second hash per ref cannot
   exist and the probe needs no hash parameter. Probe does not throw when
   other entities hold rows.
6. **Measured probe (recorded in Errata).** Seed a scratch database (the
   repo's adapter, in-memory or file-backed as the test harness allows)
   with 5,000 documents and 3 passages each through raw SQL, mirroring the
   #489 lane's perf fixture (reuse its file-backed setup). Measure the
   paged query (one page of 200) and the point probe. No timing
   assertion: the test records the numbers and asserts nothing about
   speed, so a slow CI machine cannot fail it — the Errata figures are
   the deliverable. The spec publishes no timing figures at Draft; the
   completing PR records the measured repo-run timings in this spec's
   Errata section — the durable home rule. The Evidence section's plan
   lines are query shapes, not measurements.
7. **Full suite.** `pnpm test` must pass. `pnpm exec tsc --noEmit` must
   pass with zero errors.

## Rejected alternatives

- **Offset paging (`LIMIT ? OFFSET ?`).** Rejected: each page re-scans and
  discards the skipped rows, cost grows with page depth, and a concurrent
  `storeSource` between pages shifts the window. The keyset predicate
  seeks `idx_source_documents_ref` at any depth (Evidence).
- **Default limit of 100 or 500.** Rejected. 100 pages a 5,000-doc store
  into 50 round trips; 500 rows per page is a large single response for
  the listing's likely callers. 200 splits the difference; the value is a
  provisional, owner-gated choice with no performance claim behind it —
  the completing PR's Errata timings are the data that can revisit it,
  and it is one line to change.
  → Ruled by owner, 2026-11-28: default `limit = 200` as-is; measured
  timings recorded in Errata by the completing PR.
- **`limit: 0` or invalid `limit` falls back to the default.** Rejected:
  `limitOr`-style silent fallback (`SourceStoreService.ts:14-16`) fits
  config defaults, not call arguments. A caller that passes `limit: 0`
  asked for zero rows or made a mistake; silence would hide the mistake.
- **Normalized-away `afterSourceRef` treated as absent (start over).**
  Rejected: a dropped cursor silently restarts the walk and can loop a
  paging host forever. Throw instead.
- **`hasStoredSource` returns the hash or the row.** Rejected: the ask is
  a boolean probe; anything richer duplicates `getStoredSource`.
- **Probe normalizes to a throw.** Rejected: bulk callers probe many refs;
  per-ref throws force try/catch per call. `false` is the truthful,
  content-free answer and matches `getStoredSource`.
- **Drop `passage_count` from paged rows (a leaner page type).**
  Rejected: it splits the result type, breaks the §7 result contract, and
  saves a probe that costs sub-ms per returned row and that `LIMIT`
  already bounds.
- **Take the `store` lock around either read.** Rejected: source-store §10
  guards writes; `getStoredSource` reads unlocked, and both new reads are
  single-statement reads on the same tables.

## Errata

- **Durable-spec amendment recorded, 2026-11-28** (completing PR):
  `specs/source-store/spec.md` §7 now carries the opts-bearing
  `listStoredSources(entityId, opts?)` line and the new
  `hasStoredSource(entityId, sourceRef)` bullet; its call count was
  restated from three to four in the same edit (close-of-implementation
  sweep finding).
- **Owner approval, 2026-11-28** (msg 1576339514610426137): spec approved
  at head `5035b34e` with all three owner-gated items as-is:
  (1) default `limit = 200`, provisional, Errata timings to revisit;
  (2) invalid `afterSourceRef` / `limit` / `opts` throw loudly, never
  silent fallback; (3) `null` option keys throw — only omitted or
  `undefined` counts as absent.
- **Measured repo-run timings, 2026-11-28** (ThinkPad T420, local pnpm,
  #489-lane file-backed perf fixture — 5,000 docs × 3 passages): one
  page of 200 via `listStoredSources(entityId, { afterSourceRef: '-',
  limit: 200 })` took **1.20 ms**; the `hasStoredSource` point probe on
  `'doc-02500.md'` took **0.33 ms** (record-only test in
  `packages/core/__tests__/sourceStoreRead.test.ts`, printed via
  `console.info`; single run, no averaging). Evidence carries query plans
  only; these are the only timing figures.
