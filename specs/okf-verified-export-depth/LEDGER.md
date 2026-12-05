# LEDGER — okf-verified-export-depth (#519)

In flight: Task 1 (RED pin) starting. Worktree:
`~/.hermes/cache/scratch/expo-llm-wiki-519`, branch `spec/519-export-verified-depth`.

- [ ] Task 1 — RED pin: tests written, run shows the no-throw pin failing on the current writer.
- [ ] Task 2 — export sanitize pass + `onDiagnostic` implemented (conventional commit).
- [ ] Task 3 — GREEN: new file + full core suite + typecheck real output recorded; docs updated.
- [ ] Task 4 — independent review converged; findings folded.
- [ ] Task 5 — cleanup commit, ready flip, bots + CI green. **Merge: held for Kurt.**

## Working notes

- Worktree needs `pnpm install --frozen-lockfile` + `core-okf` build before suites
  (bench-lanes skill). No prettier in this repo — match style by hand.
- Commit authorship: `git -c user.name=Tessera -c user.email=tessera@equational.app`.
- Merge-commit-only repo; never hand-edit CHANGELOG.
