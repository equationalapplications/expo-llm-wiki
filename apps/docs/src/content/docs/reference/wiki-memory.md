---
title: WikiMemory API
description: Every public method on WikiMemory, grouped by task, with signatures and links to the guides.
sidebar:
  order: 1
---

```ts
import { createWiki, WikiMemory } from '@equationalapplications/core-llm-wiki';

const wiki = createWiki(adapter, options);   // ≡ new WikiMemory(adapter, options)
await wiki.setup();                          // await before any other call
```

In Expo, `createWiki` takes an `expo-sqlite` database instead of an adapter.

## Lifecycle

| Method | Returns | Notes |
|---|---|---|
| `setup(opts?: { migrations?: 'allow' \| 'refuse' \| 'auto' })` | `Promise<void>` | Creates tables and runs migrations. Idempotent. [Leases →](/expo-llm-wiki/guides/serverless-hosting/#long-migrations-inside-a-lease) |
| `drain()` | `Promise<void>` | Waits for background jobs in auto mode, and for the removal drain that `setup()` started when `drainExternalDeletionsOnSetup` is on |
| `clearVectorCache()` | `void` | Frees cached parsed vectors |
| `syncSearchIndex(entityId?)` | `Promise<void>` | Re-syncs the keyword index after `upsertGraph`. With no argument, it also retries a failed FTS5 init. It also calls the removal hook for the ids `upsertGraph` superseded, which can take up to `deletionHookTimeoutMs` per id. It never drains an entity's wider backlog. |

## Write

| Method | Returns | Guide |
|---|---|---|
| `write(entityId, { event_type, summary, occurred_at?, related_entry_id? })` | `Promise<void>` | [How it works](/expo-llm-wiki/concepts/how-it-works/) |
| `ingestDocument(entityId, { sourceRef, sourceHash, documentChunk, maxChunkLength?, chunkOverlap?, chunkConcurrency?, promptOverride? }, { onDuplicateHash? }?)` | `Promise<IngestResult>` | [Ingest](/expo-llm-wiki/guides/ingest-documents/) |
| `upsertGraph(entityId, { sourceRef, sourceHash, nodes, edges }, tx)` | `Promise<{ nodesWritten, edgesWritten, superseded }>` | [GraphRAG](/expo-llm-wiki/guides/graphrag/#seed-a-graph-without-an-llm) |
| `remember(entityId, { title, body, tags?, confidence?, source_type?, okf_type?, valid_from? })` | `Promise<WikiFact>` | [Direct fact writes](#remember) |
| `supersede(entityId, oldId, { title, body, … }, { validFrom? }?)` | `Promise<{ newId }>` | [Temporal](/expo-llm-wiki/guides/temporal-facts/) |
| `expire(entityId, factId, { at? })` | `Promise<void>` | [Temporal](/expo-llm-wiki/guides/temporal-facts/) |
| `reopen(entityId, factId)` | `Promise<{ valid_to: number \| null }>` | Returns a superseded fact to live once its replacement is forgotten. [Temporal](/expo-llm-wiki/guides/temporal-facts/#reopen-a-superseded-fact) |
| `importDump(dump, { merge? }?)` | `Promise<ImportDumpResult>` | `merge` defaults to `false` (replace the entity). Returns `skippedSources`, the stored sources the import refused. [OKF](/expo-llm-wiki/guides/okf/) |

### remember

```ts
const fact = await wiki.remember('user-123', {
  title: 'Prefers merge commits',
  body: 'Kurt wants PRs merged with merge commits, never squashed.',
  tags: ['git'],
  okf_type: 'Preference',
  valid_from: Date.parse('2026-03-01'),
});
fact.id; // 'fact_…'
```

Stores one mutable fact in one transaction, with no text-generation (LLM) call, and returns the stored row (`WikiFact`, with timestamps, defaults, `isStale` and `trustTier` — derived from current verification events, i.e. those at or after the fact's `generated.at`). Use it when the host already knows the fact. To replace a fact, use [`supersede()`](/expo-llm-wiki/guides/temporal-facts/) so history is kept.

| Field | Type | Default |
|---|---|---|
| `title` | `string`, required, non-empty after trim | |
| `body` | `string`, required (`''` allowed) | |
| `tags` | `string[]` | `[]` |
| `confidence` | `'certain' \| 'inferred' \| 'tentative'` | `'certain'` |
| `source_type` | `'user_stated' \| 'user_confirmed'` | `'user_stated'` |
| `okf_type` | `string \| null` | `null` |
| `valid_from` | epoch ms, finite and >= 0 | `created_at` |

- **Validation.** Throws `TypeError` before anything is written. An explicit `null` for `confidence` or `source_type` is rejected; omit the field to take the default. Nothing is clipped; length limits are the host's.
- **`okf_type`.** Follows the `upsertGraph` rule: the manifest's canonical slug when known, `WikiStrictOntologyViolation` under strict mode otherwise, and `null` otherwise.
- **Embedding.** When `llmProvider.embed` is configured it awaits one embedding call; failures surface as `embedding_failed` with `operation: 'remember'`, not a throw. Without `embed` the fact is keyword-only, and `getPendingMaintenance().reembedPending` picks it up once an `embed` exists.
- **No maintenance.** Never starts the librarian or heal and writes no event, in `'auto'` and `'deferred'` mode alike.
- **Not idempotent.** Two identical calls store two facts. Hosts that expose retries own the idempotency key.
- **Transactions.** Opens its own transaction. Do not call it inside `withTransactionAsync`.

## Read

| Method | Returns | Guide |
|---|---|---|
| `read(entityId \| entityId[], query, ReadOptions?)` | `Promise<MemoryBundle>` | [Retrieval](/expo-llm-wiki/concepts/retrieval/) |
| `traverseGraph(entityId, GraphTraversalOptions)` | `Promise<{ nodes, edges }>` | [GraphRAG](/expo-llm-wiki/guides/graphrag/) |
| `history(entityId, factId)` | `Promise<WikiFact[]>` | [Temporal](/expo-llm-wiki/guides/temporal-facts/) |
| `getMemoryBundle(entityId)` | `Promise<MemoryBundle>` | All non-deleted facts, tasks and edges, plus the 10 newest unforgotten events. Use `exportDump()` for a full copy |
| `exportDump(entityIds?, { includeForgotten? }?)` | `Promise<MemoryDump>` | [OKF](/expo-llm-wiki/guides/okf/). Forgotten (soft-deleted) rows are excluded unless `includeForgotten: true` |
| `getRetentionPolicy()` | `{ retainSoftDeletedFor, retainEventsFor, pruneSupersededAfter }` | The retention windows `runPrune()` uses when the host runs it, in days (`null` = keep forever); `erase()` ignores `retainSoftDeletedFor`. Read-only, for disclosure |
| `getEntitySummary(entityId)` | `Promise<string \| null>` | |

## Change detection & inventory

| Method | Returns |
|---|---|
| `hasChanged(entityId, sourceRef, sourceHash)` | `Promise<boolean>` |
| `hasChanged(entityId, [{ sourceRef, sourceHash }])` | `Promise<{ sourceRef, changed, duplicateOf? }[]>` |
| `pendingSources(entityId, [{ sourceRef, sourceHash }])` | `Promise<{ sourceRef, status: 'new' \| 'changed' \| 'partial' \| 'current' }[]>` |
| `listSourceRefs(entityId)` | `Promise<{ sourceRef, sourceHash: string \| null, factCount, lastIngestedAt, stored: { charCount, staleHash? } \| null }[]>` |
| `storeSource(entityId, { sourceRef, sourceHash, text })` | `Promise<StoreSourceResult>` — refusals return `{ stored: false, diagnostics }`; a busy lock throws. Added in 9.2.0. [Source text store](/expo-llm-wiki/guides/source-store/) |
| `getStoredSource(entityId, sourceRef)` | `Promise<StoredSource \| null>` — the text exactly as handed |
| `listStoredSources(entityId, opts?)` | `Promise<StoredSourceSummary[]>` — keyset paging on `source_ref` order via `opts: { afterSourceRef?, limit? }`; a defined `afterSourceRef` or `limit` starts paging (default limit 200); omitted `opts`, `{}`, or `{ limit: undefined }` returns the full listing; invalid args (including null option keys) throw. Paging added in 9.20.0. |
| `hasStoredSource(entityId, sourceRef)` | `Promise<boolean>` — point probe; hash-blind; normalize-first, blank string → false; a non-string ref (`null`, a number) also → false, no throw either way. Added in 9.20.0. |
| `findSourceRefsByHash(entityId, sourceHash)` | `Promise<string[]>` |
| `listEntityIds({ prefix? }?)` | `Promise<string[]>` |

`listSourceRefs()` returns one row per live `sourceRef`: soft-deleted rows and rows with a null
`sourceRef` are excluded. `sourceHash` and `lastIngestedAt` come from the most recently updated
live row for that `sourceRef`, and `factCount` counts the live rows.

`stored` compares the source text store with the ref's live facts, in three states: text stored
with a matching hash (`{ charCount }`), text stored under a stale hash
(`{ charCount, staleHash: true }`), or nothing stored (`null`). Added in 9.2.0. See
[Source text store](/expo-llm-wiki/guides/source-store/).

## Maintenance

| Method | Returns | Guide |
|---|---|---|
| `runLibrarian(entityId, { promptOverride? }?)` | `Promise<void>` | [Maintenance](/expo-llm-wiki/guides/maintenance/) |
| `runHeal(entityId, { promptOverride?, batchSize? }?)` | `Promise<HealResult>` | |
| `runReembed(entityId?, { skipExisting?, force? }?)` | `Promise<{ embedded, skipped, failed, deferred, permanentlyFailed }>` | |
| `runPrune(entityId, { retainSoftDeletedFor?, retainEventsFor?, vacuum? }?)` | `Promise<{ entries, tasks, events }>` | With `vacuum: true`, an incomplete post-VACUUM checkpoint throws `CheckpointIncompleteError` after the deletes land; persistent reader connections make this routine |
| `runOntologyBackfill(entityId, { batchSize?, promptOverride?, classifier?, tokenBudget? }?)` | `Promise<{ scanned, typed, failedValidation, abstained, edgesAdded, remaining, deferred, skipped, budgetStop? }>` | [Ontologies](/expo-llm-wiki/guides/ontologies/#backfill-untyped-facts) |
| `getPendingMaintenance(entityIds?)` | `Promise<PendingMaintenance[]>` (adds `pendingExternalDeletions?`; removal-only entities are listed only while a row is outside backoff) | [Deferred](/expo-llm-wiki/guides/maintenance/#deferred-maintenance) |
| `runPendingMaintenance({ entityIds?, tokenBudget?, deadlineMs?, jobs? }?)` | `Promise<{ perEntity, tokensUsed, estimated, remaining, stoppedReason, externalDeletions }>` | `jobs` accepts `'librarian'`, `'heal'`, `'reembed'`, `'externalDeletions'`, `'ontologyBackfill'` (default all). `externalDeletions` is `{ confirmed, pending }`. It runs first and doesn't use `tokenBudget`. It awaits the `setup()` removal drain first, when one was started. Typing runs as the `ontologyBackfill` job with `write()` never triggering it. |
| `runExternalDeletions(entityId?, { deadlineMs? }?)` | `Promise<{ confirmed, pending, failedIds, timedOut, transient? }>` | Delivers owed vector-index removals now. [Deleting data](/expo-llm-wiki/guides/deleting-data/#run-and-watch-the-removals) |
| `getPendingExternalDeletions(entityId?)` | `Promise<{ count, oldestEnqueuedAt, maxAttempts }>` | Owed removals, without calling your hook |
| `getEntityStatus(entityId)` | `{ ingesting, librarian, heal }` | |
| `subscribeEntityStatus(entityId, cb)` | `() => void` (unsubscribe) | |

## Delete

| Method | Returns |
|---|---|
| `forget(entityId, { entryId? \| taskId? \| sourceRef? \| sourceHash? \| clearAll?, includeEvents?, eventId? }, { dryRun? }?)` | `Promise<{ deleted: { entries, tasks, events? }, metadataReset? }>`. With `eventId`, `deleted.events` is `0 \| 1`: whether the event row was marked forgotten. A `sourceRef`/`sourceHash` forget also hard-deletes the matching stored text and passages in the same transaction; `clearAll` deletes the entity's whole store. |
| `forget(entityId, { entryId, includeChain: true }, { dryRun? }?)` | `Promise<ForgetResult>` with `chainEntryIds`. Also forgets the entry's supersession chain: it follows supersession links in the directions reachable from the selected entry (for A→C←B, forgetting A reaches C but not B), up to 100 links per direction. `chainEntryIds` lists the chain entries reached; `truncated: true` means links deeper than the 100-link per-direction cap were left unforgotten. The dry run counts only live entries in `deleted.entries` |
| `erase()` | `Promise<EraseReport>` — verified erasure of every forgotten fact in scope (unforgotten events are kept; events forgotten with `forget({ eventId })` are deleted). A step failure throws `EraseStepError` carrying the report with `verified: false`; a refusal before the pipeline starts throws a plain `WikiBusyError` with no report. See [Deleting data](/expo-llm-wiki/guides/deleting-data/) |
| `erase({ rebuild: true })` | `Promise<EraseReport>` — as `erase()`, but rebuilds the entries FTS index in place of the corrupt-index optimize, then `optimize` still runs on both tables; the retired index table is reclaimed before the final checks |

## Ontology

| Method | Returns |
|---|---|
| `getOntologyManifest(entityId)` | `Promise<{ mode, manifest } \| null>` |
| `setOntologyManifest(entityId, manifest, { mode? }?)` | `Promise<void>` |
| `setOntologyManifests([{ entityId, manifest, mode? }], { ifAbsent? }?)` | `Promise<{ written, skipped }>` |

## Review, trust & health

| Method | Notes |
|---|---|
| `listDrafts(entityId, { limit?, cursor? }?)` | Returns `Promise<{ facts, nextCursor }>` |
| `promoteDraft(entryId, entityId, { by })` | Makes the fact `stable`. `by: 'human:*'` gives the human-reviewed trust tier — the verification is stamped with the write instant, so it is current until the next content write. |
| `setLifecycleStatus(entryId, entityId, 'draft' \| 'stable' \| 'deprecated')` | Three-value input even for rows imported with a status outside the vocabulary — this is the documented way to clear one. |
| `writeOkfTrust`, `writeOkfSources`, `setStaleAfter`, `setGeneratedBy` | OKF trust and provenance fields. Each has a `…Task` variant. |
| `lint(entityId)` | `Promise<{ danglingEdges, manifestViolations, untypedFacts, nodeTypeViolations, drafts, unknownStatus, unverifiedInferred, sample }>` — `unknownStatus` counts live facts whose status is none of the three (hidden by `excludeDrafts`; see [Trust & provenance](/expo-llm-wiki/concepts/trust-and-provenance/)) |
| `getInstructions(entityId)` | `Promise<{ ingest, librarian, heal, ontologyBackfill }>` effective system prompts |

## Outbox

| Method | Notes |
|---|---|
| `getUnprocessedOutboxEvents(limit = 100)` | Requires `enableOutbox: true` |
| `markOutboxEventsProcessed(eventIds)` | Deletes acknowledged events |

Used by [`prisma-outbox`](/expo-llm-wiki/guides/prisma-outbox/), or by your own sync worker.
