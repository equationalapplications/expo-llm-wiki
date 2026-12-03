# OKF v0.2 → v0.3 adoption (llm-wiki/3)

**Status:** Draft (owner-reviewed 2026-12-03, refinements 9–14 folded; flips to Reviewed when the Fable review pass clears)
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
into §B/§C/§D below; recorded here so the revision trail stays):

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
   *(Corrected by refinement 11: the table is `{prefix}meta`, and
   erasure needs explicit wipe-list entries.)*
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

Second review (Opus spec review + Gemini feedback, owner rulings
2026-12-03 — folded into §B7/§C/§D/§F, Files touched and Test plan;
the Status stays Draft until the Fable review pass clears):

9. **The `unchanged` set narrows to `title`, `body`, `tags`,
   `confidence`** (Gemini, accepted with corrected reasoning).
   `source_ref` / `source_hash` are provenance — export emits them as
   `sources[].resource` and `source_hash`
   (`formatOkfBundle.ts:79,84`), not as the text a human verified —
   and `source_type` is a trust class, excluded for the same reason as
   `okf_type`. All three still update in the ON CONFLICT SET. Gemini's
   motivating scenario (re-ingest or move keeps the text, changes the
   source) does not reach `upsert` today: `ingestDocument` mints fresh
   `fact_` ids (`IngestionService.ts:962`, `:1165`), no API renames a
   `sourceRef`, and the one same-id path, host `upsertGraph`, soft-deletes
   first (refinement 10).
10. **§C2's no-op guarantee is scoped to the two repository upserts**
    (option 1). It holds for `EntryRepository.upsert` and
    `TaskRepository.upsert` called directly. `upsertGraph` soft-deletes
    every live row of its `sourceRef` before re-writing caller-chosen
    ids (`IngestionService.ts:825` → `EntryRepository.ts:627`, which
    sets `updated_at`), so an identical replay still advances
    `updated_at`. That path keeps its current behavior on purpose: the
    host outbox feed (DELETE then UPDATE) does not change.
11. **Bundle metadata lives in `{prefix}meta`, keyed per entity, and
    is wiped explicitly.** The key-value table is `{prefix}meta`
    (`MetadataRepository.ts:129`), global, not entity-scoped; the record
    key is `okf_bundle_metadata:${entityId}`, mirroring
    `entity_summary:${entityId}`. Entity wipes delete keys by name, so
    the new key joins both wipe lists (`MaintenanceService.ts:1353-1357`,
    `forget({ clearAll })`; `ImportExportService.ts:286-292`, import
    with `merge: false`). A repo-wide grep for `entity_summary:` /
    `entitySummaryMetaKey` (2026-12-03) found no third wipe or rename
    site — the other hits are the export read (`:208`), the import write
    (`:290`) and `getEntitySummary` (`WikiMemory.ts:1127`).
12. **Heal's direct confidence downgrades stamp the actor and skip
    no-op rows.** `downgradeStaleInferred` and `downgradeByIds`
    (`EntryRepository.ts:1078`, `:1108`) bypass `upsert`, so they never
    filled `generated_by`; a human-verified, NULL-actor row would stay
    `human-reviewed` after heal changed its confidence — the §C back door.
    Both now set `generated_by = COALESCE(generated_by,
    'process:llm-wiki')`, and both touch only rows whose confidence is
    not already `'tentative'`, so a repeat sweep bumps nothing.
13. Typo: the refinement header said the folds were "above"; they are
    below.
14. **Code survey findings (owner rulings 2026-12-03, folded into §A3,
    §B2, §B7, §B8, §B11, §C1–§C3, Files touched, Test plan, and the
    closing known-key note):**
    a. *§A3 dropped.* `parseFrontmatter` already returns every parsed
       `key: value` line, unknown keys included
       (`frontmatter.ts:389-465`); the keys are lost later, when
       `frontmatterToFact` / `frontmatterToTask`
       (`parseOkfBundle.ts:206`, `:334`) map only the keys they know.
       No `captureUnknown` option: `okf_extra` is computed in
       `parseOkfBundle.ts`.
    b. *Passthrough is "everything unmapped".* §B8's "minus spec-known
       keys" contradicted R1: we have no column for some spec-known keys
       (`description`, the §10.5 Attested Computation keys), so excluding
       them kept the §11.6 loss. `okf_extra` holds every parsed key the
       profile does not map to a column or family.
    c. *Bundle metadata is per entity on the dump.* `parseOkfBundle` only
       ever returns one entity (`parseOkfBundle.ts:469-473` rejects a
       multi-entity bundle) and the per-entity `summary` already rides
       on the dump's entity object, so `bundle_metadata` sits beside it;
       an optional top-level `dump.bundleMetadata` overrides it for
       programmatic exports.
    d. *Plan-time checks resolved.* `EntryRepository.upsertForImport`
       (`EntryRepository.ts:482-560`) and `TaskRepository.upsertForImport`
       (`TaskRepository.ts:204-256`) already replace every v0.2 okf column
       from the dump and bind the dump's `updated_at`, which
       `frontmatterToFact` fills from `generated.at` first
       (`parseOkfBundle.ts:214-225`); `formatOkfBundle.ts:96` already
       emits a full ISO `generated.at`.
    e. *Task `status` and `resolved_at` are in the task `unchanged` set.*
       The survey: no engine API changes a task's status;
       `TaskRepository.upsert` has two callers, both librarian task
       inserts with fresh `task_` ids and `status: 'pending'`
       (`librarian/legacy.ts:256-262`, `librarian/ops/apply.ts:327-332`),
       so its ON CONFLICT branch is unreachable from engine code today;
       repositories are not exported (`index.ts`); no package outside
       core uses them; and no test asserts an `updated_at` bump on a
       status change (`__tests__/repositories/TaskRepository.test.ts`
       changes only `description`). The deciding fact: the exported task
       file does change with state — `execution_status` and
       `resolved_at` on llm-wiki/2 and /3, `status` and `resolved_at` on
       /1 (`formatOkfBundle.ts:125-129`, `:174-177`) — so a state change
       is a change to the concept a verifier read. Both join the task
       tuple; the deletion tombstone stays out.
    f. *§B2 strictness covers every legacy pre-match.* Today the edge
       builder tries a direct map lookup — full bundle path, `./`-form,
       and the entity-relative aliases `addPathAliases` registers
       (`parseOkfBundle.ts:92-106`) — *before* file-relative resolution
       (`:421-450`). For a v0.3 bundle all of that is off, not only the
       bundle-root fallback.
    g. *The ingest stamp needs a flag.* `ingestDocument` writes through
       `upsertGraphCore` (`IngestionService.ts:656`, called at `:1058`),
       the same function host `upsertGraph` uses
       (`WikiMemory.ts:1389`), so it gains an internal authorship flag.
       The two librarian task inserts are engine-authored and are
       stamped too.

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
3. **No parser change for unknown keys (refinement 14a).**
   `parseFrontmatter` already returns every parsed `key: value` line,
   unknown keys included; the earlier `captureUnknown` option is dropped.
   Unknown-key extraction happens in core (§B8). Lines that match no
   `key: value` shape are still skipped, as today, and flow values
   rejected for anchors/aliases or over-deep nesting keep today's
   preserve-as-key-with-null behavior, so they reach `okf_extra` as
   `null`.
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
   bundle root (an exact full-path lookup); a bare target resolves from
   the concept file's directory. On a v0.3 bundle those are the only two
   forms (§6.2, strict). Every legacy pre-match is gated to bundles that
   declare 0.2-or-earlier or no version (refinement 14f): the direct
   map lookup that today runs *before* file-relative resolution — full
   bundle path, `./`-form, and the entity-relative aliases
   `addPathAliases` registers (`parseOkfBundle.ts:92-106`, used at
   `:421-450`) — and the §12.1 bundle-root fallback. On those older
   bundles the current order and results stay byte-identical (golden-v1,
   golden-v2 and legacy-profile-0 are the regression guard). Export
   keeps emitting file-relative links (v0.3 no longer recommends a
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
   root-index `metadata` record (A5) onto the dump's **entity object**
   as `bundleMetadata`, beside `summary` (refinement 14c) —
   `parseOkfBundle` only ever returns one entity
   (`parseOkfBundle.ts:469-473`), and the entity object is what import
   and export already carry per entity, so the JSON `exportDump` /
   `importDump` round-trip carries it too. Import persists it **in SQLite** — per entity,
   in the existing `{prefix}meta` key-value table (key
   `okf_bundle_metadata:${entityId}`, JSON object; refinement 11), not
   only on the transient dump object
   (owner review fix 4): a dump that never round-trips through the DB
   would otherwise drop the root index's frontmatter and break the
   §8.1 MUST. Re-importing an entity overwrites the stored record (the
   latest bundle wins); the write follows the entity summary's rule
   exactly (`ImportExportService.ts:289-293`): set when the dump carries
   metadata, delete when it does not and the import is `merge: false`,
   keep otherwise; export reads it back onto the entity object.
   `formatOkfBundle` emits it on the bundle-root
   index for every profile (the MUST is not version-gated), excluding
   `okf_version`/`profile`, which the builder re-derives. Emission
   order: a top-level `dump.bundleMetadata`, when set, wins — the
   override for callers that build dumps programmatically; otherwise,
   because a store may hold entities from different bundles (INTENT
   rule 3), the entity record is emitted only when the dump contains
   exactly one entity carrying one; a multi-entity dump without the
   override emits no bundle metadata rather than fabricate a merge.
   Import reads only the entity-level field; a top-level
   `bundleMetadata` on an imported dump is ignored.
8. **`okf_extra` (§4.1).** New TEXT JSON column `okf_extra` on `entries`
   and `tasks` (R3, migration v20, see F). Import: every parsed
   top-level frontmatter key that `core-llm-wiki` does not map to a
   dedicated column or family (refinement 14b), stored as one JSON
   object. That includes spec-known OKF v0.3 keys with no column — e.g.
   `description` and the §10.5 Attested Computation keys (`runtime`,
   `parameters`, `computation`, `executor`, `attester`) — so nothing a
   bundle carries is lost on round-trip (R1, v0.3 §4.1). The mapped set
   is exactly the keys `frontmatterToFact` / `frontmatterToTask` read for that route
   (the profile's own keys plus `type`, `title`, `tags`, `timestamp`,
   `resource`, `status`, `stale_after`, `generated`, `verified`,
   `sources`, `usage_window`, `superseded_by`); the plan lists it once as
   a constant shared by import and the §13 docs. On export, extras are
   spread first and the builder's own keys win, so an extra can never
   shadow a mapped key. Nested extras have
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
    current. Verified (refinement 14d): the import write binds the
    mapped `updated_at`, not a fresh `Date.now()` —
    `EntryRepository.upsertForImport` (`EntryRepository.ts:482-560`)
    binds `fact.updated_at` and sets `updated_at = excluded.updated_at`;
    `TaskRepository.upsertForImport` (`TaskRepository.ts:204-256`) does
    the same with the import's `updatedAt`. The emission side is
    `formatOkfBundle.ts:96` (full ISO via `isoOrFallback`). The
    historical-import test below pins both.

### C. Engine write paths — `generated.at` advances on rewrites (R4)

Today `EntryRepository.upsert` (`EntryRepository.ts:257`, ON CONFLICT at
:302-321) bumps `updated_at` on content rewrites but omits the OKF v0.2
columns from the SET clause, so a librarian/heal rewrite of a fact whose
`generated_by` is NULL leaves `generated` absent on export — and under
v0.3 §5.3 an absent `generated` makes *all* `verified` events current,
recreating the sticky tier through the back door. Fix:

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
   Stamp sites (refinement 14g): librarian facts — `librarian/legacy.ts:225`;
   the ops-apply `insert()` helper (`librarian/ops/apply.ts:169-181`),
   which writes ADD facts, the supersede replacement (`:297`, before
   `supersedeInTx` at `:299`) and the contradicts-document draft
   (`:290`); and the in-place UPDATE at `:262`, whose existing NULL
   actor the §C2 COALESCE fills — heal's
   new facts (`MaintenanceService.ts:2175`) and downgrades (§C4);
   ingest's partial path (`IngestionService.ts:1213`); and ingest's full
   path, which writes through `upsertGraphCore` — the function host
   `upsertGraph` also uses (`WikiMemory.ts:1389`) — so `upsertGraphCore`
   gains an internal authorship flag: `true` from `ingestDocument`
   (`IngestionService.ts:1058`), `false` from host `upsertGraph`. The
   flag is not public API. The two librarian task inserts
   (`librarian/legacy.ts:256-262`, `librarian/ops/apply.ts:327-332`) are
   engine-authored and stamped the same way. The actor string is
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
   entries the compared set is title, body, tags, confidence — the text
   a verifier read and its stated certainty; `okf_type`, `source_type`,
   `source_hash` and `source_ref` are deliberately excluded (typing,
   trust class and provenance, not content — refinement 9); all four
   still update normally in the ON CONFLICT SET. Then:
   `updated_at = CASE WHEN unchanged THEN entries.updated_at ELSE
   excluded.updated_at END` and
   `generated_by = CASE WHEN unchanged THEN entries.generated_by ELSE
   COALESCE(entries.generated_by, excluded.generated_by) END`.
   A byte-identical re-upsert becomes a true no-op: neither timestamp
   nor actor advances, so a resync or replayed write can never falsely
   de-current a human verification (§5.3). A rewrite with a real
   content change bumps `updated_at` and — per §C1 — still stamps a
   NULL-actor row, including a formerly host-authored one. Task mirror:
   the same conditional CASE in `TaskRepository.upsert` over
   `description`, `priority`, `status` and `resolved_at`; the deletion
   tombstone (`deleted_at`) does not count. Execution `status` and
   `resolved_at` are in the tuple because the exported task file
   carries them — `execution_status` and `resolved_at` on llm-wiki/2
   and /3, `status` and `resolved_at` on /1 (`formatOkfBundle.ts:125-129`,
   `:174-177`) — so a state change is a change to the concept a
   verifier read, and a real transition keeps advancing `updated_at` as
   it does today. What the survey found (refinement 14e): no engine API
   changes a task's status; `TaskRepository.upsert`'s only callers are
   the two librarian task inserts, which mint fresh `task_` ids with
   `status: 'pending'`, so its ON CONFLICT branch is unreachable from
   engine code today; repositories are not exported from the package;
   and no test asserts a bump on a status change. The tuple therefore
   changes no shipped behavior — it fixes the rule for the first caller
   that reuses an id. The outbox payload of both upserts reports the
   persisted `updated_at` / `generated_by` (the gated values), not the
   caller's.
   *Scope of the guarantee (refinement 10):* the no-op holds for
   `EntryRepository.upsert` and `TaskRepository.upsert` themselves.
   `upsertGraph` soft-deletes its `sourceRef`'s live rows (which sets
   `updated_at`) before re-writing the same ids, so an identical
   `upsertGraph` replay still advances `updated_at`. That is deliberate
   and unchanged: the host outbox feed keeps its DELETE-then-UPDATE
   shape. It touches trust only for a row that carries an actor; host
   `upsertGraph` rows are not stamped (§C1).
3. **`okf_extra` and the freshness pair in `upsert` (owner review fix
   5b).** In-place engine content writes preserve the row's `okf_extra`
   (§4.1: the producer that modifies a file keeps the keys it does not
   know) — the column stays out of the ON CONFLICT SET exactly like the
   v0.2 okf columns. Bundle-import writes set `okf_extra` and
   `stale_after_raw` from the wire instead of preserving (the wire is
   the source of truth for a re-imported concept). Verified (refinement
   14d): the import path already replaces every v0.2 okf column on an
   *existing* row — `EntryRepository.upsertForImport`
   (`EntryRepository.ts:482-560`) and `TaskRepository.upsertForImport`
   (`TaskRepository.ts:204-256`) SET each one `= excluded.<col>` — while
   `EntryRepository.upsert` / `TaskRepository.upsert` bind them
   INSERT-only. The two new columns follow the same split: `= excluded`
   in both `upsertForImport`s, INSERT-only in both `upsert`s.
4. **Heal's direct confidence downgrades (refinement 12).**
   `downgradeStaleInferred` and `downgradeByIds`
   (`EntryRepository.ts:1078`, `:1108`) change content (`confidence` is
   in the compared set) without going through `upsert`. Both set
   `generated_by = COALESCE(generated_by, 'process:llm-wiki')` beside
   the `updated_at` bump, and both touch only rows whose confidence is
   not already `'tentative'` (`downgradeStaleInferred` already selects
   `confidence = 'inferred'`; `downgradeByIds` gains the filter and uses
   `RETURNING` so it publishes outbox UPDATEs only for rows it changed).
   Heal's `heal_downgraded` receipts keep their documented meaning —
   the model's verdict was applied (`MaintenanceService.ts:1805-1807`)
   — so a verdict against an already-tentative fact still gets an
   `applied` receipt; only the row write and its outbox event are
   skipped.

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
  report's verification already covers row-level removal.
- The stored bundle-metadata record (§B7) is **not** covered by
  construction (refinement 11). It is one row of the global `{prefix}meta`
  table under `okf_bundle_metadata:${entityId}`; `erase()` acts only on
  forgotten rows, and entity wipes delete `meta` keys by name. So the key
  joins both wipe lists beside `entity_summary:${entityId}`:
  `forget({ clearAll: true })` (`MaintenanceService.ts:1357`) and
  `importDump` with `merge: false` when the dump carries no metadata
  (`ImportExportService.ts:292`). The secure-delete `erase()` then takes
  the deleted row's bytes with the rest. Single-fact and source-scoped
  `forget()` leave it: the record belongs to the entity, not to a fact.
- Test: import a bundle carrying `okf_extra`, an unparseable
  `stale_after` and root-index metadata → `forget({ clearAll: true })`
  → `erase()` → assert zero rows with non-NULL `okf_extra` /
  `stale_after_raw`, no `okf_bundle_metadata:${entityId}` key, and the
  report verified. A second case: `importDump(merge: false)` of a dump
  without metadata removes the key.

### E. Profile documentation — `docs/okf-profile.md`

- New **§13 "llm-wiki/3 — OKF v0.3 conformance"**: the consumer-rule
  changes (B2–B6), the passthrough contract (B7–B8, with the
  mapped-key list made explicit so "unmapped" is decidable), the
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
persistence (§B7) reuses the existing `{prefix}meta` key-value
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
- `packages/okf/src/index-md.ts` — root-index metadata parse/emit
- `packages/okf/src/types.ts` — v0.3 surface, index signatures on nested families
- `packages/okf/src/index.ts` — exports
- `packages/okf/fixtures/golden-v3/**`, `fixtures/SHA256SUMS`, `fixtures/README.md`
- `packages/okf/README.md`, `packages/okf/package.json` (description only — never a `version` field)
- `packages/core/src/db/schema.ts`, `packages/core/src/db/migrations.ts` — migration v20, both places
- `packages/core/src/types.ts` — `WikiFact`/`WikiTask` widening, `bundleMetadata` on the dump's entity object plus the optional top-level override, `okf_extra`/`stale_after_raw` fields
- `packages/core/src/repositories/EntryRepository.ts`, `TaskRepository.ts` — hydration (`stale_after_raw`, `okf_extra`, `generatedAt` into `deriveTrustTier`), upsert COALESCE gated on `title`/`body`/`tags`/`confidence` (§C2); heal downgrades stamp and skip already-tentative rows (§C4)
- `packages/core/src/repositories/MetadataRepository.ts` — `bundleMetadataMetaKey(entityId)` → `okf_bundle_metadata:${entityId}` in `{prefix}meta` (§B7)
- `packages/core/src/services/MaintenanceService.ts` — `forget({ clearAll })` wipe list gains the key (§D)
- `packages/core/src/services/ImportExportService.ts` — import sets/deletes the key on the summary's rule; export reads it (§B7, §D)
- `packages/core/src/db/okf-trust-writes.ts` — extras-preserving trust append (C landmine)
- `packages/core/src/utils/parseOkfBundle.ts` — detection, path resolution (v0.3 strict; legacy pre-matches gated to ≤0.2), stale_after/status/tags, `okf_extra` = every unmapped key (one mapped-key constant), per-entity bundle metadata, type-less skip
- `packages/core/src/utils/formatOkfBundle.ts` — default flip, metadata emission, raw stale_after emission, superseded_by path form (v3), extras re-emission
- `packages/core/src/services/` — generated_by stamping at the content-write sites (C1), including the internal authorship flag on `IngestionService.upsertGraphCore` and the two librarian task inserts
- `docs/okf-profile.md` — §13, §14, §10 update, changelog
- Tests: `packages/okf/__tests__/v03-helpers.test.ts` *(new)*, `v02-helpers.test.ts`, `index-md.test.ts`; `packages/core/__tests__/okfProfileConformance.test.ts`, `okfVersionInterop.test.ts`, `parseOkfBundleV2.test.ts` / new `parseOkfBundleV3.test.ts`, `formatOkfBundleV2.test.ts` / new `formatOkfBundleV3.test.ts`, `daoDiscipline.test.ts`, `okfTrustWrites.test.ts`, and an erase-coverage test

## Test plan

**core-okf unit (new + extended):**
- `parseOkfTimestamp`: date-only (UTC midnight, calendar-invalid rejected), `…Z`, `…+05:30`, fractional seconds, offset-less datetime rejected, garbage rejected, quoted-vs-native equivalence.
- `deriveTrustTier(verified, generatedAt)`: current human ⇒ human-reviewed; pre-rewrite human + post-rewrite process ⇒ machine-confirmed (the §5.3 example); 1-arg calls reproduce today's sticky results exactly (R2 regression); unparseable event `at` ignored for tiering; bare mapping accepted.
- `buildRootIndexMd`/`parseRootIndexMd` metadata round-trip, including `x-` keys.

**core conformance + interop:**
- `golden-v3` round-trip: lossless across the fidelity table — extras (top-level and nested), bundle metadata, `/`-rooted and relative links producing identical edges, unknown status, unparseable + RFC 3339 stale_after, scalar tags, deprecated concept with `superseded_by` path, `team:` verifier, type-less file skipped.
- Detection branches: explicit llm-wiki/3, version-only 0.3, unknown-profile 0.3, and each existing branch unchanged (regression).
- §12.1 fallback: a v0.2 bundle's bare path that misses file-dir resolution resolves from bundle root; a v0.3 bundle's miss does **not** (spec limits the fallback to earlier versions).
- v0.3 strictness (§B2, refinement 14f): in a v0.3 bundle, an entity-relative bare link (`facts/x.md` from `entities/e/facts/f.md`) and a bare full-path link (`entities/e/facts/x.md`) produce no edge, while the `/`-rooted and file-relative forms do; the same links in a v0.2 bundle resolve exactly as today.
- Passthrough breadth (§B8, refinement 14b): a concept carrying `description`, the §10.5 Attested Computation keys and an `x-` key keeps all of them through import → export; no mapped key lands in `okf_extra`, and an extra cannot shadow a mapped key on export.
- Ingest stamping (§C1, refinement 14g): `ingestDocument` rows carry `process:llm-wiki`; host `upsertGraph` rows carry no actor; librarian tasks are stamped.
- Task tuple (§C2, refinement 14e): a direct `TaskRepository.upsert` replay with identical `description`/`priority`/`status`/`resolved_at` leaves `updated_at` alone; a `pending → done` change advances it.
- Erase coverage (D): import-with-extras → `forget({ clearAll: true })` → `erase()` → verified, zero residual rows, no `okf_bundle_metadata:${entityId}` key; `importDump(merge: false)` without metadata removes the key.
- Narrowed `unchanged` set (§C2, refinement 9): an `upsert` that changes only `source_ref`/`source_hash`/`source_type` writes them but leaves `updated_at` and `generated_by` untouched; a `confidence`-only change bumps and stamps.
- Heal downgrades (§C4): both paths stamp a NULL actor and de-current a prior human verification; a second sweep / repeated verdict on an already-tentative row leaves `updated_at` unchanged and publishes no outbox UPDATE, while the `heal_downgraded` receipt is still emitted.
- Same-day precision (§B11): human-verified at 10:00Z, librarian-rewritten at 14:00Z → re-import is `machine-confirmed`, never `human-reviewed`.
- Historical import (§B11): a 2025 human-verified concept imports with `updated_at` in 2025 and stays `human-reviewed` on re-read.
- Bundle metadata survives the DB round-trip (§B7): import → reopen → `exportDump` re-emits the root-index frontmatter; multi-entity dumps emit none.
- `stale_after` pair exclusivity (§B3): a valid write clears the raw column, clearing NULLs both, import replaces the pair.
- `superseded_by` round-trips both forms (§B9): a v3 path-form resolves to the entry id and re-exports `/`-rooted; a /1//2 id-form passes through verbatim.
- DAO discipline regression: trust append preserves nested `x-` extras (C landmine) and still omits `updated_at` from the SET clause; content-write upsert stamps `generated_by` only from NULL and only on a real content change — a byte-identical re-upsert (entries and tasks) leaves `updated_at` and `generated_by` untouched and does not de-current `trustTier` (§C2, null-safe `IS` comparisons).
- Golden-v1, golden-v2, legacy-profile-0 fixtures byte-unchanged and passing (regression guard).

## Out of scope (explicitly)

- Attested Computation runtime (executor/attester/receipts) — v0.3 §10.5 stays informative; no runtime is built. Its contract fields now pass through `okf_extra` (§B8), so only the runtime stays deferred.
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
normative for plan and implementation. The §13 mapped-key list is the
keys `core-llm-wiki` maps to a dedicated column or family (§B8); every
other parsed key is preserved in `okf_extra`, spec-known or not — e.g.
`description` and the §10.5 Attested Computation keys (refinement 14b,
owner ruling 2026-12-03; it supersedes the earlier "upstream keys +
profile-defined keys" wording, which would have dropped spec-known keys
that have no column).
