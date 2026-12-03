# OKF v0.2 → v0.3 adoption (llm-wiki/3)

**Status:** Draft
**Date:** 2026-12-03
**Intent check:** Rule 6 (honest reporting — trust tiers stop overstating human review after an agent rewrite; unknown statuses stop masquerading as `stable`). Rule 8 (the OKF package keeps its no-runtime-dependencies property; every new parser is hand-rolled in-package). Rule 13 (portability is clean — unknown frontmatter keys and bundle metadata survive round-trip instead of being silently stripped; erasure coverage is extended to the new columns). Rule 10 governs process (this spec, Status line, one PR). Rule 12 is not touched: its four states (live / superseded / forgotten / gone) describe the engine's row lifecycle and are orthogonal to the OKF wire `lifecycle_status`; a concept imported with a foreign `status` value is still exactly one of the four rule-12 states. No benchmark claims are made (rule 11 untriggered).

## Problem

The reference Open Knowledge Format spec moved to v0.3 (finalized 2026-11-18; see
Upstream citations). `@equationalapplications/core-okf` and the
`core-llm-wiki` adapter conform to v0.2 (shipped 2026-08-15, PR #90, release
5.4.0). v0.3 contains two breaking consumer changes, three additive changes,
and a set of clarifications; four of the clarification-level rules are
violations in our shipped code today, and the v0.2 profile's largest known
limitation (unknown-frontmatter passthrough, deferred by
`docs/okf-profile.md` §11.6 to "a future `llm-wiki/3`") is now a
producer-side MUST upstream. Adopting v0.3 fixes real correctness bugs
(overstated trust, silently dropped edges, facts that read fresh forever)
and closes the passthrough gap in the same additive migration.

## Root cause (with evidence)

All line numbers are current on disk (survey 2026-12-03).

1. **Trust tier is sticky and date-blind.** `deriveTrustTier`
   (`packages/okf/src/v02-helpers.ts:10-16`) returns `human-reviewed` if
   *any* verifier's `by` starts with `human:`, with no comparison against
   `generated.at`. It is hydrated without dates in
   `packages/core/src/repositories/EntryRepository.ts:106` and
   `TaskRepository.ts:36`. A fact a human verified once stays
   `human-reviewed` forever, including after the librarian rewrites the
   body in place — exactly the case v0.3 §5.3 breaks: "When an agent
   rewrites a concept after a human review, the human did not read the
   new text."
2. **`/`-rooted paths lose edges silently.** v0.3 §6 rule 2: a value
   starting with `/` resolves from the bundle root; consumers MUST
   resolve both forms. Our edge builder
   (`packages/core/src/utils/parseOkfBundle.ts:68-81`, `:421-450`)
   registers no leading-`/` alias (`addPathAliases` :92-101) and
   `resolveRelativePath` folds the empty segment, so
   `/facts/x.md` from `entities/demo/facts/f.md` resolves to
   `entities/demo/facts/facts/x.md`, misses, and the edge is dropped.
   Bare file-relative resolution — our export form — is already
   v0.3-correct.
3. **Unparseable `stale_after` reads as fresh forever.** Import
   (`parseOkfBundle.ts:144-164`, `parseStaleAfterRaw`) accepts only strict
   `YYYY-MM-DD` and drops everything else to NULL; read-side
   `isStaleAfter` (`v02-helpers.ts:42-46`) returns `false` (not stale) for
   any unparseable input. v0.3 §5.5: a consumer "MUST NOT treat a
   `stale_after` value that it cannot parse as fresh." Two sub-defects:
   RFC 3339 datetimes *with* offset — which v0.3 §5 explicitly accepts —
   are rejected on import; and a present-but-garbage value is
   indistinguishable from absent after import, so "never fresh" cannot
   even be represented.
4. **Unknown `status` coerces to `stable`.** `parseOkfBundle.ts:236-238`
   (facts) and `:360-363` (tasks) map any value outside
   `draft|stable|deprecated` to `'stable'`. v0.3 §5.4: a value outside the
   vocabulary "is not `stable`"; consumers that filter to current
   knowledge exclude the concept, and the raw value is kept.
5. **Scalar `tags` is dropped.** `parseOkfBundle.ts:261-263` turns a
   non-array `tags` into `[]`. v0.3 §11.2 rule 2: a scalar `tags` value is
   one tag; consumers MUST accept one item as a list with one item. (Our
   parser correctly does *not* comma-split — `parseScalarValue`
   `frontmatter.ts:229-239` keeps `"a, b"` whole — so only the
   scalar-to-list step is missing.)
6. **Unknown frontmatter keys are dropped at every level.** The parser
   skips unrecognized lines (`frontmatter.ts:409-411`); `parseRootIndexMd`
   (`index-md.ts:51-59`) discards everything except `okf_version` and
   `profile`; there is no opaque-passthrough column on `entries` or
   `tasks` (grep clean for `okf_extra`/`extra_frontmatter`), a gap
   `docs/okf-profile.md` §11.6 explicitly admits and defers. v0.3 §4.1
   makes preservation a producer MUST ("A producer that modifies an
   existing file MUST keep the keys that it does not know") and blesses
   `x-<producer>-<name>` extension keys at every level, including inside
   `sources` entries, `generated`, and `verified` entries.
7. **Bundle metadata is neither emitted nor preserved.** v0.3 §8.1 gives
   the bundle-root `index.md` optional `title` / `description` /
   `license` frontmatter and requires: "A producer that regenerates
   `index.md` MUST keep the existing frontmatter of the bundle-root
   `index.md`." `buildRootIndexMd` (`index-md.ts:38-49`) emits only
   `okf_version` and `profile`; nothing round-trips.

Upstream driver context: the canonical repo now ships `skills/okf-generate`
and `skills/okf-consume` (verified 2026-12-03), so third-party tools are
already producing `x-`-keyed bundles that our import silently strips.

## Rulings (decisions already made — do not relitigate in review)

Recorded by the owner, 2026-12-03:

- **R1 — Full passthrough, not minimal.** The `okf_extra` preservation
  covers top-level concept frontmatter, the bundle-root `index.md`
  frontmatter (all keys, not only `title`/`description`/`license`), and
  unknown nested keys inside `sources[]`, `generated`, and `verified[]`
  entries. The former "middle ground" (root-index only) is subsumed.
- **R2 — Minor release, no semver major.** `deriveTrustTier` gains an
  *optional* second parameter `generatedAt?`; no signature break, no
  sibling helper, no `BREAKING CHANGE` footer. Compatibility proof: v0.3
  §5.3 makes an event current when `at >= generated.at` **or when
  `generated` is absent**, so a 1-arg call (generatedAt undefined)
  means "all events current", which yields *identical* results to the old
  sticky rule. Only internal callers that pass `generated.at` change
  behavior, and only in the direction the spec mandates (tiers can go
  down).
- **R3 — One schema touch.** The additive migration carries the new
  columns for this whole profile (`stale_after_raw`, `okf_extra`), so a
  second migration — and a Curated Thoughts startup schema-check bump —
  is not needed later.
- **R4 — Erasure and rewrite discipline must be pinned.** `okf_extra`
  must be covered by `forget()`/`prune`/`erase()` cleanly, and in-place
  engine rewrites must advance `generated.at` (see D3) so prior
  `verified` events stop counting as current per §5.3.
- **R5 — Dates must be cited precisely** (repo commit dates; the
  2026-11-18 date is the in-repo finalization, not a blog post — see
  Upstream citations).

Review refinements (owner review + builder check, 2026-12-03 — folded
into §B/§C/§D above; recorded here so the revision trail stays):

1. `superseded_by` emits `/`-rooted on llm-wiki/3 (a bare path
   mis-resolves under §6.2 rule 3) and import resolves in-bundle paths
   back to entry ids, verbatim fallback otherwise (§B9).
2. `generated.at` precision and the trust-currency comparison pinned;
   import persistence of wire `generated.at` into `updated_at` is a
   plan-time verification with a falsifiable test (§B11).
3. `generated`'s nested extras live in a reserved `okf_extra.generated`
   slot — the earlier "okf_generated_by-shaped JSON" wording was wrong
   (that column is a scalar actor string) (§B8).
4. `bundleMetadata` persists per entity in the `{prefix}metadata`
   store; single-entity emission rule; erase covers it (§B7, §D).
5. `stale_after`/`stale_after_raw` mutual exclusivity enforced by every
   writer; `okf_extra` preserved on engine upserts, replaced on import
   (§B3, §C3).
6. Stamping scoped to engine-authored writes; host-authored content
   (`remember()`, host-supplied `supersede()`) is never stamped (§C1).
7. Q5 ruled (option 1): the `updated_at` bump and `generated_by` fill
   are gated on actual content change via a null-safe `IS` CASE in
   both upserts — byte-identical re-upserts are true no-ops and can
   never de-current a verification (§C2).
8. Q4 authorship scoping confirmed, with the interaction pinned: an
   engine rewrite of a formerly host-authored (NULL-actor) row with a
   real content change still stamps and bumps (§C2).

## Proposed change

### A. `packages/okf` — format-level primitives

All additive; the package keeps its no-runtime-deps property (INTENT rule
8). Nothing in this subsection changes behavior for existing callers
except where noted (A2 changes `deriveTrustTier` results only when the new
parameter is supplied).

1. **`parseOkfTimestamp(value)` (new, `v03-helpers.ts` or
   `v02-helpers.ts`).** Implements v0.3 §5: RFC 3339 date-time **with an
   explicit offset**, or date-only `YYYY-MM-DD` (start of that day, UTC),
   quoted or native — our YAML layer is 1.2 core schema, so both arrive as
   strings. Returns epoch ms, or `null` when unparseable (including a
   date-time *without* offset, e.g. `2026-01-01T00:00:00`, which §13.2
   keeps invalid). `parseStaleAfter` refactors onto it (date-only path
   unchanged, calendar-invalid dates still rejected).
2. **`deriveTrustTier(verified, generatedAt?)`.** Second optional
   parameter: epoch ms (or a parseable timestamp string). When provided,
   only events whose parsed `at` is `>= generatedAt` are current; an event
   whose `at` does not parse is ignored for tiering (kept as history).
   When absent/null, all events are current (R2 proof above). The
   `human:` prefix rule is unchanged; v0.3 §7's `team:` scheme and
   unknown schemes are non-human automatically.
3. **Unknown-key capture in `parseFrontmatter`.** New optional options
   parameter `{ captureUnknown?: boolean }`; when set, the result gains
   `unknown: Record<string, OkfFrontmatterValue>` holding every parsed
   `key: value` line the caller drops. Default off — existing callers see
   no change. (Lines that match no `key: value` shape at all are still
   skipped, as today.) Flow values rejected for anchors/aliases or
   over-deep nesting keep today's preserve-as-key-with-null behavior and
   land in `unknown` as `null`.
4. **Nested-family preservation.** `OkfSource`, `OkfGenerated`,
   `OkfVerifiedEntry` (and the task-side mirrors) gain TS index
   signatures (`[key: string]: unknown`) so unknown nested keys typecheck;
   `formatSourcesJson` / `formatVerifiedJson` / `latestVerified` serialize
   the full object, not a fixed projection. Callers that must not strip
   extras are named in B/C.
5. **`buildRootIndexMd` metadata.** `options` gains
   `bundleMetadata?: Record<string, OkfFrontmatterValue>`; keys are
   emitted verbatim after `okf_version`/`profile` (which the builder
   owns). `parseRootIndexMd` gains the same record on its result
   (`metadata`), holding every key except `okf_version`/`profile`.
6. **`superseded_by` type.** Declared on the v0.3 frontmatter surface as
   an optional string path field (§5.4/§6.2) for documentation purposes;
   no parser change (core already reads it, see C4).

### B. `packages/core` — adapter conformance (v0.3 consumer rules)

1. **Detection (§12).** `parseOkfBundle` gains `okf_version: '0.3'`
   branches mirroring the v0.2 set: explicit `profile: 'llm-wiki/3'`;
   version-only (`profile` undefined, `okf_version: '0.3'`); unknown
   profile with version 0.3 (best-effort v0.3 read — §12 says a consumer
   that does not know the declared version SHOULD try best-effort
   consumption and SHOULD NOT refuse). Known profiles
   (`llm-wiki/1`, `llm-wiki/2`) keep their exact current paths. The
   §6.2/§12.1 bundle-root fallback applies only to bundles declaring
   0.2-or-earlier or no version.
2. **Path resolution (§6).** The edge builder resolves both in-bundle
   forms: a `/`-prefixed target strips the slash and resolves from the
   bundle root (new aliases in `addPathAliases`); a bare target keeps
   file-directory resolution first, then — only when the bundle declares
   0.2-or-earlier or no version — falls back to the bundle root (§12.1).
   Export keeps emitting file-relative links (v0.3 no longer recommends a
   form). URI-scheme targets stay excluded, as today.
3. **`stale_after` (§5.5).** Import: `YYYY-MM-DD` and offset-bearing RFC
   3339 datetimes parse to epoch ms into the existing `stale_after`
   INTEGER column; a present-but-unparseable value is stored verbatim in
   the new `stale_after_raw TEXT` column (epoch stays NULL in that case).
   Read: `isStale` is `now >= cutoff` when parseable, **true** when
   `stale_after_raw` is non-null (unparseable is never fresh), false when
   both are NULL (absent ⇒ never stale; §11.2 rule 1 makes empty =
   absent). Export (llm-wiki/3): emit `stale_after_raw` verbatim when
   set, else derive `YYYY-MM-DD` from the epoch column (unchanged form;
   v0.3 fixes its meaning at start-of-day UTC, which is what our
   comparison already implements). Mutual exclusivity is enforced by
   every writer of the pair (`setStaleAfter` in `okf-trust-writes.ts`
   included — owner review fix 5): writing a valid cutoff sets
   `stale_after_raw = NULL`, and clearing freshness NULLs both — an old
   unparseable value can never survive a later valid write and pin
   `isStale` true forever. Import replaces the pair wholesale from the
   wire (valid ⇒ epoch + raw NULL; unparseable ⇒ raw + epoch NULL;
   absent ⇒ both NULL).
4. **Unknown `status` (§5.4).** Stop coercing: facts and tasks store the
   raw string when it is outside `draft|stable|deprecated`. The
   `lifecycle_status` columns are TEXT and hold it; the TS types on
   `WikiFact`/`WikiTask` widen to
   `'draft' | 'stable' | 'deprecated' | (string & {})`. No read-side
   filter changes in this cycle: the engine does not filter by lifecycle
   today (drafts stay visible unless a read excludes them), so unknown
   values simply stay visible with their raw value — conformant with §5.4
   "consumers SHOULD show the raw value." Export emits the raw value.
5. **Scalar `tags` (§11.2 rule 2).** A scalar string tag imports as a
   one-element list; an empty string is absent (`[]`). Single-item forms
   of `sources` and `verified` are verified at plan time and, if not
   already accepted, get the same flexible treatment (`parseVerifiedFlexible`
   already handles `verified`).
6. **Type-less `.md` files (§3.2).** A `.md` concept file whose
   frontmatter has no `type` is not a concept; the importer skips it
   instead of materializing a row with `okf_type: ''`. (Path-routed
   unknown `type` *values* are unaffected — §4.1 requires consumers to
   accept unknown types.)
7. **Bundle metadata round-trip (§8.1).** `parseOkfBundle` copies the
   root-index `metadata` record (A5) onto the result dump as
   `bundleMetadata`, and import persists it **in SQLite** — per entity,
   in the existing `{prefix}metadata` key-value store (key
   `okf_bundle_metadata`), not only on the transient dump object
   (owner review fix 4): a dump that never round-trips through the DB
   would otherwise drop the root index's frontmatter and break the
   §8.1 MUST. Re-importing an entity overwrites the stored record (the
   latest bundle wins). `formatOkfBundle` emits it on the bundle-root
   index for every profile (the MUST is not version-gated), excluding
   `okf_version`/`profile`, which the builder re-derives. Because a
   store may hold entities from different bundles (INTENT rule 3),
   metadata is emitted only when the dump contains exactly one entity
   that has a stored record; multi-entity dumps emit no bundle
   metadata rather than fabricate a merge. Callers that construct
   dumps programmatically can set `bundleMetadata` directly, which
   overrides the stored record for that export.
8. **`okf_extra` (§4.1).** New TEXT JSON column `okf_extra` on `entries`
   and `tasks` (R3, migration v20, see F). Import: unknown keys (A3)
   minus the keys this profile consumes (frontmatter-to-row mapping) and
   minus spec-known keys, stored as one JSON object. Nested extras have
   two homes, pinned (owner review 2026-12-03, fix 3): `sources[]`,
   `verified[]`, and `usage_window` extras are stored **inline** in the
   `okf_sources` / `okf_verified` / `okf_usage_window` JSON columns,
   which serialize full objects (A4) — no envelope needed;
   `generated`'s unknown nested keys go in a reserved `generated` slot
   of `okf_extra` (`okf_extra.generated = { … }`, `by`/`at` excluded),
   because `generated_by` is a scalar TEXT actor column with nowhere
   else to carry them. The reservation is collision-free: a top-level
   wire key named `generated` *is* the spec family, so no unknown
   top-level key can occupy the slot. Export re-attaches both homes.
   `writeOkfTrust`'s patch-based rework (§C) is what keeps appended
   `verified` entries from stripping their inline extras. Values
   already preserved today as key-with-null stay null.
9. **`superseded_by` (§5.4, §6.2).** No schema change (temporal column
   exists since migration v13). Emission changes for llm-wiki/3 only:
   the successor is emitted as a **`/`-rooted bundle path**
   (`/entities/<entity>/facts/<id>.md`) — owner-approved with the form
   correction: a bare `entities/…` value would resolve from the concept
   file's own directory under §6.2 rule 3 and mis-resolve, so the
   `/`-rooted form is required (and matches §5.4's own example).
   llm-wiki/1 and /2 keep emitting the raw entry id verbatim so
   existing readers see no change. Import resolves in-bundle
   `superseded_by` paths back to the target concept's internal entry id
   using the same alias map as edges (§B2), resolved after all concepts
   are mapped (forward references resolve); when the target is absent,
   external, or unrouted, the raw string is stored verbatim. A raw
   entry id carried by a /1 or /2 bundle matches no path alias and
   passes through unchanged — id-form and path-form both round-trip.
   We do not create edges from `superseded_by` (§6.4) in this cycle,
   and reads do not follow it ("SHOULD" upstream) — both deferred
   (Out of scope).
10. **Fixture + README.** New `packages/okf/fixtures/golden-v3/` (shape
    below), `SHA256SUMS` drift guard, and a fixtures/README entry.
    `packages/okf/README.md` conformance section updated to v0.3 with
    links moved from the deprecated GoogleCloudPlatform mirrors to
    `open-knowledge-format/open-knowledge-format`; `package.json`
    description updated to v0.1–v0.3.
11. **`generated.at` precision and the currency comparison
    (§5.2/§5.3 — owner review fix 2).** Emission: `generated.at` is
    full RFC 3339 UTC (`new Date(updated_at).toISOString()`) — this is
    already the v0.2 behavior (`formatOkfBundle.ts:96`) and carries to
    llm-wiki/3 unchanged; a date-only `generated.at` would round-trip
    wrongly (a human verification at 10:00Z on the day the librarian
    rewrote at 14:00Z would compare as 00:00 ≤ 10:00 and resurrect
    `human-reviewed`). Only `stale_after` may emit date-only (§B3).
    Comparison: both sides of the §5.3 currency test parse through
    `parseOkfTimestamp` — a date-only `verified[].at` counts as UTC
    midnight against a same-day full-precision `generated.at`, which is
    the spec-correct reading. Hydration sources `generatedAt` from the
    row (`generated_by != null ? updated_at : null`), never from
    `Date.now()` — and import persists the wire `generated.at` into
    `updated_at` (the `frontmatterToFact` precedence
    `generated.at → timestamp → updated_at → now`,
    `parseOkfBundle.ts:215-225`), so a 2025 human-verified concept
    imports with `updated_at` in 2025 and its verification stays
    current. Plan-time verification: confirm the import INSERT binds
    the mapped `updated_at` (not a fresh `Date.now()`) on entries and
    tasks; if it does not, that is a bug this profile fixes, with a
    test.

### C. Engine write paths — `generated.at` advances on rewrites (R4)

Today `EntryRepository.upsert` (`EntryRepository.ts:257`, ON CONFLICT at
:302-321) bumps `updated_at` on content rewrites but omits the OKF v0.2
columns from the SET clause, so a librarian/heal rewrite of a fact whose
`generated_by` is NULL leaves `generated` absent on export — and under
v0.3 §5.3 an absent `generated` makes *all* `verified` events current,
recreating the sticky tier through the back door. Fix, in two parts:

1. **Engine-authored content writes stamp the actor when their fact has
   none.** The rule is authorship, not a site list (builder check
   2026-12-03, folded): any write where the ENGINE authors the fact text
   sets `generated_by: 'process:llm-wiki'` when the value would
   otherwise be null — librarian rewrites and new facts (including the
   ops-apply path's engine-authored supersede replacements,
   `supersedeInTx` in `librarian/ops/apply.ts`), heal rewrites
   (`doRunHeal` → `upsert`), and `ingestDocument` extractions.
   Host-authored content is never stamped: `remember()` (caller-supplied
   facts), `supersede()` with a host-supplied replacement, and
   `WriteService` (writes events, not facts) stay out — stamping them
   would falsely assert engine authorship of host text (INTENT rule 6).
   The exact stamp sites are enumerated in the plan. The actor string is
   the one the v0.2 spec (§4.7 of the 2026-08-14 design) already named
   as the caller-set default. Callers that set an explicit actor are
   never overwritten, and a row that already carries a foreign actor
   (e.g. `reference_agent/gemini-2.5-pro` from an import) is never
   overwritten either.
2. **`upsert` fills a NULL row-level actor from the stamp — gated on
   actual content change (owner ruling 2026-12-03, Q5).** The ON
   CONFLICT SET computes one `unchanged` predicate over the content
   columns with null-safe `IS` comparisons (`entries.col IS
   excluded.col` — never `=`, so a NULL column cannot evaluate falsy
   and cause a phantom bump), with `tags` compared in its deterministic
   serialized form (the bind path already JSON-stringifies it). For
   entries the compared set is title, body, tags, confidence,
   source_type, source_hash, source_ref — the fields an engine rewrite
   can change; `okf_type` is deliberately excluded (typing metadata,
   not content). Then:
   `updated_at = CASE WHEN unchanged THEN entries.updated_at ELSE
   excluded.updated_at END` and
   `generated_by = CASE WHEN unchanged THEN entries.generated_by ELSE
   COALESCE(entries.generated_by, excluded.generated_by) END`.
   A byte-identical re-upsert becomes a true no-op: neither timestamp
   nor actor advances, so a resync or replayed write can never falsely
   de-current a human verification (§5.3). A rewrite with a real
   content change bumps `updated_at` and — per §C1 — still stamps a
   NULL-actor row, including a formerly host-authored one. Task mirror:
   the same conditional CASE in `TaskRepository.upsert` over the task's
   content columns (description/title and priority; execution status,
   `resolved_at`, and deletion tombstones are state, not content, and
   do not count). Plan pins the exact column lists against both
   upserts.
3. **`okf_extra` and the freshness pair in `upsert` (owner review fix
   5b).** In-place engine content writes preserve the row's `okf_extra`
   (§4.1: the producer that modifies a file keeps the keys it does not
   know) — the column stays out of the ON CONFLICT SET exactly like the
   v0.2 okf columns. Bundle-import writes set `okf_extra` and
   `stale_after_raw` from the wire instead of preserving (the wire is
   the source of truth for a re-imported concept). Plan-time
   verification: pin how the import path updates the v0.2 okf columns
   on an *existing* row today (`EntryRepository.upsert` binds them
   INSERT-only; `TaskRepository.upsert` has an importing branch at
   `TaskRepository.ts:182-190`) and give entries and tasks the same
   replace-on-import rule for the two new columns.

DAO discipline (`docs/okf-profile.md`, v0.2 design §8): this is a
*knowledge-content* write, so touching `generated_by` alongside the
`updated_at` bump is allowed. The discipline table gains a row:
content-write upserts MAY fill `generated_by` when NULL; trust /
provenance / lifecycle / freshness writes (`okf-trust-writes.ts`) still
never touch `updated_at` or `generated_by`. `writeOkfTrust`'s
single-statement JSON rebuild
(`okf-trust-writes.ts:66-80`) is a flagged landmine: its
`json_object('by', …, 'at', …)` projection strips unknown per-entry keys
on every append — it must be reworked (e.g. `json_patch(old_entry,
json_object('by', …, 'at', …))` per element) so appended histories keep
their `x-` extras, with a round-trip test.

### D. Erasure and forget coverage (R4, INTENT rule 13)

`okf_extra` and `stale_after_raw` ride the row, so the existing machinery
covers them by construction; the spec pins it and the tests prove it:

- `forget()` soft-deletes (sets `deleted_at`); no column is wiped and
  none needs to be — exports exclude forgotten rows (rule 13), so
  neither column can leak through `exportDump`'s default path.
- `runPrune` hard-deletes the rows; `erase()` (secure_delete ON, prune
  with `softDeletedAll`, wrapped VACUUM) removes the bytes; the erase
  report's verification already covers row-level removal. Test: import a
  bundle carrying `okf_extra` + an unparseable `stale_after`, erase, then
  assert zero rows with non-NULL values in either column and the report
  verified. The stored bundle-metadata record (§B7) is entity-scoped in
  the `{prefix}metadata` table, so entity-scoped `forget()` and
  `erase()` cover it with the entity's other metadata rows; the erase
  test asserts the record is gone alongside the columns.

### E. Profile documentation — `docs/okf-profile.md`

- New **§13 "llm-wiki/3 — OKF v0.3 conformance"**: the consumer-rule
  changes (B2–B6), the passthrough contract (B7–B8, with the
  known-key list made explicit so "unknown" is decidable), the
  `generated_by` stamping rule (C), `superseded_by` path-form emission
  (B9) and the superseded_by-is-our-entry-id deviation note for /1 and /2,
  and the extension-key policy: our profile-defined keys keep their names
  (renaming to `x-llm-wiki-*` would break every /1 and /2 reader); any
  *new* custom key introduced by a future profile will use the
  `x-llm-wiki-*` form (§4.1).
- New **§14 "v0.2 → v0.3 migration cheat-sheet"**: per-key table
  (path resolution, trust currency, stale_after forms, status vocabulary,
  bundle metadata, extension keys).
- §10 "Known Limitations": the §11.6 passthrough deferral is closed by
  this profile — the entry is updated, not deleted (history stays).
- Changelog entry: `llm-wiki/3 (2026-12-03): v0.3 conformance; unknown-key
  and bundle-metadata passthrough; trust tiers from current events only.`

### F. Schema migration and versioning

Migration **v20** (idempotent, both places — the v10 pattern:
`CREATE TABLE` in `schema.ts` for fresh installs *and* the `MIGRATIONS`
entry, per the v0.2 design §4.5 rule):

```sql
ALTER TABLE {prefix}entries ADD COLUMN stale_after_raw TEXT;
ALTER TABLE {prefix}entries ADD COLUMN okf_extra TEXT;      -- JSON object
ALTER TABLE {prefix}tasks  ADD COLUMN stale_after_raw TEXT;
ALTER TABLE {prefix}tasks  ADD COLUMN okf_extra TEXT;
```

No indexes (JSON/verbatim columns; no filter queries are added). Both
columns nullable; NULL = nothing to preserve. Bundle-metadata
persistence (§B7) reuses the existing `{prefix}metadata` key-value
table — no additional column; R3 holds with v20 as written.

Release shape (R2): `feat(okf):` minor for `@equationalapplications/core-okf`
(new helpers, parser options, metadata surface — all additive;
`deriveTrustTier`'s second parameter is optional and source-compatible),
`feat(core):` minor for `@equationalapplications/core-llm-wiki` (additive
migration + conformance behavior fixes). No `feat!`, no `BREAKING CHANGE`
footer. Other packages: no API change, no bump. `formatOkfBundle` default
flips to `okf_version: "0.3"` + `profile: llm-wiki/3`; the v0.1/v0.2
export paths remain available via `options.profile` unchanged, and the
deliberate `timestamp` back-compat duplicate keeps riding along for
v0.1-only readers (same rationale as the v0.2 flip).

## Files touched

- `packages/okf/src/v02-helpers.ts` — `deriveTrustTier` second parameter; `parseStaleAfter` refactor onto `parseOkfTimestamp`
- `packages/okf/src/v03-helpers.ts` *(new)* — `parseOkfTimestamp`
- `packages/okf/src/frontmatter.ts` — `captureUnknown` option
- `packages/okf/src/index-md.ts` — root-index metadata parse/emit
- `packages/okf/src/types.ts` — v0.3 surface, index signatures on nested families
- `packages/okf/src/index.ts` — exports
- `packages/okf/fixtures/golden-v3/**`, `fixtures/SHA256SUMS`, `fixtures/README.md`
- `packages/okf/README.md`, `packages/okf/package.json` (description only — never a `version` field)
- `packages/core/src/db/schema.ts`, `packages/core/src/db/migrations.ts` — migration v20, both places
- `packages/core/src/types.ts` — `WikiFact`/`WikiTask` widening, `bundleMetadata` on dump, `okf_extra`/`stale_after_raw` fields
- `packages/core/src/repositories/EntryRepository.ts`, `TaskRepository.ts` — hydration (`stale_after_raw`, `okf_extra`, `generatedAt` into `deriveTrustTier`), upsert COALESCE
- `packages/core/src/repositories/MetadataRepository.ts` — bundle-metadata persistence (`okf_bundle_metadata` key, §B7)
- `packages/core/src/db/okf-trust-writes.ts` — extras-preserving trust append (C landmine)
- `packages/core/src/utils/parseOkfBundle.ts` — detection, path resolution, stale_after/status/tags, okf_extra capture, metadata, type-less skip
- `packages/core/src/utils/formatOkfBundle.ts` — default flip, metadata emission, raw stale_after emission, superseded_by path form (v3), extras re-emission
- `packages/core/src/services/` — generated_by stamping at the content-write sites (C1)
- `docs/okf-profile.md` — §13, §14, §10 update, changelog
- Tests: `packages/okf/__tests__/v03-helpers.test.ts` *(new)*, `v02-helpers.test.ts`, `frontmatter.test.ts`, `index-md.test.ts`; `packages/core/__tests__/okfProfileConformance.test.ts`, `okfVersionInterop.test.ts`, `parseOkfBundleV2.test.ts` / new `parseOkfBundleV3.test.ts`, `formatOkfBundleV2.test.ts` / new `formatOkfBundleV3.test.ts`, `daoDiscipline.test.ts`, `okfTrustWrites.test.ts`, and an erase-coverage test

## Test plan

**core-okf unit (new + extended):**
- `parseOkfTimestamp`: date-only (UTC midnight, calendar-invalid rejected), `…Z`, `…+05:30`, fractional seconds, offset-less datetime rejected, garbage rejected, quoted-vs-native equivalence.
- `deriveTrustTier(verified, generatedAt)`: current human ⇒ human-reviewed; pre-rewrite human + post-rewrite process ⇒ machine-confirmed (the §5.3 example); 1-arg calls reproduce today's sticky results exactly (R2 regression); unparseable event `at` ignored for tiering; bare mapping accepted.
- `captureUnknown`: known keys stay typed, unknown top-level and unknown-inside-`sources[]` keys captured; anchor/alias-rejected flow values land as `null`; default-off unchanged.
- `buildRootIndexMd`/`parseRootIndexMd` metadata round-trip, including `x-` keys.

**core conformance + interop:**
- `golden-v3` round-trip: lossless across the fidelity table — extras (top-level and nested), bundle metadata, `/`-rooted and relative links producing identical edges, unknown status, unparseable + RFC 3339 stale_after, scalar tags, deprecated concept with `superseded_by` path, `team:` verifier, type-less file skipped.
- Detection branches: explicit llm-wiki/3, version-only 0.3, unknown-profile 0.3, and each existing branch unchanged (regression).
- §12.1 fallback: a v0.2 bundle's bare path that misses file-dir resolution resolves from bundle root; a v0.3 bundle's miss does **not** (spec limits the fallback to earlier versions).
- Erase coverage (D): import-with-extras → erase → verified, zero residual rows, stored bundle-metadata record gone.
- Same-day precision (§B11): human-verified at 10:00Z, librarian-rewritten at 14:00Z → re-import is `machine-confirmed`, never `human-reviewed`.
- Historical import (§B11): a 2025 human-verified concept imports with `updated_at` in 2025 and stays `human-reviewed` on re-read.
- Bundle metadata survives the DB round-trip (§B7): import → reopen → `exportDump` re-emits the root-index frontmatter; multi-entity dumps emit none.
- `stale_after` pair exclusivity (§B3): a valid write clears the raw column, clearing NULLs both, import replaces the pair.
- `superseded_by` round-trips both forms (§B9): a v3 path-form resolves to the entry id and re-exports `/`-rooted; a /1//2 id-form passes through verbatim.
- DAO discipline regression: trust append preserves nested `x-` extras (C landmine) and still omits `updated_at` from the SET clause; content-write upsert stamps `generated_by` only from NULL and only on a real content change — a byte-identical re-upsert (entries and tasks) leaves `updated_at` and `generated_by` untouched and does not de-current `trustTier` (§C2, null-safe `IS` comparisons).
- Golden-v1, golden-v2, legacy-profile-0 fixtures byte-unchanged and passing (regression guard).

## Out of scope (explicitly)

- Attested Computation runtime (executor/attester/receipts) — v0.3 §10.5 stays informative; our import deferral is unchanged.
- Edges from `superseded_by` (§6.4) and read-side "follow the successor" filtering.
- `okf_version` negotiation (§12.2 upstream-defers the protocol space).
- The `crates/graphrag-core` Rust parity port of `deriveTrustTier`/stale logic — unused experiment, untouched here; its parity comment goes stale, noted for a future cleanup of that crate.
- Renaming our profile's existing extension keys to the `x-llm-wiki-*` convention.
- Filing the Curated Thoughts schema_guard follow-up: its exact-set guard
  (`curated-thoughts/src-tauri/src/db/schema_guard.rs`) pins expected
  column lists per core pin, so migration v20's four columns belong in
  CT's next guard bump. Recorded here, filed on the CT side in the PR
  that bumps CT's core pin — never a veto on core design (core first, CT
  adapts).

## Upstream citations

- OKF v0.3 spec text: commit `9506f310ed`, 2026-10-23, in
  `open-knowledge-format/open-knowledge-format` — version line read
  "**Version 0.3 (draft)**".
- Finalized: commit `f097ae8ef3`, 2026-11-18 — the draft marker was
  dropped ("**Version 0.3**"); a second same-day edit is `527e81aff5`.
- The former homes are deprecated as of 2026-11-18:
  `GoogleCloudPlatform/open-knowledge-format` (commit `8a8ff87bfd`,
  README warning pointing at the new org) and the frozen
  `GoogleCloudPlatform/knowledge-catalog` copy (commit `62651738da`,
  2026-08-21).
- No git tags or GitHub releases exist upstream; **2026-11-18 is the
  in-repo finalization date, not a blog announcement.** No Google Cloud
  blog post announcing v0.3 was found (the OKF blog post — "how the
  Open Knowledge Format can improve data sharing" — predates v0.3 and
  names no version). R5 satisfied by citing commit SHAs.
- `skills/okf-generate` and `skills/okf-consume` exist in the canonical
  repo tree (verified 2026-12-03).

Implementation reference: commit `f097ae8ef3` (the finalized text) is
normative for plan and implementation. The §13 known-key list is
"upstream §4/§5/§8/§10 keys + profile-defined keys"; every other parsed
key is preserved (the conservative reading, blessed 2026-12-03).
