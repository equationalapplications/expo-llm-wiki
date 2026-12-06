# LEDGER — #522 sibling-column export filters

What's in flight: RED pins being written (task 1); no source changes yet.

- [x] 1. RED pins fail on the unfixed tree (receipts absent / exports abort)
      — evidence: 18/18 fail, `/tmp/elw522-red.log`, 2026-12-06
- [x] 2. `WikiDiagnosticCode` union grows the two codes (typecheck clean)
      — evidence: `/tmp/elw522-tc2.log` exit 0
- [x] 3. `SEVERITY` + messages added (typecheck clean)
- [x] 4. Filters + receipts land; pins green
      — evidence: 18/18 `formatOkfSourcesWindows.test.ts`; 40/40 with the
      nonfinite file; one TS fix (filter type-guard annotation, no behavior)
- [x] 5. Docs table rows added (`apps/docs/.../guides/diagnostics.md`)
- [x] 6. Gates: core 286 files / 3870 tests green (baseline 3852 + 18 new);
      okf 314/314; `pnpm typecheck` exit 0; `pnpm -r build` exit 0
- [ ] 7. Cleanup commit; PR ready; ladder run; green SHA reported for merge go
