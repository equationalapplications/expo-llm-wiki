---
title: Diagnostics & observability
description: Receive typed, content-free reports of everything the engine drops or fails on, and route them to your telemetry.
sidebar:
  order: 12
---

Pass `onDiagnostic` (beside `llmProvider`, not inside `config`) to receive a report each time
the engine drops something or a background job fails:

```ts
const wiki = createWiki(db, {
  llmProvider,
  onDiagnostic: (d) => {
    // d.code, d.severity ('info'|'warn'|'error'), d.operation, d.trigger ('call'|'auto'),
    // d.entityId, d.at, d.message, d.detail?
    telemetry.record(d);
  },
});
```

## Guarantees

- **Content-free.** Diagnostics carry IDs, indexes, counts, ontology slugs, and reason slugs.
  They never carry fact text, LLM output, provider error messages, or content hashes, so they're
  safe to send to third-party telemetry.
- **Isolated.** The hook is called synchronously, and a throwing hook never affects the operation.
- **Delivered after commit.** Diagnostics describe work that really happened. Most are delivered
  after the transaction commits, and an operation that throws before it commits delivers none.
  `upsertGraph` runs in your transaction, so ignore its diagnostics if you roll back. Some calls
  deliver diagnostics and then still throw, and those diagnostics are accurate:
  - `importDump` commits each entity separately. If an entity throws, the entities already
    committed have delivered theirs, and so may the entity that threw, if it threw after its own
    commit.
  - Ingest delivers its LLM-pass diagnostics when a duplicate-hash race rolls back its write.
  - `llm_usage` is delivered as each model call returns.
- **Forward-compatible.** New codes are added in minor releases. Ignore codes you don't recognize.

## Codes

| Code | Raised when |
|---|---|
| `ingest_chunk_failed` | A chunk's response couldn't be parsed |
| `fact_rejected` / `task_rejected` | An item in the model output was invalid |
| `fact_deduplicated` | A duplicate fact in one ingest was skipped |
| `edge_dropped` | An edge failed ontology validation or its target wasn't found |
| `embedding_failed` | `embed()` failed for a fact |
| `hook_failed` | A host hook (for example `onEmbeddingPersisted`) failed |
| `background_job_failed` | An auto-run librarian or heal job failed |
| `supersede_scheduled_end_replaced` | A supersede overwrote a fact's future-dated `valid_to` (`severity: 'info'`; `operation: 'supersede'` or `'librarian'`; `detail.factId`, `detail.priorValidTo`). The old end is kept in `prior_valid_to`; `reopen()` restores it. See [Temporal](/expo-llm-wiki/guides/temporal-facts/#rules) |
| `external_deletion_pending` | Removals are still owed to your vector index (`operation: 'externalDeletion'`; `detail.count`, `detail.oldestEnqueuedAt`, `detail.maxAttempts`). On the first `setup()` with a hook, a count with `maxAttempts: 0` and an old `oldestEnqueuedAt` is usually the backlog from before the store had an index; see [Adding an index to an existing store](/expo-llm-wiki/guides/deleting-data/#adding-an-index-to-an-existing-store). See also [Deleting data](/expo-llm-wiki/guides/deleting-data/#run-and-watch-the-removals) |
| `external_deletion_discarded` | Owed removals were dropped without a call because of `forceDeleteIgnoreRankerHook` (`detail.count`) |
| `vector_removals_backlog` | The pending external-removal ledger is over the warning threshold while the store has no hook and the "external index in use" record is set, on a host-owned prune pass (`operation: 'prune'`; `detail.count`, `detail.oldestEnqueuedAt`, `detail.maxAttempts`) |
| `vector_removals_trim_failed` | A prune-time check of pending external vector removals failed (probe, stats, or trim) and will retry on the next prune pass (`operation: 'prune'`; `detail.reason`). See [Deleting data](/expo-llm-wiki/guides/deleting-data/#draining-is-your-job) |
| `heal_skipped` | Heal skipped work |
| `heal_deleted` / `heal_downgraded` | Heal applied (or withheld) a model-directed delete / downgrade. `detail` is `{ factId, reason }` — `reason: 'applied'` (verdict applied; passed the confidence gate only when screening is on), `'applied_unscreened'` (screening on, no valid confidence, applied ungated), or `'below_floor'` (withheld; `detail.confidence` carries the declared value). See [Heal clocks and auditability](/expo-llm-wiki/reference/configuration/#heal-clocks-and-auditability); receipts reach only your `onDiagnostic` hook |
| `grounding_missing` / `grounding_failed` | [Grounding](/expo-llm-wiki/guides/drafts-and-grounding/#grounding) didn't pass |
| `classification_low_confidence` / `classification_invalid` | A classifier answer was rejected: in the ontology backfill, at the librarian write door under `systemOne.typeOnWrite: 'auto'`, or at the ingest door under `systemOne.typeOnIngest: 'auto'` (`classification_invalid` also covers a thrown `classify`, `detail.reason: 'classify_threw'`) |
| `classification_abstained` | `info`. The classifier declined to type a fact (the `none_of_these` answer). Emitted by the classifier backfill, by the librarian write door under `systemOne.typeOnWrite: 'auto'` and by the ingest door under `systemOne.typeOnIngest: 'auto'`; the fact stays untyped (`detail.factId`, `detail.writer: 'classifier'`) |
| `context_overflow_skipped` | An item's prompt overflowed the model's context window and the item was skipped. Emitted by heal, generative ontology backfill, classifier backfill, the ops librarian (extract and resolve), the write-time typing step of both librarian strategies, and the ingest-time typing step. `detail` is `{ factId }` for a fact, `{ sourceRef }` for a librarian event, or `{ itemIndex }` for an ops-resolve candidate |
| `librarian_gate` / `librarian_op_rejected` / `resolve_failed` / `contradicts_document` | Outcomes of the ops librarian |
| `librarian_rewritten` / `librarian_superseded` | The ops librarian rewrote an engine-inferred fact in place (`detail.factId`), or ended a fact's validity with a replacement (`detail.factId`, `detail.replacementId`). Ids only, never text |
| `node_type_assigned` | A fact got an ontology node type (`detail.okfType`, `detail.writer`: `'classifier'`, `'llm'` or `'inherited'`). The librarian and `ingestDocument()` emit it at the write door for model-typed facts (`'llm'`), and for classifier-typed facts under `systemOne.typeOnWrite: 'auto'` / `systemOne.typeOnIngest: 'auto'` (`'classifier'`, with `detail.confidence`); ingest receipts carry `detail.sourceRef` |
| `source_pointer_unresolved` | A stored librarian fact carries no source pointer because the model answer could not yield one. Also emitted when the librarian merged such a candidate into an existing fact in place: `detail.factId` is then the merged fact, and its `derived_events` list was not extended |
| `source_event_gone` | An ops librarian candidate was dropped whole at apply time because the event it came from was unavailable at apply time: deleted outside the engine (`detail.reason: 'gone'`, for example direct SQL) or forgotten with `forget({ eventId })` by another instance or host SQL while the pass ran (`'forgotten'`). `detail` is `{ itemIndex, sourceRef, reason }`, ids and a slug only. Candidates whose pointer could not be resolved are not dropped |
| `derived_events_invalid` | A dump import met a malformed `derived_events` value and stored null (`detail.factId` only; OKF frontmatter reports it through `dropped_pointer_values` with the reason `derived_events_malformed`) |
| `source_pointer_invalid` | A dump import met a malformed source pointer value and stored a null pointer (OKF frontmatter reports malformed pointers differently: check `dropped_pointer_values` on the `parseOkfBundle` result) |
| `okf_extra_invalid` (`warn`) | `importDump` met a malformed or oversized `okf_extra` and stored null, or dropped one raw-block entry no parse could have produced (`detail.factId` or `detail.taskId`, plus `detail.reason`: `not_object`, `too_large`, `not_serializable`, `raw_block_invalid` — ids and a slug, never the value). Unmapped OKF frontmatter keys report through `okf_parse_report.droppedValues` instead |
| `okf_verified_corrupt_dropped` (`warn`) | `okf_verified` elements that violate the element contract were dropped instead of being persisted or exported — a non-object entry under the #510 plain-object rule, or (on export only) a plain object nested past the OKF §2.6 one-level bound: on `importDump` from a dump's fact or task row, on `write` when an append filters the caller's batch or rewrites stored history over corrupt elements, and on `formatOkfBundle` export (#519). On export the element is omitted from that row's wire `verified` list and the export keeps going (`operation: 'exportDump'`; `detail.factId` or `detail.taskId` names the row; `detail.count` aggregates; ids and a count, never the values). Accepted bounds: two concurrent appends on one corrupt row can double-report the same stored drops, and a drop appended inside a **host-owned transaction that later rolls back** stays delivered — the engine cannot see the host's rollback; only engine-owned transactions (e.g. `promoteDraft`) suppress delivery on rollback. On export the diagnostic is emitted by the `formatOkfBundle` call itself, not by `wiki.exportDump()` — hosts routing on `operation` should expect it outside the engine call (details in [Reading `okf_verified`](#reading-okf_verified-off-a-fact-or-task)) |
| `okf_nonfinite_row_field_omitted` (`warn`) | A non-finite numeric row field (e.g. `priority` or `access_count` holding `Infinity`/`NaN` — reachable from a foreign bundle's `1e999` persisted as REAL, or a legacy TEXT priority mapped through `Number()`) was omitted from the exported frontmatter instead of aborting the whole export; `deleted_at` falls back to epoch 0 so a tombstone stays a tombstone (`detail.factId`/`detail.taskId` names the row; `detail.keys` names the paths; `detail.count` aggregates) |
| `okf_sources_corrupt_dropped` (`warn`) | An `okf_sources` entry violating the entry contract — not a plain object (or a non-plain prototype, e.g. a `Date`), no non-empty string `resource`, a per-entry `usage_window` that is not a plain object, or nested past the writer bound (any writer exception counts) — was dropped from that row's exported `sources` list instead of aborting the whole export (#522; valid sibling entries stay; bare valid object wraps to a one-element list with no drop) (`operation: 'exportDump'` on `formatOkfBundle`; `detail.factId`/`detail.taskId` names the row; `detail.count` aggregates; ids and a count, never the values; the `droppedSources` return receipt is 1-for-1) |
| `okf_usage_window_corrupt_dropped` (`warn`) | A corrupt `usage_window` value — not a plain object, or carrying a non-scalar field (e.g. `from: { deep: x }`, which serializes but violates the `{ from, to }` window contract) — was omitted WHOLE from the exported frontmatter instead of aborting the whole export or emitting a half-window (#522; a normal `null`/`undefined` window stays absent with no diagnostic) (`operation: 'exportDump'` on `formatOkfBundle`; `detail.factId`/`detail.taskId` names the row; `detail.count` is 1; the `droppedUsageWindow` return receipt is 1-for-1) |
| `okf_bundle_metadata_invalid` (`warn`) | `importDump` met a malformed or oversized root-index metadata record and treated it as absent (a replace-mode import then deletes the stored key), or dropped one raw-block entry no parse could have produced (`detail.reason`; same slugs) |
| `llm_usage` | Token usage per LLM call (requires `config.reportLlmUsage: true`) |
| `read_budget` | How many facts a `tokenBudget` read packed |
| `event_retention_held` | Prune kept events because the librarian hasn't processed them yet (forgotten events are not counted; prune deletes them). To delete them on request, see [Wipe an entity completely](/expo-llm-wiki/guides/deleting-data/#wipe-an-entity-completely) |
| `import_tombstone_skipped` | `importDump` skipped live dump rows — facts and tasks — whose ids were forgotten locally (forget wins; holds while the tombstone is retained) (`detail.count`) |
| `prune_checkpoint_incomplete` (`warn`) | A prune ran with a partial failure and the post-VACUUM WAL checkpoint was also incomplete; deleted bytes may remain in the WAL |
| `event_created_at_clamped` | `importDump` re-dated future-dated events just after the current time, or after the librarian position if later (`detail.count`) |
| `event_created_at_restamped` | `importDump` re-dated events that would have sorted behind the librarian position or had an unusable `created_at`, or cleared an unusable `occurred_at` (`detail.count`, `detail.reason`) |
| `source_store_source_too_large` | A source document exceeded the per-document size cap and was not stored |
| `source_store_budget_exceeded` | Storing a source document would exceed the store UTF-16 code-unit budget and it was not stored |
| `source_store_hash_mismatch` | A source document text did not match its recorded hash and was not stored |
| `source_store_duplicate_hash` | A source document duplicated the hash of one already stored and was not stored |
| `source_store_text_not_storable` | A source document text could not be stored as given |
| `erase_secure_delete_off` (`error`) | secure_delete could not be confirmed ON on the connection; erasure is unverified and the erase was stopped. See [Deleting data](/expo-llm-wiki/guides/deleting-data/#the-pragma-requirement) |
| `erase_entity_skipped` (`warn`) | Erase skipped an entity because another operation held its prune lock |
| `erase_registry_sweep_skipped` (`info`) | Erase skipped the source_ref_index tombstone sweep because the table does not exist (pre-v9 store) |
| `erase_retired_vtab_undroppable` (`warn`) | A retired FTS table could not be dropped on a runtime without FTS5; its shadow tables' text rows were emptied (the `%_config` and `%_data` rows with ids 1 and 10 are intentionally kept) and the name stays listed until an FTS5-capable open drops it |
| `erase_fts_orphan_cleared` (`info`) | Erase cleared an orphaned FTS table left by a runtime that ran FTS5; the table is named in the detail |
| `erase_retired_remaining` (`error`) | Erase stopped: retired FTS tables still exist after reclamation; the erase is incomplete |
| `erase_tombstones_remaining` (`error`) | Erase stopped: soft-deleted rows remain in the database file after the erase pipeline (step 9 tombstone gate); the erase is incomplete and unverified. Re-run `erase()` after quiescing the store |
| `erase_retired_read_failed` (`error`) | Erase stopped: the retired-FTS-table inventory read failed (step 4 re-run check); the erase is incomplete and unverified. Re-run `erase()` after quiescing the store |

The five `source_store_*` codes are all `warn`. `storeSource` refusals carry them in the returned
`{ stored: false, diagnostics }` and fire them on the hook with `operation: 'sourceStore'`;
`importDump` fires them with `operation: 'importDump'` for stored sources it skipped — check
`skippedSources` on the [import result](/expo-llm-wiki/guides/source-store/#delete-and-dump).
See [Source text store](/expo-llm-wiki/guides/source-store/).

### Reading `okf_verified` off a fact or task

Repository reads return the stored verification list **raw** (#513 contract),
and so do outbox/sync payloads that echo a stored row on an upsert
(`EntryRepository.ts:484` / `TaskRepository.ts:255` re-parse the stored
column verbatim into the published payload).
Rows written before the #510 write guards — or by a non-engine writer — can
still hold corrupt (non-object) elements wearing the `OkfVerifiedEntry` type.
`deriveTrustTier` filters corrupt elements on read, so trust tiers are always
computed from the plain-object entries only. The filter guarantees an object,
not a well-formed entry: `{}` and `{ by: 123 }` pass it (the #510 rule is
deliberately that loose), so a host that reads `v.by` off a filtered element
can still see `undefined`. `latestVerified` also ignores corrupt elements,
but it runs when entries are written or parsed, never on a repository read:
`last_verified_at` and
`last_verified_by` are stored columns, and a row written by a non-engine
writer can carry values that disagree with the entries in the list.
Nothing is stripped at read time. Exports re-emit the stored `verified`
list verbatim **except** for the #519 export filter:
an element that violates the OKF element contract (a `null`, primitive, or
array entry) or is nested past the §2.6 one-level bound is omitted from
that row's exported `verified` list, and the export keeps going. The drop
is reported **unconditionally** through the `droppedVerified` field on the
`formatOkfBundle` return (`{ files, droppedVerified, droppedNonFinite, droppedSources, droppedUsageWindow }`; 1-for-1 with the
emissions, `[]` when nothing dropped) and through
`okf_verified_corrupt_dropped` (see the table above) **when the export
call carries your `onDiagnostic` handler** — the formatter has no engine
access, so the bare `formatOkfBundle(dump)` call omits without a
diagnostic but still returns the receipt:

```ts
const { files, droppedVerified } = formatOkfBundle(dump, { onDiagnostic });
// droppedVerified: [{ entityId, factId | taskId, count }, …] — same handler as engine options
```

The #522 sibling columns carry the same export-continue contract:
`okf_sources` entries that violate the entry contract are dropped
per-element (valid entries stay — `okf_sources_corrupt_dropped` +
`droppedSources`), and a corrupt `usage_window` value is omitted whole,
never a half-window (`okf_usage_window_corrupt_dropped` +
`droppedUsageWindow`; `count: 1`) — see the table rows above. The v1
profile emits neither key, so nothing is dropped or reported there.

`okf_nonfinite_row_field_omitted` (#521) is the sibling export-continue path
for **numeric** row fields: a non-finite `priority`/`access_count` (reachable
from a foreign `1e999` — SQLite stores ±Infinity as REAL — or a legacy TEXT
priority mapped through `Number()`) is omitted from the exported frontmatter
instead of throwing out of `serializeFrontmatter` and aborting the whole
bundle. Reported the same way: unconditionally via `droppedNonFinite` on the
return (`{ entityId, factId | taskId, keys, count }`), hydrated through
`onDiagnostic` when passed. A non-finite `deleted_at` falls back to epoch 0
(a tombstone stays a tombstone; an omitted key would re-import as live).

One more export-time consequence: a dropped event is gone from the
restored row's verification history, so a dropped `human:*` event can
lower a re-imported row's trust tier (for example `human-reviewed` →
`unverified`) — the safe direction, and reported by the same diagnostic.
Two fidelity notes: an element that survives the export filter can still
lose the whole `verified` list at parse when its strings hold characters
the writer does not quote — see
[#521](https://github.com/equationalapplications/expo-llm-wiki/issues/521).
And a stored **bare-object** `okf_verified` (a single event, not a list —
a hand-built dump can hold one) was silently omitted by exports before
#519 and is now wrapped to a one-element list and emitted.

The one remaining exception is by design:

- `llm-wiki/1` exports omit `verified` entirely (the v0.1 subset
  carries no verification history), so use the default `llm-wiki/3` profile
  if the wire bundle must carry it.

If your host touches elements directly, filter with the plain-object rule the engine uses:

```ts
const valid = (fact.okf_verified ?? []).filter(
  (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
);
```

The engine never fires `okf_verified_corrupt_dropped` on a read — that code
reports drops on the write paths (`importDump`, trust append) and on
bundle export (`formatOkfBundle`, `operation: 'exportDump'`) only.

## A practical router

```ts
onDiagnostic: (d) => {
  if (d.code === 'llm_usage') return meter.record(tenantId, d);
  if (d.severity === 'error') return Sentry.captureMessage(d.message, { extra: d });
  logger[d.severity](d.code, d);
},
```

## Other signals

| Callback | Fires when |
|---|---|
| `onRetrievalFallback(error)` | An embedding attempt failed and `read()` fell back to keyword search |
| `onVectorRankerFallback({ error, policy })` | Your `VectorRanker` rejected and a fallback policy was applied |
| `subscribeEntityStatus` | A job started or finished for an entity |
