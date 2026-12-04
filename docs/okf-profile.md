# The llm-wiki OKF Profile, Version 1

**Status:** Normative
**Profile identifier:** `llm-wiki/1`
**Builds on:** [Open Knowledge Format (OKF) v0.1](https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf)
**Reference implementation:** [`@equationalapplications/core-okf`](../packages/okf) (primitives) and [`@equationalapplications/core-llm-wiki`](../packages/core) (`formatOkfBundle` / `parseOkfBundle`)
**Design record:** `docs/superpowers/specs/2026-07-05-okf-profile-design.md`

This document defines how llm-wiki memory — entities, facts, tasks, graph edges, and episodic events — is serialized to and parsed from an OKF bundle. It is the interoperability contract between every producer and consumer in the ecosystem, currently Clanker (TypeScript, via `expo-llm-wiki`) and Curated Thoughts (Rust + TypeScript). A bundle that conforms to this profile MUST be readable by any conforming consumer regardless of which application produced it.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT, and MAY are to be interpreted as described in RFC 2119.

## 0. Versioning and Profile Detection

- The root `index.md` frontmatter MUST carry `okf_version: 0.1`. A producer claiming conformance to this profile MUST also carry `profile: llm-wiki/1` — without it, consumers are entitled to treat the bundle as legacy.
- Consumers MUST treat a bundle whose root index lacks a `profile` key as **profile 0 (legacy)**: no `## Related` sections, no event ids, no summary prose are expected, and the legacy fallbacks in §6–§8 apply.
- Versioning policy: additive changes (new optional frontmatter keys, new informative sections) stay within the same major profile version. Changes that alter the meaning of existing constructs or remove them require a major bump (`llm-wiki/2`). Consumers MUST accept unknown minor additions within a major version they support.

## 1. Bundle Layout

A bundle is a set of UTF-8 text files (usually zipped). The normative layout:

```text
index.md                                  # root catalog (REQUIRED)
entities/{entity-dir}/index.md            # per-entity catalog (REQUIRED per entity)
entities/{entity-dir}/log.md              # episodic event log (REQUIRED per entity; MAY be empty)
entities/{entity-dir}/facts/{concept}.md  # one file per fact (OPTIONAL)
entities/{entity-dir}/tasks/{concept}.md  # one file per task (OPTIONAL)
```

- Producers MUST NOT emit files outside this layout, with one exception: a `README.md` at bundle root MAY be added for human readers. Consumers MUST ignore any file that does not match the layout above — including bundle-root `README.md`, which naive concept-routing otherwise mis-parses as a fact (a real, reproduced bug; see §8).
- A bundle MAY contain multiple entities. Consumers that support only single-entity import MUST reject multi-entity bundles explicitly rather than silently merging entities.

## 2. Filename Grammar

Directory and concept filenames are **derived, not authoritative**. The authoritative identifiers are the `id` and `entity_id` values in frontmatter (§5). Consumers MUST NOT reconstruct ids from filenames.

- `{entity-dir}` = `sanitize(entity_id)`; `{concept}` = `sanitize(concept_id)`, where `sanitize` produces only characters in `[A-Za-z0-9._-]`, never begins with `.`, never ends with `.` or a space, is at most ~220 characters, avoids Windows reserved device names, and appends `-<16 lowercase hex chars>` (a hash of the original value) whenever the sanitized form differs from the original or collides with a reserved name. Concept filenames additionally MUST NOT be `index` or `log` (case-insensitive); the hash suffix rule applies.
- Because this alphabet contains no spaces or URL-significant characters, link paths (§4, §6, §7) do not require percent-encoding. Producers MUST emit link paths verbatim in this grammar. Consumers SHOULD percent-decode link paths defensively before resolving them, to tolerate foreign tools that encode conservatively.

## 3. Root `index.md`

```markdown
---
okf_version: 0.1
profile: llm-wiki/1
---

## Entities

* [{entity_id}](entities/{entity-dir}/index.md)
```

Entry titles are the raw `entity_id` (or a display name, if the producer has one); the link path is the derived directory. Consumers MUST discover entities by scanning `entities/*/index.md` paths, not by trusting the root index exclusively — the root index is a catalog, not an access-control list.

## 4. Entity `index.md`

```markdown
{summary prose — zero or more markdown blocks}

## Facts

* [{fact title}](facts/{concept}.md)

## Tasks

* [{task description}](tasks/{concept}.md)

[Event log](./log.md)
```

**Summary prose (new in profile 1):** everything from the top of the file (after optional frontmatter and an optional leading H1 title) up to the first `##` heading **or end-of-file** is the entity's summary. Producers SHOULD emit it when the entity has summary content (e.g. Curated Thoughts' entity summary); producers with no summary concept (e.g. Clanker) emit none and remain conformant. Consumers MUST preserve the summary block on round-trip: parse it into their entity-summary field if they have one, otherwise carry it through to re-export unchanged. The empty-state boundary is explicit: an entity with no facts and no tasks has no `##` sections, so the summary runs to EOF (or to the `[Event log]` link line, which consumers MUST NOT treat as summary content).

Section headings `## Facts` and `## Tasks` are normative strings. Absent sections mean zero items.

## 5. Concept Documents

A concept document is YAML frontmatter (§8 grammar) followed by a markdown body.

### 5.1 Fact files (`facts/*.md`)

| Key | Type | Required | Semantics |
|---|---|---|---|
| `type` | string | REQUIRED | `fact`, or a custom OKF type carried through from `okf_type` |
| `title` | string | REQUIRED | Human-readable fact title |
| `tags` | string list | OPTIONAL | Block-style list; `[]` when empty |
| `timestamp` | string | REQUIRED | ISO 8601 of last update (`updated_at`) |
| `resource` | string | OPTIONAL | Source reference (`source_ref`) |
| `id` | string | REQUIRED | Raw fact id — authoritative (§2) |
| `entity_id` | string | REQUIRED | Raw owning-entity id — authoritative |
| `confidence` | string | REQUIRED | `certain` \| `inferred` |
| `source_type` | string | REQUIRED | `immutable_document` \| `user_confirmed` \| `librarian_inferred` |
| `source_hash` | string \| null | OPTIONAL | Content hash of the source, when known |
| `created_at` | number | REQUIRED | Unix epoch **milliseconds** |
| `access_count` | number | OPTIONAL | Consumer MAY ignore |
| `last_accessed_at` | number \| null | OPTIONAL | Epoch ms; consumer MAY ignore |
| `deleted_at` | number \| null | OPTIONAL | Non-null = soft-deleted; consumers SHOULD preserve, MUST NOT resurrect as live |

**Body:** the fact content itself, verbatim markdown — excluding the `## Related` section (§6), which is edge data, not body content.

### 5.2 Task files (`tasks/*.md`)

| Key | Type | Required | Semantics |
|---|---|---|---|
| `type` | string | REQUIRED | `task`, or custom carried `okf_type` |
| `title` | string | REQUIRED | The task description |
| `timestamp` | string | REQUIRED | ISO 8601 of last update |
| `id` / `entity_id` | string | REQUIRED | Authoritative ids |
| `status` | string | REQUIRED | e.g. `pending`, `done`, `archived` (producer's vocabulary; consumers preserve verbatim) |
| `priority` | number | REQUIRED | Producer-defined ordering |
| `created_at` | number | REQUIRED | Epoch ms |
| `resolved_at` / `deleted_at` | number \| null | OPTIONAL | Epoch ms |

**Body:** empty in profile 1 (aside from `## Related`, §6). Consumers MUST tolerate non-empty task bodies from future or foreign producers; consumers that model task bodies SHOULD preserve them on round-trip, but consumers without a task-body field MAY drop them.

Unknown frontmatter keys in either file type MUST be preserved on round-trip where the consumer re-exports, and MUST NOT cause a parse failure.

## 6. Edges: the `## Related` Section

Graph edges are serialized inline in the source concept's file, as the **final** section of the document:

```markdown
## Related

- [{edge_type}](./{target-concept}.md)
- [{edge_type}](../tasks/{target-concept}.md)
```

- **Producers MUST emit** one list item per edge whose `source_id` is this concept, linking to the target concept's file by relative path (same directory: `./x.md`; cross-type within the entity: `../facts/x.md` or `../tasks/x.md`). Profile 1 edges are intra-entity: both endpoints belong to the same entity bundle. An edge whose target is absent from the bundle (dangling) MUST be skipped, not written broken.
- **Consumers MUST parse** the trailing `## Related` section into edges `(source_id, target_id, edge_type)` — resolving `target_id` via the target file's frontmatter `id`, never from the filename — and MUST **strip the section from the stored body**. (Profile 0 consumers passed it through verbatim, so a re-imported fact permanently contained its own edge links as text; profile 1 closes that wart. When parsing a profile-0 bundle, consumers SHOULD still strip a trailing `## Related` section that matches this grammar.)
- **Fidelity:** only `source_id`, `target_id`, and `edge_type` survive the round trip. Edge row ids and `created_at` are regenerated on import. Nothing in this profile may depend on edge identity persisting across an export/import cycle.

## 7. Event Log (`log.md`)

Events are date-grouped, newest date first:

```markdown
## 2026-07-05

- (approved) [Approved: 3 facts added to Project X](./facts/fact_abc.md) <!-- id: evt_01hxyz -->
- (synthesized) Learned from meeting-notes.pdf <!-- id: evt_01hxyw -->
```

Line grammar: `- ({event_type}) {summary}` with two optional parts — the summary MAY be a markdown link to the related fact file when the event has a `related_entry_id`, and the line SHOULD end with a **stable id comment** (new in profile 1):

- Id comment grammar: `<!-- id: {event_id} -->` at end of line. Consumers MUST tolerate arbitrary whitespace between the summary/link, the comment opener, the `id:` token, the value, and the closer (`/<!--\s*id:\s*(\S+)\s*-->\s*$/`). Markdown formatters may strip or move HTML comments; a missing or unparseable id comment MUST degrade gracefully, never fail the line.
- Summary text MUST have `\`, `[`, `]` escaped and newlines collapsed to spaces (matching index-entry escaping). Consumers unescape them in both the linked and the plain form (clarified 2026-11-11; the reference consumer unescaped only the linked form before then).
- Date granularity is the `## YYYY-MM-DD` heading; intra-day ordering is not preserved. The heading is the UTC day of the event's `occurred_at` when that is a usable past date (a number in years 0000–9999, not later than `created_at`), otherwise of `created_at`. Consumers that parse the heading into `created_at` therefore receive the real-world day for events that carry one. (Amended 2026-11-11 by PR #364; earlier producers always used `created_at`. Golden fixtures are unaffected, because they carry no `occurred_at`.)

**Idempotency (normative consumer behavior):**

1. When an event line carries an id, the consumer MUST use it as the event's identity: importing an event whose id already exists is a no-op.
2. When the id is absent (profile 0 bundles, stripped comments), the consumer SHOULD deduplicate by the tuple `(event_type, summary, UTC-day)` against its existing events, where UTC-day is the heading's day: `occurred_at`'s when the producer used it, per the date rule above — the granularity this format actually preserves. This is the documented fix for the duplicate-events-on-every-restore failure in profile 0.

   A consumer SHOULD assign an id-less event the derived id defined below. Importing it again is then a no-op under rule 1, for as long as the earlier copy is still stored. Where the two rules differ (identical lines under one date), the derived id governs: each line is stored. (Amended 2026-11-11 by `specs/import-followups/spec.md` §3, #365. A consumer that stored id-less events under other ids before adopting the derivation gets one duplicate per event on the next import of the same log, and none after.)

**Derived event ids (added 2026-11-11).** For a log line with no valid id comment:

- **Fields**, in order: the tag `llm-wiki/event-id/1`; the id of the entity being imported into (not a bundle directory name); the heading's date text `YYYY-MM-DD` as written; the event type as stored (an unknown type stored as `observation` is hashed as `observation`); the summary as stored, after unescaping `\`, `[` and `]`, with no Unicode normalization; the occurrence, in decimal.
- **Occurrence:** walk the log in file order, counting only id-less lines that produce an event (the line parses and its date is valid). A line's occurrence is the number of earlier such lines in the same log with the same date, event type and summary (compared as encoded, so lone surrogates count as U+FFFD); the first is `0`. Lines with an explicit id do not count, and two headings with the same date share one count.
- **Taken ids:** first collect the explicit ids of every line in the log that produces an event. If a line's derived id is already taken, by one of those or by an id derived for an earlier line, the line takes the next occurrence number until its id is free, and the count for that date, type and summary continues after the number used. So a line added by hand next to an identical exported line is stored, wherever the two lines sit.
- **Encoding:** each field as its UTF-8 byte length in decimal, `:`, the UTF-8 bytes, then `,`, concatenated with nothing between. A lone UTF-16 surrogate encodes as U+FFFD (`EF BF BD`).
- **Id:** `evt_okf1_` followed by the first 32 lowercase hex characters of the SHA-256 digest of those bytes. The id fits the id-comment alphabet, so it survives an export as an ordinary id comment.
- Not hashed: the linked fact, the time of day, the line's position.

Example (first id-less line of `legacy-profile-0`, imported as entity `demo`):

```text
bytes: 19:llm-wiki/event-id/1,4:demo,10:2026-07-05,11:observation,15:Linked to alpha,1:0,
id:    evt_okf1_02dd42bf329719f258ab93b373f44506
```

Test vectors:

| entity id | date | event type | summary | occurrence | id |
|---|---|---|---|---|---|
| `demo` | `2026-07-05` | `observation` | `Linked to alpha` | 0 | `evt_okf1_02dd42bf329719f258ab93b373f44506` |
| `demo` | `2026-07-05` | `decision` | `Chose path B` | 0 | `evt_okf1_9a70e3a388247f9c27f96fc3855b3975` |
| `demo` | `2026-07-05` | `decision` | `Chose path B` | 1 | `evt_okf1_549570648f50f8a88e414df0285d1de9` |
| `other` | `2026-07-05` | `decision` | `Chose path B` | 0 | `evt_okf1_0a2faa6618933c9e9d106a5b164bab90` |
| `user-123` | `2023-11-14` | `observation` | `Café ☕ visit — see [docs]` | 0 | `evt_okf1_bb987e1897dec93aec0ac282799ebc58` |
| (empty) | `2026-01-01` | `action` | (empty) | 0 | `evt_okf1_a24645f15c6bdc6a079fb283dfc059eb` |

Taken-id case: under `## 2026-07-05` in entity `demo`, the line `- (decision) Chose path B <!-- id: evt_okf1_9a70e3a388247f9c27f96fc3855b3975 -->` followed by the id-less line `- (decision) Chose path B` gives the id-less line `evt_okf1_549570648f50f8a88e414df0285d1de9` (occurrence 1), because occurrence 0's id is taken.

The reference implementation is `deriveEventId` in `@equationalapplications/core-okf`. An explicit id always wins and is never recomputed. Deduplication by derived id holds only while the earlier copy is stored: an event deleted by a prune is stored again by a later import of the same log.

## 8. Consumer Robustness Requirements

**Frontmatter YAML subset.** The frontmatter grammar is the subset `serializeFrontmatter` emits, widened on 2026-12-03 (OKF v0.3, §13.4 below) to read the block forms other tools write. It is NOT general YAML. The reference parser (`parseFrontmatter` in `@equationalapplications/core-okf`) is hand-rolled, and the grammar is the same for every profile — YAML does not change meaning with `okf_version`:

- **Values.** Scalar string/number/boolean/null values, double- or single-quoted strings with the documented escapes, block-style string lists (`- item`), and single-line flow collections (`{ k: v, k: v }`, `[ a, b, c ]`) at one level of mapping-value nesting.
- **Comments.** A line whose first non-blank character is `#` is skipped. In a value, a `#` that follows whitespace and sits outside quotes starts a comment running to end of line, removed before the value is parsed. A `#` with no whitespace before it (`https://x/y#frag`, `a#b`) and a `#` inside quotes are data.
- **Indentation.** A line starting with whitespace is never a top-level key. It belongs to the nearest preceding top-level key — as part of that key's block when one is open; beside an inline value it makes the key unrepresentable (below).
- **One bounded level of block structure.** A top-level key with no inline value opens a block, which is either a **block mapping** (indented `k: v` lines at one indentation) or a **block list** (`- ` items that are scalars, single-line flow collections, or `- k: v` mappings whose remaining `k: v` lines align with the item's first key). A value inside a block is a scalar or a single-line flow collection; inside a block a key is separated from its value by a colon followed by a space or the end of line (so `- http://x/y` is a scalar). A key with no inline value and no block after it is an empty list. The bound: the value a block denotes must be one `serializeFrontmatter` can write — one nested collection level inside a mapping, with a list of mappings not consuming it. So `executor:` with `receipt: [a, b]` reads, and a block line `x: { a: { b: 1 } }` does not.
- **Unrepresentable lines are handed back, not silently shaped.** A block nested past the bound (`nested_too_deep`), a block scalar — a value starting with `|` or `>` (`block_scalar`) — a scalar continued on indented lines (`multiline_scalar`), and a flow collection that does not close on its own line or fails the depth or syntax check (`malformed`) are not parsed. `parseFrontmatter`'s result carries `raw` — each such key's lines verbatim, key line included, trailing blanks excluded — and `issues` (`{ key, reason }` entries); the key is absent from `frontmatter` and no key is ever stored as `null`. What a consumer does with the hand-back is §13.4's business: this profile's reference consumer keeps an unmapped key's raw lines verbatim and drops a mapped one with a report.
- **Inexact plain scalars keep their line.** A plain scalar whose parsed form would re-serialize differently (`1.10`, `1234567890123456789`, `True`, `~`) parses as the 1.2 core schema would AND its verbatim line is kept, so an unknown key is never re-exported rounded.
- **Anchors, aliases and tags stay banned in every profile.** An anchor or alias is `&` or `*` at the start of a node — after `key: `, `- `, `[`, `{` or `,` — outside quotes; the same characters inside a plain scalar (`FP&A`, `R&D notes`, `a*b`) are data and are read. A value rejected for an anchor or alias is never kept as raw lines and never parsed (reason `anchor_or_alias`): re-emitting it would make the consumer an emitter of anchors. Anchor/alias expansion is the vector for billion-laughs payload amplification and remains forbidden in every profile. Producers on this profile MUST NOT emit flow collections or block structure deeper than the bound above, block scalars, anchors, aliases, or tags (`&`, `*`, `!!`).
- Consumers MUST NOT run frontmatter through a general-purpose YAML parser with anchor/alias expansion enabled. A conforming consumer either uses the subset parser (the reference `parseFrontmatter` behavior, with the `raw`/`issues` hand-back above) or a general parser hardened to reject the constructs above.
- Unrecognized input MUST NOT fail the parse: a foreign bundle degrades in fidelity, never crashes the import.

**Path allow-list.** Before routing any file to concept parsing, consumers MUST filter to the exact layout of §1. This structurally excludes bundle-root `README.md` and any other stray markdown, which default concept-routing would otherwise mis-parse as a fact.

**Untrusted archives (informative).** When the bundle arrives as a zip from an untrusted source, consumers are advised to: cap total entry count (thousands, not hundreds of thousands); treat each entry's declared uncompressed size as an attacker-controlled pre-filter only, enforcing the real cap on a running total of actual decompressed bytes; and reject multi-entity bundles when only single-entity import is supported. See the Clanker import design (2026-07-04) for a worked implementation.

## 9. Conformance

**Producer checklist:** emits only §1 paths (plus optional root README) · filenames in §2 grammar · root index with `okf_version` + `profile` · raw ids in frontmatter · required fields of §5 · `## Related` per edge with dangling-skip · event lines with id comments · summary prose only in the §4 position · no YAML constructs outside the §8 subset.

**Consumer checklist:** path allow-list before parsing · ids from frontmatter, never filenames · unknown keys preserved, unknown lines never fail the parse (§8) · `## Related` parsed into edges and stripped from body · event id dedup with tuple fallback · summary block parsed or carried through, using the first-`##`-or-EOF boundary · profile-0 fallbacks when the root `profile` key is absent · link paths percent-decoded defensively before resolution · subset-safe YAML handling.

**Round-trip fidelity table:**

| Data | Survives round trip? |
|---|---|
| Fact/task ids, entity_id, bodies, tags, confidence, source_type, timestamps | Yes (frontmatter/body) |
| Entity summary prose | Yes (profile ≥ 1) |
| Edge `(source, target, type)` | Yes (profile ≥ 1 producer, or profile-0 bundle with call-site `## Related` augmentation) |
| Edge row id, edge `created_at` | No — regenerated on import |
| Event identity | Yes with id comment (profile ≥ 1); derived from the line otherwise (§7) |
| Intra-day event ordering | No — date granularity only |
| access_count / last_accessed_at | Carried, consumer MAY ignore |
| Unknown frontmatter keys | Yes (§13.4: stored verbatim as `okf_extra`, re-exported on `llm-wiki/3`; dropped by `/1` and `/2` exports) |
| Root-index bundle metadata | Yes (§13.4: stored per entity, re-emitted on the root index in every profile) |
| Raw lines of keys the parser cannot represent | Yes on `llm-wiki/3` (verbatim re-emission before the closing `---`); reported and dropped on `/1` and `/2` |
| Ontology / entity manifests | Not serialized in profile 1 |

**Golden fixtures.** The canonical conformance bundles live at `packages/okf/fixtures/`: `golden-v1/` (profile 1: one entity, facts with intra- and cross-type edges, tasks, events with id comments, summary prose), `legacy-profile-0/` (no profile key, no `## Related` sections, no event id comments, no summary prose), `golden-v2/` (profile 2: the §11.1 families, footnotes, an Attested Computation concept as a generic fact), `golden-v3/` (profile 3 — serializer output: extras top-level and nested, bundle metadata on the root index, `/`-rooted and relative links, an unknown `status`, unparseable and RFC 3339 `stale_after`, a `/`-rooted `superseded_by` path, a `team:` verifier, and an ended supersession and an `expire()` archive projected as `status: deprecated` + `x-llm-wiki-lifecycle`), and `edited-v3/` (one of our bundles as another tool would leave it: comments, indented keys, block-form `generated`/`verified`/`sources`, folded scalars, an anchor, a type-less file — an import fixture with pinned expected rows and parse report). A conforming implementation round-trips `golden-v1`, `golden-v2` and `golden-v3` losslessly per the table above and imports `legacy-profile-0` and `edited-v3` using the fallback and hand-back paths. `SHA256SUMS` checksums both v0.3 trees; non-TypeScript implementations (Curated Thoughts' Rust backend) vendor checksummed copies of these fixtures.

## 10. Known Limitations and Deferred Work

- **Ontology manifests** (`llm_wiki_entity_manifests`) are not serialized. Deferred to profile 2, when ontology editing exists in some producer and there is a real shape to standardize.
- **Id remapping on clone** (importing a bundle as a *new* entity while the source entity still exists locally) is application behavior, not format: the format guarantees raw ids in frontmatter so applications *can* remap. See the Clanker import design (2026-07-04) for the collision-guard rationale.
- **Replace-mode event clearing** is likewise application behavior; this profile only guarantees event identity (§7) so applications can implement any replace/merge policy without duplication.
- **Cross-entity edges** are out of scope for profile 1.

## 11. llm-wiki/2 — OKF v0.2 Conformance

**Profile identifier:** `llm-wiki/2`
**Builds on:** [Open Knowledge Format (OKF) v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md) (upstream)
**Design record:** `docs/superpowers/specs/2026-08-14-okf-v02-upgrade-design.md`
**Default export:** yes — `formatOkfBundle()` emits `okf_version: 0.2` + `profile: llm-wiki/2` unless the caller passes `{ profile: 'llm-wiki/1' }`.

`llm-wiki/2` adds three first-class concerns to the wire format, while staying round-trip compatible with `llm-wiki/1` and profile-0 bundles:

### 11.1 New frontmatter families

| Key | Type | Required | Semantics |
| --- | --- | --- | --- |
| `generated` | `{ by: string, at: string }` | OPTIONAL | Producer actor + ISO 8601 timestamp. Maps to `updated_at` on import. |
| `verified` | `[{ by: string, at: string }]` OR bare `{ by, at }` | OPTIONAL | Chronological list of verifiers. Bare mapping = one-element list (v0.2 §5.2). Trust tier derived on read. |
| `status` | `'draft' \| 'stable' \| 'deprecated'` | OPTIONAL | Lifecycle state. On tasks, the v0.2 wire `status` is the lifecycle state (see §11.3). |
| `stale_after` | `YYYY-MM-DD` | OPTIONAL | Absolute cutoff; a fact is `isStale` when `today >= stale_after`. |
| `sources` | `[{ id?, resource, title?, author?, usage_count?, last_modified?, usage_window? }]` | OPTIONAL | Provenance with per-source credibility signals. |
| `usage_window` | `{ from: YYYY-MM-DD, to: YYYY-MM-DD }` | OPTIONAL | Sibling of `sources`. Per-entry `usage_window` overrides. |
| `valid_from` | `number` | OPTIONAL | Optional; epoch ms; temporal validity, see core README → Temporal facts. |
| `valid_to` | `number` | OPTIONAL | Optional; epoch ms; temporal validity, see core README → Temporal facts. |
| `superseded_by` | `string` | OPTIONAL | Optional; id (of the superseding fact); temporal validity, see core README → Temporal facts. |
| `superseded_at` | `number` | OPTIONAL | Optional; epoch ms; temporal validity, see core README → Temporal facts. |
| `prior_valid_to` | `number` | OPTIONAL | Optional; epoch ms; the scheduled `valid_to` a supersede overwrote; restored by `reopen()`. Absent when none was recorded. |
| `source_pointer` | `object` | OPTIONAL | Optional; structured provenance (source event and verified quote) on librarian facts; see the source-pointers spec. |

**`timestamp` still rides along.** `llm-wiki/2` export emits `timestamp` alongside `generated.at` on every concept, not only on the `llm-wiki/1` path — a deliberate, permanent back-compat choice so a naive v0.1-only reader stays fully functional against a v0.2 bundle without understanding flow-mapping syntax at all. `generated.at` is canonical; if a document somehow carries both with different values (a hand-edited or transitional bundle), `generated.at` wins on import.

**Absent, not empty.** `verified` and `sources` are omitted entirely when there is nothing to report, never emitted as `verified: []` / `sources: []` — an empty list is not the same shape as "no `verified` key" (OKF v0.2 §5.3 derives the `unverified` trust tier specifically from key absence). The same applies to `generated`: if a fact has no recorded `generated_by` actor, the `generated` key is omitted rather than defaulting to a fabricated actor like `process:llm-wiki`.

### 11.2 Actor convention (v0.2 §7)

- `agent`: `<producer>/<version>` — e.g. `reference_agent/gemini-2.5-pro`.
- `human`: `human:<id>` — e.g. `human:ahormati`.
- `process`: `process:<id>` — e.g. `process:finance-nightly`.

The trust tier (`unverified` / `machine-confirmed` / `human-reviewed`) is derived from the `verified` list at read time. If any verifier actor starts with `human:`, the tier is sticky `human-reviewed`. (v0.2-era rule, kept as written for that profile's history; since `llm-wiki/3` the tier keys on **current** events only — an event counts when its `at` is at or after `generated.at`; a fact with no `generated` field has no `generated.at` to compare against and keeps its sticky tier, §13.8 — see §14 and the §13.5 engine-write rules.)

### 11.3 The `status` rename rule (no two consumers fight over one key)

Profile-1 §5.2 requires `status` on tasks for **execution** state. OKF v0.2 wants `status` for **lifecycle** state. The reader/writer contract:

- **DB column** `tasks.status` keeps its execution meaning (no rename). A new `lifecycle_status TEXT NOT NULL DEFAULT 'stable'` column carries the OKF v0.2 lifecycle.
- **Wire (v0.2) — tasks:** `status` = lifecycle (imported into `lifecycle_status`); `execution_status` = execution (imported into `tasks.status`).
- **Wire (v0.1 / profile 0) — tasks:** `status` = execution (imported into `tasks.status`); lifecycle is implicit `'stable'`.
- **Wire (v0.2) — facts:** `status` = lifecycle (no execution state on facts). The `facts.status` column does not exist; only `lifecycle_status`.

### 11.4 YAML flow collections and block structure (at most one level of nesting)

The `core-okf` subset parser recognizes flow mappings (`{ k: v, k: v }`) and flow sequences (`[ a, b, c ]`) needed for v0.2 canonical shapes (`generated`, `verified`, `usage_window`, per-source objects, `executor.receipt`). Widened on 2026-12-03 (OKF v0.3 §A3; the grammar is §8) to read what other tools write — full-line comments, `#`-comments after values outside quotes, indented keys, and one bounded level of block structure: a top-level key with no inline value opens a block mapping (indented `k: v` at one indentation) or a block list whose items are scalars, single-line flow collections, or `- k: v` mappings with aligned continuation lines. Strict guard rails:

- **No anchor or alias expansion.** `&name` and `*name` are never recognized outside quoted strings (a quoted value like a URL query string, `"https://x/a?p=1&q=2"`, is not an anchor). An unquoted `&`/`*` at the start of a node — after `key: `, `- `, `[`, `{` or `,` — is rejected to the parser's `issues` (`anchor_or_alias`), never kept as raw lines and never stored as key-with-`null`. The same characters inside a plain scalar (`FP&A`, `R&D notes`, `a*b`) are data and are read. This preserves the billion-laughs safety that motivated profile-1 §8.
- **At most one level of nesting.** Inside a flow mapping value, `{ a: { b: 1 } }` parses; `{ a: { b: { c: 1 } } }` does not — the whole key is handed back unparsed with an `issues` entry (`nested_too_deep`), not silently dropped. This is what makes `sources[].usage_window` and `executor.receipt` parse — v0.2's own canonical shapes need exactly one level. A flow *sequence's* items being mappings (`sources: [ {...}, {...} ]`, the base "array of objects" shape) does not consume this budget by itself. The block forms are bounded the same way: a block is representable only when the value it denotes is one `serializeFrontmatter` can write, so a block line `x: { a: { b: 1 } }` sends its whole key to the hand-back.
- **`sources`, `verified` (list form), and `parameters` are always emitted as a single-line flow sequence.** A legacy block-list whose items happen to be flow mappings (`key:\n  - { ... }`) is read since 2026-12-03 — each `- { … }` item parses under the one-level block grammar, so such a bundle imports with the same values — and export still writes the single-line flow form.

### 11.5 Footnotes

Bodies MAY carry footnote attribution via `[^id]` markers whose label joins to `sources[].id`. Bodies are preserved verbatim on round-trip. Producers MUST NOT synthesize footnote markers on export.

### 11.6 Attested Computation (passthrough deferral closed by `llm-wiki/3`)

A concept of `type: Attested Computation` is imported as a generic `okf_type` fact. Its `status`/`generated`/`verified`/`stale_after`/`sources`/`usage_window` round-trip exactly like any other v0.2 concept. Its runtime-specific contract fields — `runtime`, `parameters`, `computation`, `executor`, `attester` — have no dedicated column in `core-llm-wiki`; on `llm-wiki/2` they were silently dropped on import, the same as any other unrecognized key on any concept type. (§5's blanket "unknown frontmatter keys MUST be preserved on round-trip" was a pre-existing profile-1 contract that `core-llm-wiki` did not implement; `llm-wiki/2` only documented the gap against this specific concept type, where it was most visible.) No executor, no attester, no receipt runtime is implemented in `llm-wiki/2`.

**Closed by `llm-wiki/3` (2026-12-03).** The passthrough deferral this entry recorded is closed by §13.4's `okf_extra` contract: every unmapped frontmatter key — these five included — is stored verbatim and re-emitted on a `llm-wiki/3` bundle, so an Attested Computation concept now round-trips its contract fields as opaque extras. No executor, attester or receipt *runtime* is computed (the fields are carried, not interpreted); `llm-wiki/1` and `/2` exports are unchanged and still drop them.

## 12. v0.1 → v0.2 Migration Cheat-Sheet

For producers upgrading from `llm-wiki/1` to `llm-wiki/2`:

| v0.1 wire | v0.2 wire | Where it lands |
| --- | --- | --- |
| `timestamp` (ISO 8601) | `generated.at` (ISO 8601) | `updated_at` (ms). v0.1 `timestamp` is still accepted; `generated.at` wins if both are present. |
| body `# Citations` list | `sources: [...]` | `okf_sources` (JSON). v0.1 body citations become one synthetic source entry per citation URL — a list of three URLs produces three sources, each `{ resource: <url> }` with no `id` and no credibility signals. |
| `status` on tasks (execution) | `status` (lifecycle) + `execution_status` (execution) | Tasks: `lifecycle_status` + `tasks.status`. |
| `tags` block list | unchanged | unchanged |
| `## Related` section | unchanged | unchanged |
| event id comments | unchanged | unchanged |

For consumers reading a v0.2 bundle:

- Read `status` as **lifecycle**; read `execution_status` as **execution**.
- A task bundle without `execution_status` (foreign producer) → fall back to `'pending'`.
- A fact bundle with `status: 'stable'` is the default; do not require it.
- Trust tier is derived: any `human:*` verifier → `human-reviewed` (sticky; v0.2-era rule — since `llm-wiki/3`, tiers key on current events only, §14/§13.5; an actor-less fact keeps its sticky tier, §13.8).
- `isStale = (today >= stale_after)`. NULL `stale_after` → never stale.

## 13. llm-wiki/3 — OKF v0.3 Conformance

**Profile identifier:** `llm-wiki/3`
**Builds on:** [Open Knowledge Format (OKF) v0.3](https://github.com/open-knowledge-format/open-knowledge-format) (upstream)
**Default export:** yes — `formatOkfBundle()` emits `okf_version: 0.3` + `profile: llm-wiki/3` unless the caller passes `{ profile: 'llm-wiki/1' }` or `{ profile: 'llm-wiki/2' }`.
**Reference implementation:** [`@equationalapplications/core-okf`](../packages/okf) (primitives) and [`@equationalapplications/core-llm-wiki`](../packages/core) (`formatOkfBundle` / `parseOkfBundle`)
**Design record:** `specs/okf-v03/spec.md`

`llm-wiki/3` adds first-class passthrough and engine-stamping guarantees while staying round-trip compatible with `llm-wiki/1`, `llm-wiki/2` and profile-0 bundles. Nothing here changes the bytes of a `/1` or `/2` export; the §8 parser widening applies to reading only.

### 13.1 What a v0.3 bundle gates

Detection mirrors the v0.2 set (§0): explicit `profile: llm-wiki/3`; version-only (`profile` undefined, `okf_version: 0.3`); and unknown profile with version 0.3, read best-effort. Versions compare as `<major>.<minor>` integers; a declared version above 0.3 that a consumer does not know (e.g. `0.4`) is read as a v0.3 bundle, best-effort, and a non-conforming value counts as no version. Known profiles (`llm-wiki/1`, `llm-wiki/2`) keep their exact current paths. "A v0.3 bundle" below means any of the three 0.3 branches.

Four consumer rules are gated to a v0.3 bundle:

1. **Strict path resolution.** The only link forms are `/`-rooted (strip the slash, exact bundle-root lookup) and file-directory-relative — for `## Related` edges, body links, and `log.md` links alike. The legacy pre-matches (full-path, `./`-form, entity-relative aliases) and the bundle-root fallback that resolves an unmatched link from the bundle root run only on bundles declaring 0.2-or-earlier or no version, byte-identical there. `/facts/x.md` never names `entities/demo/facts/x.md`. URI-scheme targets stay excluded.
2. **No `# Citations` fallback.** The v0.1 body-citations synthesis fires only when the `sources` key is absent *and* the bundle declares 0.2-or-earlier or no version. A `sources` the parser could not read counts as present.
3. **Type-less skip.** A `.md` file under `facts/` or `tasks/` whose frontmatter has no `type` (or an empty one) is not a concept: the importer skips it in both the alias pass (no link resolves to it) and the row pass, and lists it in the parse report (§13.4, reason `no_type`). Older bundles keep today's behavior — the file imports with `okf_type: ''`. Export falls back to `type: fact`/`task` on an empty `okf_type` in every profile, so export never writes what import skips.
4. **`x-llm-wiki-lifecycle` restore** (§13.6).

Everything else in this section — the §8 parser, `stale_after`, unknown `status`, scalar `tags`, single-item `sources`, passthrough, bundle metadata — applies to every version, because each fixes a misread that no version intended.

### 13.2 `stale_after` (v0.3 §5.5)

Import accepts `YYYY-MM-DD` (start of that day, UTC) and offset-bearing RFC 3339 date-times: both parse to epoch ms into the existing `stale_after` column; a present-but-unparseable value is stored verbatim in the new `stale_after_raw` column with the epoch NULL. Absent — `null`, empty string, empty list — is never stale. Read: `isStale` is `now >= cutoff` when parseable, **true** when `stale_after_raw` is non-null (unparseable is never fresh), false when both are NULL. Export on `llm-wiki/3`: emit `stale_after_raw` verbatim when set, else the epoch at the precision it holds — `YYYY-MM-DD` when the instant is exactly UTC midnight, the full RFC 3339 UTC date-time otherwise. `llm-wiki/1` and `/2` keep the date-only form (an early cutoff is the safe direction). Every writer keeps the pair mutually exclusive: a valid cutoff clears the raw column, clearing freshness NULLs both, and import replaces the pair wholesale.

### 13.3 `status` vocabulary (v0.3 §5.4)

Stop coercing. Facts and tasks store the raw string when it is outside `draft|stable|deprecated`; an empty string or `null` is absent, which is `stable`; a non-string scalar is stored as its string form; a list or mapping is stored as its compact JSON text (outside the vocabulary, so not stable) and reported. Export emits the stored value. The write APIs (`setLifecycleStatus`/`setLifecycleStatusTask`) keep their three-value input, so a host can clear an unknown status but cannot mint one.

Reads: by default nothing is filtered and an unknown value stays visible with its raw value. `excludeDrafts` gets one definition — **a fact passes when its `lifecycle_status` is `stable` or `deprecated`** — applied at recency reads, scored search, traversal and the heal grounding corpus. `lint().unknownStatus` counts live facts outside the vocabulary; the way out is `setLifecycleStatus(id, entityId, 'stable')` (`promoteDraft` matches `draft` only).

Tasks keep the §11.3 rename rule: under the v0.1 rule (`llm-wiki/1`, profile 0) wire `status` is the execution state and the lifecycle is `stable`; on the v0.2/v0.3 task route, `execution_status` is the execution state, and a wire `status` holding a task execution value with no `execution_status` present still reads as the execution state with lifecycle `stable`. Any other out-of-vocabulary value is stored raw.

### 13.4 Passthrough (v0.3 §4.1, §8.1)

**`okf_extra`.** Every parsed top-level frontmatter key the consumer does not map to a dedicated column is stored verbatim as one JSON object on the row and re-emitted on `llm-wiki/3`. That includes spec-known OKF keys with no column — `description` and the Attested Computation contract keys (`runtime`, `parameters`, `computation`, `executor`, `attester`). The mapped set — the union of the keys export emits and the keys import reads, per route, so "unmapped" is decidable — is:

- *fact route:* `type`, `title`, `tags`, `timestamp`, `resource`, `id`, `entity_id`, `confidence`, `source_type`, `source_hash`, `created_at`, `updated_at`, `access_count`, `last_accessed_at`, `deleted_at`, `status`, `stale_after`, `generated`, `verified`, `sources`, `usage_window`, `valid_from`, `valid_to`, `superseded_by`, `superseded_at`, `prior_valid_to`, `source_pointer`, `derived_events`, `x-llm-wiki-lifecycle`;
- *task route:* `type`, `title`, `timestamp`, `id`, `entity_id`, `status`, `execution_status`, `priority`, `created_at`, `updated_at`, `resolved_at`, `deleted_at`, `stale_after`, `generated`, `verified`, `sources`, `usage_window`.

A fact-only key on a task-route concept (`tags`, `confidence`, …) is unmapped there and is kept as an extra.

**Reserved slots.** Two `okf_extra` keys are reserved by this profile and never spread as keys or accepted from the wire:

- `okf_extra["x-llm-wiki-raw"]` — the verbatim lines (key line included) of unparsed **unmapped** keys, keyed by wire key; export passes them to the serializer as raw blocks after the builder's keys, skipping any whose key the route maps. A wire key literally named `x-llm-wiki-raw` is never stored as an extra; it is dropped and reported.
- `okf_extra.generated` — unknown nested keys of the `generated` mapping (`by`/`at` excluded), because the actor column is a scalar with nowhere else to carry them; re-attached only inside a `generated` the builder emits (a row with an actor).

**What does not survive** is listed, and reported, not silent: a value dropped for an anchor or alias (§8), and a mapped key whose value could not be read — dropped, with three exceptions where absent would assert something the wire did not: an unreadable `stale_after` stores `stale_after_raw = 'unreadable'` (never fresh), an unreadable `status` stores `lifecycle_status = 'unreadable'` (not `stable`), and an unreadable `sources` still counts as present for the Citations rule. A mapped key whose parsed value has the wrong type for its column is dropped and reported (`wrong_type`). Nested extras have two homes: `sources[]`, `verified[]` and `usage_window` extras ride inline in their JSON columns; `generated`'s extras ride the reserved slot. Extras and raw lines are emitted on `llm-wiki/3` only; `/1` and `/2` output is unchanged. On the JSON dump import path the stored record is checked (plain object, ≤ 16,000 serialized characters, every value serializable within §8's bound, each raw-block entry one a parse could have produced); a failure stores NULL and emits a content-free `warn` diagnostic (`okf_extra_invalid`, or `okf_bundle_metadata_invalid` for the root-index record).

**Bundle metadata (§8.1).** Root-index frontmatter beyond `okf_version`/`profile` round-trips: parse copies it onto the entity object as `bundleMetadata`, import persists it per entity in the metadata key-value table (key `okf_bundle_metadata:${entityId}`, JSON object), and export re-emits it on the bundle-root index for **every** profile (the MUST is not version-gated), excluding `okf_version`/`profile`, which the builder re-derives. Emission order: a top-level `dump.bundleMetadata` override wins; otherwise the entity record is emitted only when the dump holds exactly one entity carrying one — a multi-entity dump without the override emits none rather than fabricate a merge. Re-import overwrites (the latest bundle wins); the set/delete/keep rule follows the entity summary's exactly (set when the dump carries metadata, delete when it does not and the import is replace-mode, keep otherwise).

**The parse report.** `parseOkfBundle` reports what it skipped or dropped through its result, as `okf_parse_report` on the dump — present only when it has entries, export-only (`importDump` ignores it), carrying bundle paths, key names and reason slugs, never a value:

- `skippedFiles` — a type-less file in a v0.3 bundle (`no_type`) and a file outside the path allow-list (`path_not_allowed`), capped at 100 entries with `skippedFilesOmitted` holding the rest as a count;
- `droppedValues` — an unreadable mapped key (reason from the parser's `issues`), an anchor- or alias-rejected key, the reserved `x-llm-wiki-raw` wire key, a non-scalar `status`, `sources` entries ignored for a missing `resource` (`sources_entry_invalid:<n>`), `verified` entries without `by`/`at` (`verified_entry_invalid:<n>`), a mapped key with a wrong-typed value (`wrong_type`), a `generated` with no `by` (`generated_without_by`), and `x-llm-wiki-lifecycle` where it is not restored (`not_applicable`). Keyed by bundle path, so it covers the root `index.md` too.

### 13.5 Engine write paths

**Authorship stamping.** Every engine-authored content write sets `generated_by = COALESCE(generated_by, 'process:llm-wiki')` when it would be NULL: librarian facts and tasks (legacy and ops-apply, including engine-authored supersede replacements), heal's new facts and its confidence downgrades, and ingest extractions. Host-authored content is never stamped — `remember()`, a host-supplied `supersede()` replacement, `WriteService`, and host `upsertGraph` — because stamping would falsely assert engine authorship of host text. Callers that set an explicit actor, and rows already carrying a foreign actor (e.g. `reference_agent/gemini-2.5-pro` from an import), are never overwritten.

**Content-gated upserts.** An in-place content write whose text, tags and confidence are byte-identical to what is stored leaves `updated_at` and `generated_by` untouched, so a resync or replayed write can never falsely de-current a human verification (v0.3 §5.3); a real content change bumps `updated_at` and stamps a NULL-actor row. An engine write and the verification recorded with it share one instant — the write's — so a grounded write reads `machine-confirmed` and stays current (`>=`). The outbox payload reports the persisted values.

**DAO discipline.** Content-write upserts MAY fill `generated_by` when NULL (the one new row in the v0.2 discipline table); trust, provenance, lifecycle and freshness writes still never touch `updated_at`, and only `setGeneratedBy` — the host's explicit actor write — touches `generated_by`. Trust appends patch per element, so appending a `verified` entry never strips the `x-` extras of the entries already stored.

**Extras outlive a rewrite.** In-place engine content writes preserve the row's `okf_extra` and `stale_after_raw` (v0.3 §4.1: the producer that modifies a file keeps the keys it does not know); bundle-import writes set them from the wire instead (the wire is the source of truth for a re-imported concept).

### 13.6 `superseded_by` path form and the wire `status` projection (v0.3 §5.4, §6.2)

Emission on `llm-wiki/3`: when the superseding entry is in the dump, `superseded_by` is written as a `/`-rooted bundle path (`/entities/<entity>/facts/<concept>.md`); otherwise the stored value is written verbatim (a successor outside the dump must survive the round trip as the id it is). Import resolves an in-bundle path back to the target concept's internal entry id after all concepts are mapped (forward references resolve); a value that resolves to no concept is stored verbatim. No edges are created from `superseded_by`, and reads do not follow it.

**Wire status for ended validity.** v0.3 §5.4 gives `superseded_by` a meaning only beside `status: deprecated`, and a fact archived with `expire()` has no successor at all. So on `llm-wiki/3` the fact builder derives the wire status from validity: with `ended` = `valid_to != null && valid_to <= dump.generatedAt` (the dump's own instant, so the same dump always formats to the same bytes), a fact that has ended and is not stored `deprecated` exports `status: deprecated` **plus** `x-llm-wiki-lifecycle: <stored value>`; otherwise it exports its stored status and no key. Import on a v0.3 bundle restores: wire `deprecated` with a non-empty `x-llm-wiki-lifecycle` string means the row's lifecycle is that string; any other wire status wins and the key is ignored (someone edited the status after export). The key is mapped (never an extra), so a row's lifecycle is never changed by an export-and-import cycle. Tasks have no validity columns and no projection. `llm-wiki/1` and `/2` are unchanged.

**Deviation note for `/1` and `/2`.** Upstream v0.3 §5.4 makes `superseded_by` a path. Our `llm-wiki/1` and `llm-wiki/2` profiles keep emitting the raw entry id verbatim: that value is *our* entry id, not a bundle path, and existing readers store and match it as such. The path form starts at profile 3, and a raw id carried by a `/1` or `/2` bundle matches no path alias on import and passes through unchanged — id-form and path-form both round-trip.

### 13.7 Extension-key policy (v0.3 §4.1)

Our profile-defined keys keep their names: renaming them to `x-llm-wiki-*` would break every `llm-wiki/1` and `/2` reader, which is a cost no key has paid for yet. A *new* custom key introduced by this profile uses the `x-llm-wiki-*` form — the producer's namespace under v0.3 §4.1 — and `x-llm-wiki-lifecycle` is the first, with `x-llm-wiki-raw` the reserved passthrough slot. Unknown keys a bundle carries are never renamed: they ride `okf_extra` verbatim (§13.4).

### 13.8 Limits

Each of these is deliberate; each names what a host can do about it.

- *Actor-less host facts keep sticky trust.* The engine stamps only what it authors; a fact you write yourself and rewrite yourself still exports without `generated`, so its `human-reviewed` tier is not de-currented by your own edit. To give the row an actor — so a later rewrite de-currents older verifications — call `setGeneratedBy(entryId, entityId, actor)` once (§13.5).
- *What `excludeDrafts` hides.* Any status other than `stable` or `deprecated`; `lint().unknownStatus` counts them and `setLifecycleStatus` clears one (§13.3).
- *The parser's bound.* One level of block structure (§8); what lies past it is kept as raw lines for an unmapped key and dropped with a report for a mapped one; anchors and aliases are never kept.
- *Extras outlive a rewrite.* An extra that described the old text stays after an in-place engine rewrite (§13.5) — the engine keeps the keys it does not know, and does not know what they say.
- *A foreign `status: deprecated` does not end validity* (§13.6): the engine does not derive validity from a wire status, so such a concept imports `deprecated` and remains a live fact.
- *Identical `upsertGraph` replays still advance `generated.at`* for rows that carry an actor (§13.5) — the host outbox feed keeps its DELETE-then-UPDATE shape, by design.
- *A raw-only `stale_after` loses its freshness signal on `/2` export.* A fact whose cutoff is unparseable (kept verbatim in `stale_after_raw`, §13.2) exports `llm-wiki/2` with no `stale_after` key — the date-only `/2` wire has nowhere to put it — so an old reader reads it as never stale. On `llm-wiki/3` the same fact is never fresh. Mitigation: give old readers `llm-wiki/3`, or accept the loss knowingly; emitting an already-past cutoff on `/2` was considered and deferred (owner ruling 2026-12-04: keep raw-only export; emitting an already-past cutoff stays deferred). A `/2` round-trip into a fresh database drops the raw string, because the `/2` wire carries neither `stale_after_raw` nor `okf_extra`; callers that need fail-stale semantics and raw preservation must use the default `llm-wiki/3` profile.

## 14. v0.2 → v0.3 Migration Cheat-Sheet

For producers upgrading from `llm-wiki/2` to `llm-wiki/3`:

| Concern | v0.2 wire | v0.3 wire | Where it lands |
| --- | --- | --- | --- |
| Link paths | relative, resolved with entity-relative aliases and a bundle-root fallback | `/`-rooted or file-directory-relative, strictly (§13.1) | `## Related`, body links, `log.md` links |
| Trust currency | any `human:*` verifier ⇒ sticky `human-reviewed` | tier from **current** events only: an event counts when its `at` is at or after `generated.at` (§13.5) | `trustTier` on read |
| `stale_after` | `YYYY-MM-DD` only | date or offset-bearing RFC 3339; an unparseable value kept verbatim and never fresh (§13.2) | `stale_after` + `stale_after_raw` |
| `status` | `draft \| stable \| deprecated` | any string kept verbatim; `excludeDrafts` passes only `stable`/`deprecated` (§13.3) | `lifecycle_status` |
| Unknown keys | dropped | stored verbatim, re-exported on `llm-wiki/3` (§13.4) | `okf_extra` |
| Root-index frontmatter | not preserved | round-trips per entity (§13.4) | `okf_bundle_metadata:${entityId}` |
| Extension keys | n/a | this profile's new custom keys use `x-llm-wiki-*`; existing keys keep their names (§13.7) | `x-llm-wiki-lifecycle` first |
| Superseded concepts | `superseded_by` = raw entry id | `/`-rooted bundle path + reversible `status: deprecated` projection (§13.6) | `superseded_by`, `x-llm-wiki-lifecycle` |

For consumers reading a v0.3 bundle:

- Resolve links strictly: `/`-prefixed from the bundle root, bare from the file's directory; treat the legacy aliases as ≤0.2 forms.
- Derive trust from current events, not from the mere presence of a `human:` verifier.
- Accept any `status` string; filter nothing by default, and treat `excludeDrafts` as `stable`-or-`deprecated`.
- Keep unknown keys and root-index metadata; report what you drop (§13.4) instead of failing.

**Mixed fleets.** A core older than this release reading an `llm-wiki/3` bundle fails soft: it drops the entity summary, stores a path-form `superseded_by` as if it were an entry id, keeps a projected `status: deprecated` as the row's lifecycle with no restore, reads the indented lines of a raw block as top-level keys (last key wins), and drops a date-time `stale_after` to NULL — which reads as never stale. Nothing fails loudly. A host that exports for such a reader — one that pins an exact core version — passes `profile: 'llm-wiki/2'` until the reader is upgraded; the export default still flips, exactly as it did at the v0.2 flip.

## Changelog

- **llm-wiki/3** (2026-12-03): v0.3 conformance; unknown-key and bundle-metadata passthrough; trust tiers from current events only; wider frontmatter parser.
- **2026-11-11** (no profile change, `llm-wiki/2` stays): §7 adds derived ids for id-less event lines (SHOULD), with test vectors and a taken-id rule, says the derived id governs over the tuple rule where they differ, and states that consumers unescape plain summaries as well as linked ones.
- **llm-wiki/2** (2026-08-14): OKF v0.2 conformance. New frontmatter families (`sources`, `generated`, `verified`, `status`, `stale_after`, `usage_window`). Hand-rolled flow-mapping parser (no anchor/alias expansion). Hybrid DB schema (discrete + JSON). `status` rename rule for tasks (`status` = lifecycle, `execution_status` = execution). `generated.at` mapped onto existing `updated_at` with strict DAO discipline. `Attested Computation` deferred. Footnotes verbatim on round-trip (no synthesis). `isStale` and trust tier surfaced on read, never auto-filtered.
- **llm-wiki/1** (2026-07-05): first normative profile. Additions over the de-facto profile 0: `profile` root key; `## Related` moves from call-site convention to producer-MUST with consumer strip-on-parse; event id comments; entity summary prose block; explicit YAML-subset and robustness requirements.
