# Plan — source-store paged listing + point probe (specs/source-store-paging/spec.md, APPROVED 2026-11-28)

TDD: every task lands RED (failing test) before GREEN (implementation).
Conventional commits name the spec section fulfilled. Commits go to
`spec/491-source-store-paging` (PR #495). Merge only on Kurt's explicit go.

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
    `'ab.md'`, page with `afterSourceRef: 'a/b.md'` starts after
    `'ab.md'`); unknown key `{ cursor: 'x' }` == `{}`.
  - §4: invalid arguments — one list, one clause, spy on the adapter read
    method with zero-calls assertions: `limit` 0/−1/`NaN`/`Infinity`/
    `1e20`/`MAX_VALUE`/`'10'` → `Invalid limit`; `afterSourceRef`
    `''`/`'///'`/`42`/`null` → `Invalid afterSourceRef`; `opts` `null`/`42`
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
    `opts` null/non-object → `new Error('Invalid opts')`; unknown keys
    ignored. Paged SQL appends `AND d.source_ref > ?` + `LIMIT ?` to the
    shipped builder (keep the `+p.entity_id` term and its warning comment
    byte-for-byte; `passage_count` stays).

## T2 — Point probe: `hasStoredSource` + passthrough guards

- RED (spec Test plan §5, `sourceStoreRead.test.ts`): stored present →
  `true`; never-stored ref → `false`; blank/normalizes-away (`''`,
  `'///'`) → `false`, no throw; lossy-but-non-empty answers for the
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
  `WikiMemory.ts:1193-1201`.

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
  3-passage perf fixture; measure the paged query (one page of 200) and
  the point probe. NO timing assertion — the test records numbers only
  (a slow CI machine cannot fail it). Record the measured repo-run
  timings in `specs/source-store-paging/spec.md` Errata (durable home
  rule), superseding the Evidence planning figures.

## T5 — Gates, sweep, cleanup commit

- `pnpm exec tsc --noEmit` zero errors (core); full `pnpm test`; docs
  build; the #489 plan-pin test passes unedited.
- Sweep: grep INTENT/founding docs for claims the landed code makes false;
  restate true-of-code in the document's own voice.
- Cleanup commit (same PR): spec → **Implemented**, delete `plan.md` +
  `LEDGER.md`; then `gh pr ready 495`. Merge only on Kurt's explicit go.

## Review

After the ready flip: T1.5 depth rungs (haiku high → sonnet xhigh →
haiku max, ceilings announced in-thread before each launch) + Opus T3
convergence on the whole PR. Implementation (GLM rail) stays draft until
implemented; bots start at the ready flip.
