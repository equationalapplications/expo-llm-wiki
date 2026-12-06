# Spec: okf writer-side quoting — every emitted shape parses back (#521)

Status: Implemented
Issue: equationalapplications/expo-llm-wiki#521
Branch: fix/okf-writer-quoting
Owner gate: merge held for Kurt VanDusen. Path ruled in-thread (msg 1578961135711948852):
RED-first implementation + review ladder, because the fix stays inside the
OKF spec §2.6 writer contract (writer quoting, plus one §A3f exactness guard —
see item 7 — so the new throw can never fire on the parse path).

## Problem

`serializeFrontmatter` accepts flow values and flow keys that `parseFrontmatter`
rejects. The parser then drops the whole value silently through the parse report.
One re-import loses data that survived the writer. #519 fixed the export-abort
path for corrupt shapes; #521 is the inverse hazard: valid shapes the writer
mangles. Reproduced empirically — the boundary pin at
`packages/core/__tests__/formatOkfExportVerified.test.ts:307` proves the drop.

## Root cause (evidence from source, line numbers at `2dd6c807`)

1. Flow values with quotes or backslashes are emitted unquoted.
   `needsFlowQuoting` (`packages/okf/src/frontmatter.ts:85-87`) adds only
   `[,{}[]/:]` on top of `needsQuoting`. A value `Bob's review` inside a flow
   mapping is emitted bare. `splitFlowEntries` (`frontmatter.ts:529`) opens a
   quote span at any `'` or `"`, never finds the closer, returns null, and
   `parseFlowMappingE` (`frontmatter.ts:585`) reports `malformed`. The whole
   `verified` value drops.
2. Flow keys with flow-structural characters are emitted unquoted.
   `serializeKey` (`frontmatter.ts:53-60`) quotes on whitespace, `needsQuoting`,
   and ISO timestamps — never on `, { } [ ]`. Flow mappings serialize keys
   through `serializeKey` (`frontmatter.ts:112`), so `{ a,b: 1 }` splits at the
   comma into entries `{ a` and `b: 1 }` — both malformed. A key holding `"`,
   `'`, or `\` mid-token breaks the span scan the same way.
3. Non-finite numbers serialize lossily. `serializeValue`
   (`frontmatter.ts:65`) emits `NaN` and `Infinity` via `String(value)`. The
   parser reads them back as strings. That is a silent type change, not an
   explicit failure.

The parser is NOT the bug. `parseQuotedScalar` and `unescapeFrontmatterString`
(`frontmatter.ts:190-246`) decode the full escape set the writer emits, and
`matchFrontmatterKeyValue` (`frontmatter.ts:267`) matches quoted keys including
escapes and `''` doubling. Every writer-emitted quoted shape parses back today.
Line-level top-level keys and scalars never touch `splitFlowEntries`, so their
hazard characters are already safe; the matrix pins this.

## Cross-check: parser consumers (owner directive, msg 1578961135711948852)

Sweep at `2dd6c807`, grep for `parseFrontmatter|parseFlowMapping|splitFlowEntries|frontmatter`
over all packages: only `packages/okf` parses OKF frontmatter
(`frontmatter.ts`, consumed in-repo by `concept.ts`, `index-md.ts`,
`entity-index-md.ts`). `packages/core` imports the published
`@equationalapplications/core-okf` exports — no parser mirror. `mcp-server`,
`react`, `schema-org` (`schema-software-org`), `benchmarks`, `integration`,
`expo`, `core-llm-tools`: zero hits. Correction (review fold r1 m3): the repo
ALSO has `crates/graphrag-core/` (Rust) — the original sweep covered only
`packages/*.ts` and missed it. `crates/graphrag-core/src/okf.rs` contains zero
`frontmatter` references (verified by grep): graphrag-core reads SQLite only
and does not parse OKF frontmatter, so the conclusion holds — only
`packages/okf` parses. No graphrag-core repo exists elsewhere in the org
(full `gh repo list equationalapplications`, sweep 2026-12-06). One writer fix
covers every consumer.

## Proposed change

1. Extend `needsQuoting` with control characters (remaining C0, DEL, the
   full C1 range, U+2028/2029, U+FFFE/FFFF) so every scalar carrying them is
   quoted.
2. Extend `quoteString` to escape what it now must carry: `\N`, `\L`, `\P`
   for the YAML line-break family, `\xNN` for the remaining C0 controls and
   DEL, `\uXXXX` for the rest of C1 and the noncharacters — the exact forms
   `unescapeFrontmatterString` already decodes.
3. Extend `needsQuoting` to quote any value the parser's node-start scan
   would reject as an anchor/alias (`Notes - *draft*`, `Sales, &Marketing`) —
   the writer reuses `hasNodeStartAnchorOrAlias` verbatim (review fold r1 M1,
   convergent both tiers). Scope note: the writer scans the raw value while
   the parser scans the emitted value tail — identical strings for plain
   scalars, and flow-quoted values quote anyway via item 4; if
   `needsFlowQuoting` ever narrows, this equivalence must be re-checked.
4. Extend `needsFlowQuoting` with `'`, `"`, and `\`.
5. Add a flow-aware key serializer: quote a flow-mapping key when it holds any
   of `, { } [ ] ' " \`, or when the existing rules already quote it
   (whitespace, `needsQuoting`, ISO timestamp). `/` is deliberately NOT in
   the key set: unquoted `/` is inert to the parser, and quoting it would
   change bytes for existing hazard-free keys (review fold r1 m1).
   `serializeFlowMappingValue` uses it; the top-level `serializeKey` stays
   byte-for-byte unchanged.
6. `serializeValue` throws a keyed error on `NaN`, `Infinity`, `-Infinity`
   (the message names the key when one is known). The writer must fail
   explicitly, never emit a value it cannot represent.
7. The parser's §A3f exactness check treats a non-finite scalar as inexact
   (raw handback) instead of ever reaching the throw — a foreign `n: 1e999`
   parses exactly as before this PR (review fold r1 B1, T4-only: a parser
   regression the r1 writer diff had introduced).

Parser behavior changes (both narrow, both pinned):
- §A3f exactness (item 7): non-finite scalars take the raw handback. Before
  this PR the same line ALSO took the raw handback (via the exactness
  mismatch); the r1 diff briefly turned it into a throw — r2 restores
  main parity.
- C1/noncharacter widening (item 1): a foreign plain scalar holding a raw
  C1 byte is now "inexact" and takes the raw handback instead of parsing to
  a value (review r2, T4 m2) — pinned by the matrix.

Consumer guard (review r2, T3 M1 / T4 B1, convergent — verified live):
the throw CAN reach stored data. better-sqlite3 binds ±Infinity as REAL
(only NaN becomes NULL — probed empirically 2026-12-06), a foreign
`priority: 1e999` parses to Infinity, and a legacy TEXT priority maps to
NaN through `Number(row.priority)`. So (r2 fold, corrected in r3):
- `formatOkfBundle` strips non-finite numerics from row frontmatter —
  COPY-ON-WRITE (review r4 M1, convergent: nested containers arrive by
  reference from the caller's dump; the r3 in-place walk silently edited
  the caller's data and made a second export's receipt empty) and
  recursive to every container shape the writer can emit — the walk's
  depth budget mirrors the writer's (root->array and root->record hops
  are free; record->array, record->record, and array->array consume one;
  array->mapping/array->record are the base shape — the deepest legal
  writer shape sits at depth 1; r2 was top-level only and let a nested
  value abort the export, a regression this PR introduced, review r3
  M2; the r4-r6 rewrites briefly narrowed then over-widened the reach,
  settled by r7 T4-M1 / r8). `deleted_at` falls back to epoch 0 — but ONLY on the
  row's own top-level key (an explicit isRoot flag: an empty-string key
  must not read as root, review r6 T4-m1): an absent tombstone
  re-imports as live, which inverts meaning (review r3 M3). Fields
  whose absence merely downgrades the lifecycle are omitted by the same
  policy (review r4 m2). r6 T4-M1's rejection is RETRACTED (r7/r8): its
  citation missed the temporal block — factFrontmatterV2 DOES emit
  `valid_to`, and the row column reaches the strip. Implemented
  sign-aware on fact rows: -Infinity/NaN -> epoch 0 (still ended at
  every T; omitting would re-import the fact OPEN — an inversion),
  +Infinity -> omitted (semantically open, a downgrade). A task
  okf_extra key named valid_to is foreign data and is omitted; an
  okf_extra CARRIER key named valid_to on facts is filtered out by
  okfExtraEmission as a mapped key before the strip runs (probed live
  2026-12-06). The wire projection reads raw values with
  `!(valid_to > T)`, so a NaN valid_to projects `status: deprecated` on
  the first export, aligned with isLiveAt and the strip (review r9 m5).
  `valid_from` is receipted on fact rows (review r9 M1, superseding
  r8 T4-M2's throw — the throw contradicted the #519 export-continues
  ruling and named no row): -Infinity/NaN -> 0, +Infinity ->
  OKF_MAX_DATE_MS (8.64e15, the ECMAScript Date maximum: never-live for
  every asOf < 8.64e15 the read APIs accept; AT the sentinel instant the
  `<=`-inclusive asOf predicate reads the fact live — the disclosed
  boundary, CodeRabbit round 4. new Date(v) does not throw — a host
  rendering the expanded-year form +275760-09-13 is the disclosed
  residual). The substitution is PERMANENT after re-import: the sentinel
  is a finite column value, so later exports emit it with no further
  receipt. Sibling-subtree sharing on untouched containers is an
  implementation detail, not a contract (r11 nit).
  The fallback lookup is own-property only — an okf_extra key named
  `constructor` must not inherit `Object.prototype.constructor` into the
  frontmatter (review r4 M2). One documented caveat: when a stored raw
  line parses to the same value, the v3 raw-block handback may re-emit
  the literal verbatim even though the parsed mapping key was stripped —
  the wire value survives there; the strip cleans the parsed mapping
  (review T3 r4 m2, recorded).
- Reporting is UNCONDITIONAL: a `droppedNonFinite` receipt rides the
  `formatOkfBundle` return (`{ entityId, factId | taskId, keys, count }`,
  exported from the package entry) alongside `droppedVerified`, 1-for-1
  with the new `okf_nonfinite_row_field_omitted` diagnostics (severity
  warn, keyed paths) — Rule 6, review r3 M1. The emitted diagnostic's
  `detail` is a defensive copy — `copyDetail` clones `keys` alongside
  `chunkIndexes` — so a hook mutating `detail.keys` cannot corrupt the
  returned receipt (CodeRabbit r3 m1 fold, 2026-12-06).
- `parseOkfBundle` clamps `priority` and `access_count` to 0 when
  non-finite (same finite-guard style as the existing `optionalEpoch`
  check). The other numeric frontmatter fields are already finite-safe on
  import: `parseFrontmatterTimestamp` finite-checks before accepting, and
  the v0.2/v0.3 optional keys ride `optionalEpoch` (verified at the r3
  fold; T3 r3 m3 closed by that read). The clamp is silent on the parsed
  value while the raw line rides the §A3f handback — matching the repo's
  existing wrong-type fallback convention (review r4 m5, recorded).
- In-memory non-finite values nested inside flow collections still parse
  to Infinity without a raw handback (main parity; no exactness check
  exists there) — such a dump now hits the export strip. An epoch-0
  tombstone is falsy downstream (outbox action label), a pre-existing
  parser-era behavior this PR widens only mechanically (review T4 r4 m3,
  recorded; no behavior change decided).

Emissions for hazard-free shapes stay byte-identical to today (the quoting
helpers fire only on the new hazard sets; `/` keys are deliberately exempt,
item 5). The top-level `serializeKey` SOURCE is unchanged; its OUTPUT can
change for keys holding the new hazard characters (control chars, C1,
node-start `&`/`*`) — those keys did not round-trip before, so quoting them
is the fix, not a regression (review r2 m2/m4).

## Round-trip contract (test plan, RED-first)

"Round-trips" means: `parseFrontmatter(serializeFrontmatter(fm))` returns a
frontmatter deep-equal to the input, with zero `issues`. The writer legitimately
re-escapes bytes (a raw `'` becomes a double-quoted escape), so byte-identity is
pinned only for shapes with no quoting need. Matrix, one test per family:

- Flow VALUES, each hazard char: `'`, `"`, `\`, `:`, `,`, `{`, `}`, `[`, `]`,
  `#`, leading/trailing whitespace, `\n`, `\r`, `\t`, `\x00`, `\x1F`, `\u0085`,
  `\u2028`, and the #521 repro string `Bob's review` — inside a flow mapping
  entry, inside a flow sequence item, and at top level.
- KEYS, each hazard char: `,`, `{`, `}`, `[`, `]`, `#`, `:`, `"`, `'`, `\`,
  internal whitespace, ISO timestamp, reserved literal, control chars — at
  flow-mapping level AND at top level.
- Anchor/alias-shaped values (`Notes - *draft*`, `Q3 plan, *tentative*`,
  `Sales, &Marketing`, `see [ *x`) at top level, flow-mapping value,
  block-list item, and flow-sequence item positions.
- Degenerate values (a value that is only `'`, `"`, `\`, or empty).
- Real flow-sequence positions: a sequence nested in a flow mapping and a
  mixed scalar+mapping array (an all-scalar top-level array is a BLOCK list —
  the matrix names its rows accordingly; review fold r1 M2).
- Parse-path pins: `n: 1e999`, `n: -1e999`, a 400-digit integer —
  `parseFrontmatter` returns with a raw handback, never throws (item 7).
- The #521 reproduction shape: `verified`-style array of one mapping holding
  `note: "Bob's review"` and key `"a,b"` — must round-trip with an empty parse
  report. Flip the boundary pin at
  `packages/core/__tests__/formatOkfExportVerified.test.ts:307`.
- Explicit-failure pins: `NaN`, `Infinity`, `-Infinity` throw with a keyed
  message. `undefined` values keep today's drop-quietly behavior (existing pin).

## Files touched

- `packages/okf/src/frontmatter.ts`
- `packages/okf/__tests__/frontmatter.test.ts`
- `packages/core/__tests__/formatOkfExportVerified.test.ts`
- `packages/core/src/utils/formatOkfBundle.ts` (r2/r3 consumer guard:
  strip + receipt)
- `packages/core/src/utils/parseOkfBundle.ts` (r2: import clamp)
- `packages/core/src/utils/diagnostics.ts`, `packages/core/src/types.ts`
  (new diagnostic code + detail.keys)
- `packages/core/src/index.ts` (receipt type export)
- `packages/core/__tests__/formatOkfNonFinite.test.ts` (r2/r3 suite)
- `apps/docs/src/content/docs/guides/diagnostics.md` (r3: table row +
  prose)
- `specs/521-okf-writer-quoting/spec.md` (plan.md/LEDGER.md per the
  specs/README lifecycle: deleted before the ready flip)

## Gates

- `pnpm --filter @equationalapplications/core-okf build` then `typecheck`, `test`.
- `pnpm --filter @equationalapplications/core-llm-wiki test` (consumer suite).
- `pnpm -r build`, `pnpm -r typecheck`, repo `pnpm test`.
- No format gate exists (verified 2026-11-21); match single-quote style by hand.

## Rejected alternatives

- Parser-side span handling (option b in #521): widens §2.6 acceptance past the
  strict grammar. Ruled out of proportion (519-lane precedent, owner ruling).
  Third-party bundles with mid-token apostrophes keep reporting through the
  parse report — unchanged behavior, out of scope.
- Quote every string always: bloats diffs of untouched fields and breaks the
  byte-stability the raw-block round-trip relies on. Rejected.
- Fix only the apostrophe (minimal patch): leaves the `,{}[]"\` key and value
  holes open; the matrix fails. Rejected.
- Throw on all exotic keys: unnecessary — quoting represents them fine.
