# Plan — #513 read-surface contract: keep raw + document

Spec: `specs/okf-verified-read-surface/spec.md` (Status: Reviewed). Owner
rulings 2026-12-05: option (b); no predicate export; predicate text rides
the docs verbatim. PR: #518.

1. **types.ts JSDoc.** Extend `WikiFact.okf_verified`
   (`packages/core/src/types.ts:677`) and add the same to
   `WikiTask.okf_verified` (`:767`): stored-raw contract, tiers ignore
   corrupt elements, host predicate written out. Verify: `tsc --noEmit`.
2. **diagnostics.md paragraph.** Beside the `okf_verified_corrupt_dropped`
   row in `apps/docs/src/content/docs/guides/diagnostics.md`: the read
   surface returns stored elements raw; the copyable one-line predicate.
   Verify: markdown, no build needed.
3. **EntryRepository pin test.** Row stored `[null, {by, at}]` reads back
   with `okf_verified` deep-equal to the stored array. Verify: vitest.
4. **TaskRepository pin test.** Same pin for tasks.
   Verify: vitest.
5. **Full core suite + typecheck.** Green, exit 0 from the run output.
6. **Lightweight docs/test review pass** (independent reviewer over the
   full branch diff); fold findings.
7. **Same-PR cleanup:** spec → Implemented, delete `plan.md`/`LEDGER.md`,
   `gh pr ready`. Merge held for owner word.
