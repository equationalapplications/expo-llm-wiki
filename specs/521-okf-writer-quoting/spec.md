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

## Proposed change (writer-only)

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
   convergent both tiers).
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

Parser change: ONE guard only — the §A3f exactness check (item 7) bypasses
`serializeValue` for non-finite scalars so the parse path can never hit the
writer's throw. No parser acceptance change.

Blast radius of the throw (accepted, recorded per review r1 m2/M2): one
non-finite numeric row field in a hand-built dump now aborts
`formatOkfBundle` with the keyed error instead of emitting a lossy literal.
Stored data cannot produce this — SQLite stores non-finite as NULL and JSON
cannot carry NaN — so the exposure is library callers passing in-memory
objects. Explicit failure is this PR's contract; the export-continues ruling
(#519) covers corrupt STORED data, which cannot be non-finite.

Emissions for hazard-free shapes stay byte-identical to today (the quoting
helpers fire only on the new hazard set; `/` keys are deliberately exempt,
item 5).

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
- `specs/521-okf-writer-quoting/` (spec, plan, LEDGER)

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
