# LEDGER — okf-verified-export-depth (#519)

In flight: Task 4 (review ladder — T1.5 converged r1/r3 nits + r2 MAJOR
folded; T3 Opus returned no blocker/major, nits folded; T4 Fable next).
Worktree:
`~/.hermes/cache/scratch/expo-llm-wiki-519`, branch `spec/519-export-verified-depth`.

- [x] Task 1 — RED pin: tests written (`formatOkfExportVerified.test.ts`).
      RED verified on the current writer: **9 failed / 1 passed of 10 tests**
      (vitest run, 5.80s) — no-throw pin fails with the serializer's
      over-nesting throw; the passing test is the clean-dump regression
      (option ignored today). An 11th test (llm-wiki/1 untouched) was added
      later during the review folds, after the RED run.
- [x] Task 2 — export sanitize pass + `onDiagnostic` implemented.
      Commit `88596972` (`feat(core):`, minor). Probe uses the real
      `serializeFrontmatter`; generic `<T>` sanitize (typecheck caught the
      union widening mid-task — fixed before commit).
- [x] Task 3 — GREEN + docs: targeted files green, then **full core suite
      284 files / 3819 tests passed (177.76s)**; typecheck exit 0 after the
      probe-signature fixes (OkfVerifiedEntry + required frontmatter keys).
      Docs: diagnostics.md row + read-section + router note updated
      (commit `a3b885c7`); trust-and-provenance.md carries no
      verbatim-export claim — no change needed (spec §8 check).
      Final-state confirmations on later heads: 3822 tests after the r2
      folds (exit 0), then the T1.5 r3 fold's targeted runs — the test
      file ends at **14 `it` blocks** (RED ran over the original 10).
- [ ] Task 4 — independent review converged; findings folded.
- [ ] Task 5 — cleanup commit, ready flip, bots + CI green. **Merge: held for Kurt.**

## Working notes

- Worktree needs `pnpm install --frozen-lockfile` + `core-okf` build before suites
  (bench-lanes skill). No prettier in this repo — match style by hand.
- Commit authorship: `git -c user.name=Tessera -c user.email=tessera@equational.app`.
- Merge-commit-only repo; never hand-edit CHANGELOG.
