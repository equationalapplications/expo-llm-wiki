# Export keeps going on unserializable `okf_verified` elements — filter + diagnostic (#519)

**Status:** Implemented (2026-12-05, PR #520). Owner ruling recorded in
§2.2 (2026-12-05, thread 1578057465407213717, message `1578851279340577000`);
owner spec pass folded two accuracy/contract fixes (§3.4 callback type +
hydration, §6 importDump premise). M1 (T4 cycle 2) is RESOLVED by the
owner's `droppedVerified` receipt ruling (§3.6, message
`1578880855412056299`) — nothing rides the merge ask. Ladder: independent
reviewer PASS; T1.5 converged (r1/r3 nits + r2 MAJOR folded); T3 Opus
cycle 1 no blocker/major, nits folded; T4 Fable cycle 1 APPROVE WITH
CHANGES (folded; follow-ups #521/#522 filed), cycle 2 minors folded,
cycle 3 APPROVE WITH NITS (nits folded) — converged. Merge held for the
owner's final word.

**Date:** 2026-12-05
**Issue:** #519. Follow-up from PR #518 (merged `6aa957bb`, closes #513);
filed by T4 Fable cycle 1 m2 on that PR.

**Intent check:** Rule 6 ("Honest reporting") is satisfied **unconditionally**
on the export surface: every omission is reported through the always-present
`droppedVerified` return receipt (§3.6) — 1-for-1 with the
`okf_verified_corrupt_dropped` emissions — and additionally through the
hydrated diagnostic when the host passes `onDiagnostic`. This resolves the
T4 Fable cycle-2 M1 owner gate: the owner ruled (2026-12-05, thread
1578057465407213717, message `1578880855412056299`) for the additive return
field over an INTENT.md amendment. Rule 13 ("clean portability") is the
ruling's own stated ground: one foreign-written row must not brick a vault
backup/export. No `INTENT.md` amendment is made in this lane.

## 1. Problem

A stored `okf_verified` list can hold an element the frontmatter writer
cannot serialize. `formatOkfBundle` passes the stored list verbatim into
the frontmatter (`packages/core/src/utils/formatOkfBundle.ts:235` facts,
`:271` tasks), and the serializer throws past one nesting level
(`packages/okf/src/frontmatter.ts:104`, `:107`, `:134`). There is no
try/catch on the export path, so one bad element aborts the **whole bundle
export** — every entity, every file.

Premises, all verified on `origin/main` at `6aa957bb`:

1. Element shapes that reach the writer and what happens today:
   - **Over-nested plain object** — `{ by, at, ctx: { x: { y: 1 } } }`:
     passes the #510 plain-object rule, throws at the writer's depth cap
     (`serializeFlowMappingValue` depth ≥ 1). **Aborts the export.**
   - **Nested array** — `[1, [2]]` as an element, or an array nested past
     one level inside an element: throws the same way. **Aborts the
     export.**
   - **`null` / primitive elements** (`null`, `42`, `"x"`): these
     *serialize* as scalars (parseable), but they violate the OKF element
     contract — §5.3 verification events are mappings. They are the exact
     shapes the #510 plain-object rule already treats as corrupt on every
     write path; re-emitting them on export would make the wire bundle
     carry elements the engine itself treats as absent.
2. The read DTO keeps the stored list raw by design (#513, owner ruling:
   keep-raw + document), so `formatOkfBundle` — which consumes the DTO —
   sees whatever is stored. The engine sanitizes on `importDump`
   (`ImportExportService.ts:1005/:1163`) and on trust appends, so rows it
   wrote are clean; pre-#510 rows and non-engine writers are not.
3. The parser enforces the **same** one-level bound (`too_deep` →
   `nested_too_deep`, spec §2.6, `frontmatter.ts:549-573`). A
   depth-tolerant serializer alone would emit YAML the repo's own parser
   rejects — widening the format contract itself. Owner ruled that
   out of proportion for shapes the engine never writes.
4. `formatOkfBundle` is a pure public API (`packages/core/src/index.ts:11`)
   with **no internal callers** — hosts call it directly after
   `exportDump`. It is the single choke point where every export flows,
   including dumps built programmatically.
5. The `llm-wiki/1` profile omits `verified` entirely (by design) — only
   the v2 (`factFrontmatterV2`/`taskFrontmatterV2`) and v3 paths carry the
   list, and they share the two builders, so both profiles are covered by
   one fix.
6. Rust parity is untouched: graphrag-core hydrates the column but does
   not format OKF bundles; the export surface is TS-only.

## 2. Deciding question (ruled 2026-12-05 — see §2.2)

How should bundle export behave on an `okf_verified` element the
frontmatter writer cannot serialize (or that violates the OKF element
contract)?

### 2.2 Owner rulings (2026-12-05, thread 1578057465407213717 — do not relitigate)

**Ruling: option 1 — export keeps going.** Verbatim: "Export keeps going,
omits unserializable `verified` elements on that entry, and emits a
diagnostic (reporting the entry/fact/task identity and dropped count
without echoing raw payload content). Widening OKF spec §2.6
(`nested_too_deep`) for shapes the engine never writes (`2`) is out of
proportion, and letting one foreign-written row brick an entire vault
backup/export (`3`) breaks clean portability."

Three owner directives for the spec, and where each is answered:

1. **Both call sites, all unserializable shapes** — answered in §3.1/§3.2:
   the filter covers `:235` and `:271` via one shared sanitize pass, and
   catches every element that violates the writer contract *or* the OKF
   element contract (over-nested objects, nested arrays, `null`,
   primitives), so no bad element can crash export. Kept elements
   serialize through the real writer; writer/parser fidelity for exotic
   string payloads inside them is the writer's general domain (§7.5,
   follow-up #521).
2. **Diagnostic shape & semver** — answered in §3.3/§3.4: reuse
   `okf_verified_corrupt_dropped`; the export surface rides
   `operation: 'exportDump'`, so no new code and no new detail field.
   Release type: `feat:` (minor).
3. **Round-trip guarantee** — answered in §3.5/§7: a pinned test proves an
   entity with deeply nested and `null` elements exports cleanly with a
   diagnostic, and the exported bundle re-imports under the strict §2.6
   parser without `nested_too_deep`.

## 3. Proposed change

### 3.1 Choke point: inside `formatOkfBundle`

The sanitize pass lives in the formatter, not in `exportDump`:
`formatOkfBundle` is the single choke point every export flows through,
and it is also reachable with programmatically built dumps that never
touch the engine. Filtering in `exportDump` only would leave the public
formatter throwing for those callers. One pass inside the formatter fixes
both at once.

### 3.2 The export sanitize pass

Per entity, before frontmatter construction (so `entityId`, `factId`,
`taskId` are all in scope for the emission), each fact's and task's
`okf_verified` list runs through an export-side sanitizer that keeps an
element only when **both** hold:

- **Plain-object rule** (#510): non-null, non-array object — reuses the
  existing single-source predicate (`utils/okfVerified.ts`
  `isPlainObjectElement`; the drift-pin comment's mirrors are untouched).
- **Serializability probe**: the element survives a real call through the
  frontmatter serializer (`serializeFrontmatter` on a probe frontmatter
  holding just that element, wrapped in try/catch). No depth-counting
  logic is duplicated anywhere — the probe exercises the writer's actual
  contract, so a future writer change cannot drift from the filter.

A bare-object wrapped list is normalized through the same §11.2 rule-2
normalizer the import side uses (`sanitizeOkfVerifiedElements`): a bare
event object wraps to a one-element list (a hand-built dump can hold one —
the DTO type says array, but §3.1's programmatic dumps are not bound by
types, and a bare object would throw `list.filter is not a function` on a
naive `Array` guard); a bare non-object scalar is one dropped element;
`null`/`undefined` are absent, not a drop. The serializability probe then
runs on the normalized plain-object entries only. Wire note vs `main`: a
bare-object list was silently omitted before (its `length` is undefined);
it now wraps and the element is emitted — that emission change is part of
this contract, not an accident.

After filtering, an empty list omits the `verified` key entirely — the
existing §5.3 absent-vs-empty rule at `:232-234` already governs the
emission, so no change is needed there.

`llm-wiki/1` is untouched — it never emits `verified`, so the sanitize
pass (and its diagnostics) is skipped for that profile; v1 export bytes
and diagnostic behavior are exactly as before.

### 3.3 Diagnostic: reuse `okf_verified_corrupt_dropped`

Per dropped-element batch on one row (matching the import/append
convention of one emission per row):

- `code`: `okf_verified_corrupt_dropped` — **reused, not new**. The code
  already means "a corrupt `okf_verified` element was dropped under the
  plain-object contract, ids and a count, never the values"; export is the
  same event on a new surface. Adding a sibling code (`…_export_dropped`)
  would grow the `WikiDiagnosticCode` union and `SEVERITY` map, duplicate
  the docs row, and split hosts' routers by surface for no routing value.
- `operation`: `'exportDump'` — already in the
  `WikiDiagnosticOperation` union (`types.ts:1123`); this is the
  surface/phase marker the owner asked about, so **no new detail field**
  is added.
- `trigger`: `'call'` (the host invoked the export).
- `entityId`: the entity being exported (in scope in the entity loop).
- `detail`: `factId` or `taskId` of the offending row, `count` of dropped
  elements. Never the values (content-free, per the detail-field
  contract).
- `severity`/`message`: hydrated by the same internal builder the engine
  uses (`emitDiagnostic`, `packages/core/src/utils/diagnostics.ts:216`) —
  severity `warn` carries over; the fixed message template is generalized
  from "Append or import dropped…" to name all three surfaces (append,
  import, export), since the current wording is factually wrong on an
  export emission. Content-free wording preserved; no new code.
- Superseded pin: `formatOkfBundle.test.ts` "#513: re-emits a corrupt
  okf_verified element verbatim on the wire" — that test explicitly
  anticipates "a future strip in the export layer fails here". The strip
  is now owner-ruled; the pin is rewritten to the new contract (drop +
  diagnostic, both `:235` and `:271` paths). #513's keep-raw ruling
  governed the read DTO, which stays untouched.
- The diagnostics.md note "the engine never fires this code on a read…
  write paths only" is amended to name the bundle-export surface (§8).

### 3.4 Wiring: `onDiagnostic` option on the formatter

`FormatOkfBundleOptions` gains an optional callback typed as the
**hydrated** diagnostic — the same shape a host's engine `onDiagnostic`
handler already accepts (`types.ts:1312`), so the handler wires to the
formatter with zero wrapper glue:

```ts
export interface FormatOkfBundleOptions {
  profile?: OkfFormatProfile;
  /** Receives one hydrated `okf_verified_corrupt_dropped` per offending row. */
  onDiagnostic?: (diagnostic: WikiDiagnostic) => void;
}
```

The formatter passes the option through as the `DiagnosticTarget` to the
engine's own `emitDiagnostic` builder, so each emission is hydrated
(`severity`, `message`, `at` populated, detail copied) exactly like every
engine-sourced diagnostic. Not `WikiDiagnosticInput`: a raw input lacks
`severity`/`message`/`at`, and handing hosts a second, unhydrated shape
would force wrapper glue on every router.

**Convenience-wrapper check (verified in tree):** no engine method wraps
`formatOkfBundle` — `WikiMemory`, the services, and the package index
expose it only as the standalone public export (`index.ts:11`); there is
no `exportDump`-to-files convenience to auto-wire. Hosts pass their
existing `(d: WikiDiagnostic) => void` handler directly:

```ts
const { files, droppedVerified } = formatOkfBundle(dump, { onDiagnostic });
```

The formatter emits through the callback when present; without it, export
still keeps going (the drops are filtered regardless — the callback
controls only the hydrated diagnostic stream; §3.6's receipt reports
unconditionally). The docs' practical-router example already routes by
`code`/`severity`, and §8 adds this pass-through snippet to the export
guidance.

### 3.5 Semver: `feat:` (minor)

Three additive public surfaces land together — the new optional
`onDiagnostic` option, the always-present `droppedVerified` return field
(§3.6), and a new observable emission surface (an existing `warn` code now
also fires under `operation: 'exportDump'`) — plus a behavior change
(throw → filtered export). The behavior change alone could argue `fix:`,
but the new host-visible API surfaces make this a feature:
**`feat(core):` minor**. No breaking change: the return object keeps
`files` (destructuring callers are unaffected), both profiles, and every
pre-existing option are unchanged; hosts that never pass `onDiagnostic`
see strictly fewer failures than before.

### 3.6 The `droppedVerified` return receipt (owner ruling, T4 c2 M1 resolved)

`formatOkfBundle` returns `{ files, droppedVerified }`. The receipt is
**always present** (an empty array when nothing dropped — never
`undefined`) and typed as
`Array<{ entityId: string; factId: string; count: number } | { entityId:
string; taskId: string; count: number }>` — the same content-free
identity + count contract as the diagnostic detail. Owner ruling
(2026-12-05, thread 1578057465407213717, message `1578880855412056299`),
resolving the T4 cycle-2 M1 gate: the receipt satisfies INTENT rule 6
**unconditionally** — reporting no longer depends on the host passing
`onDiagnostic` — without carving an INTENT exception; `onDiagnostic`
stays as ruled; `{ files }` destructuring callers are unaffected
(additive, still `feat:` minor). The receipt mirrors the emissions
1-for-1 (same rows, same counts, same v2/v3 coverage, `[]` on
`llm-wiki/1` where nothing is dropped from the wire).

## 4. Rejected alternatives

- **Depth-tolerant serialization** (owner option 2, declined): the parser
  enforces the same §2.6 one-level bound, so this widens the file-format
  contract for shapes the engine never writes — out of proportion.
- **Document the throw** (owner option 3, declined): one foreign-written
  row bricks the whole vault backup/export — breaks clean portability.
- **New diagnostic code** (`okf_verified_export_dropped`): union +
  `SEVERITY` + docs churn; hosts' routers split by surface for no value.
  Surface distinction is already carried by `operation: 'exportDump'`.
- **Filter in `exportDump` only**: leaves the public formatter throwing
  for programmatic dumps (§3.1).
- **Drop the whole `verified` key on any bad element**: over-broad — one
  corrupt element would erase every good event on the row; the per-element
  filter keeps the good ones.

## 5. Files touched

- `packages/core/src/utils/formatOkfBundle.ts` — export sanitize pass,
  `onDiagnostic` option, `droppedVerified` return receipt, emission at
  the fact and task `verified` paths.
- `packages/core/src/index.ts` — the `OkfVerifiedDropReceipt` type export.
- `packages/core/src/utils/diagnostics.ts` — the fixed message template
  generalized to name all three surfaces (§3.3).
- `packages/core/__tests__/formatOkfExportVerified.test.ts` — the §7 pins.
- `packages/core/__tests__/formatOkfBundle.test.ts` — the superseded #513
  keep-raw export pin, rewritten to the new contract (§3.3).
- `packages/core/src/types.ts` — no change expected
  (`WikiDiagnosticDetail` and both unions already carry what §3.3 needs);
  touched only if the impl proves otherwise.
- `apps/docs/src/content/docs/guides/diagnostics.md` — §8.
- `apps/docs/src/content/docs/guides/okf.md` — the `onDiagnostic`
  pass-through example in the export guide (T3 minor 2).
- `apps/docs/src/content/docs/concepts/trust-and-provenance.md` — checked:
  carries no verbatim-export claim, no change needed (closed, T4 c3
  item 9's `okf-profile.md` does not exist in the docs tree).
- `specs/okf-verified-export-depth/spec.md` — this spec.
- `specs/okf-verified-read-surface/spec.md` — one-line supersession note
  on the export half (T4 c1 m5).

## 6. Import-parity note

The `parseOkfBundle` → `importDump` path (dump files read back off disk)
sees only parser-bounded §2.6 wire shapes — `nested_too_deep` is rejected
at parse time. **Direct JSON `importDump(MemoryDump)` calls are not so
bounded** (`ImportExportService.ts:490`): they accept arbitrary JS
objects, and their sanitize pass
(`ImportExportService.ts:1005/:1163`, via `sanitizeOkfVerifiedElements`)
checks only the #510 plain-object rule — so a direct-JSON import **can**
store `{ by, at, ctx: { x: { y: 1 } } }` into a current, post-#512 store.
That is exactly why the export-side probe (§3.2) is needed even on stores
the engine wrote itself, and why it is scoped to `formatOkfBundle` here:
the writer is the only surface whose contract the stored shape can still
violate. Widening the import sanitize with the same probe is deliberately
out of scope for #519 (it would be a follow-up if the owner ever wants
symmetric strictness at ingest). Rust parity is untouched: graphrag-core
hydrates the column but does not format OKF bundles; the export surface is
TS-only.

## 7. Test plan (RED-first)

1. **RED pin (fails on `main`)**: build a `MemoryDump` whose fact carries
   `okf_verified = [validEntry, { by, at, ctx: { x: { y: 1 } } }, null,
   42, [1, [2]]]`; assert `formatOkfBundle` (v3) does not throw. On
   `main` it throws — RED.
2. **Filter + diagnostic shape**: same dump, post-fix — no throw; exactly
   one diagnostic: code `okf_verified_corrupt_dropped`,
   `operation: 'exportDump'`, `trigger: 'call'`, `entityId` set,
   `detail.factId` set, `detail.count === 4`; message equals the fixed
   template (content-free — assert no raw payload fragments).
3. **Wire shape**: the exported bundle's fact frontmatter carries
   `verified: [validEntry]` — the four contract-violating elements are
   omitted, the good one survives; a row whose list is *all* bad emits
   `verified` absent (not `[]`).
4. **Task row parity** (`:271`): same assertions with `detail.taskId`.
5. **Round-trip guarantee (owner directive 3)**: run the exported files
   through `parseOkfBundle` — clean parse, no `nested_too_deep`; then
   `importDump` into a fresh engine — the re-imported fact's
   `okf_verified` equals `[validEntry]`. Scope note: the guarantee covers
   the #519 element-shape contract — contract-violating elements are
   excluded, kept plain-object elements round-trip. Exotic scalar
   payloads inside otherwise-well-formed elements (e.g. a `NaN` value),
   and writer-accepted flow values/keys the parser then rejects
   (reproduced; follow-up **#521**), are the writer's general fidelity
   domain, not this lane's. Same scoping for non-plain-data objects at
   depth 1 (a `Date`, `Map`, `Set`, or class instance passes the #510
   predicate and serializes through `Object.entries` as `{}` silently) —
   also filed under **#521** (T3 c2 minor 1: scoped out explicitly).
6. **v2 profile**: the same fact exports under `llm-wiki/2` with the same
   filter and a clean parse (the v2 builder shares the `:235` path).
7. **Clean dump regression**: an all-clean dump emits zero diagnostics and
   is byte-identical with and without `onDiagnostic`; format-level
   conformance for well-formed rows is covered by the existing V2/V3
   suites (a golden snapshot of a clean file was judged unnecessary —
   T3 c2 minor 3).
8. **No-callback path**: omitting `onDiagnostic` still exports cleanly
   (filtering is unconditional; the callback only reports).
9. **Return receipt (owner pin, 2026-12-05)**: `droppedVerified` is always
   present — `[]` on a clean dump, populated per offending row on a dirty
   one; identical with or without `onDiagnostic` and 1-for-1 with the
   emissions; populated under the `llm-wiki/2` profile; `[]` under
   `llm-wiki/1`.

## 8. Docs updates

- `guides/diagnostics.md`, `okf_verified_corrupt_dropped` row: add the
  export surface — "and on `formatOkfBundle` export (wire key `verified`),
  when a stored element violates the export contract (non-plain-object, or
  nested past the §2.6 one-level bound): the element is omitted from that
  row's exported `verified` list and the export keeps going
  (`operation: 'exportDump'`; `detail.factId`/`taskId` + `count`, never
  the values)."
- Same file, the reading-`okf_verified` section: replace the "the
  frontmatter serializer rejects deeply nested element shapes… so a stored
  list holding one can fail the export" bullet (the #519 forward-link)
  with the post-fix contract, and amend the "never fires on a read — write
  paths only" note to "write paths and bundle export" (export is not a
  read).
- `concepts/trust-and-provenance.md`: qualify any "exports re-emit the
  stored list verbatim" sentence with the export filter (impl verifies
  whether the claim appears there; the verbatim claim's home today is
  `diagnostics.md:116`).

## 9. Open questions

None blocking — §3.4's callback shape and §3.3's no-new-detail-field call
are the two points the owner's directives asked to be checked, and both
are answered in §2.2. Merge held for the owner's final word.
