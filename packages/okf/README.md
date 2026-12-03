# @equationalapplications/core-okf

[![npm version](https://img.shields.io/npm/v/%40equationalapplications%2Fcore-okf?label=core-okf)](https://www.npmjs.com/package/@equationalapplications/core-okf) [![npm downloads](https://img.shields.io/npm/dm/%40equationalapplications%2Fcore-okf?label=downloads)](https://www.npmjs.com/package/@equationalapplications/core-okf)

## Overview

A zero-dependency library for parsing and producing [Open Knowledge Format (OKF) v0.1, v0.2 and v0.3](https://github.com/open-knowledge-format/open-knowledge-format) bundles. This package provides the raw primitives to work with OKF frontmatter, concept documents, and index/log files, completely decoupled from any specific database or data model.

For a ready-made `MemoryDump` ⇄ OKF bundle adapter, see the [OKF guide for `@equationalapplications/core-llm-wiki`](https://equationalapplications.github.io/expo-llm-wiki/guides/okf/).

For the llm-wiki interoperability profiles (`llm-wiki/1` through `llm-wiki/3`), see [`docs/okf-profile.md`](https://github.com/equationalapplications/expo-llm-wiki/blob/main/docs/okf-profile.md). Conformance fixtures live in [`fixtures/`](./fixtures/).

> **GraphRAG compatibility:** core-okf is database-agnostic. The adapter that can populate `llm_wiki_edges` for `traverseGraph()` lives in `@equationalapplications/core-llm-wiki`. See [GraphRAG guide](https://equationalapplications.github.io/expo-llm-wiki/guides/graphrag/).

## Installation

```bash
npm install @equationalapplications/core-okf
```

## API Reference

### `serializeFrontmatter` / `parseFrontmatter`

Produces and parses YAML frontmatter for OKF concept documents.

```typescript
const yaml = serializeFrontmatter({ type: 'fact', id: 'fact_123' });
const { frontmatter, rest } = parseFrontmatter(fileContent);
```

### `buildConceptDocument` / `parseConcept`

Combines frontmatter and markdown body into a single string, or splits an existing OKF file into its component parts.

```typescript
const markdown = buildConceptDocument({ type: 'task', id: 'task_1' }, '# Buy groceries');
const { frontmatter, body } = parseConcept(markdown);
```

### `buildIndexMd` / `buildRootIndexMd`

Generates directory index lists or root OKF catalog manifests.

```typescript
const sections = [{ heading: 'Facts', entries: [{ path: 'facts/fact_123.md', title: 'Fact 123' }] }];
const dirIndex = buildIndexMd(sections);
const rootIndex = buildRootIndexMd('0.1', sections);
```

### `buildLogMd` / `parseLogMd`

Serializes chronological append-only events or parses them back into discrete entries.

```typescript
const log = buildLogMd([{ date: '2026-06-23', text: 'Observation made' }]);
const events = parseLogMd(logContent);
```

### `deriveEventId`

Computes the deterministic id an OKF consumer gives a `log.md` line that has no
`<!-- id: … -->` comment (profile §7). The same line in the same entity always gets
the same id, so importing the log again skips it while the earlier copy is stored.

```typescript
const id = deriveEventId({
  entityId: 'demo',
  date: '2026-07-05',        // the heading text
  eventType: 'observation',
  summary: 'Linked to alpha',
  occurrence: 0,             // earlier id-less lines with the same date, type and summary
});
// 'evt_okf1_02dd42bf329719f258ab93b373f44506'
```

`createEventIdDeriver({ entityId, date, eventType, summary })` returns
`(occurrence) => id` with the same results, hashing the summary only once. Use it
when you need many occurrences of one line.

### `extractMarkdownLinks`

Parses relative markdown cross-links to map knowledge graph edges.

```typescript
const links = extractMarkdownLinks('See [preferences](facts/fact_abc.md) for more.');
// links: [{ text: 'preferences', path: 'facts/fact_abc.md' }]
```

## Monorepo Ecosystem

| Package | Purpose |
| --- | --- |
| [@equationalapplications/core-llm-wiki](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/core/README.md) | Persistent episodic memory |
| [@equationalapplications/expo-llm-wiki](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/expo/README.md) | Persistent episodic memory for Expo/React Native |
| [@equationalapplications/react-llm-wiki](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/react/README.md) | Persistent episodic memory for Web |
| [@equationalapplications/prisma-outbox](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/prisma-outbox/README.md) | Sync SQLite outbox events to Prisma |
| [@equationalapplications/core-llm-tools](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/core-llm-tools/README.md) | Gemini tool schemas and capability injector |
| [**@equationalapplications/core-okf**](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/okf/README.md) | Zero-dependency Open Knowledge Format (OKF) v0.1–v0.3 primitives — parse and produce interoperable knowledge bundles. |
| [@equationalapplications/schema-org-llm-wiki](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/schema-org/README.md) | Curated schema.org warm-agent ontology manifest |
| [@equationalapplications/schema-software-org](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/schema-software-org/README.md) | Software-organization executive ontology manifest — 21 node types, 42 edges, warm-agent superset, data-only |
| [@equationalapplications/mcp-server](https://github.com/equationalapplications/expo-llm-wiki/blob/main/packages/mcp-server/README.md) | MCP server exposing hosted cloud memory tools to coding agents |

## OKF v0.1–v0.3 conformance

This package conforms to the [Open Knowledge Format specification](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md) (v0.1 through v0.3) and ships conformance fixtures for each profile it reads. Helpers added for v0.2:

- `deriveTrustTier(verified)` — derive `'unverified' | 'machine-confirmed' | 'human-reviewed'`.
- `isStaleAfter(staleAfter, now)` — staleness check against an absolute cutoff.
- `parseVerifiedFlexible(value)` — accept either an array or a bare `{ by, at }` mapping.
- `extractFootnotes(body)` / `serializeFootnotes(footnotes)` — preserve footnote attribution verbatim.
- `parseFlowMapping(text)` / `parseFlowSequence(text)` — flow parsing with at most one level of mapping-value nesting (no anchors/aliases outside quoted strings).

Helpers added for v0.3:

- `parseOkfTimestamp(value)` — v0.3 §5 timestamps: RFC 3339 date-times with an explicit offset and date-only forms; returns epoch ms or `null` (an offset-less date-time is invalid).
- `deriveTrustTier(verified, generatedAt?)` — with the optional second parameter, only events at or after `generated.at` are current (§5.3); `team:` and unknown verifier schemes are non-human.
- `isStaleAfter` (§5.5) — an empty value is absent and an unparseable value is **stale**, never fresh.
- `parseSourcesFlexible(value)` — a bare mapping is one source; an entry without a `resource` is ignored and counted.
- `serializeFrontmatter(fm, { rawBlocks })` / `buildConceptDocument(fm, body, { rawBlocks })` — verbatim re-emission of the raw lines a parse handed back.
- `buildRootIndexMd` / `parseRootIndexMd` — bundle-root frontmatter metadata round-trip (§8.1), with the reserved `x-llm-wiki-raw` slot written only on `llm-wiki/3` and stripped on `llm-wiki/1` and `/2`.

The parser reads comments and one bounded level of block structure, and hands back what it cannot represent as `raw` lines plus `issues` entries; anchors and aliases are rejected wherever they appear at a node start.

The `serializeFrontmatter` function emits plain objects as flow mappings and actor strings (containing `/` or `:`) via `serializeActorString`. Anchor/alias expansion is rejected; only **unquoted** `&` or `*` characters are treated as opaque (quoted spans are excluded from the scan, so URL query strings like `"https://x/a?p=1&q=2"` remain valid).
