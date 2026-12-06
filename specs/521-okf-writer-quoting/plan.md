# Plan: 521-okf-writer-quoting

Ordered tasks. Each ends verified before the next starts (ledger discipline 1).

## Task 1 — RED: round-trip matrix + flipped boundary pin

Add the matrix from spec §Round-trip contract to
`packages/okf/__tests__/frontmatter.test.ts` (new `describe` block:
'#521 writer/parser round-trip matrix'). Flip the boundary pin at
`packages/core/__tests__/formatOkfExportVerified.test.ts:307` to assert the
exotic element round-trips and `droppedValues` is empty.

Verify RED: `cd packages/okf && ../../node_modules/.bin/vitest run
__tests__/frontmatter.test.ts` (new tests fail on the current writer);
`cd packages/core && ../../node_modules/.bin/vitest run
__tests__/formatOkfExportVerified.test.ts` (flipped pin fails). Record both
outputs in LEDGER.md. Nothing else passes yet — do not implement first.

## Task 2 — GREEN: writer fix

In `packages/okf/src/frontmatter.ts`:

1. `needsFlowQuoting`: extend the regex to `/[,{}[\]\\'"]/.test(value)`.
2. New `serializeFlowKey(key)`: quote when
   `/[,{}[\]\\'"]/.test(key) || /\s/.test(key) || needsQuoting(key) ||
   isIso8601Timestamp(key)`, via `quoteString`. Use it in
   `serializeFlowMappingValue` (`:112`). Leave top-level `serializeKey` as is.
3. `serializeValue`: throw
   `new Error(\`serializeFrontmatter: non-finite number cannot be represented (value: ${String(value)})\`)`
   for `typeof value === 'number' && !Number.isFinite(value)`.

Update the doc comments on `needsFlowQuoting` and `serializeKey` to state the
flow-key rule. No parser edits.

## Task 3 — GREEN verification

Matrix green; full `packages/okf` suite green; `packages/core` suite green
(includes the flipped pin and the #520 export-filter suite). Command order per
`expo-llm-wiki-bench-lanes`: build `core-okf` first, then run suites from
package dirs. Record outputs in LEDGER.md.

## Task 4 — Full gates

`pnpm -r build`, `pnpm -r typecheck`, repo `pnpm test`
(scifact/financebench are benchmark-excluded; a 300s timeout there is
environmental, not a regression — record and move on per the 2026-12-05
precedent), `pnpm audit --prod --audit-level=high` must emit 0.

## Task 5 — Review ladder

Independent reviewer subagents over the full branch diff (never an
implementer): tier per `pr-review-efficiency` — T3 Opus cycle then T4 Fable on
convergence. Fix findings with new commits; re-review until APPROVE.

## Task 6 — PR + cleanup

Push, then single-PR lifecycle: internal review converged → flip spec status
to `Implemented`, delete `plan.md` + `LEDGER.md`, `gh pr ready`. Body carries:
problem, evidence, fix summary, real test output, the byte-identity
interpretation note, the consumer-sweep receipt. MERGE HELD for Kurt — he
merges or explicitly authorizes in chat.
