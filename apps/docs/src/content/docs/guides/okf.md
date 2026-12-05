---
title: OKF import & export
description: Move knowledge in and out as Open Knowledge Format bundles — markdown files with frontmatter that any tool can read.
sidebar:
  order: 14
---

[Open Knowledge Format (OKF)](https://github.com/open-knowledge-format/open-knowledge-format)
represents a knowledge base as plain markdown files with YAML frontmatter. Core LLM Wiki exports and
imports OKF **v0.3** (profile `llm-wiki/3`, the default) and can read and write v0.2 (`llm-wiki/2`),
v0.1 (`llm-wiki/1`) and older bundles.

## Export

```ts
import { formatOkfBundle } from '@equationalapplications/core-llm-wiki';

const dump = await wiki.exportDump(['user-123']);
// Pass your engine onDiagnostic handler (WikiOptions.onDiagnostic) so
// export drops are reported
// (`okf_verified_corrupt_dropped`, one per offending row, ids + count):
const { files } = formatOkfBundle(dump, { onDiagnostic });
// files: Array<{ path: string; content: string }>
// e.g. { path: 'entities/user-123/facts/fact_abc.md', content: '---\n…' }

// Force a v0.1 bundle:
formatOkfBundle(dump, { profile: 'llm-wiki/1' });
// Or a v0.2 bundle — for a reader pinned to an older release of this library:
formatOkfBundle(dump, { profile: 'llm-wiki/2' });

// #519: a stored `okf_verified` element that violates the element contract
// (non-object, or nested past the OKF §2.6 one-level bound) is omitted from
// its row's exported `verified` list and the export keeps going. Pass your
// engine `onDiagnostic` handler to see the drops
// (`okf_verified_corrupt_dropped`, one per offending row, ids + count):
const reported = formatOkfBundle(dump, { onDiagnostic });
```

Write `files` to disk, or zip them (for example with `fflate`) for download.

## Import

```ts
import { parseOkfBundle } from '@equationalapplications/core-llm-wiki';

const dump = parseOkfBundle('user-123', files, {
  defaultSchema: 'fact',
  typeMapping: { custom_type: 'fact', archived: 'ignore' },
});

await wiki.importDump(dump, { merge: true });
```

A restore will not resurrect facts forgotten locally as long as their tombstones are retained (forget wins): such rows are skipped, and an `import_tombstone_skipped` diagnostic reports the count. The protection lives exactly as long as the tombstone does — once a prune has hard-deleted a forgotten row, an old dump that still carries the live fact can import it again. Handle erasure-relevant old exports separately; do not rely on the tombstone to outlive your retention window.

Without `merge: true`, `importDump` replaces the entity: it soft-deletes the entity's facts and
tasks and deletes its edges before importing. Stored events are kept.

Each concept is routed to facts or tasks by:

1. `typeMapping` (an OKF `type` mapped to `'fact'`, `'task'`, or `'ignore'`),
2. the directory it's in (`/facts/` or `/tasks/`),
3. `defaultSchema` (`'fact'` by default).

The profile is detected from the root index frontmatter:

| Frontmatter | Parsed as |
|---|---|
| `profile: llm-wiki/3` | v0.3 |
| no `profile`, `okf_version: 0.3` | v0.3 |
| unknown `profile`, `okf_version: 0.3` | v0.3, best effort |
| `profile: llm-wiki/2` | v0.2 |
| no `profile`, `okf_version: 0.2` | v0.2 |
| unknown `profile`, `okf_version: 0.2` | v0.2, best effort |
| `profile: llm-wiki/1` | v0.1 |
| no `profile`, `okf_version: 0.1` | v0.1 (legacy) |
| neither field | profile 0 (the oldest legacy format) |

A declared version above 0.3 (say `0.4`) reads as a v0.3 bundle, best effort. The profile decides
four things. Under v0.2 and v0.3, a task's `status` is its lifecycle and its execution state is in
`execution_status`; under v0.1 and profile 0, `status` is the execution state. Under v0.1, edges
come only from the `## Related` section, while the other formats also turn links in the body into
edges. And v0.3-only: links resolve strictly — a `/`-prefixed link is from the bundle root and a
bare link is from the link's own directory — and a `.md` file under `facts/` or `tasks/` with no
`type` is skipped (reported in the parse report) instead of importing as an untyped fact. Trust
and provenance fields are read whatever the profile.

An out-of-vocabulary `status` (anything other than `draft`, `stable` or `deprecated`) imports
verbatim on every profile, and `excludeDrafts` filters it wherever that option applies — only
`stable` and `deprecated` pass. Default reads return it with its raw value, and
`lint(entityId).unknownStatus` counts it. See
[Trust & provenance](/expo-llm-wiki/concepts/trust-and-provenance/).

:::tip
Imported facts usually have no `okf_type` and no edges from the librarian. Run
[`runOntologyBackfill()`](/expo-llm-wiki/guides/ontologies/#backfill-untyped-facts) after an import
so traversal can reach them.
:::

## Log dates

Log entries are dated by `occurred_at` when it is a usable past date (years 0000-9999, not later than `created_at`), and by `created_at` otherwise. A merge import
re-dates log entries that would sort behind the librarian position to just after the current time, or after the librarian position if that is
later, and keeps the original date in `occurred_at`. OKF bundles carry no source watermark, so every
old entry is treated as not yet read.

## Event ids

Log lines this library exports end with an `<!-- id: … -->` comment. An event whose id is
already stored is skipped on import. A line without a valid id comment (a hand-written log, an
older bundle, or a log run through a formatter that strips HTML comments) gets an id computed from
the entity id, the date, the event type, the summary, and how many identical lines came before it.
Importing that log again then skips every line.

In a summary, `\\`, `\[` and `\]` are escapes: they are stored as `\`, `[` and `]`. Exports write
them that way, and a hand-written log must too, so a path like `\\server` is written `\\\\server`.

Limits:

- The id depends on the summary. Edit a line and it imports as a new event.
- It holds only while the earlier events are stored. After `runPrune()` deletes them, a later
  import stores them again.
- Two cases store one extra copy of each event, once: a store that imported the id-less log with
  a release before derived ids, and a log whose id comments were stripped after its events were
  imported. The librarian reads the copies on its next pass.
- An event whose stored id can't be written as an id comment (only letters, digits, `.`, `_` and
  `-` can, so not `msg:42` from a JSON dump) is exported without one. Each export and merge
  import of such a log adds one more copy of that event, since the derived id it gets is already
  taken by the copy from the last round. Importing the same file twice still adds nothing.
- Keep one day's entries in one bundle. Identical lines split across two bundles get the same id,
  and the second is skipped.

The rule is in the [profile, §7](https://github.com/equationalapplications/expo-llm-wiki/blob/main/docs/okf-profile.md),
and [`deriveEventId`](/expo-llm-wiki/packages/core-okf/) computes it.

## Edges and `## Related`

In OKF, edges between concepts are written as a trailing `## Related` section of markdown links.
Parsing turns those into `WikiEdge` rows and strips the section from the stored body. Exporting
writes it back from the dump's `edges`.

## What round-trips

- The literal OKF `type` string is stored in `okf_type` and restored on export.
- The entity summary is persisted (`getEntitySummary(entityId)`) and re-exported.
- Unknown frontmatter keys are preserved (v0.3): every key this library does not map to a column
  is stored verbatim in the row's `okf_extra` and re-exported on `llm-wiki/3` bundles — including
  keys of concepts this library has no schema for, like an Attested Computation's `executor` or
  `attester`. Root-index frontmatter beyond `okf_version`/`profile` is stored per entity and
  re-emitted on the bundle root in every profile. Hand-edited lines the parser cannot represent
  (a block nested deeper than one level, a block scalar) ride along too: their verbatim lines are
  kept and re-emitted, and anchors are never kept.
- The trust and provenance fields have their own write methods: `writeOkfTrust`,
  `writeOkfSources`, `setLifecycleStatus`, `setStaleAfter`, and `setGeneratedBy`. Each has a
  `…Task` variant.
- Librarian facts can carry a `source_pointer` frontmatter map (the event a fact came from,
  plus its grounding-verified quote). A map with no non-null slots imports as a null pointer,
  and a malformed map is dropped at parse time: `parseOkfBundle` reports it in
  `dropped_pointer_values` instead of failing — check that field on hosts you import into.
  The `source_pointer_invalid` diagnostic fires only on the JSON dump-import path.
- A librarian fact whose text the ops librarian merged in place can carry a `derived_events`
  frontmatter list: the ids of further events its wording rests on (see
  [Maintenance](/expo-llm-wiki/guides/maintenance/#librarian-strategies)). It is emitted only when
  non-empty. A malformed list is dropped at parse time and reported in `dropped_pointer_values`
  with the reason `derived_events_malformed` (ids only, never the value).
- Stored source text (added in 9.2.0): `exportDump()` embeds each entity's stored sources as
  `storedSources` (text, hashes, and the passage offsets). `importDump()` re-cuts the passages
  from the text, so the dumped offsets are fidelity information only, and returns
  `{ skippedSources: [{ sourceRef, code }] }` listing sources the import refused. Check it the same
  way you check `dropped_pointer_values`. See [Source text store](/expo-llm-wiki/guides/source-store/#delete-and-dump).

## The parse report

`parseOkfBundle` never throws on a foreign bundle — it reports. Besides the
`dropped_pointer_values` field above, an OKF import result can carry `okf_parse_report`:

```ts
dump.okf_parse_report?.skippedFiles   // [{ path, reason }] — `no_type` (a v0.3 type-less file),
                                      // `path_not_allowed` (outside the layout); capped at 100,
                                      // `skippedFilesOmitted` holds the rest as a count
dump.okf_parse_report?.droppedValues  // [{ path, key, reason }] — unreadable mapped keys, anchor
                                      // or alias drops, a non-scalar `status`, ignored `sources`
                                      // entries (`sources_entry_invalid:<n>`), wrong-typed values
```

It is present only when something was skipped or dropped, carries bundle paths, key names and
reason slugs (never a value), and `importDump` ignores it. It is how you notice that a
hand-edited bundle imported with less fidelity than it carries.

## Limits

- **Trust tiers are earned by current events.** A tier is derived from the `verified` events at or
  after the fact's `generated.at` — a human verification made before the text was last rewritten
  no longer confers `human-reviewed`. A fact you wrote yourself and rewrite yourself keeps its
  sticky tier (the engine never claims your authorship); give it an actor with `setGeneratedBy()`
  when you want rewrites to de-current older verifications.
- **`excludeDrafts` hides every status except `stable` and `deprecated`.** An unknown status is
  visible on default reads, counted in `lint().unknownStatus`, and cleared with
  `setLifecycleStatus(id, entityId, 'stable')`.
- **The frontmatter parser reads one level of block structure.** What lies past it is kept as raw
  lines for an unknown key and dropped with a report for a known one; anchors and aliases are
  never kept.
- **Extras outlive a rewrite.** An unknown key that described the old text stays after the
  librarian or heal rewrites a fact in place — the engine keeps the keys it does not know.
- **A foreign `status: deprecated` does not end validity.** This engine derives validity from
  `valid_to`, not from the wire status.
- **Identical `upsertGraph()` replays still advance `generated.at`** for rows that carry an actor.
- **Older cores read `llm-wiki/3` bundles silently wrong.** A core older than this release drops
  the entity summary, mis-stores a path-form `superseded_by`, and treats an unparseable
  `stale_after` as never stale — nothing fails loudly. Export with `profile: 'llm-wiki/2'` for a
  reader pinned to an older version.

## OKF across the ecosystem

OKF is the shared exchange format of the Core LLM Wiki family.
[Curated Thoughts](https://github.com/equationalapplications/curated-thoughts) backs up and restores
its whole brain as OKF zip bundles, and
[Curated Journal](https://github.com/equationalapplications/curated-journal) imports and exports
the same bundles on mobile. Bundles declare their profile (`llm-wiki/1` through `llm-wiki/3`) in
the root index, and every reader in the family accepts the older profiles — so a `llm-wiki/2`
bundle keeps working, and an app pinned to an older release of this library can be served by
exporting with `profile: 'llm-wiki/2'`.

## Lower-level primitives

Need to produce OKF from your own data model? Use the zero-dependency
[`@equationalapplications/core-okf`](/expo-llm-wiki/packages/core-okf/) package. The normative
profile spec is in [`docs/okf-profile.md`](https://github.com/equationalapplications/expo-llm-wiki/blob/main/docs/okf-profile.md).
