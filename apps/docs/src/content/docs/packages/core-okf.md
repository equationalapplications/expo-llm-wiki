---
title: core-okf
description: Zero-dependency primitives for parsing and producing Open Knowledge Format v0.1–v0.3 bundles.
sidebar:
  order: 5
---

`@equationalapplications/core-okf` · [npm](https://www.npmjs.com/package/@equationalapplications/core-okf) · [source](https://github.com/equationalapplications/expo-llm-wiki/tree/main/packages/okf)

Low-level, database-agnostic building blocks for [OKF](https://github.com/open-knowledge-format/open-knowledge-format).
To convert a wiki to and from OKF directly, use `formatOkfBundle` and `parseOkfBundle` from core
instead. See the [OKF guide](/expo-llm-wiki/guides/okf/).

```bash
npm install @equationalapplications/core-okf
```

| Function | Purpose |
|---|---|
| `serializeFrontmatter(obj, { rawBlocks? })` / `parseFrontmatter(text)` | YAML frontmatter, including flow mappings and sequences, comments and one bounded level of block structure; `parseFrontmatter` hands back what it cannot represent as `raw` lines plus `issues` entries, and `rawBlocks` re-emits those lines verbatim |
| `buildConceptDocument(fm, body, { rawBlocks? })` / `parseConcept(text)` | Build or split one concept file |
| `buildIndexMd(sections)` / `buildRootIndexMd(version, sections, { profile?, bundleMetadata?, rawBlocks? })` | Directory and root indexes; `bundleMetadata` round-trips root-index frontmatter (the reserved `x-llm-wiki-raw` slot is written only on `llm-wiki/3` and stripped on older profiles) |
| `buildLogMd(entries)` / `parseLogMd(text)` | Append-only chronological logs |
| `extractMarkdownLinks(text)` | Relative links → `{ text, path }` (graph edges) |
| `deriveEventId(input)` | Deterministic id for a log line with no id comment ([profile §7](https://github.com/equationalapplications/expo-llm-wiki/blob/main/docs/okf-profile.md)) |
| `createEventIdDeriver(input)` | The same id at many occurrences: returns `(occurrence) => id`, hashing the summary once |
| `parseOkfTimestamp(value)` | OKF v0.3 §5 timestamps: RFC 3339 date-times with an explicit offset and date-only forms (UTC start of day); epoch ms or `null` — an offset-less date-time is invalid |
| `deriveTrustTier(verified, generatedAt?)` | `'unverified' \| 'machine-confirmed' \| 'human-reviewed'`. With the optional second parameter, only events at or after `generated.at` are current; a bare `{ by, at }` mapping is accepted |
| `isStaleAfter(staleAfter, now)` | Staleness against an absolute cutoff: absent values are not stale, unparseable values are **stale**, never fresh |
| `parseVerifiedFlexible(value)` / `parseSourcesFlexible(value)` | Accept either an array or a bare mapping; a source entry without a non-empty string `resource` is ignored and counted |

```ts
const md = buildConceptDocument({ type: 'task', id: 'task_1' }, '# Buy groceries');
const { frontmatter, body } = parseConcept(md);
```

Conformance fixtures are in [`packages/okf/fixtures`](https://github.com/equationalapplications/expo-llm-wiki/tree/main/packages/okf/fixtures), and the profile spec is in
[`docs/okf-profile.md`](https://github.com/equationalapplications/expo-llm-wiki/blob/main/docs/okf-profile.md).
