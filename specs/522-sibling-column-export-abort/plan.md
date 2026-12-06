# Plan — #522 sibling-column export filters (spec: `spec.md`, Status: Reviewed)

Ordered tasks; each is ticked in `LEDGER.md` only after its verification passes.

1. **RED pins first** — new `packages/core/__tests__/formatOkfSourcesWindows.test.ts`
   with the full pin set from spec §Files touched (over-nested sources/window
   on fact+task; `[null, 42, ['x']]` non-plain-object class; missing/empty
   `resource`; bare-object wrap; bare-scalar drop; P8 2-level window dropped
   per Q2; array/scalar window; `null` window zero-diagnostic; clean rows
   byte-stable + receipts `[]`; hookless receipt 1-for-1; import-brick round
   trip now survives; v1 emits nothing; copy-on-write; hook-mutation detail
   clone; multi-entry count aggregate). Run: expect failures (receipts absent,
   exports still abort).
2. **Types** (`packages/core/src/types.ts`): add
   `okf_sources_corrupt_dropped` + `okf_usage_window_corrupt_dropped` to the
   `WikiDiagnosticCode` union.
3. **Diagnostics** (`packages/core/src/utils/diagnostics.ts`): `SEVERITY` =
   `'warn'` for both (mirrors `okf_verified_corrupt_dropped`) + one message
   line each.
4. **Filters** (`packages/core/src/utils/formatOkfBundle.ts`):
   - `sanitizeSourcesElements(raw)` normalizer (mirror
     `sanitizeOkfVerifiedElements`, §11.2 rule-2 bare-object wrap for a valid
     `resource`).
   - `exportSanitizedSiblingColumns(...)` — v2/v3 only (v1 skipped at the
     existing call site), per-element sources filter (plain-object +
     non-empty string `resource` + REAL-writer probe, total catch) and
     whole-key `usage_window` omit (plain-object + all-scalar fields +
     REAL-writer probe; `null`/`undefined` absent with no emission).
     Emits one hydrated diagnostic per offending row per column
     (`operation: 'exportDump'`, row id + count) and pushes the 1-for-1
     unconditional receipts `droppedSources` / `droppedUsageWindow`
     (shared `{ entityId, factId | taskId, count }` shape). Clean rows pass
     through untouched. Copy-on-write like the nonfinite pass.
   - Return object grows `droppedSources` + `droppedUsageWindow`, always
     present.
5. **Docs** — one table row per code in
   `apps/docs/src/content/docs/guides/diagnostics.md`.
6. **GREEN + gates**: pins 100%; `pnpm typecheck` (core) exit 0;
   full core suite; okf package suite; `pnpm -r build`. Fold any pre-existing
   tests that pinned the aborting behavior (expect none — the old behavior
   was an untested abort; if one exists it is updated to the ruling, noted
   in LEDGER).
7. **Cleanup commit** (delete `plan.md` + `LEDGER.md`), `gh pr ready`, batch
   CodeRabbit adjudication after the last push, review ladder, then owner
   merge go with the green SHA. Release prediction: MINOR v9.23.0 (one
   `feat(core):`, zero other release commits since v9.22.2).
