# Plan — source-store paged listing + point probe (specs/source-store-paging/spec.md, APPROVED 2026-11-28)

TDD: every task lands RED (failing test) before GREEN (implementation).
Conventional commits name the spec section fulfilled. Commits go to
`spec/491-source-store-paging` (PR #495). Merge only on Kurt's explicit go.

**Plan revisions:** r1 (Opus medium, $0.5472, REQUEST CHANGES): 1 MAJOR
+ 6 MINOR + 1 NIT — m1-m6/NIT folded in `721c7e44`; the M1 body rewrite
was lost to an aborted fold batch and did NOT land with it (caught by
r2). r2 (Opus delta, $0.5436, REQUEST CHANGES): M1 body fold now actually
written (signature, both paged texts, two literal pins, both-shape EQP,
`{ limit: 2 }` behavioral test); plus r2 m1-m4 + NITs folded (named spy
+ `vi` import, non-vacuous lossy-cursor fixture, content-based T5 pin
gate, validation order + array rejection, console.info noise accepted,
cast note for the non-string probe). r3 (Opus delta, $0.5887, **APPROVE
WITH NITS — 0 blockers/0 majors; cycle converged**): 4 MINOR + 3 NIT
folded, none touching binding semantics — FROM-not-WHERE in pin A's
literal (+ byte-for-byte layout note), per-shape EQP assertions with
their own bindings, whole-file T5 diff gate, spy lifecycle (after
setup, mockClear per case, restoreAllMocks), hasLimit dropped from the
builder signature, tsc-does-not-cover-tests note + consistent casts,
`'   '` probe/cursor case.

**Deviations from default:** implementer dispatches run on the GLM-5.3-flash
zai rail (owner directive 2026-11-28, this session) in place of the Sonnet
implementer. Review ladder unchanged (T1.5 depth rungs + Opus T3; Tier-4
Fable only on owner order). Spec approved with three owner-gated items
as-is (see spec Errata): default `limit = 200`; invalid args throw; `null`
keys throw.

## T1 — Paged listing: type + SQL builder + service + validation

- RED (spec Test plan §1, §2, §3, §4 minus facade items, in
  `packages/core/__tests__/sourceStoreRead.test.ts` beside the existing
  suites, no existing test edited):
  - §1: NEW literal-constant test — the no-args builder output equals the
    shipped SQL string exactly (existing plan-pin test at
    `sourceStoreRead.test.ts:133-146` stays untouched and keeps importing
    `listStoredSourcesSql`).
  - §2: paged plan pin — `EXPLAIN QUERY PLAN` names
    `idx_source_documents_ref` with `(entity_id=? AND source_ref>?)`; the
    correlated count still names `idx_source_passages_doc`; no detail line
    contains `TEMP B-TREE`; none names `idx_source_passages_entity`.
  - §3: first page; exact-boundary page; `afterSourceRef` past the end →
    empty; `limit = 1` walk over N rows (each page's first ref strictly
    greater than the previous page's last under `COLLATE BINARY`);
    duplicate-free total coverage on a quiescent store; companion
    `storeSource`-between-pages test asserting the documented non-snapshot
    behavior (insert below the cursor missed, above appears);
    `opts = {}` == absent; undefined-key shapes (`{ afterSourceRef:
    undefined }`, `{ limit: undefined }`, both) equal the full listing over
    ≥201 docs; default-limit pin (seed `d0000.md`…`d0250.md`, cursor `'-'`,
    exactly 200 rows starting at `d0000.md`); lossy cursor (store
    `'ab.md'`, page with `afterSourceRef: 'a/b.md'` returns exactly
    `['ac.md']` — seed `'aa.md'`, `'ab.md'`, `'ac.md'` so the assertion
    cannot pass vacuously on an empty page (r2-m2)); unknown key `{ cursor: 'x' }` == `{}`; opts ABSENT == a
    fixture built row-for-row from `storeSource` calls (m2 — the
    same-code-path `{}` comparison alone cannot catch an absent-path
    regression).
  - §4: invalid arguments — one list, one clause. The spy is
    `vi.spyOn(db, 'getAllAsync')` plus `vi.spyOn(db, 'getFirstAsync')` and
    `vi.spyOn(db, 'runAsync')` on the `db` instance passed to the service,
    zero-calls asserted on all three after each throw (r2-m1; the file's
    vitest import line gains `vi` — an import edit, not a test edit).
    Assertions: `limit` 0/−1/`NaN`/`Infinity`/
    `1e20`/`MAX_VALUE`/`'10'` → `Invalid limit`; `afterSourceRef`
    `''`/`'///'`/`'   '`/`42`/`null` → `Invalid afterSourceRef`; `opts` `null`/`42`
    → `Invalid opts`; `{ afterSourceRef: null }`, `{ limit: null }` throw.
- GREEN (`packages/core/src/services/SourceStoreService.ts`,
  `packages/core/src/types.ts`):
  - `ListStoredSourcesOptions` in `types.ts` beside `StoredSourceSummary`
    (`types.ts:1301-1308`) — exported via the existing `index.ts:4`
    re-export, no index.ts change.
  - Extend the service `listStoredSources(entityId, opts?)`: opts absent or
    `{}`-equivalent (all keys absent/undefined) runs the byte-identical
    shipped `listStoredSourcesSql(PREFIX)` string; paging mode turns on
    exactly when `afterSourceRef` or `limit` is a value other than
    `undefined`; cursor normalizes through `normalizeSourceRef` (lossy
    answers for the normalized form; non-string/normalizes-to-empty/null →
    `new Error('Invalid afterSourceRef')`); `limit` must satisfy
    `Number.isSafeInteger` and be ≥ 1 else `new Error('Invalid limit')`;
    `opts` null/non-object → `new Error('Invalid opts')`; validation
    order is opts-shape first, then `afterSourceRef`, then `limit`
    (r2-m4); an array is not an accepted object — `Array.isArray(opts)`
    throws `Invalid opts`, pinned by one test; unknown keys ignored.
    `passage_count` stays. Keep the `+p.entity_id` term and its
    warning comment byte-for-byte.
  - **Builder signature and exact paged text (r1-M1/r2-M1 — PINNED).** The
    shipped string ends in `ORDER BY d.source_ref COLLATE BINARY`; a
    predicate tacked on after it yields `… COLLATE BINARY AND
    d.source_ref > ? LIMIT ?`, which SQLite accepts while sorting a
    boolean and applying no cursor filter. New builder signature:
    `listStoredSourcesSql(prefix: string, paging?: { hasCursor: boolean;
    hasLimit: boolean }): string`. No-args call unchanged. With
    `hasCursor: true`, the text `AND d.source_ref > ?` goes immediately
    after `WHERE d.entity_id = ?` and BEFORE `ORDER BY`; with
    `hasLimit: true`, `LIMIT ?` goes AFTER `ORDER BY`. Limit-only first
    page = `{ hasCursor: false, hasLimit: true }`: the predicate is
    dropped, no sentinel binding. RED pins, all in
    `sourceStoreRead.test.ts`:
    1. literal-constant test A: builder output with
       `{ hasCursor: true, hasLimit: true }` equals an inlined expected
       string where `AND d.source_ref > ?` sits between
       `WHERE ${p}source_documents d WHERE d.entity_id = ?` and `ORDER BY`,
       and `LIMIT ?` follows `ORDER BY d.source_ref COLLATE BINARY`;
    2. literal-constant test B: the limit-only shape equals its own
       inlined expected string (no predicate, `LIMIT ?` after `ORDER BY`);
    3. EQP pin for BOTH shapes: detail names `idx_source_documents_ref`,
       contains no `TEMP B-TREE`, and none names
       `idx_source_passages_entity`;
    4. behavioral: a store with ≥2 rows and `{ limit: 2 }` (no cursor)
       returns the first two rows in `COLLATE BINARY` order.

## T2 — Point probe: `hasStoredSource` + passthrough guards

- RED (spec Test plan §5, `sourceStoreRead.test.ts`): stored present →
  `true`; never-stored ref → `false`; blank/normalizes-away (`''`,
  `'///'`, `'   '`) → `false`, no throw (r3-n3: `normalizeSourceRef`
  trims, so whitespace-only normalizes away); non-string input (`42`) →
  `false` (m3 —
  `normalizeSourceRef` returns `null` for a non-string, `pure.ts:908`);
  never-stored ref → `false` on an EMPTY store too (m3); the non-string
  call site passes `42` as `42 as unknown as string` (r2-NIT — do not
  widen the public signature to accept unknown); apply the same
  `as unknown as string` casts to the `'10'`, `42`, and `null` cases in
  §4 (r3-n2); note `packages/core/tsconfig.json` has `"include": ["src"]`,
  so the `tsc --noEmit` gate does NOT type-check the test file — test
  types surface only when vitest runs; lossy-but-non-empty
  answers for the
  normalized form (store `'ab.md'`, probe `'a/b.md'` → `true`, equal to
  `getStoredSource` behavior on the same input); ref stored under a
  different entity → `false`; changed copy (same ref, new hash, re-stored)
  → `true`; probe does not throw when other entities hold rows; facade:
  bad `entityId` throws via `assertEntityId` on BOTH passthroughs (paged
  `listStoredSources` and `hasStoredSource`).
- GREEN: `SourceStoreService.hasStoredSource` — plain read
  (`SELECT id … WHERE entity_id = ? AND source_ref = ?` on the normalized
  ref), no write lock, hash-blind (spec: the UNIQUE
  `(entity_id, source_ref)` index makes one hash per ref the only
  possible state); `WikiMemory.hasStoredSource` +
  `WikiMemory.listStoredSources(entityId, opts?)` passthroughs, each
  calling `assertEntityId(entityId)` first, matching the neighbors at
  `WikiMemory.ts:1193-1201`. The service and `WikiMemory` signatures both
  take `opts?: ListStoredSourcesOptions` (m5 — the named type, so the
  public type matches the docs).

## T3 — Docs + parent-spec §7 amendment

- `apps/docs/src/content/docs/reference/wiki-memory.md` (~line 95): the
  `listStoredSources` row gains the `opts?` parameter; new
  `hasStoredSource` row.
- `apps/docs/src/content/docs/reference/types.md` (~line 160): document
  `ListStoredSourcesOptions` beside `StoredSourceSummary`.
- `apps/docs/src/content/docs/guides/source-store.md` (~line 63): paging
  example + probe example.
- `specs/source-store/spec.md` §7: amend the `listStoredSources(entityId)`
  line to the opts-bearing signature and add the `hasStoredSource` line;
  record the amendment in this spec's Errata (passage-count precedent).

## T4 — Measured probe (record-only) + Errata

- Spec Test plan §6: reuse the #489 lane's file-backed 5,000-doc ×
  3-passage perf fixture — the `beforeAll` inside the existing `describe`
  at `sourceStoreRead.test.ts:147-210`. Add a NEW `it` inside that
  `describe` (adding an `it` is not editing a test; a second `describe`
  would re-seed 15,000 rows and cost ~120 s of suite budget). Measure
  through the PUBLIC paged method with cursor and limit given
  (`afterSourceRef: '-'`, `limit: 200`) and the point probe on a
  mid-fixture ref (e.g. `'doc-02500.md'`); print the numbers with
  `console.info` so the Errata figures are reproducible — the CI noise is
  accepted deliberately (r2-NIT), no env gating: the printed line IS the
  Errata evidence. NO timing
  assertion — the test records numbers only (a slow CI machine cannot
  fail it). Record the measured repo-run timings in
  `specs/source-store-paging/spec.md` Errata (durable home rule),
  superseding the Evidence planning figures.

## T5 — Gates, sweep, cleanup commit

- `pnpm exec tsc --noEmit` zero errors (core); full `pnpm test`; docs
  build; the #489 plan-pin test passes unedited.
- Sweep: grep INTENT/founding docs for claims the landed code makes false;
  restate true-of-code in the document's own voice.
- Cleanup commit (same PR): spec → **Implemented**, delete `plan.md` +
  `LEDGER.md`; then `gh pr ready 495`. Merge only on Kurt's explicit go.

## Per-task verification gates (m6 — a ledger tick cites its gate)

- T1/T2: `pnpm --filter @equationalapplications/core-llm-wiki test --
  sourceStoreRead` green, then
  `pnpm --filter @equationalapplications/core-llm-wiki exec tsc
  --noEmit` clean. Tick only after both.
- T3: `pnpm --filter docs build` (astro build) clean.
- T4: the new `it` passes; numbers printed and copied into Errata.
- T5: full `pnpm test` + `pnpm exec tsc --noEmit` at the root clean;
  docs build clean; #489 plan-pin test unedited, gated by CONTENT not
  line numbers (r2-m3): `git diff main --
  packages/core/__tests__/sourceStoreRead.test.ts` shows no removed lines
  inside the `describe('listStoredSources query plan'` block, the only
  allowed removed line is the vitest import line that gains `vi`.

## Review

After the ready flip: T1.5 depth rungs (haiku high → sonnet xhigh →
haiku max, ceilings announced in-thread before each launch) + Opus T3
convergence on the whole PR. Implementation (GLM rail) stays draft until
implemented; bots start at the ready flip.
