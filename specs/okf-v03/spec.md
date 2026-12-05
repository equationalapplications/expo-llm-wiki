# OKF v0.2 → v0.3 adoption (llm-wiki/3)

**Status:** Implemented (T1–T27 executed on PR #505 2026-12-03; full owner gate green; whole-branch review clean — 0 Critical/Important, 6 new Minors deferred with rulings; merge held for the owner's final word). Previously: **Status:** Reviewed (owner-approved 2026-12-03: refinements 32–50 cleared, no further review pass; draft history: owner review folded refinements 9–14, third review folded 15–31, re-check folded 32–50. Implementation proceeds on PR #505; merge held for the owner's final word. Two root-index hygiene notes from the approval are carried in `plan.md` T6 and T16.)
**Date:** 2026-12-03
**Intent check:** Rule 6 (honest reporting — trust tiers stop overstating human review after an agent rewrite; unknown statuses stop masquerading as `stable`; the files and values the importer skips or drops at parse are reported by path, key and reason slug, never by content — §B13 lists them and names what is still coerced without a report). Rule 8 (the OKF package keeps its no-runtime-dependencies property; every new parser is hand-rolled in-package, the widened frontmatter parser of §A3 included). Rule 13 (portability is clean — unknown frontmatter keys and bundle metadata survive round-trip instead of being silently stripped; erasure coverage is extended to the new columns). Rule 10 governs process (this spec, Status line, one PR). Rule 12 is not touched: its four states (live / superseded / forgotten / gone) describe the engine's row lifecycle and are orthogonal to the OKF wire `lifecycle_status`; a concept imported with a foreign `status` value is still exactly one of the four rule-12 states. The `status: deprecated` an `llm-wiki/3` export writes for a fact whose validity has ended (§B9) is a wire projection only: the row's `lifecycle_status` is not changed and import restores it. No benchmark claims are made (rule 11 untriggered).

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
(trust that stays overstated after an engine rewrite, silently dropped
edges, facts that read fresh forever) and closes the passthrough gap in
the same additive migration.

One trust case is narrowed, not fixed (owner ruling 2026-12-03,
refinement 18): a fact a host wrote without naming an actor has no
`generated` on the wire, and v0.3 §5.3 makes every verification of such a
concept current. A host that rewrites its own human-verified,
actor-less fact therefore still reads `human-reviewed`. The remedy is the
host's, and it exists today: one `setGeneratedBy` call
(`WikiMemory.ts:1625`) gives the row an actor without touching
`updated_at`, after which a host rewrite de-currents older verifications
like any other. §E documents the boundary.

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
   `/entities/demo/facts/x.md` from `entities/demo/facts/f.md` resolves
   to `entities/demo/facts/entities/demo/facts/x.md`, misses, and the
   edge is dropped. (`/facts/x.md` is not the failing case: under §6 it
   names the bundle-root file `facts/x.md`, which is not
   `entities/demo/facts/x.md` and must not resolve to it — refinement
   25.) The `log.md` link resolver (`parseOkfBundle.ts:578-585`) has the
   same defect: it resolves only relative to the log file. Bare
   file-relative resolution — our export form — is already v0.3-correct.
3. **Unparseable `stale_after` reads as fresh forever.** Import
   (`parseOkfBundle.ts:144-164`, `parseStaleAfterRaw`) accepts only strict
   `YYYY-MM-DD` and drops everything else to NULL; read-side
   `isStaleAfter` (`v02-helpers.ts:42-46`), an exported `core-okf`
   helper, returns `false` (not stale) for any unparseable input. v0.3
   §5.5: a consumer "MUST NOT treat a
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
   `docs/okf-profile.md` §11.6 explicitly admits and defers — against
   the profile's own rule since profile 1 (§5: "Unknown frontmatter keys
   in either file type MUST be preserved on round-trip where the
   consumer re-exports"; the §9 consumer checklist repeats it). v0.3 §4.1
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
8. **The frontmatter parser reads only what our serializer writes, and
   misreads the rest.** (Third review, real run 2026-12-03 through
   `parseConcept`. The input was a composite, not one upstream file —
   corrected by refinement 45: Appendix A's `computations/revenue.md`
   frontmatter, with §5.4's commented `status` line and §5.5's
   commented `stale_after` line substituted, and a second file holding
   §5.2's block-list `verified` and a `description: >` block scalar,
   a YAML form upstream does not itself show. On the unmodified
   Appendix A file the hoisting results below are the same; its
   `status` and `stale_after` carry no comment and read correctly.) `parseFrontmatter` (`frontmatter.ts:389-465`) has no
   notion of indentation or comments, so on that file:
   - nested lines are read as top-level keys — the concept's `title`
     came back as `Executive revenue dashboard` (the last `sources`
     entry's title) and its `resource` as that entry's URL;
   - `status: stable        # draft | stable | deprecated` came back
     with the comment inside the value, and `stale_after` with its
     quotes and comment;
   - `executor:` and `attester:` came back as `[]`, with `receipt`,
     `author`, `last_modified`, `usage_count` and a key named `- id`
     hoisted to the top level;
   - `parameters:` and a block-list `verified:` (`- { by, at }` items,
     the list form v0.3 §5.2 shows) came back as lists of strings, which
     `parseVerifiedFlexible` then drops; `description: >` came back as
     `">"`.

   The profile documents the subset (`docs/okf-profile.md` §8, §11.4),
   and today the damage is quiet. This spec's own rules would make it
   loud: the commented `status` would be stored as an unknown status
   (§B4), the commented `stale_after` would read "never fresh" (§B3),
   and the hoisted keys would be persisted in `okf_extra` and re-exported
   under `okf_version: "0.3"` (§B8). v0.3 §4: "The frontmatter MUST parse
   as a YAML 1.2 mapping with the core schema."
9. **`sources` accepts only a list, and does not check its entries.**
   `parseOkfBundle.ts:230` and `:355` take `sources` when it is an array
   and cast it to `OkfSource[]` unchecked; a bare mapping becomes `[]`.
   v0.3 §11.2 rule 2: consumers MUST accept one item as a list with one
   item; rule 3: an entry without its REQUIRED key (`resource`, §5.1) is
   ignored.
10. **Draft filters pass an unknown `status` as if it were stable.** Four
    reads test `!= 'draft'` or collect `= 'draft'`: the recency read
    (`EntryRepository.ts:1790`), graph traversal
    (`EdgeRepository.ts:185`), the scored-search exclusion set
    (`findDraftIdsByEntityIds`, `EntryRepository.ts:1801-1811`, called at
    `RetrievalService.ts:213`) and the heal grounding corpus
    (`PromptService.ts:344`). Once §B4 stops coercing, a concept with
    `status: wip` passes all four. v0.3 §5.4: such a value "is not
    `stable`. Consumers that filter to current knowledge exclude the
    concept."
11. **A fact whose validity has ended exports as current.**
    `supersede()` and `expire()` set the temporal columns and never the
    lifecycle (`TemporalService.ts:54`, `:143`), and export writes
    `status: f.lifecycle_status ?? 'stable'` (`formatOkfBundle.ts:90`).
    v0.3 §5.4: `superseded_by` "has a meaning only with `status:
    deprecated`", so a v0.3 reader takes a superseded or archived fact
    for current knowledge.

Upstream driver context: the canonical repo now ships `skills/okf-generate`
and `skills/okf-consume` (verified 2026-12-03). The path allow-list
(`path-allowlist.ts:1-2`) admits only our own layout, so a bundle another
tool built from scratch imports no concepts at all; the input this spec
has to survive is one of our bundles after such a tool, or a person, has
edited it — added an `x-` key, a `description`, or a `sources` entry in
the block form upstream documents (root cause 8).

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

Third review (Fable spec review against `INTENT.md`, the code and the
upstream text; Gemini's evaluation; owner rulings 2026-12-03 — folded
into Problem, Root cause 2/3/6/8–11, §A, §B, §C, §E, §F, Files touched,
Test plan, Out of scope and Upstream citations; the Status stays Draft
until the Fable re-check of this fold clears). Refinements 15–18 are the
owner's rulings on the four open questions; 19–31 are corrections.

15. **The frontmatter parser widens, hand-rolled (Q1 ruled).** Three
    guards — an indented line is never a top-level key; a `#` that
    follows whitespace outside quotes starts a comment, so a URL
    fragment survives; a full-line comment is skipped — plus one bounded
    level of block structure (a block mapping, and a block list whose
    items are scalars, flow collections or mappings). A value the parser
    still cannot represent is never stored changed: for an unmapped key
    its raw lines are kept and re-emitted verbatim from a second reserved
    `okf_extra` slot; for a mapped key it is dropped and reported
    (rule 6). `sources` entries are checked as mappings with a string
    `resource`. Replaces refinement 14a's "no parser change" (§A3, §A7,
    §B5, §B8).
16. **Draft-excluding reads exclude unknown statuses (Q2 ruled).** One
    definition: a fact passes `excludeDrafts` when its `lifecycle_status`
    is `stable` or `deprecated`. Applied at the four read sites of root
    cause 10. The lint typed-fact scan (`LintRepository.ts:69`, pinned to
    mirror the edge-violation query) and the draft list, count and
    promote queries stay on `= 'draft'`; `lint` gains an unknown-status
    count; `setLifecycleStatus` is the documented way to clear one
    (§B4).
17. **Ended validity exports as `status: deprecated` on `llm-wiki/3`,
    and the projection is reversible (Q3 ruled).** Trigger: `valid_to`
    is set and is at or before the dump's `generatedAt` — which covers
    `expire()` archives and leaves a scheduled future end alone. When
    the stored lifecycle differs, it rides in a new
    `x-llm-wiki-lifecycle` key and import restores it. `llm-wiki/1` and
    `/2` are unchanged (§B9).
18. **Actor-less host rows are a documented limit; `generated` without
    a usable `at` is pinned (Q4 ruled).** The Problem section is
    narrowed, §E documents `setGeneratedBy` as the remedy, and import
    keeps today's fallback for a `generated` that has `by` but no usable
    `at` — `timestamp`, then the legacy `updated_at`, then import time —
    with a test (§B11, §C1).
19. **`stale_after` exports at the precision it was stored.** Date-only
    when the stored instant is UTC midnight, full RFC 3339 otherwise
    (§B3). The earlier "unchanged form" would have moved
    `2026-09-23T18:00:00Z` to the start of that day.
20. **The exported `isStaleAfter` stops reading garbage as fresh**
    (§A1).
21. **Type-less files: v0.3-gated, reported, and never produced by our
    own export.** Export falls back when `okf_type` is empty as well as
    when it is null; the skip covers the alias pass; each skipped file is
    reported (§B6, §B13).
22. **The mapped-key constant is the union of the keys export emits and
    the keys import reads, per route** — so `id` and `entity_id` never
    land in `okf_extra` (§B8).
23. **`importDump` forwards and checks the new fields.** It rebuilds
    each row field by field, so `okf_extra` and `stale_after_raw` are
    forwarded explicitly, and `okf_extra` and `bundleMetadata` are
    checked — plain JSON object, size cap — with a diagnostic on a drop
    (§B12).
24. **`generated.at` and `verified[].at` parse through
    `parseOkfTimestamp` on import**, not `Date.parse`, which reads an
    offset-less date-time as local time (§A1, §B11).
25. **Both link resolvers, and the corrected example.** `log.md` links
    resolve by the same rule as body links; root cause 2's example is
    `/entities/demo/facts/x.md` (§B2).
26. **Single-item `sources` is a defect, not a plan-time check** (root
    cause 9, §B5).
27. **§C2's "true no-op" is narrowed** to what it is — no change to
    `updated_at` or `generated_by` — and the `hasChanged` ordering
    dependency is recorded (§C2).
28. **Documentation surfaces added** to §E and Files touched: the docs
    site pages, the package READMEs and the `core` package description
    (owner ruling 2026-11-11: docs change in the behavior PR).
29. **Citations corrected**: the 2026-11-18 Google Cloud blog post
    exists; the normative commit is `527e81aff5`; the Attested
    Computation keys are §10.2 and the resolution rules §6; the
    passthrough deferral lives in profile §11.6; `setGeneratedBy` is
    named in the DAO paragraph (§C, §E, Upstream citations).
30. **Release-shape notes** (§F): the widened `lifecycle_status` type,
    and what a core older than this release does with an `llm-wiki/3`
    bundle.
31. **One report channel for parse-time drops** (§B13), following the
    `dropped_pointer_values` precedent.

Re-check (an independent pass over the third-review fold, 2026-12-03;
each item was checked against the code or the upstream text before it
was folded; this fold has not itself been re-reviewed). Where a
sentence elsewhere in this spec still disagrees with one of these, the
refinement governs.

32. **A verification recorded with the write it verifies stays
    current** (§C5). §C1's stamp would otherwise turn every grounded
    engine-written fact from `machine-confirmed` to `unverified`: the
    grounding event's `at` is the pass's `now` (`utils/grounding.ts:107`)
    and `upsert` binds its own later `Date.now()`
    (`EntryRepository.ts:259`).
33. **Migration v20 bumps the Rust schema pin** (§F, Files touched).
    `crates/graphrag-core/src/schema_check.rs:20` pins
    `REQUIRED_SCHEMA_VERSION = 19`, `tests/schema_parity.rs` asserts it
    equals the TypeScript migration count, and CI runs `cargo test`
    (`.github/workflows/test.yml`, job `rust-test`).
34. **A v0.1 task's wire `status` is never a lifecycle value** (§B4).
    Under `usesV1StatusRule` it is the execution state
    (`parseOkfBundle.ts:376-380`); "stop coercing" would have stored
    `pending` as an unknown lifecycle on every `llm-wiki/1` task.
35. **The anchor ban is narrowed to what an anchor is** (§A3e): `&` or
    `*` at the start of a node. Our serializer writes `FP&A` unquoted
    inside a flow mapping (`needsFlowQuoting`, `frontmatter.ts:81-83`)
    and the flow parser rejects any unquoted `&`
    (`hasUnquotedAnchorOrAlias`, `:258-271`), so a source titled
    `FP&A reporting handbook` — upstream's own Appendix A — is lost on
    our own round trip today.
36. **A block is representable only if the serializer can write its
    value** (§A3c, §B12). `serializeFlowMappingValue` throws past one
    nested level (`frontmatter.ts:100`, `:103`); export has no catch.
37. **An unreadable `status`, `stale_after` or `sources` is not read as
    `stable`, fresh or absent** (§B3, §B8).
38. **A scalar that continues on indented lines is unrepresentable**,
    not truncated to its first line (§A3b).
39. **Raw blocks and extras: checked on `importDump`, emitted on
    `llm-wiki/3` only** (§B8, §B12); what an older core does with a raw
    block and a date-time `stale_after` is added to §F.
40. **The parse report covers more, and the Intent sentence claims
    less** (§B13).
41. **Link results on 0.2-or-earlier bundles do not change** except
    that a `/`-rooted full path now resolves (§B2). Today
    `resolveRelativePath` folds the leading empty segment
    (`parseOkfBundle.ts:73`), so `/facts/x.md` in a log link resolves on
    such bundles; it keeps resolving there.
42. **`superseded_by` whose successor is not in the dump is written
    verbatim** (§B9).
43. **Export filters extras by the mapped-key constant**, not by the
    keys it happened to emit for this row (§B8).
44. **Root-index metadata excludes the parser's synthesized `type`**
    (`frontmatter.ts:458-460`), and keeps raw lines like a concept
    (§A5).
45. **Root cause 8's run used a composite file**; the attribution is
    corrected there and in §B10.
46. **Test plan corrections**: scalar `tags` moves to `edited-v3`; the
    `expire()` case drops `reopen()` (it throws `not_superseded` for an
    archive, `TemporalService.ts:161`); tests are added for the changes
    that had none.
47. **§A's opening sentence and §A4 are corrected.** §A1 and §A3 do
    change results for existing callers (§F lists them). `OkfSource` and
    `OkfVerifiedEntry` already carry index signatures
    (`packages/okf/src/types.ts:60`, `:83`) and `formatSourcesJson` /
    `formatVerifiedJson` already serialize whole objects.
48. **Grammar pins** (§A3): what separates a key from a value inside a
    block, where a quote opens, the reason slugs, and inexact plain
    scalars.
49. **§B12 corrections**: a non-string `stale_after_raw` is kept, not
    dropped; `lifecycle_status` from a JSON dump follows §B4; an invalid
    `bundleMetadata` is treated as absent.
50. **Citations**: semantic-release writes one version into all nine
    packages (`.releaserc.json:36`), so "no bump" in §F meant "no API
    change"; the DAO discipline table is in
    `docs/superpowers/specs/2026-08-14-okf-v02-upgrade-design.md` §8,
    not in the profile doc; upstream §12 speaks of an unknown *version*
    — the unknown-*profile* branch of §B1 is best-effort by the same
    reasoning, not by that text; upstream §12.2 defers no negotiation
    protocol (the Out-of-scope line no longer cites it); §12.1 lists the
    `# Citations` fallback among the rules for earlier bundles, so §B5
    gates it; `setGeneratedBy` is at `WikiMemory.ts:1625`.

## Proposed change

### A. `packages/okf` — format-level primitives

All additive; the package keeps its no-runtime-deps property (INTENT rule
8). Three items change results for existing callers, each in the
direction the upstream text requires (§F lists them): `isStaleAfter` on
unparseable input (A1), `latestVerified` / `formatVerifiedJson` ordering
(A1), and the parser (A3). `deriveTrustTier` changes only when the new
parameter is supplied (A2).

1. **`parseOkfTimestamp(value)` (new, `v03-helpers.ts`).** Implements
   v0.3 §5: RFC 3339 date-time **with an
   explicit offset**, or date-only `YYYY-MM-DD` (start of that day, UTC),
   quoted or native — our YAML layer is 1.2 core schema, so both arrive as
   strings. Returns epoch ms, or `null` when unparseable (including a
   date-time *without* offset, e.g. `2026-01-01T00:00:00`, which §13.2
   keeps invalid). `parseStaleAfter` refactors onto it (date-only path
   unchanged, calendar-invalid dates still rejected).

   The exported `isStaleAfter(value, now)` becomes conformant with §5.5
   (refinement 20): `null`, `undefined` and an empty or whitespace-only
   string are absent — not stale (§11.2 rule 1); a finite number, or a
   string `parseOkfTimestamp` accepts, compares as `now >= cutoff`; any
   other value — a string that does not parse, a non-finite number — is
   **stale**. Today those return `false`. Core's hydration passes the
   epoch column, so its results do not change through this helper; the
   fix is for the helper's other callers. `latestVerified` and
   `formatVerifiedJson` (`v02-helpers.ts:95`, `:68`) read `at` through
   `parseOkfTimestamp` too (refinement 24); a value that does not parse
   sorts last by the existing lexical tiebreak and is never "latest".
2. **`deriveTrustTier(verified, generatedAt?)`.** Second optional
   parameter: epoch ms (or a parseable timestamp string). When provided,
   only events whose parsed `at` is `>= generatedAt` are current; an event
   whose `at` does not parse is ignored for tiering (kept as history).
   When absent/null, all events are current (R2 proof above). The
   `human:` prefix rule is unchanged; v0.3 §7's `team:` scheme and
   unknown schemes are non-human automatically. `verified` may be a
   list or a bare mapping (§11.2 rule 2; today a mapping throws). A
   `generatedAt` string that does not parse is present but unreadable:
   no event is current (the tier can only go down).
   **#510 amendment (PR #512, 2026-12-04 owner pin):** the event list
   keeps only plain-object elements — `v !== null && typeof v === 'object'
   && !Array.isArray(v)`; a `null`, scalar or array element (in a list, or
   as the bare `verified` itself) is ABSENT on both branches. This is a
   deliberate behavior change: `[null]`/`[42]`/`[[]]` and a bare non-object
   read `unverified` where pre-#510 sticky calls read `machine-confirmed`;
   a plain `{}` still counts as an event (machine-confirmed) — intended.
   Storage note: the stored-row readers (`parseJsonArray` / crate
   `parse_json_array`) read a bare mapping as absent, and a trust append
   drops it the same way (never resurrecting a dormant event); the import
   sanitizer wraps a bare mapping at the ingest boundary, so engine-written
   rows are always lists.
3. **The frontmatter parser widens (refinement 15, owner ruling Q1;
   root cause 8).** `parseFrontmatter` already returns every parsed
   `key: value` line, unknown keys included (refinement 14a), and
   unknown-key extraction stays in core (§B8). What changes is what
   counts as a line it can read. All of it is hand-rolled in
   `frontmatter.ts` (rule 8), applies to every profile — YAML does not
   change meaning with `okf_version` — and leaves our own bundles
   byte-identical: the serializer quotes every value that contains `#`
   or `:` (`frontmatter.ts:13-26`) and never indents a key, and the
   three fixture bundles carry no unquoted `#` and no indented key line
   in frontmatter (checked 2026-12-03).

   a. *Comments.* A line whose first non-blank character is `#` is
      skipped. In a value, a `#` that follows whitespace and sits
      outside quotes starts a comment that runs to the end of the line;
      it is removed before the value is parsed. A `#` with no whitespace
      before it (`https://x/y#frag`, `a#b`) and a `#` inside quotes are
      data.
   b. *Indentation.* A line that starts with whitespace is never a
      top-level key. It belongs to the nearest preceding top-level key.
      If that key opened a block, the line is part of the block. If
      that key has an inline value — a folded plain scalar, a quoted
      string left open — the key is unrepresentable and falls under (d)
      (reason `multiline_scalar`, refinement 38); the first line alone
      is never stored. Blank lines and indented comment lines do not
      count. An indented line before any key is ignored.
   c. *One bounded level of block structure.* A top-level key with no
      inline value opens a block, which is one of:
      - a **block mapping** — indented `k: v` lines at one indentation;
      - a **block list** — `- ` items, indented or not, where each item
        is a scalar (today's form), a single-line flow collection
        (`- { by: …, at: … }`), or a mapping: `- k: v` followed by
        `k: v` lines aligned with the first key.

      Inside a block, a key is separated from its value by a colon
      followed by a space or the end of the line, so `- http://x/y` and
      `- 2026-01-01T00:00:00Z` are scalars (refinement 48); top-level
      key matching is unchanged. A value is a scalar or a single-line
      flow collection. A block is representable only when the value it
      denotes is one `serializeFrontmatter` can write — the bound of
      profile §8: one nested collection level inside a mapping, with a
      list of mappings not consuming it (refinement 36). So
      `executor:` with `receipt: [a, b]` is read, and a block line
      `x: { a: { b: 1 } }` sends its whole key to (d). That reads `generated:`, `executor:` and
      `attester:` as mappings, and `sources:`, `verified:` and
      `parameters:` as lists of mappings, in the forms upstream writes
      them (§5.1, §5.2, §10.2). A key with no inline value and no block
      after it is an empty list, as today (§11.2 rule 1 makes null,
      empty and absent the same). A block whose lines do not hold one
      indentation is not guessed at: it falls under (d).
   d. *Anything else is unrepresentable, and is handed back unparsed.*
      A block nested deeper than (c) (reason `nested_too_deep`), a
      block scalar — a value that starts with `|` or `>`, indicators
      included (`block_scalar`), a scalar continued on indented lines
      (`multiline_scalar`), and a flow collection that does not close
      on its own line or that the flow parser rejects for depth or
      syntax (`malformed`) are not parsed. The parser does not guess a value for them. Its result
      gains two fields beside `frontmatter` and `rest`:
      `raw: Record<string, string>` — the key's lines verbatim, key line
      included — and `issues: Array<{ key: string; reason: string }>`.
      A key's lines are its own line plus every following line that is
      blank or starts with whitespace, up to the next line that starts
      in column 0 or the closing `---`, trailing blank lines excluded.
      (A flow collection left open with its continuation in column 0
      has no capturable lines: the key is dropped and listed in
      `issues`.) The key is absent from `frontmatter`. `parseConcept` passes both
      through. Core decides what to do with each (§B8): keep the raw
      lines of an unmapped key, drop and report a mapped one.
   e. *Anchors, aliases and tags stay banned in every profile*
      (`docs/okf-profile.md` §8). An anchor or alias is `&` or `*` at
      the start of a node — after `key: `, `- `, `[`, `{` or `,` —
      outside quotes; the same characters inside a plain scalar
      (`FP&A`, `R&D notes`, `a*b`) are data and are read (refinement
      35). This narrows today's flow-parser test, which rejects any
      unquoted `&` or `*`; the serializer already quotes a value that
      starts with one (`frontmatter.ts:13-26`), so its output is
      unchanged and round-trips. For the comment rule a quote opens a
      quoted span only at the start of a scalar; an apostrophe inside a
      plain scalar is data. A value rejected for an anchor or alias
      is never kept as raw lines — re-emitting it would make us
      an emitter of anchors. It is listed in `issues` (reason
      `anchor_or_alias`) and the key is dropped, for mapped and unmapped
      keys alike. This replaces today's key-with-`null` result
      (`frontmatter.ts:434-440`, `:450-452`), which the passthrough
      would have re-exported as a changed value. The same test applies
      to the raw lines of (d), block scalars excepted — their content is
      literal text.

   f. *Inexact plain scalars (refinement 48).* A top-level plain
      scalar whose serialized form differs from its source text —
      `1.10`, `1234567890123456789`, `True`, `~` — is parsed as today
      and its line is also placed in `raw`, with no `issues` entry.
      Core uses the parsed value for a mapped key and the raw line for
      an unmapped one (§B8), so an extra is never re-exported rounded.

   The `docs/okf-profile.md` §8 and §11.4 text is updated to this
   grammar (§E). `serializeFrontmatter` output is unchanged except for
   §A7.
4. **Nested-family preservation.** `OkfSource`, `OkfGenerated`,
   `OkfVerifiedEntry` (and the task-side mirrors) already carry index
   signatures (`packages/okf/src/types.ts:60`, `:83`; refinement 47) and
   are not retyped to `unknown`, which would break their assignability
   into `OkfFrontmatter`;
   `formatSourcesJson` / `formatVerifiedJson` / `latestVerified` serialize
   the full object, not a fixed projection. Callers that must not strip
   extras are named in B/C.

   New `parseSourcesFlexible(value)`, the mirror of
   `parseVerifiedFlexible` (refinement 26): a bare mapping is a list
   with one item (§11.2 rule 2); an entry is kept only when it is a
   mapping whose `resource` is a non-empty string (§5.1 REQUIRED, §11.2
   rule 3); it returns the kept entries and the count it ignored, so
   core can report them (§B13).
5. **`buildRootIndexMd` metadata.** `options` gains
   `bundleMetadata?: Record<string, OkfFrontmatterValue>`; keys are
   emitted verbatim after `okf_version`/`profile` (which the builder
   owns). `parseRootIndexMd` gains the same record on its result
   (`metadata`), holding every key except `okf_version`/`profile` and
   the empty `type` the parser synthesizes (refinement 44). A root key
   handed back unparsed follows the concept rule: raw lines are kept
   under `metadata["x-llm-wiki-raw"]` and written back by
   `buildRootIndexMd` on `llm-wiki/3`; an anchor is dropped and
   reported (§B13).
6. **`superseded_by` type.** Declared on the v0.3 frontmatter surface as
   an optional string path field (§5.4/§6.2) for documentation purposes;
   no parser change (core already reads it, see §B9).
7. **Raw-line emission (refinement 15).** `serializeFrontmatter(fm,
   options?)` and `buildConceptDocument(fm, body, options?)` gain
   `options.rawBlocks?: string[]`: each entry is the verbatim lines
   §A3(d) handed back for one key. They are written after the
   serialized keys and before the closing `---`, unchanged. The
   serializer does not parse or validate them; core passes only blocks
   it stored from a parse (§B8). Without the option the output is
   byte-identical to today's.

### B. `packages/core` — adapter conformance (v0.3 consumer rules)

1. **Detection (§12).** `parseOkfBundle` gains `okf_version: '0.3'`
   branches mirroring the v0.2 set: explicit `profile: 'llm-wiki/3'`;
   version-only (`profile` undefined, `okf_version: '0.3'`); unknown
   profile with version 0.3 (best-effort v0.3 read — §12 says a consumer
   that does not know the declared version SHOULD try best-effort
   consumption and SHOULD NOT refuse). Known profiles
   (`llm-wiki/1`, `llm-wiki/2`) keep their exact current paths. The
   §6.2/§12.1 bundle-root fallback applies only to bundles declaring
   0.2-or-earlier or no version. "A v0.3 bundle" below means any of the
   three 0.3 branches. Four rules are gated to it: strict path
   resolution (§B2), no `# Citations` fallback (§B5), the type-less
   skip (§B6) and the `x-llm-wiki-lifecycle` restore (§B9). Everything else in §B — the
   parser (§A3), `stale_after`, unknown `status`, single-item lists,
   passthrough, bundle metadata — applies to every version, because
   each fixes a misread that no version intended. Versions compare
   as `<major>.<minor>` integers. A declared version above 0.3 that this
   consumer does not know (`0.4`) is read as a v0.3 bundle, best-effort
   (§12). A value that is not of that form counts as no version for
   these gates, which is how it is read today.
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

   One resolver, two callers (refinement 25). The same function serves
   the edge builder and the `log.md` link that sets an event's
   `related_entry_id` (`parseOkfBundle.ts:578-585`), which today
   resolves only relative to the log file and so has the same `/`
   defect. On a v0.3 bundle both callers use the strict rule: the `/` form
   is the bundle root, `/entities/demo/facts/x.md` resolves, and
   `/facts/x.md` does not. On a bundle that declares 0.2-or-earlier or
   no version (refinement 41), each caller keeps its current order and
   its current results — the log link does not gain the edge builder's
   legacy pre-matches — with one addition in front: a `/`-prefixed
   target is first looked up as an exact bundle-root path. When that
   misses, today's resolution runs, so `/facts/x.md` in a log link
   keeps resolving there. The log caller's facts-only filter
   (`parseOkfBundle.ts:583`) stays.
3. **`stale_after` (§5.5).** Import: `YYYY-MM-DD` and offset-bearing RFC
   3339 datetimes parse to epoch ms into the existing `stale_after`
   INTEGER column; a present-but-unparseable value is stored verbatim in
   the new `stale_after_raw TEXT` column (epoch stays NULL in that case).
   Read: `isStale` is `now >= cutoff` when parseable, **true** when
   `stale_after_raw` is non-null (unparseable is never fresh), false when
   both are NULL (absent ⇒ never stale; §11.2 rule 1 makes empty =
   absent). Export (llm-wiki/3): emit `stale_after_raw` verbatim when
   set; else emit the epoch column at the precision it holds
   (refinement 19) — `YYYY-MM-DD` when the instant is exactly UTC
   midnight (today's form; v0.3 fixes its meaning at start-of-day UTC,
   which is what our comparison already implements), and the full RFC
   3339 UTC date-time otherwise. Import now accepts date-times, so a
   date-only export of `2026-09-23T18:00:00Z` would make the concept
   stale 18 hours early on the next read. `llm-wiki/2` keeps
   `isoDateOrOmit` (`formatOkfBundle.ts:44-49`) unchanged — a v0.2
   reader accepts only the date form, and an early cutoff is the safe
   direction. Known loss (documented limit, profile doc §13.8): a row
   holding only `stale_after_raw` exports `/2` with no `stale_after`
   key at all, so a v0.2 reader reads it as never stale — the safe
   direction on the `/2` wire is "fresh", which is the opposite of
   v0.3's fail-stale rule. Fixing it (emit an already-past cutoff) is
   an owner ruling, deferred. Mutual exclusivity is enforced by
   every writer of the pair (`setStaleAfter` in `okf-trust-writes.ts`
   included — owner review fix 5): writing a valid cutoff sets
   `stale_after_raw = NULL`, and clearing freshness NULLs both — an old
   unparseable value can never survive a later valid write and pin
   `isStale` true forever. Import replaces the pair wholesale from the
   wire (valid ⇒ epoch + raw NULL; unparseable ⇒ raw + epoch NULL;
   absent ⇒ both NULL). A parsed value that is not a string
   (refinement 37): `null`, an empty string and an empty list are
   absent; any other scalar is stored in `stale_after_raw` as its
   string form and a list or mapping as its compact JSON text —
   present and unparseable, so stale. A `stale_after` the parser could
   not read at all stores the fixed text `unreadable` (§B8).
4. **Unknown `status` (§5.4).** Stop coercing: facts and tasks store the
   raw string when it is outside `draft|stable|deprecated`. The
   `lifecycle_status` columns are TEXT and hold it; the TS types on
   `WikiFact`/`WikiTask` widen to
   `'draft' | 'stable' | 'deprecated' | (string & {})`. An empty string
   or `null` is absent, which is `stable` (§11.2 rule 1, §5.4). A
   non-string scalar is stored as its string form. A list or mapping is
   not a status: it is stored as its compact JSON text — outside the
   vocabulary, so not stable — and reported (§B13); export writes that
   text back as a string, the one lossy case. Export emits the stored
   value. The write API does not widen: `setLifecycleStatus` and
   `setLifecycleStatusTask` (`WikiMemory.ts:1574`, `:1636`) keep their
   three-value input, so a host can clear an unknown status but cannot
   mint one.

   Tasks under the v0.1 rule (refinement 34). On a bundle read with
   `usesV1StatusRule` (`llm-wiki/1`, profile 0), the task's wire
   `status` is the execution state and the lifecycle is `stable`, as
   today; nothing from that key is stored as a lifecycle. On the v0.2
   and v0.3 task route, when `execution_status` is absent and the wire
   `status` is one of the task execution values, it is read as the
   execution state (today's fallback, `parseOkfBundle.ts:383-387`) and
   the lifecycle is `stable`; any other value outside the vocabulary is
   stored raw.

   Reads (refinement 16, owner ruling Q2; root cause 10). By default
   nothing is filtered and an unknown value stays visible with its raw
   value (§5.4: "Consumers SHOULD show the raw value"). The
   draft-excluding option is the engine's filter to current knowledge,
   and it gets one definition: **a fact passes `excludeDrafts` when its
   `lifecycle_status` is `stable` or `deprecated`.** `deprecated` passes
   as it does today; no `IS NULL` arm is needed (the column is `NOT NULL
   DEFAULT 'stable'`, `schema.ts:25`, `:102`). Four sites change:
   - `EntryRepository.findRecentByEntityIds` (`EntryRepository.ts:1790`)
     — `lifecycle_status IN ('stable','deprecated')`;
   - `EdgeRepository.getNeighborhood` (`EdgeRepository.ts:185`) — the
     same test behind its existing flag;
   - `EntryRepository.findDraftIdsByEntityIds`
     (`EntryRepository.ts:1801-1811`), the exclusion set scored search
     subtracts (`RetrievalService.ts:213`) — `lifecycle_status NOT IN
     ('stable','deprecated')`. The repository is internal; the plan may
     rename the method to say what it now returns;
   - the heal grounding corpus (`PromptService.ts:344`) — an anchor
     whose status is present and is neither `stable` nor `deprecated`
     is left out of the corpus. An anchor read without the column
     (`EntryRepository.ts:839` selects it only with the body) is
     treated as today.

   Unchanged on purpose: the lint typed-fact scan
   (`LintRepository.ts:69`), a health check whose comment pins it to
   mirror the edge-violation query; and the draft count, list and
   promote queries (`LintRepository.ts:9`, `EntryRepository.ts:1827`,
   `:1839`), which mean `draft` and nothing else. So that an excluded
   row is never invisible, `WikiLintReport` gains `unknownStatus` — live
   facts whose `lifecycle_status` is none of the three — counted in
   `countFactHealth` (rule 6). The way out is
   `setLifecycleStatus(id, entityId, 'stable')`; `promoteDraft` does not
   apply (it matches `draft` only). The `excludeDrafts` doc comments
   (`types.ts:487-490`, `:578-582`, `:797-799`) say so. Only a host that
   turned `excludeDrafts` on sees a change, and only for rows with a
   status outside the vocabulary — which today only a hand-built JSON
   dump can carry (`importDump` forwards the field unchecked,
   `ImportExportService.ts:509`).
5. **Scalar `tags` (§11.2 rule 2).** A scalar string tag imports as a
   one-element list; an empty string is absent (`[]`). `verified`
   already takes a bare mapping (`parseVerifiedFlexible`). `sources`
   does not (root cause 9, refinement 26): both routes
   (`parseOkfBundle.ts:230`, `:355`) switch to `parseSourcesFlexible`
   (§A4), so a bare mapping is one source, and an entry that is not a
   mapping with a string `resource` is ignored and counted in the parse
   report (§B13) instead of being cast into `okf_sources`. The
   `# Citations` fallback fires only when the `sources` key is absent
   — a `sources` the parser could not read counts as present (§B8) —
   and only on a bundle that declares 0.2-or-earlier or no version:
   upstream §12.1 lists it among the rules for earlier bundles
   (refinement 50).
6. **Type-less `.md` files (§3.2) — v0.3 bundles only (refinement
   21).** In a v0.3 bundle, a `.md` file under `facts/` or `tasks/`
   whose frontmatter has no `type`, or an empty one, is not a concept:
   the importer skips it in both passes — the alias pass
   (`parseOkfBundle.ts:504-512`), so no link resolves to it, and the
   row pass — and lists it in the parse report (§B13, reason
   `no_type`). A bundle that declares 0.2-or-earlier or no version
   keeps today's behavior — the file imports with `okf_type: ''` — so
   B1's "exact current paths" holds. (Path-routed unknown `type`
   *values* are unaffected — §4.1 requires consumers to accept unknown
   types.)

   Export must not write what import skips. Stores hold rows with
   `okf_type = ''` from earlier imports (`parseFrontmatter` sets a
   missing type to `''`, and `?? null` keeps it:
   `ImportExportService.ts:504`), and export writes `f.okf_type ??
   'fact'` (`formatOkfBundle.ts:71`, `:144`; `'task'` at `:120`,
   `:169`), which lets the empty string through as `type: ""`. All four
   builders fall back on an empty string as well as on null, in every
   profile.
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
   `bundleMetadata` on an imported dump is ignored. The record is
   checked before it is stored (§B12).
8. **`okf_extra` (§4.1).** New TEXT JSON column `okf_extra` on `entries`
   and `tasks` (R3, migration v20, see F). Import: every parsed
   top-level frontmatter key that `core-llm-wiki` does not map to a
   dedicated column or family (refinement 14b), stored as one JSON
   object. That includes spec-known OKF v0.3 keys with no column — e.g.
   `description` and the §10.2 Attested Computation keys (`runtime`,
   `parameters`, `computation`, `executor`, `attester`) — so an
   unmapped key a bundle carries survives the round-trip (R1, v0.3
   §4.1). What does not survive is listed, and reported, not silent
   (§B13): a value dropped for an anchor or alias (§A3e), and a mapped
   key whose value could not be read. A profile key with a value
   outside its vocabulary (`confidence`, `source_type`,
   `execution_status`) is coerced as it is today.

   The mapped set is **the union of the keys export emits and the keys
   import reads, per route** (refinement 22) — not only the keys
   `frontmatterToFact` / `frontmatterToTask` read, which would leak
   `id` (read in `parseOkfBundle`, `parseOkfBundle.ts:510`) and
   `entity_id` (emitted at `formatOkfBundle.ts:81`, `:124`; never read)
   into `okf_extra` on every re-import of our own export — the second
   one carrying the previous entity's id when a bundle is imported
   under a new one. One constant, shared by import and the profile
   docs:
   - *fact route:* `type`, `title`, `tags`, `timestamp`, `resource`,
     `id`, `entity_id`, `confidence`, `source_type`, `source_hash`,
     `created_at`, `updated_at`, `access_count`, `last_accessed_at`,
     `deleted_at`, `status`, `stale_after`, `generated`, `verified`,
     `sources`, `usage_window`, `valid_from`, `valid_to`,
     `superseded_by`, `superseded_at`, `prior_valid_to`,
     `source_pointer`, `derived_events`, `x-llm-wiki-lifecycle` (§B9);
   - *task route:* `type`, `title`, `timestamp`, `id`, `entity_id`,
     `status`, `execution_status`, `priority`, `created_at`,
     `updated_at`, `resolved_at`, `deleted_at`, `stale_after`,
     `generated`, `verified`, `sources`, `usage_window`.

   A fact-only key on a task-route concept (`tags`, `confidence`, …) is
   unmapped there and is kept as an extra. On export (refinements 39, 43), extras, nested extras
   and raw lines are written on `llm-wiki/3` only; `llm-wiki/1` and
   `/2` output is unchanged, which also keeps raw blocks away from
   readers that would hoist their indented lines. Export filters by
   the route's mapped-key constant, not by the keys it emitted for this
   row: a key of `okf_extra` or of the raw slot that is in the constant
   is never written, so a hand-built `okf_extra` cannot put `verified`
   or `valid_to` on the wire. The two reserved slots are never spread
   as keys, and the `generated` slot is written only inside a
   `generated` the builder emits (a row with an actor).

   Raw lines (refinement 15, §A3d). For an unmapped key the parser
   handed back unparsed, core stores its verbatim lines in a second
   reserved slot, `okf_extra["x-llm-wiki-raw"] = { "<key>": "<lines>" }`,
   and export passes them to the serializer as `rawBlocks` (§A7), after
   the builder's keys, skipping any whose key the builder emits. For a
   mapped key the parser handed back unparsed, the value is dropped and
   reported (§B13, reason from the parser's `issues`); the column takes
   the value it takes when the key is absent — with three exceptions,
   where absent would assert something the wire did not (refinement
   37): an unreadable `stale_after` stores `stale_after_raw =
   'unreadable'` (never fresh, §5.5); an unreadable `status` stores
   `lifecycle_status = 'unreadable'` (not `stable`, §5.4 — §B4's reads
   treat it as any unknown status); an unreadable `sources` still
   counts as present for the `# Citations` rule (§B5). A mapped key
   whose parsed value has the wrong type for its column (`title: [a]`,
   `usage_window: x`, `generated: "x"`) is dropped and reported
   (`wrong_type`). The slot name is ours to
   reserve: `x-llm-wiki-*` is this producer's namespace under §4.1. A
   wire key literally named `x-llm-wiki-raw` is never stored as an
   extra; it is dropped and reported. Nested extras have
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
   `verified` entries from stripping their inline extras. No value is
   stored as `null` in place of something the parser could not read:
   today's key-with-null result is replaced by §A3(d)/(e).
9. **`superseded_by` (§5.4, §6.2).** No schema change (temporal column
   exists since migration v13). Emission changes for llm-wiki/3 only:
   the successor is emitted as a **`/`-rooted bundle path**
   (`/entities/<entity>/facts/<id>.md`) — owner-approved with the form
   correction: a bare `entities/…` value would resolve from the concept
   file's own directory under §6 rule 3 and mis-resolve, so the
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

   **Wire status for ended validity (refinement 17, owner ruling Q3;
   root cause 11).** §5.4 gives `superseded_by` a meaning only beside
   `status: deprecated`, and a fact the host archived with `expire()`
   has no successor at all, so on `llm-wiki/3` the fact builder derives
   the wire `status` from validity:
   - `ended` = `valid_to != null && valid_to <= dump.generatedAt`. The
     dump carries its own instant (`ImportExportService.ts:77`), so the
     same dump always formats to the same bytes. A supersession or
     archive scheduled for a later instant is not ended: it exports
     with its stored status, and its `superseded_by` (when set) rides
     along, inert for a v0.3 reader until the status says deprecated.
   - When `ended` and the stored `lifecycle_status` is not
     `deprecated`: emit `status: deprecated` and
     `x-llm-wiki-lifecycle: <stored value>`.
   - Otherwise: emit the stored status and no `x-llm-wiki-lifecycle`.
     A hand-built dump whose `generatedAt` is not a finite number
     projects nothing.

   Import, v0.3 bundles: when the wire `status` is `deprecated` and
   `x-llm-wiki-lifecycle` is a non-empty string, the row's
   `lifecycle_status` is that string (under §B4's rules); the wire
   `deprecated` was the projection. When the wire `status` is anything
   else, it wins and the key is ignored — someone edited the status
   after export. The key is mapped (§B8) and never reaches `okf_extra`.
   The row's lifecycle is therefore never changed by an export and an
   import: a fact that was `stable` when superseded is `stable` again
   after the round-trip, and `reopen()` returns it to live as
   `stable`, not as a live fact marked deprecated. Tasks have no
   validity columns and no projection. `llm-wiki/1` and `/2` are
   unchanged.

   The reverse case stays as it is today and is documented (§E): a
   foreign concept with `status: deprecated` and no `valid_to` imports
   as `deprecated` and stays live in rule-12 terms — the engine does
   not derive validity from a wire status (Out of scope).

   A successor outside the dump (refinement 42). Exports leave out
   forgotten rows, so `superseded_by` can name an entry the dump does
   not hold. The `/`-rooted path is written only when the successor is
   in the dump; otherwise the stored value is written verbatim, and
   import stores a `superseded_by` that resolves to no concept verbatim
   too, so the id survives the round trip. On the wire that is a link
   with no target, which v0.3 §6 requires consumers to accept.
10. **Fixture + README.** New `packages/okf/fixtures/golden-v3/` (the
    content the Test plan's `golden-v3` line lists), `SHA256SUMS` drift
    guard, and a fixtures/README entry. `golden-v3` is serializer
    output, so it cannot hold the forms only another writer produces. A
    second fixture, `packages/okf/fixtures/edited-v3/`, holds one of our
    bundles as another tool would leave it (refinement 15): upstream's
    Appendix A `computations/revenue.md` frontmatter on a `facts/`
    file, a source titled `FP&A reporting handbook`, a scalar `tags`,
    a `1.10` extra, a folded two-line scalar, §5.4's and §5.5's
    commented lines, full-line comments, block-form
    `generated` / `verified` / `sources`, a `description: >` block
    scalar, a block nested past the bound, an anchor, a type-less file.
    It is an import fixture with pinned expected rows and parse report;
    its re-export is checked for content, not for byte equality with
    the input (block forms re-serialize as flow; raw lines are
    byte-equal). Both fixtures hold only validity that ended before the
    fixture date: §B9's projection compares against the dump's
    `generatedAt`, so a future-dated end in a fixture would change its
    bytes on the day it passed. The scheduled case is tested with an
    explicit `generatedAt`.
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

    The wire side of that comparison (refinement 24). On import,
    `generated.at` is read through `parseOkfTimestamp`, not through
    `parseFrontmatterTimestamp`'s `Date.parse`
    (`parseOkfBundle.ts:129-136`), which accepts an offset-less
    date-time and reads it in the importing machine's time zone — a form
    §5 calls invalid, and a result that differs by host. The legacy keys
    (`timestamp`, `updated_at`, `created_at`, …) keep
    `parseFrontmatterTimestamp`: they are not v0.3 timestamp keys.

    `generated` with `by` and no usable `at` (refinement 18, owner
    ruling Q4). The actor is kept, and `updated_at` takes today's
    fallback, now pinned by a test: `timestamp`, then the legacy
    `updated_at`, then import time. When it falls through to import
    time, every earlier `verified` event stops being current — the tier
    can only go down, which §13.1 calls the safe direction — and the
    next export writes that import time as `generated.at`: the instant
    the content entered this store, not an invented authoring date. A
    `generated` with no `by` is not a `generated` at all (§5.2 REQUIRED,
    §11.2 rule 3): no actor is stored and every event is current, as
    today.
12. **`importDump` forwards and checks the new fields (refinement
    23).** `importDump` rebuilds each fact and task field by field
    (`ImportExportService.ts:495-520`, `:612-628`) — "forwarded as-is" —
    so a field it does not name is dropped. `okf_extra` and
    `stale_after_raw` join both lists. Both arrive from a file anyone
    can write, as does `bundleMetadata`, so these checks run before a write, and a drop emits a content-free
    diagnostic (ids and a reason slug, never the value), following `source_pointer_invalid`
    (`ImportExportService.ts:460`):
    - `okf_extra` must be a plain JSON object, with `generated` and
      `x-llm-wiki-raw`, when present, plain objects too (the raw slot's
      values strings). Anything else is stored as NULL —
      `okf_extra_invalid`, reason `not_object`. Export would otherwise
      spread a string into index keys.
    - Serialized, `okf_extra` is at most 16,000 characters — twice
      `IMPORT_BODY_MAX` (`ImportExportService.ts:23`). Over the cap the
      column is stored as NULL — `okf_extra_invalid`, reason
      `too_large`. A JSON object cannot be clipped the way a body is.
    - `bundleMetadata` takes the same two checks; on failure the key is
      not written — `okf_bundle_metadata_invalid`.
    - `stale_after_raw` must be a string, clipped to `IMPORT_TITLE_MAX`
      (`ImportExportService.ts:22`); a non-string, non-null value is
      kept as its string form or compact JSON text, clipped the same
      way — dropping it would read as fresh (refinement 49). The
      mutual-exclusion rule of §B3 is applied here as well: a row with a
      finite `stale_after` stores no raw value.
    - Every value in `okf_extra` and `bundleMetadata` must be one the
      serializer can write (§A3c's bound); otherwise the field is
      stored as NULL — reason `not_serializable` — so export can never
      throw on a stored extra (refinement 36).
    - Each `x-llm-wiki-raw` entry must be what a parse would have
      stored: its key is not in the route's mapped-key constant, its
      first line starts with that key and a colon, every later line is
      blank or starts with whitespace, and it passes §A3(e)'s test.
      Otherwise the entry alone is dropped — `okf_extra_invalid`,
      reason `raw_block_invalid` (refinement 39).
    - `lifecycle_status` follows §B4: empty or `null` is `stable`, a
      non-string is stored as its string form.
    - An invalid `bundleMetadata` is treated as absent, so with
      `merge: false` the stored key is deleted (§D).

    Both diagnostics are `warn`, registered beside the existing import
    codes (`utils/diagnostics.ts:67`, `:131`; the union at
    `types.ts:1035`) and listed in the diagnostics guide (§E).
13. **One parse report (refinement 31; rule 6).** `parseOkfBundle` has
    no diagnostic channel; it reports through its result, as
    `dropped_pointer_values` does (`types.ts:1339-1351`). `MemoryDump`
    gains an optional `okf_parse_report`, present only when it has
    entries, export-only like its neighbor (`importDump` ignores it):
    - `skippedFiles: Array<{ path: string; reason: string }>` — a
      type-less file in a v0.3 bundle (`no_type`, §B6);
    - `droppedValues: Array<{ path: string; key: string; reason: string }>`
      — a value the parser could not read on a mapped key, a value
      dropped for an anchor or alias, the reserved `x-llm-wiki-raw`
      wire key, a non-scalar `status` (§B4), and `sources` entries
      ignored for a missing `resource` (one entry per concept, the
      count in the reason: `sources_entry_invalid:<n>`).

    Added by refinement 40. `skippedFiles` also lists a file outside
    the path allow-list (`path_not_allowed`) — the whole of a foreign
    bundle, which today imports as nothing without a word — capped at
    100 entries, with `skippedFilesOmitted` holding the rest as a
    count. `droppedValues` is keyed by bundle path, so it covers the
    root `index.md` too, and also lists: a mapped key with a
    wrong-typed value (`wrong_type`); `verified` entries without `by`
    or `at` (`verified_entry_invalid:<n>`); a `generated` with no `by`
    (`generated_without_by`); and `x-llm-wiki-lifecycle` on a bundle
    where it is not restored (`not_applicable`). Not reported, as
    today: a profile key coerced into its vocabulary (§B8).

    It carries bundle paths, key names and reason slugs — never a
    value. `dropped_pointer_values` keeps its shape and its two
    reasons.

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

   The limit this leaves (refinement 18, owner ruling Q4). A
   host-authored row with no actor exports without `generated`, so a
   host that rewrites its own human-verified fact keeps
   `human-reviewed`: nothing on the wire says the text changed.
   `remember()` takes no actor (`RememberService.ts` never reads one),
   so the remedy is `setGeneratedBy` (`WikiMemory.ts:1625`), once per
   fact; it leaves `updated_at` alone, and from then on the row's
   `updated_at` is its `generated.at` and a host rewrite de-currents
   older verifications. §E documents it; the Problem section says so.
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
   A byte-identical re-upsert leaves `updated_at` and `generated_by`
   as they were, so a resync or replayed write can never falsely
   de-current a human verification (§5.3). That is the whole
   guarantee (refinement 27): the rest of the SET clause still runs —
   `access_count`, `last_accessed_at`, `deleted_at`, `okf_type`, the
   source columns, and `embedding = NULL` (`EntryRepository.ts:303-321`)
   — and the outbox event is still published. One dependency is
   recorded here because this rule creates it: the `hasChanged` queries
   pick each `source_ref`'s winning row by `updated_at DESC`
   (`EntryRepository.ts:1474-1477`), and refinement 9 lets
   `source_hash` change on a row whose `updated_at` stays put. No
   shipped path does that today (refinement 9's survey); the plan adds
   the note beside that comment, and a caller that ever re-hashes a row
   in place through `upsert` must be checked against it. A rewrite with a real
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
   in both `upsertForImport`s, INSERT-only in both `upsert`s. One
   consequence is stated rather than hidden (§E): after the librarian
   rewrites an imported fact in place, an extra that described the old
   text — a `description`, say — is still there. §4.1 asks a producer
   to keep the keys it does not know, and the engine does not know what
   they say.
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

5. **A verification recorded with the write it verifies is current by
   construction (refinement 32).** `groundingOutcome` stamps its event
   with the pass's `now` (`utils/grounding.ts:107`), and `upsert` then
   binds its own, later `Date.now()` as `updated_at`
   (`EntryRepository.ts:259`), so on every grounded engine write
   `verified.at < updated_at`. Today those rows carry no actor, every
   event is current, and they read `machine-confirmed`. With §C1's
   stamp and nothing else they would read `unverified`. The rule: an
   engine write and the verification it carries share one instant —
   the write's. `EntryRepository.upsert` and `TaskRepository.upsert`
   take an optional internal `at` and bind it as `updated_at` in place
   of their own clock read; a write that carries a same-pass
   verification reads the clock once at the write, passes it, and uses
   it for the event's `at` and for `last_verified_at`. The currency
   test is `>=` (§A2), so equal instants are current. Heal calls the
   model between its pass start and its write: the shared instant is
   the write's, so a human verification made during the model call is
   not carried past the rewrite. When §C2's gate leaves `updated_at`
   alone, the newer event is current by ordinary comparison. The sites
   are the librarian, heal and ingest grounding writes; the plan lists
   each from `groundingOutcome`'s callers.

DAO discipline (v0.2 design §8,
`docs/superpowers/specs/2026-08-14-okf-v02-upgrade-design.md` — the
table lives there, not in the profile doc; the new line below is
recorded in profile §13 and the legacy design is not edited): this is a
*knowledge-content* write, so touching `generated_by` alongside the
`updated_at` bump is allowed. The discipline table gains a row:
content-write upserts MAY fill `generated_by` when NULL; trust /
provenance / lifecycle / freshness writes (`okf-trust-writes.ts`) still
never touch `updated_at`, and only `setGeneratedBy` — the host's
explicit actor write — touches `generated_by` (refinement 29).
`writeOkfTrust`'s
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

### E. Documentation — the profile, the docs site, the READMEs

Section numbers in this subsection are `docs/okf-profile.md`'s own, not
upstream's.

`docs/okf-profile.md`:

- New **§13 "llm-wiki/3 — OKF v0.3 conformance"**: the consumer-rule
  changes (B2–B6), the passthrough contract (B7–B8, with the
  mapped-key list made explicit so "unmapped" is decidable, and the two
  reserved `okf_extra` slots), the `generated_by` stamping rule (C),
  `superseded_by` path-form emission and the wire `status` projection
  with `x-llm-wiki-lifecycle` (B9), the superseded_by-is-our-entry-id
  deviation note for /1 and /2, and the extension-key policy: our
  profile-defined keys keep their names (renaming to `x-llm-wiki-*`
  would break every /1 and /2 reader); a *new* custom key uses the
  `x-llm-wiki-*` form (§4.1) — `x-llm-wiki-lifecycle` is the first.
  §13 also states the limits, each in a sentence a host can act on:
  - *Actor-less host facts keep sticky trust.* The remedy is
    `setGeneratedBy` (§C1).
  - *What `excludeDrafts` hides.* Any status other than `stable` or
    `deprecated`; `lint().unknownStatus` counts them and
    `setLifecycleStatus` clears one (§B4).
  - *The parser's bound.* One level of block structure; what lies past
    it is kept as raw lines for an unmapped key and dropped with a
    report for a mapped one; anchors and aliases are never kept (§A3).
  - *Extras outlive a rewrite.* An extra that described the old text
    stays after an in-place engine rewrite (§C3).
  - *A foreign `status: deprecated` does not end validity* (§B9).
  - *Identical `upsertGraph` replays still advance `generated.at`* for
    rows that carry an actor (§C2, refinement 10).
- New **§14 "v0.2 → v0.3 migration cheat-sheet"**: per-key table
  (path resolution, trust currency, stale_after forms, status vocabulary,
  bundle metadata, extension keys), and the note for mixed fleets from
  §F: export with `profile: 'llm-wiki/2'` for a reader older than this
  release.
- §8 "Frontmatter YAML subset" and §11.4: rewritten to the §A3 grammar
  — comments, indentation, the one bounded block level, the raw-line
  hand-back. The §11.4 sentence that a block list of flow mappings
  "cannot round-trip" is replaced: it is read; export still writes the
  single-line flow form.
- §11.6: the passthrough deferral it records is closed by this profile
  — the entry is updated, not deleted (history stays). §5's and §9's
  "unknown keys preserved" lines become true and stay as written.
- §9: the fidelity table gains rows for unknown keys, bundle metadata
  and raw lines; the fixtures paragraph names `golden-v3` and
  `edited-v3`.
- Changelog entry: `llm-wiki/3 (2026-12-03): v0.3 conformance; unknown-key
  and bundle-metadata passthrough; trust tiers from current events only;
  wider frontmatter parser.`

The docs site and READMEs (refinement 28; owner ruling 2026-11-11 —
docs describe the latest version and change in the behavior PR):

- `apps/docs/src/content/docs/guides/okf.md` — the default profile
  (line 10), the detection table (lines 57-59), the task `status` rule,
  the "v0.2 zip bundles" paragraph (lines 144-146); new passages on
  passthrough, the parse report and the limits above.
- `apps/docs/src/content/docs/concepts/trust-and-provenance.md` — line
  19's "`human:*` verifiers give the `human-reviewed` trust tier"
  becomes the currency rule; line 17's status values gain the unknown
  case and what `excludeDrafts` does with it.
- `apps/docs/src/content/docs/reference/types.md` (`lifecycle_status`,
  line 30; `okf_extra`, `stale_after_raw`, `WikiLintReport.unknownStatus`,
  `okf_parse_report`) and `reference/wiki-memory.md` (lines 52, 145,
  147: `trustTier`, `promoteDraft`, the trust setters).
- `apps/docs/src/content/docs/guides/diagnostics.md` — the two new
  import codes (§B12); `guides/drafts-and-grounding.md` — the
  `excludeDrafts` definition.
- `apps/docs/src/content/docs/packages/core-okf.md` — new helpers, and
  the upstream link (line 10 points at the frozen
  `GoogleCloudPlatform/knowledge-catalog` copy).
- `README.md` (line 22, which links the same frozen copy and says
  v0.2; line 74), `packages/core/README.md` (lines 24, 60),
  `packages/schema-software-org/README.md` (line 181),
  `packages/okf/README.md` (§B10).
- `packages/core/package.json` — the description names "OKF v0.2
  (llm-wiki/2) conformance" (description only — never a `version`
  field).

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

The Rust pin moves with it (refinement 33):
`crates/graphrag-core/src/schema_check.rs` sets
`REQUIRED_SCHEMA_VERSION = 20` and its comment, or
`tests/schema_parity.rs` fails the `rust-test` CI job. One constant; no
toolchain or `Cargo.lock` change.

Release shape (R2): `feat(okf):` minor for `@equationalapplications/core-okf`
(new helpers, parser options, metadata surface — all additive;
`deriveTrustTier`'s second parameter is optional and source-compatible),
`feat(core):` minor for `@equationalapplications/core-llm-wiki` (additive
migration + conformance behavior fixes). No `feat!`, no `BREAKING CHANGE`
footer. Other packages: no API change (semantic-release writes the
same version into every package). `formatOkfBundle` default
flips to `okf_version: "0.3"` + `profile: llm-wiki/3`; the v0.1/v0.2
export paths remain available via `options.profile` unchanged, and the
deliberate `timestamp` back-compat duplicate keeps riding along for
v0.1-only readers (same rationale as the v0.2 flip).

Release-shape notes (refinement 30). R2 stands — these are the things a
host should read before upgrading, and they go in the release PR body
and profile §14, not in a `BREAKING CHANGE` footer:

- *Existing stores can read lower trust tiers after upgrade.* Read-time
  currency keys on `generated.at` (§A2/§B11): rows that carry an actor and
  whose human verifications predate their `updated_at` — including bumps
  from pre-v0.3 resync upserts or a maintenance downgrade — now read
  `unverified` where they used to read `human-reviewed`. No backfill runs
  (§D); re-verify the row (or `setGeneratedBy`, §13.5) to re-current it.
- *Facts with out-of-vocabulary statuses drop out of search and walks.*
  Pre-v0.3 imports stored `lifecycle_status` as given, so existing stores
  may hold `"Stable"` or `"wip"`: after upgrade those facts pass no
  `excludeDrafts` read (§B4) and vanish from search and graph walks.
  `lint().unknownStatus` lists them; the fix is
  `setLifecycleStatus(id, entityId, 'stable')` per fact.

- *A wider output type.* `WikiFact.lifecycle_status` and
  `WikiTask.lifecycle_status` (`types.ts:657`, `:726`) gain
  `(string & {})`. Host TypeScript that switches exhaustively over the
  three values stops compiling until it adds a default arm. Runtime is
  unaffected, and the input types do not widen (§B4).
- *Fixes that change results.* `isStaleAfter` on unparseable input
  (§A1), trust tiers that pass `generated.at` (§A2), `excludeDrafts`
  for unknown statuses (§B4), and the parser's reading of comments and
  nested lines (§A3) each change what a caller sees, in the direction
  the upstream text requires. `WikiLintReport` gains a field
  (`unknownStatus`).
- *A core older than this release reading an `llm-wiki/3` bundle.* It
  has no 0.3 branch, so it drops the entity summary (`summaryEligible`,
  `parseOkfBundle.ts:494`), stores a path-form `superseded_by` as if it
  were an entry id, and keeps a projected `status: deprecated` as the
  row's lifecycle, with no restore. It also reads the indented lines
  of a raw block (§B8) as top-level keys, last key wins, and drops a
  date-time `stale_after` to NULL (`parseOkfBundle.ts:144-146`), which
  reads as never stale. Nothing fails loudly. A host that
  exports for such a reader — Curated Thoughts pins an exact core
  version — passes `profile: 'llm-wiki/2'` until the reader is
  upgraded. The export default still flips: a host that never set the
  option gets the current profile, as it did at the v0.2 flip.

## Files touched

- `packages/okf/src/frontmatter.ts` — the parser of §A3 (comments, indentation, one bounded block level, `raw` and `issues` on the result; no more key-with-null); `serializeFrontmatter`'s `rawBlocks` option (§A7)
- `packages/okf/src/concept.ts` — `parseConcept` passes `raw` and `issues` through; `buildConceptDocument` takes the serializer option
- `packages/okf/src/v02-helpers.ts` — `deriveTrustTier` second parameter; `parseStaleAfter` refactor onto `parseOkfTimestamp`; conformant `isStaleAfter` (§A1); `latestVerified` / `formatVerifiedJson` on `parseOkfTimestamp`; `parseSourcesFlexible` (§A4)
- `packages/okf/src/v03-helpers.ts` *(new)* — `parseOkfTimestamp`
- `packages/okf/src/index-md.ts` — root-index metadata parse/emit
- `packages/okf/src/types.ts` — v0.3 surface, index signatures on nested families
- `packages/okf/src/index.ts` — exports
- `packages/okf/fixtures/golden-v3/**`, `fixtures/edited-v3/**`, `fixtures/SHA256SUMS`, `fixtures/README.md`
- `packages/okf/README.md`, `packages/okf/package.json` (description only — never a `version` field)
- `packages/core/src/db/schema.ts`, `packages/core/src/db/migrations.ts` — migration v20, both places
- `packages/core/src/types.ts` — `WikiFact`/`WikiTask` widening, `bundleMetadata` on the dump's entity object plus the optional top-level override, `okf_extra`/`stale_after_raw` fields, `MemoryDump.okf_parse_report` (§B13), `WikiLintReport.unknownStatus` and the `excludeDrafts` doc comments (§B4), the two diagnostic codes (§B12)
- `packages/core/src/utils/diagnostics.ts` — severity and text for `okf_extra_invalid`, `okf_bundle_metadata_invalid`
- `packages/core/src/repositories/EntryRepository.ts`, `TaskRepository.ts` — hydration (`stale_after_raw`, `okf_extra`, `generatedAt` into `deriveTrustTier`), upsert COALESCE gated on `title`/`body`/`tags`/`confidence` (§C2); heal downgrades stamp and skip already-tentative rows (§C4); the `excludeDrafts` predicate in `findRecentByEntityIds` and `findDraftIdsByEntityIds` (§B4); the `hasChanged` note (§C2)
- `packages/core/src/repositories/EdgeRepository.ts` — the `excludeDrafts` predicate in `getNeighborhood` (§B4)
- `packages/core/src/repositories/LintRepository.ts`, `packages/core/src/services/LintService.ts` — the `unknownStatus` count (§B4); the typed-fact scan is not touched
- `packages/core/src/services/PromptService.ts` — heal grounding-corpus membership (§B4)
- `packages/core/src/repositories/MetadataRepository.ts` — `bundleMetadataMetaKey(entityId)` → `okf_bundle_metadata:${entityId}` in `{prefix}meta` (§B7)
- `packages/core/src/services/MaintenanceService.ts` — `forget({ clearAll })` wipe list gains the key (§D)
- `packages/core/src/services/ImportExportService.ts` — import sets/deletes the bundle-metadata key on the summary's rule and export reads it (§B7, §D); the fact and task rebuilds forward `okf_extra` and `stale_after_raw`, with the checks and diagnostics of §B12
- `packages/core/src/db/okf-trust-writes.ts` — extras-preserving trust append (C landmine); `setStaleAfter` clears the raw column (§B3)
- `packages/core/src/utils/parseOkfBundle.ts` — detection, one path resolver for body and `log.md` links (v0.3 strict; legacy pre-matches gated to ≤0.2), stale_after/status/tags, `parseSourcesFlexible` on both routes, `generated.at` through `parseOkfTimestamp`, `okf_extra` = every unmapped key plus the raw-line slot (one mapped-key constant, emitted ∪ read), `x-llm-wiki-lifecycle` restore, per-entity bundle metadata, v0.3 type-less skip in both passes, the parse report
- `packages/core/src/utils/formatOkfBundle.ts` — default flip, metadata emission, `stale_after` at stored precision and raw emission, superseded_by path form and the wire `status` projection (v3), extras and raw-line re-emission, the empty-`okf_type` fallback in all four builders
- `packages/core/src/services/` — generated_by stamping at the content-write sites (C1), including the internal authorship flag on `IngestionService.upsertGraphCore` and the two librarian task inserts
- `crates/graphrag-core/src/schema_check.rs` — `REQUIRED_SCHEMA_VERSION` 19 → 20 (§F)
- `docs/okf-profile.md` — §13, §14, §8, §9, §11.4, §11.6, changelog (§E)
- `apps/docs/src/content/docs/` — `guides/okf.md`, `guides/diagnostics.md`, `guides/drafts-and-grounding.md`, `concepts/trust-and-provenance.md`, `reference/types.md`, `reference/wiki-memory.md`, `packages/core-okf.md` (§E)
- `README.md`, `packages/core/README.md`, `packages/schema-software-org/README.md`, `packages/core/package.json` (description only) (§E)
- Tests: `packages/okf/__tests__/v03-helpers.test.ts` *(new)*, `v02-helpers.test.ts`, `index-md.test.ts`, `frontmatter.test.ts`, `v02-frontmatter.test.ts`, `concept.test.ts`; `packages/core/__tests__/okfProfileConformance.test.ts`, `okfVersionInterop.test.ts`, `parseOkfBundleV2.test.ts` / new `parseOkfBundleV3.test.ts`, `formatOkfBundleV2.test.ts` / new `formatOkfBundleV3.test.ts`, `daoDiscipline.test.ts`, `okfTrustWrites.test.ts`, `draftRepository.test.ts`, `repositories/EdgeRepository.test.ts`, `lint.test.ts`, `groundingPrompt.test.ts`, and an erase-coverage test

## Test plan

**core-okf unit (new + extended):**
- `parseOkfTimestamp`: date-only (UTC midnight, calendar-invalid rejected), `…Z`, `…+05:30`, fractional seconds, offset-less datetime rejected, garbage rejected, quoted-vs-native equivalence.
- `deriveTrustTier(verified, generatedAt)`: current human ⇒ human-reviewed; pre-rewrite human + post-rewrite process ⇒ machine-confirmed (the §5.3 example); 1-arg calls reproduce today's sticky results exactly (R2 regression; #510 amendment: corrupt non-object elements/bare non-objects are the deliberate exception — they read `unverified`, see §A2 item 2); unparseable event `at` ignored for tiering; bare mapping accepted.
- `buildRootIndexMd`/`parseRootIndexMd` metadata round-trip, including `x-` keys.
- `isStaleAfter` (§A1): `null`, `''` and whitespace are not stale; a date, an offset date-time and a finite number compare; `'garbage'`, an offset-less date-time and `NaN` are stale.
- Parser (§A3), one case per rule: a full-line comment is skipped; `status: stable   # note` reads `stable`; `"2026-12-31T00:00:00Z"   # note` reads the quoted value; `https://x/y#frag` and a quoted `"a # b"` keep their `#`; an indented `resource:` under `sources:` or `executor:` never sets the top-level `resource` or `title`; a block mapping, a block list of flow mappings, and a block list of block mappings each parse to the same value as their flow form; a block scalar, a block nested past the bound and a multi-line flow collection come back in `raw` with an `issues` entry and no `frontmatter` key; an anchor or alias comes back in `issues` only, never in `raw`.
- Parser, the real file (root cause 8): upstream's Appendix A `computations/revenue.md` parses with its own `title` and no top-level `resource`, `status: stable`, a parseable `stale_after`, two `sources` mappings, `executor` and `attester` as mappings, `parameters` as a list of one mapping, and no hoisted keys.
- Parser regression: every frontmatter block in golden-v1, golden-v2 and legacy-profile-0 parses to the value it parses to today.
- `serializeFrontmatter` with `rawBlocks` writes the lines verbatim before the closing `---`; without the option the output is byte-identical to today's (§A7).
- `parseSourcesFlexible` (§A4): a bare mapping is one source; a string entry and an entry without `resource` are ignored and counted.

**core conformance + interop:**
- `golden-v3` round-trip: lossless across the fidelity table — extras (top-level and nested), bundle metadata, `/`-rooted and relative links producing identical edges, unknown status, unparseable + RFC 3339 stale_after, deprecated concept with `superseded_by` path, `team:` verifier, an ended supersession and an `expire()` archive exported as `status: deprecated` with `x-llm-wiki-lifecycle`.
- `edited-v3` import (§B10): the pinned rows and parse report — own `title` and `resource` intact, comments stripped, block-form `generated` / `verified` / `sources` read, the block scalar and the over-deep block kept as raw lines and re-exported byte-equal, the anchor value and the type-less file reported and absent.
- Detection branches: explicit llm-wiki/3, version-only 0.3, unknown-profile 0.3, and each existing branch unchanged (regression).
- §12.1 fallback: a v0.2 bundle's bare path that misses file-dir resolution resolves from bundle root; a v0.3 bundle's miss does **not** (spec limits the fallback to earlier versions).
- v0.3 strictness (§B2, refinement 14f): in a v0.3 bundle, an entity-relative bare link (`facts/x.md` from `entities/e/facts/f.md`) and a bare full-path link (`entities/e/facts/x.md`) produce no edge, while the `/`-rooted and file-relative forms do; the same links in a v0.2 bundle resolve exactly as today.
- Passthrough breadth (§B8, refinement 14b): a concept carrying `description`, the §10.2 Attested Computation keys and an `x-` key keeps all of them through import → export, in flow form and in upstream's block form; no mapped key lands in `okf_extra` — `id` and `entity_id` included, on both routes (refinement 22) — and an extra cannot shadow a mapped key on export. Importing a bundle under a different `entityId` stores no trace of the old id in `okf_extra`.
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
- Unknown status and `excludeDrafts` (§B4, refinement 16): a live fact with `status: wip` is returned by a default read with its raw value, and is absent from the recency read, scored search, graph traversal and the heal grounding corpus when `excludeDrafts` is on; `deprecated` still passes; `lint().unknownStatus` counts it and `drafts` does not; the lint typed-fact scan still includes it; `setLifecycleStatus(…, 'stable')` brings it back; `status: ""` and `status: null` import as `stable`.
- Wire status projection (§B9, refinement 17): a `stable` fact superseded in the past exports `status: deprecated` + `x-llm-wiki-lifecycle: stable` + the `/`-rooted `superseded_by`, re-imports as `stable`, and `reopen()` leaves it live and `stable`; an `expire()` archive exports the same pair with no `superseded_by` and re-imports as `stable`; a supersession scheduled after `dump.generatedAt` exports its stored status; a stored `deprecated` exports without the key; a bundle whose `status` was edited to `stable` beside a leftover key imports as `stable`; the same dump formats to the same bytes twice; `llm-wiki/2` output is unchanged.
- `stale_after` precision (§B3, refinement 19): `2026-09-23T18:00:00Z` imports to that instant and re-exports as a date-time; `2026-09-23` re-exports as a date; `llm-wiki/2` still writes the date form.
- Type-less files (§B6, refinement 21): in a v0.3 bundle the file is skipped, no link resolves to it, and the parse report lists its path; in a v0.2 bundle it imports as today; a stored row with `okf_type = ''` exports `type: fact` (or `task`) in every profile and survives a v0.3 round-trip.
- `sources` forms (§B5, refinement 26): a bare-mapping `sources` imports as one source on both routes; an entry without `resource` is ignored and counted in the parse report; `sources: []` still suppresses the `# Citations` fallback.
- `log.md` links (§B2, refinement 25): a `/entities/e/facts/x.md` log link sets `related_entry_id`; in a v0.3 bundle `/facts/x.md` sets none, in a body link and in a log link; in a v0.2 bundle every link that resolves today resolves to the same target, `/facts/x.md` in a log link included (refinement 41).
- `generated.at` on import (§B11, refinements 18 and 24): an offset-less `generated.at` is not used and the fallback applies, with the same result under two `TZ` settings; `generated: { by: x }` with a `timestamp` takes the timestamp; with neither it takes import time, keeps the actor, and reads `machine-confirmed` or `unverified`, never `human-reviewed`, for an earlier human verification; a `generated` with no `by` stores no actor.
- `importDump` checks (§B12, refinement 23): `okf_extra` and `stale_after_raw` survive `exportDump` → `importDump` for facts and tasks; an `okf_extra` that is a string, an array, or over 16,000 characters is stored as NULL with one `okf_extra_invalid` diagnostic naming the id and the reason and no part of the value; the same for `bundleMetadata` and `okf_bundle_metadata_invalid`; a row with both a finite `stale_after` and a raw value stores no raw value.
- Parse report (§B13): present only when it has entries; `importDump` ignores it; no entry carries a value.
- Actor-less host facts (§C1, refinement 18): a human-verified `remember()` fact rewritten by the host stays `human-reviewed`; after one `setGeneratedBy`, `updated_at` is unchanged and the tier follows the currency rule; a later host rewrite de-currents the verification.
- Same-pass verification (§C5, refinement 32): a grounded librarian fact, a grounded ingest fact and a healed fact each carry `process:llm-wiki`, read `machine-confirmed`, and still do after export → import; a human verification made before a heal rewrite is not current after it.
- v0.1 tasks (§B4, refinement 34): the golden-v1 and legacy-profile-0 task with `status: pending` imports with `lifecycle_status: 'stable'` and execution `pending`; a v0.2 task with `status: pending` and no `execution_status` does the same.
- `&` and `*` as data (§A3e, refinement 35): a source titled `FP&A reporting handbook` and an extra `{ note: Q&A }` survive `formatOkfBundle` → `parseOkfBundle`; `title: R&D notes` reads whole; `&a` and `*a` at the start of a node are still rejected.
- Serializer bound (§A3c, §B12, refinement 36): a block line `x: { a: { b: 1 } }` comes back raw; an `okf_extra` holding a value nested past the bound is stored as NULL with `not_serializable`, and export does not throw.
- Unreadable mapped keys (§B8, refinement 37): a block-scalar `stale_after` reads stale; a block-scalar `status` is excluded by `excludeDrafts` and counted by `lint().unknownStatus`; an unreadable `sources` does not trigger the `# Citations` fallback; `stale_after: 42` reads stale.
- Multi-line and inexact scalars (§A3, refinements 38, 48): a folded two-line `x-note` round-trips byte-equal and a folded `title` is dropped and reported; `x-id: 1234567890123456789` and `x-v: 1.10` re-export with the same text.
- Export filter and profiles (§B8, refinements 39, 43): a hand-built `okf_extra` with a `verified` key writes no `verified`; a raw block with an unindented second line is dropped with `raw_block_invalid`; `llm-wiki/2` output for a row with extras is unchanged; a wire key named `x-llm-wiki-raw` is dropped and reported.
- `# Citations` gate (§B5): the fallback fires on a v0.2 bundle and not on a v0.3 bundle.
- `superseded_by` outside the dump (§B9, refinement 42): the stored id is written verbatim and is the stored value after re-import.
- Root index (§A5, refinement 44): the stored metadata holds no `type` key and a re-exported root index gains none; a root `description: >` round-trips byte-equal.
- Remaining gaps closed (refinement 46): a bundle declaring `okf_version: "0.4"` is read by the v0.3 rules; a list `status` is stored as JSON text and reported; `latestVerified` ignores an offset-less `at`; an in-place engine `upsert` leaves `okf_extra` and `stale_after_raw` as they were (§C3); the outbox payload of a gated upsert carries the persisted `updated_at` and `generated_by` (§C2); a path outside the allow-list appears in `skippedFiles` and the 101st is counted, not listed (§B13).
- Rust pin (§F): `cargo test` in `crates/graphrag-core` passes with the migration at v20.
- Golden-v1, golden-v2, legacy-profile-0 fixtures byte-unchanged and passing (regression guard).

## Out of scope (explicitly)

- Attested Computation runtime (executor/attester/receipts) — the consumer flow of v0.3 §10.5 is informative and no runtime is built. The §10.2 contract fields now pass through `okf_extra` (§B8), so only the runtime stays deferred. The engine never shows a value as attested, so §10.2's MUST NOT is met by construction.
- A general YAML parser. §A3 stops at one bounded block level; block scalars, deeper nesting and multi-line flow are carried as raw lines, not parsed, and anchors, aliases and tags stay banned.
- Deriving engine validity from a foreign `status: deprecated` (§B9): it imports as a lifecycle value and the row stays live.
- A host-level default actor for `remember()` and `upsertGraph` writes (§C1). `setGeneratedBy` is the remedy this cycle; a config option is a separate spec if a host asks for one.
- Edges from `superseded_by` (§6.4) and read-side "follow the successor" filtering.
- `okf_version` negotiation (upstream defines no negotiation protocol).
- The `crates/graphrag-core` Rust parity port of `deriveTrustTier`/stale logic — unused experiment; only its schema pin moves (§F); its parity comment goes stale, noted for a future cleanup of that crate.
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
- Finalized: commit `f097ae8ef3`, 2026-11-18T16:59Z — the draft marker
  was dropped ("**Version 0.3**"). One minute later `527e81aff5`
  removed the sentence defining the RFC 2119 key words and changed
  nothing else; it is the head of `SPEC.md` (checked 2026-12-03).
- The former homes are deprecated as of 2026-11-18:
  `GoogleCloudPlatform/open-knowledge-format` (commit `8a8ff87bfd`,
  README warning pointing at the new org) and the frozen
  `GoogleCloudPlatform/knowledge-catalog` copy (commit `62651738da`,
  2026-08-21).
- No git tags or GitHub releases exist upstream, so the commit SHAs are
  the citation (R5). **2026-11-18 is both the in-repo finalization date
  and the announcement date** (corrected in the third review,
  refinement 29): the Google Cloud blog post "Introducing OKF v0.3",
  `https://cloud.google.com/blog/products/data-analytics/introducing-okf-v0-3`,
  is dated 2026-11-18 and names the version (fetched 2026-12-03). Its
  "read the spec" link still points at the deprecated
  `GoogleCloudPlatform` repository. The earlier draft of this section
  said no such post was found. The annotated guide at
  `https://okf.md/spec/` (§12 for v0.2, §13 for v0.3) is a reading aid,
  not the normative text.
- `skills/okf-generate` and `skills/okf-consume` exist in the canonical
  repo tree (verified 2026-12-03).

Implementation reference: commit `527e81aff5` (the head of the
finalized text) is normative for plan and implementation; every quote
in this spec was checked against it on 2026-12-03. Two section numbers
used in the earlier refinements are corrected by refinement 29 and left
as written in the trail: the Attested Computation contract keys are
defined in §10.2 (§10.5 is the informative consumer flow), and the
three resolution rules are in §6 (§6.2 lists the path fields and the
v0.2 compatibility fallback). The profile-doc mapped-key list is the
keys `core-llm-wiki` maps to a dedicated column or family (§B8); every
other parsed key is preserved in `okf_extra`, spec-known or not — e.g.
`description` and the §10.2 Attested Computation keys (refinement 14b,
owner ruling 2026-12-03; it supersedes the earlier "upstream keys +
profile-defined keys" wording, which would have dropped spec-known keys
that have no column).
