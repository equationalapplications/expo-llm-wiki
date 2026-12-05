# Plan — okf-verified-export-depth (#519)

Spec: `specs/okf-verified-export-depth/spec.md` (Reviewed). Owner directed
RED pin → implementation → review ladder without another stop; merge held.

## Task 1 — RED pin (tests before code)

Add `packages/core/__tests__/formatOkfExportVerified.test.ts` covering spec
§7 items 1–8: no-throw pin, diagnostic shape (code/operation/trigger/
entityId/factId/count, fixed message), wire shape (good element survives,
all-bad row omits the key), task parity, round-trip (parseOkfBundle clean,
importDump no `nested_too_deep`), v2 profile, clean-dump regression
(zero diagnostics, unchanged output), no-callback path.
**Verify RED:** run the file; the no-throw pin must fail on the current
writer (throw). Record real output in the ledger. Superseded pin
disposition: the `formatOkfBundle.test.ts` #513 keep-raw pin (fact and
task variants) is rewritten to the new drop + diagnostic contract — it
explicitly anticipated this strip (see spec §3.3).

## Task 2 — implement the export sanitize pass

`packages/core/src/utils/formatOkfBundle.ts`: per-entity sanitize pass
before frontmatter construction; plain-object predicate +
`serializeFrontmatter` probe per element; drops aggregate per row;
`onDiagnostic?: (diagnostic: WikiDiagnostic) => void` option on
`FormatOkfBundleOptions`, hydrated via `emitDiagnostic`. No changes to
`packages/okf`, no new codes or detail fields. Conventional commit:
`feat(core): export keeps going on unserializable okf_verified elements…`.

## Task 3 — GREEN + docs

Run the new file, then the full core suite (`pnpm --filter
@equationalapplications/core test`) and typecheck. Docs:
`guides/diagnostics.md` (row + read-section amendments, pass-through
snippet), `concepts/trust-and-provenance.md` verbatim-claim check. No
format gate exists in this repo (bench-lanes skill, verified) — match
file style by hand.

## Task 4 — independent review + ladder

INDEPENDENT reviewer subagent over the full branch diff (diff-vs-spec,
real test output, `git status --short`), fix findings with commits. Push
to draft PR #520; run the repo's paid review ladder on the diff until
converged.

## Task 5 — cleanup + ready

Flip spec Status to `Implemented`, delete `plan.md` + `LEDGER.md`
(cleanup commit, same PR), `gh pr ready`, bot gauntlet + CI green.
**STOP: merge held for Kurt's final word.**

## Risks

- Probe-per-element serializer calls: O(elements) frontmatter builds per
  export — acceptable for bundle export; no hot loop beyond the fact/task
  lists.
- `parseOkfBundle` re-parse in tests must use the same files `formatOkfBundle`
  returns (OkfFile shape) — verify its input contract before writing the
  round-trip test.
- v0.2 parser (llm-wiki/2 profile) may be stricter on scalars; the filter
  only emits plain-object entries, so round-trip should hold — test pins it.
