import { extractSqliteCode } from './db/sqliteCodes';
import type {
  OkfFrontmatterValue,
  OkfSource,
  OkfSourceUsageWindow,
  OkfVerifiedEntry,
} from '@equationalapplications/core-okf';

/**
 * Platform-agnostic SQLite driver interface.
 * Each platform package (wiki-expo, wiki-react) provides an adapter
 * that wraps its native driver behind this interface.
 */
export interface SQLiteAdapter {
  execAsync(sql: string): Promise<void>;
  /**
   * `changes` must report the number of rows the statement actually wrote.
   * It must be 0 when a conflict clause suppresses a write (INSERT OR IGNORE,
   * or ON CONFLICT DO UPDATE ... WHERE), and must never be nonzero for a
   * suppressed write. A permitted write that modifies no column value still
   * counts the row, as SQLite does.
   *
   * This count is load-bearing beyond ownership checks: edge insertion
   * (and therefore upsertGraph's public edgesWritten), metadata compare-and-set,
   * soft-delete success reporting, and maintenance sweep counts all read it.
   * An adapter that under-reports silently corrupts those results.
   */
  runAsync(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  /**
   * Runs `fn` inside a transaction. A bare adapter implementation is not required to
   * serialize concurrent calls itself — `WikiMemory` wraps every adapter it's given in
   * `withSerializedTransactions` (see `db/serializedAdapter.ts`), which is what makes
   * transactions serialize in practice. Once wrapped, inside the callback use ONLY the
   * provided `tx` handle — never the outer database handle (captured via closure or
   * `this.db`). Calling the outer handle deadlocks against the transaction mutex;
   * calling `tx.withTransactionAsync` throws (nested transactions are unsupported).
   */
  withTransactionAsync<T>(fn: (tx: SQLiteAdapter) => Promise<T>): Promise<T>;
  closeAsync(): Promise<void>;
}

export interface PromptOverrides {
  ingestSystemPrompt?: string;
  healSystemPrompt?: string;
  ontologyBackfillSystemPrompt?: string;
  /**
   * Short domain guidance added, in a marked section, to the prompts that
   * author fact text (ingest, legacy librarian, ops extract), plus the
   * general leave-out rule sentence. Database-level default; per entity,
   * `librarian.guidanceForEntity` wins when it returns a non-empty string.
   * Capped at 2,000 characters (UTF-16 units); over-cap guidance is not
   * sent and emits `guidance_too_long`. Holds no secrets: it is sent to
   * the model on every authoring call.
   */
  guidance?: string;
}

export type OntologyMode = 'strict' | 'emergent' | 'off';

export type { SystemOneConfig, SystemOneThresholdSite } from './config/systemOne';
import type { SystemOneConfig } from './config/systemOne';

export interface OntologyNodeType {
  type: string;
  description: string;
  /** Optional parent type slug. One level only — the parent must exist in the
   *  same manifest and must not itself declare a `parent_type`. */
  parent_type?: string;
}

export interface OntologyEdgeType {
  type: string;
  source_type: string;
  target_type: string;
  description: string;
}

/**
 * Allowed node and edge types for an entity's ontology graph.
 * Persisted per entity and injected into librarian/ingest prompts when mode ≠ `off`.
 */
export interface OntologyManifest {
  node_types: OntologyNodeType[];
  edge_types: OntologyEdgeType[];
}

/**
 * Global ontology defaults and bootstrap manifests for known entities.
 * Per-entity mode and manifest overrides are stored in SQLite and managed via
 * `WikiMemory.getOntologyManifest` / `setOntologyManifest`.
 */
export interface OntologyConfig {
  /** Global default mode. Default: `'off'` (backward compatible — no typed extraction). */
  mode?: OntologyMode;
  /**
   * Bootstrap manifests for known entities at construction time.
   * Written to the database on first access if no row exists for that entity.
   */
  seedManifests?: Record<string, {
    manifest: OntologyManifest;
    mode?: OntologyMode;
  }>;
  /**
   * Engine default for `runOntologyBackfill`'s `classifier` option.
   * `'auto'` uses `llmProvider.classify` for node typing when present
   * (no edges are proposed); `'llm'` always uses `generateText`. Default `'llm'`.
   */
  backfillClassifier?: 'auto' | 'llm';
  /**
   * Maximum number of candidate typed nodes (titles) shortlisted per fact in
   * the backfill shortlist. Must be a finite integer >= 1; anything else throws. Default 10.
   */
  shortlistK?: number;
  /** Minimum classifier confidence to apply a node type. Finite, in [0, 1]. Default 0.5. */
  classifyMinConfidence?: number;
  /**
   * Batch size for scheduler-driven (`runPendingMaintenance`) ontology
   * backfill passes. Finite integer >= 1; invalid values fall back to the
   * default. Default 50. Does not change the manual `runOntologyBackfill`
   * default (25).
   */
  schedulerBatchSize?: number;
}

export interface ExtractedFactEdge {
  edge_type: string;
  target_title: string;
}

export interface OntologyUpdates {
  node_types?: OntologyNodeType[];
  edge_types?: OntologyEdgeType[];
}

export interface OntologyPromptContext {
  ontologyManifest: string;
  ontologyModeInstructions: string;
}

/**
 * The ontology prompt context for the WRITE builders (ingest, librarian, ops
 * extract; specs/type-on-write §5). Same two fields as `OntologyPromptContext`
 * plus a literal brand, so a write context and a backfill context are not
 * interchangeable at compile time.
 */
export interface WriteOntologyPromptContext {
  site: 'write';
  ontologyManifest: string;
  ontologyModeInstructions: string;
}

/** Ingest-time typing counters (specs/ingest-time-typing §9), on `IngestDocumentResult.typing`.
 * Only the fields ingest fills: there is no `unattempted` because `ingestDocument()` has no
 * token budget to run out. */
export interface IngestTypingCounters {
  /** Classify calls made (one per kept winner whose own slug did not already resolve). */
  asked: number;
  /** Classifier types that reached a stored row. */
  typed: number;
  /** Facts the classifier declined (abstain sentinel). */
  abstained: number;
  /** Answers below the `systemOne.minConfidence.typing` floor. */
  lowConfidence: number;
  /** Invalid answers and thrown `classify` calls. */
  invalid: number;
  /** Calls skipped for context overflow. */
  skipped: number;
}

/** Result of a single ontology backfill run. Omissions (facts the model declined
 * to classify) are carried by `abstained`, not derived from the other counters. */
export interface OntologyBackfillResult {
  /** Untyped facts sent to the model this run. */
  scanned: number;
  /** Facts that received an okf_type. */
  typed: number;
  /** Model classifications rejected (unknown/duplicate id, non-manifest type). */
  failedValidation: number;
  /** Untyped facts the typing model declined to classify — classifier abstains under
   * `onLowConfidence: 'leave'`, and generative omissions (facts the model sent no
   * classification for, including the `changes === 0` race). `scanned − typed −
   * failedValidation` no longer pins this down once escalation routes facts
   * between steps (specs/system-one-config §4-§5). */
  abstained: number;
  /** Edges persisted. */
  edgesAdded: number;
  /** Untyped facts still eligible after this run — safe host convergence signal: loop while > 0.
   * Always 0 when ontology mode is 'off' (nothing is eligible for typing while
   * disabled), so 0 does not imply queue exhaustion in that mode. */
  remaining: number;
  /** Untyped facts inside the recheck cooldown. */
  deferred: number;
  /** Facts a batch could not process even alone, skipped so the pass could finish.
   * Counts both unstamped `threw` skips (no cooldown; retried next pass) and stamped
   * `overflow_skip` skips (recheck cooldown, so they reappear as `deferred` next pass). */
  skipped: number;
  /** Present when a token budget stopped the pass early (spec §10.5). Unattempted facts stay
   * eligible (never cooldown-stamped). A host loop runs while `remaining > 0 && !budgetStop`,
   * else a fixed budget never converges. */
  budgetStop?: { requiredEstimate: number };
}

/** Result of a single `runReembed` sweep. */
export interface ReembedResult {
  /** Facts successfully (re-)embedded this sweep. */
  embedded: number;
  /** Facts with a valid existing embedding left untouched because
   * `skipExisting` was in effect (and no dimension mismatch forced a re-embed). */
  skipped: number;
  /** Facts whose embed attempt ran and failed this sweep. Includes
   * `storage_error` failures, which are not backoff-tracked (a marker is
   * itself a DB write — see the reembed README section). Convergence loops
   * should test this counter, never `deferred`. */
  failed: number;
  /** Previously failed facts still inside their exponential backoff window
   * (60s doubling, capped at 24h), not attempted this sweep. Not an error;
   * a later sweep retries them once the window elapses. */
  deferred: number;
  /** Facts excluded for good: a `float32_overflow` failure or 5 failed
   * lifetime attempts. `{ force: true }` retries these anyway. */
  permanentlyFailed: number;
}

/**
 * L3 heal-success record: a fact the model emitted a verdict for under a
 * truncated view of its own body. `originalBodyChars` lets an operator flag
 * the fact for re-inspection; `truncatedBodyChars` is the L3 cap actually
 * applied. Emitted by `PromptService.buildHealPrompt`, surfaced via
 * `HealResult.degraded`, mutually exclusive with `HealResult.skipped` on
 * `id` (a fact can be either healed-under-degradation or dropped — never
 * both).
 */
export interface DegradedRecord {
  id: string;
  originalBodyChars: number;
  truncatedBodyChars: number;
}

/** Result of a single heal run. */
export interface HealResult {
  /**
   * Heal candidates sent to the model this run. Counts candidates whose batch
   * came back unusable and landed in `skipped` as well — they reached the
   * provider too, so this is provider exposure, not successful throughput.
   */
  scanned: number;
  /**
   * Facts whose confidence was lowered to `tentative` — the stale-inferred SQL
   * pass (`inferred` → `tentative`) plus any model-directed downgrades, deduped.
   */
  downgraded: number;
  /** Facts soft-deleted — the orphan-marking SQL pass plus model-directed deletes, deduped. */
  deleted: number;
  /**
   * Every fact id this heal run left at reduced confidence (stale-inferred
   * SQL pass plus model-directed downgrades, deduped) — the ids behind
   * `downgraded`. Optional so existing `HealResult` literals (host mocks)
   * keep compiling; `doRunHeal` always populates it today. NOT disjoint
   * with `deletedIds`: a fact both downgraded and deleted in one pass
   * appears in BOTH lists (union-not-sum semantics — see the
   * `allDowngraded` / `allDeleted` unions in `doRunHeal`) — hosts must not
   * treat the lists as disjoint.
   */
  downgradedIds?: string[];
  /**
   * Every fact id this heal run soft-deleted (orphan SQL pass plus
   * model-directed deletes, deduped) — the ids behind `deleted`. Optional
   * so existing `HealResult` literals (host mocks) keep compiling;
   * `doRunHeal` always populates it today. NOT disjoint with
   * `downgradedIds` (see above).
   */
  deletedIds?: string[];
  /** New facts synthesized by heal. */
  newFactsCreated: number;
  /**
   * Candidates that could not converge after the helper's full escalation
   * path. `reason` distinguishes genuine non-convergence
   * (`'non_convergent'` — terminal give-up at attemptLevel 3, parse error,
   * or model-config error) from transient provider failures
   * (`'call_error'` — non-truncation error originating in `call()` at
   * `batch.length === 1`). `doRunHeal` excludes `'call_error'` ids from
   * `markHealChecked`'s cooldown stamp so a momentary provider hiccup does
   * not lock the fact out for `HEAL_RECHECK_MS`. Mutually exclusive with
   * `degraded` on `id`.
   */
  skipped: Array<{ id: string; reason: 'non_convergent' | 'call_error' }>;
  /**
   * L3 heal successes: facts the model emitted a verdict for under a
   * truncated view of their own body. Each entry carries the truncation
   * magnitude so an operator can flag the fact for re-inspection. The
   * corresponding log line `[WikiMemory] heal healed under degraded
   * context ...` fires for each entry. Mutually exclusive with `skipped`
   * on `id` — the reconciliation step in doRunHeal drops any record
   * whose id also appears in `skipped` (a contradiction: degraded means
   * healed, skipped means dropped).
   */
  degraded: Array<DegradedRecord>;
  /**
   * Heal candidates still eligible after this run — convergence signal: loop while > 0.
   *
   * This does NOT mean what it means for OntologyBackfillResult. Untyped facts are
   * a finite backlog that drains permanently; heal's candidates are the live mutable
   * corpus. `remaining === 0` means "every mutable fact is inside the recheck
   * cooldown", not "there is no more work" — it climbs back as the cooldown lapses
   * and as new facts are written. A host loop terminates, but it converges to
   * "corpus swept once this cooldown window", not to a drained queue.
   *
   * A pass that could not make progress (`searchUnavailable` or `budgetStop`
   * set) leaves `remaining > 0`, so a convergence loop must also stop on those:
   * `while (r.remaining > 0 && !r.searchUnavailable && !r.budgetStop)`.
   */
  remaining: number;
  /** Heal candidates inside the recheck cooldown. */
  deferred: number;
  /** Present when a token budget stopped the pass early (spec §10.5). Unattempted candidates stay eligible. */
  budgetStop?: { requiredEstimate: number };
  /**
   * True when the LLM pass was skipped because keyword search is unavailable
   * (heal anchors need it; spec #280). Candidates stay eligible and unattempted;
   * retry after `syncSearchIndex()` restores keyword search.
   */
  searchUnavailable?: true;
}

/**
 * Opt-in evidence check for LLM-authored facts (spec §6). Default off: 7.x
 * write behavior is unchanged. In `'draft'` mode, writers in `writers` must
 * quote their source; a fact whose quotes are missing or not found is stored
 * as a `draft` instead of being rejected.
 */
export interface GroundingConfig {
  mode: 'off' | 'draft';
  /** Default `['ingest']`. The librarian and heal synthesize across events; measure their pass rates before opting them in. */
  writers?: Array<'ingest' | 'librarian' | 'heal'>;
  /** Quotes shorter than this (after whitespace normalization) count as absent. Default 20. */
  minEvidenceChars?: number;
  /** Quotes retained per fact. Retention only; every quote is checked. Default 3. */
  maxEvidence?: number;
  /** Characters retained per quote. Default 300. */
  maxEvidenceChars?: number;
}

export interface LibrarianGateConfig {
  /** Neighbours fetched per candidate. Default 5. */
  k?: number;
  /** Cosine at or above which (with title Jaccard ≥ FUZZY_THRESHOLD) a candidate is a duplicate. Default 0.89 (calibrated against the 30 supersession scenarios). */
  dupThreshold?: number;
  /** Best-neighbour cosine below which a candidate is novel. Default 0.30 (calibrated against the 30 supersession scenarios). */
  novelThreshold?: number;
}
/** `'legacy'` is the 7.x add-only librarian. `'ops'` (default since 8.0.0) is the spec §5.1 / §5.3 dispatcher. */
export interface LibrarianConfig {
  strategy?: 'legacy' | 'ops';
  gate?: LibrarianGateConfig;
  /**
   * Per-entity librarian guidance (specs/librarian-guidance). Returns the
   * short domain instruction for `entityId`, or `undefined`/empty to fall
   * back to `config.prompts.guidance`. Called synchronously once per
   * librarian pass / ingest call; a throw or non-string return is treated
   * as no value (fallback + `guidance_resolver_failed` diagnostic). The
   * engine stores neither value. Lives under `librarian`, not `prompts`,
   * so `WikiConfig.prompts` stays a struct of plain strings.
   */
  guidanceForEntity?: (entityId: string) => string | undefined;
}

export interface WikiConfig {
  /**
   * Context-budget section (specs/context-budget). Absent, or
   * `budget: 'legacy'`, keeps today's caps byte-identical.
   * `budget: 'declared'` requires `contextWindowTokens` and derives the
   * per-op prompt caps from the host's declared window; invalid values throw
   * at construction (fail-fast, never fall back to legacy).
   */
  context?: {
    budget: 'legacy' | 'declared';
    /** Required under `budget: 'declared'`. */
    contextWindowTokens?: number;
    /** Chars per token for the host's tokenizer. Default 4. */
    charsPerToken?: number;
    /** Fraction of the derived window usable for prompts. Default 0.9. */
    safetyFraction?: number;
    /** Tokens held back for the model's reply. Default 4000. */
    outputReserveTokens?: number;
  };
  /** Source-store limits (spec source-store section 9). Defaults live in SourceStoreService. */
  sourceStore?: { maxCharsPerSource?: number; maxTotalChars?: number };
  /**
   * Prefix applied to every SQL table/index/trigger name. Must match
   * `^[A-Za-z][A-Za-z0-9_]{0,30}_$` (letter, then alphanumeric/underscore,
   * ending in `_`, max 32 chars total) — enforced in the `WikiMemory` constructor.
   * Default: `'llm_wiki_'`.
   */
  tablePrefix?: string;
  maxResults?: number;
  /** @deprecated Use maxResults */
  maxFtsResults?: number;
  pruneEventsAfter?: number;
  pruneRetainSoftDeletedFor?: number;
  /**
   * Days after `valid_to` before `runPrune` soft-deletes an expired or
   * superseded fact (the soft-delete retention then hard-deletes it).
   * Default null = keep history forever.
   */
  pruneSupersededAfter?: number | null;
  autoLibrarianThreshold?: number;
  autoHealThreshold?: number;
  orphanAfterDays?: number | null;
  staleInferredAfterDays?: number | null;
  maxChunkLength?: number;
  chunkOverlap?: number;
  chunkConcurrency?: number;
  /**
   * Maximum characters of `title + body + tags` passed to `llmProvider.embed()`
   * when embedding a fact. Longer input is clipped, not rejected.
   *
   * Default 6000 (~1,500 tokens), which fits common embedding windows including
   * nomic-embed-text's 2,048 tokens with headroom. Values above the 16,000
   * hard ceiling are clamped to it; the ceiling is a security control and
   * configuration cannot raise it.
   */
  maxEmbedChars?: number;
  /**
   * Max MiniSearch candidates passed to cosine scoring.
   * When set, MiniSearch pre-filters before the cosine scan.
   * Only applies when embed is provided and succeeds.
   * Default: undefined (full scan).
   */
  preFilterLimit?: number;
  /**
   * Hybrid blend weight (0.0–1.0).
   * 0.0 = pure keyword (skips embed() entirely).
   * 1.0 = pure semantic.
   * Values outside [0,1] are clamped. Ignored when embed is absent or throws.
   * Default: undefined (pure semantic when embed provided).
   */
  hybridWeight?: number;
  /**
   * Global prompt overrides for text generation calls (`ingestDocument`, `runLibrarian`, `runHeal`). Does not affect embedding generation. Runtime overrides on individual method calls take precedence.
   *
   * Returned verbatim by `getInstructions` and the `instructions_get` tool (formerly `wiki_get_instructions`; `memory:read`): never put secrets, API keys or private data here.
   */
  prompts?: PromptOverrides;
  /**
   * When true, entry and task mutations append an event to the internal outbox table.
   * The table is always created; this flag only controls whether writes occur.
   * @default false
   */
  enableOutbox?: boolean;
  ontology?: OntologyConfig;
  /**
   * System-One config surface (specs/system-one-config §1): typing mode,
   * per-site confidence floor, and low-confidence routing. Resolution chains
   * live in `utils/engineDefaults.ts` (`resolveSystemOneTyping`,
   * `resolveTypingMinConfidence`, `resolveSystemOneHealScreen`, `resolveHealScreenMinConfidence`).
   */
  systemOne?: SystemOneConfig;
  /** Default node cap for traverseGraph(), unless overridden per-call. Default 20. */
  maxTraversalNodes?: number;
  /**
   * Keyword-index backend (#257).
   * - `'fts5'`: always use SQLite FTS5; `setup()` throws if the adapter's SQLite lacks FTS5 or json1.
   * - `'minisearch'`: always use the in-RAM MiniSearch index. Memory grows with stored text.
   * - `'auto'`: probe at `setup()`; use FTS5 when present, else MiniSearch.
   *
   * FTS5 keeps its index inside the database file, fed by triggers on the
   * entries table, so memory stays flat at any size. The first `setup()` that
   * attaches FTS5 to an existing database rebuilds the index in one
   * transaction, holding the write lock for its whole duration.
   * If FTS5 init fails under `'auto'`, `setup()` retries once after 250 ms and
   * then completes with keyword search unavailable (queries throw
   * `WikiSearchUnavailableError`); it never demotes to MiniSearch. MiniSearch
   * is used only when pinned or when the SQLite build lacks FTS5/json1, and it
   * holds all entry text in the JS heap: the measured ceiling is ~1M entries
   * on a default Node heap (raise `--max-old-space-size` for larger stores).
   * @default 'auto'
   */
  indexStrategy?: 'fts5' | 'minisearch' | 'auto';
  /** Default minimum confidence tier for discovered traversal nodes. Default 'tentative'. */
  minTraversalConfidence?: 'certain' | 'inferred' | 'tentative';
  /** Default traversal direction. Default 'both'. */
  traversalDirection?: 'inbound' | 'outbound' | 'both';
  /** Default source_type dead-end list for discovered traversal nodes. Default []. */
  excludeSourceTypes?: Array<WikiFact['source_type']>;
  /**
   * Engine default for `ReadOptions.excludeDrafts` and
   * `GraphTraversalOptions.excludeDrafts`. Default false (drafts visible).
   * A fact passes the filter when its `lifecycle_status` is `'stable'` or
   * `'deprecated'` — an unknown status is excluded too (spec okf-v03 §B4).
   */
  excludeDrafts?: boolean;
  /** Evidence check for LLM-authored facts (spec §6). Default off. */
  grounding?: GroundingConfig;
  /** Emit an `llm_usage` diagnostic after every LLM text call. Default false. */
  reportLlmUsage?: boolean;
  /** Librarian strategy selection (spec 2026-09-29 §5.1). Default `{ strategy: 'ops' }` since 8.0.0. */
  librarian?: LibrarianConfig;
  /**
   * `'deferred'` (default since 8.0.0): write() only records the event, and
   * nothing is extracted or healed until the host runs
   * `runPendingMaintenance()` (spec 2026-09-29 §6). `'auto'`: write() starts
   * librarian/heal in the background when thresholds are crossed. Don't pair
   * `'deferred'` with `librarian: { strategy: 'legacy' }`: the legacy strategy
   * reads only the newest 50 events per pass and advances the watermark past
   * them, so a deferred backlog larger than that is never extracted.
   */
  maintenance?: 'auto' | 'deferred';
  /** `'auto'` mode only: also trigger the librarian when pending event text reaches ~this many tokens (chars/4). */
  autoLibrarianTokenThreshold?: number;
  /**
   * Migration policy for setup().
   * - `'allow'`: Run all migrations (default, preserves existing behavior)
   * - `'refuse'`: Throw WikiMigrationRequiredError before any mutations
   * - `'auto'`: Run the source_ref normalize if pending; throw if a schema migration is pending
   * @default 'allow'
   */
  migrations?: MigrationPolicy;
  /**
   * Wall-time budget (ms) for each keyword-index quantum: one per `setup()`
   * (shared by the whole open — the deadline is captured when setup() starts)
   * and one per no-arg `syncSearchIndex()`. Checked between chunk
   * transactions, so one quantum can overrun it by up to two chunks. Ids a
   * write stashed for the call (see `upsertGraph`) drain before the quantum
   * and outside the budget. An index reset runs as one unchunked transaction and is
   * not bounded by it either.
   * Convergence of a large backlog or rebuild continues on later opens and
   * `syncSearchIndex()` calls. Must be a positive finite number.
   * @default 1500 (DEFAULT_SETUP_BUDGET_MS)
   */
  setupBudgetMs?: number;
}

export interface ReadOptions {
  /**
   * Opt in to stored-source passages (spec source-store section 7). Per entity:
   * at most `maxPassages` (default 8) windows, each at most `charBudget`
   * (default 4,000) UTF-16 code units.
   */
  sources?: { query: string; maxPassages?: number; charBudget?: number };
  maxResults?: number;
  /**
   * undefined → use WikiConfig.preFilterLimit (or no pre-filter if also unset).
   * null → explicitly disable a config-level preFilterLimit for this call.
   */
  preFilterLimit?: number | null;
  hybridWeight?: number;
  /**
   * Per-entity score multiplier for multi-entity reads. Missing entries default to 1.0.
   * Entities with weight 0 are skipped during scored retrieval unless
   * `includeZeroWeightEntities` is true; in that case they rank below all finite scores.
   * Only meaningful when `entityId` is an array; ignored for single-string calls.
   */
  tierWeights?: Record<string, number>;
  /**
   * When true, entities with a tier weight of 0 are included in scored retrieval
   * as bottom fillers (ranked below every finite-scored candidate).
   * When false (default), zero-weight entities are skipped entirely.
   * Only meaningful when `entityId` is an array; ignored for single-string calls.
   */
  includeZeroWeightEntities?: boolean;
  /**
   * Minimum number of results to retain from each named entity before the global
   * `maxResults` cut. Applied after scoring: the top-N scored results from each
   * named entity are reserved, then remaining slots fill by score as usual.
   *
   * An entity with fewer than N matching results contributes what it has — this is
   * not an error. Floors cannot resurrect a result excluded by `preFilterLimit`.
   *
   * Only meaningful when `entityId` is an array; ignored for single-string calls.
   * Ignored when `query` is empty — that path uses recency ordering and ignores
   * `tierWeights` as well.
   *
   * Throws `WikiInvalidReadOptions` when a floor cannot be satisfied by
   * construction: floors summing above `maxResults`, a floor on an entity excluded
   * by `tierWeights: 0`, or a floor keyed to an entity not in `entityId`.
   */
  tierFloors?: Record<string, number>;
  /**
   * When true, facts whose `lifecycle_status` is `'draft'` — and facts with an
   * unknown status, i.e. any value that is neither `'stable'` nor
   * `'deprecated'` (spec okf-v03 §B4) — are excluded before `maxResults`,
   * `tierFloors` and every other cut, on every read path. A fact passes when
   * its `lifecycle_status` is `'stable'` or `'deprecated'`. Unknown statuses
   * stay visible on default reads and are counted by `lint()`'s
   * `unknownStatus`; the way out is `setLifecycleStatus(id, entityId, 'stable')`.
   * Resolves call → `WikiConfig.excludeDrafts` → false.
   */
  excludeDrafts?: boolean;
  /**
   * Valid-time snapshot (epoch ms): return facts live at this instant using
   * current knowledge (spec §4.2). Omitted ⇒ current facts only.
   * Throws `WikiInvalidReadOptions('asOf', …)` when not a finite number >= 0.
   */
  asOf?: number;
  /**
   * Pack facts into roughly this many tokens (chars/4 estimate), most valuable
   * per token first; the top fact is always kept (truncated if needed).
   * Tasks and events are not affected. Spec 2026-09-29 §7.1.
   */
  tokenBudget?: number;
}

/**
 * A source pointer: the structured reference from a librarian fact to the
 * event it came from, with its supporting quote and its position
 * (specs/source-pointers §The pointer). Stored as JSON in the nullable
 * `source_pointer` column on entries.
 * - `event_id`: the batch event the fact was extracted from (ops strategy),
 *   or null when unresolved/unsupported.
 * - `ref`: host-supplied ref slot; no producer exists in this release — always null.
 * - `quote`: a grounding-verified, normalized, length-capped (on the ops
 *   write path; import restores verbatim) quote from the named event's
 *   own corpus part (ops only), or null.
 * - `position`: offset slot; no producer exists in this release — always null.
 */
export type WikiSourcePointer = {
  event_id: string | null;
  ref: string | null;
  quote: string | null;
  position: { start: number; length: number } | null;
};

export interface WikiFact {
  id: string;
  entity_id: string;
  title: string;
  body: string;
  tags: string[];
  confidence: 'certain' | 'inferred' | 'tentative';
  /**
   * Source type of this fact.
   * - 'immutable_document': From ingestDocument(), cannot be modified by system (librarian/heal).
   *   Only removable via forget() or replaced via re-ingest.
   * - 'librarian_inferred': Created by runLibrarian() from events, or by runHeal() when synthesizing new inferred facts.
   * - 'user_stated': Direct user statement.
   * - 'user_confirmed': User-confirmed fact.
   */
  source_type: 'user_stated' | 'librarian_inferred' | 'user_confirmed' | 'immutable_document';
  source_hash: string | null;
  source_ref: string | null;
  created_at: number;
  updated_at: number;
  /**
   * Raw Float32Array bytes for the fact's embedding vector.
   * Set when the fact was fetched via exportDump() with blob preservation.
   * Accepted in importDump() as a real Uint8Array (in-memory round-trip),
   * a Node.js Buffer JSON shape `{ type: 'Buffer', data: number[] }`,
   * or a numeric-keyed plain object `{ 0: byte, 1: byte, ... }` produced
   * by JSON.stringify(Uint8Array).
   */
  embedding_blob?: Uint8Array | { type: 'Buffer'; data: number[] } | Record<string, number> | null;
  last_accessed_at: number | null;
  access_count: number;
  deleted_at: number | null;
  /**
   * Verbatim OKF `type:` frontmatter value when this fact originated from (or was
   * re-imported via) an OKF bundle. `null`/`undefined` for facts never touched by
   * OKF import. Distinct from `source_type`, which governs immutability rules.
   */
  okf_type?: string | null;
  // --- OKF v0.2 surface (additive; see spec §4.6) ---
  /**
   * Lifecycle state. Defaults to 'stable' on the SQL side. v0.3 (specs/okf-v03
   * §B4): reads may return a stored raw string outside the vocabulary (an
   * unknown wire `status` is kept, not coerced); the write APIs
   * (`setLifecycleStatus`/`setLifecycleStatusTask`) keep the three-value union.
   */
  lifecycle_status?: 'draft' | 'stable' | 'deprecated' | (string & {});
  /** Absolute cutoff for staleness (epoch ms). NULL = never stale. */
  stale_after?: number | null;
  /** Actor string per OKF v0.2 §7 (`<producer>/<version>`, `human:<id>`, `process:<id>`). */
  generated_by?: string | null;
  /** Full list of OKF v0.2 sources (provenance). */
  okf_sources?: OkfSource[];
  /**
   * Chronological list of verification events.
   *
   * #513 contract: elements are STORED AND READ RAW. Rows written before the
   * #510 write guards (or by a non-engine writer) can still hold corrupt
   * (non-object) elements wearing this entry type. `deriveTrustTier` filters
   * them on read, so trust tiers are computed from plain-object entries only
   * — an object, not necessarily a well-formed one (`{}` passes the #510
   * rule). `latestVerified` runs when entries are written or parsed, never
   * on a repository read:
   * `last_verified_at`/`last_verified_by` are stored columns and may
   * disagree with the entries on a row from a non-engine writer. A
   * host that touches elements directly must apply the #510 plain-object
   * rule itself: `v !== null && typeof v === 'object' && !Array.isArray(v)`.
   */
  okf_verified?: OkfVerifiedEntry[];
  /** Sibling-of-sources usage window object. */
  okf_usage_window?: OkfSourceUsageWindow | null;
  /**
   * Verbatim `stale_after` wire value when it did not parse to a cutoff
   * (specs/okf-v03 §B3; v20 column). Unparseable is never fresh (§5.5).
   * Present on mapped facts only when non-null; NULL = absent/parsed.
   */
  stale_after_raw?: string | null;
  /**
   * Every unmapped OKF frontmatter key, verbatim (specs/okf-v03 §B8; v20
   * column, JSON object). Present on mapped facts only when non-null;
   * NULL = nothing to preserve.
   */
  okf_extra?: Record<string, unknown> | null;
  /** Convenience: epoch ms of the latest verifier. Derived; mirrored for query speed. */
  last_verified_at?: number | null;
  /** Convenience: actor string of the latest verifier. Derived; mirrored for query speed. */
  last_verified_by?: string | null;
  /**
   * Hydrated at read time: `isStaleAfter(stale_after, now)`. `true` once the
   * absolute stale_after cutoff has passed; `false` otherwise (including when
   * stale_after is null). §B3 read rule (specs/okf-v03, refinement 37): a
   * non-null `stale_after_raw` also reads `true` — a value the importer could
   * not parse is never fresh (§5.5). Surfaced per spec §2.7 + §5.3 so hosts
   * can render staleness without recomputing. Always present on read paths
   * that go through `mapRowToFact` / `mapRowToTask`.
   */
  isStale?: boolean;
  /**
   * Hydrated at read time: `deriveTrustTier(okf_verified, generatedAt)`.
   * `'human-reviewed'` when a current entry has `by: 'human:...'`,
   * `'machine-confirmed'` when current entries exist without a human verifier,
   * `'unverified'` when okf_verified is empty. Surfaced per spec §2.7 + §5.3.
   * Always present on read paths that go through `mapRowToFact` /
   * `mapRowToTask`.
   *
   * §5.3 currency: `generatedAt = generated_by != null ? updated_at : null`.
   * A row last rewritten by an actor (`generated_by` set) counts only
   * verifications whose `at` is `>= updated_at` as current; a row without one
   * counts every event (v0.2 sticky rule). The unverified floor (owner
   * amendment 2026-12-03): the tier derives from current events only — zero
   * current events (all `at`s stale or unparseable) ⇒ `'unverified'`, never
   * `'machine-confirmed'`.
   */
  trustTier?: 'unverified' | 'machine-confirmed' | 'human-reviewed';
  // --- Temporal (spec 2026-09-29 §4). Present on mapped facts only when non-null. ---
  /** Epoch ms the fact became true in the world. Absent ⇒ since `created_at`. */
  valid_from?: number | null;
  /** Epoch ms the fact stopped being true (exclusive). Absent ⇒ open-ended. */
  valid_to?: number | null;
  /** Id of the fact that replaced this one. Audit / `history()` only; reads never filter on it. */
  superseded_by?: string | null;
  /** Epoch ms the supersession was recorded (transaction time). Audit only. */
  superseded_at?: number | null;
  /** The `valid_to` this fact carried immediately before its current supersession (a scheduled end `supersede()` overwrote). Restored by `reopen()`. Absent when the fact was open-ended or the supersession predates schema 18. */
  prior_valid_to?: number | null;
  // --- Source pointer (specs/source-pointers). Present on mapped facts only when non-null. ---
  /** Structured provenance from this librarian fact to its source event, with the verified quote. Null for legacy/heal/ingest facts. */
  source_pointer?: WikiSourcePointer | null;
  /**
   * Ids of further events this fact's stored wording also rests on, beyond
   * the one `source_pointer` names (specs/inplace-update-provenance). Written
   * by the ops librarian when it merges event text into an existing fact. A
   * contribution ledger, not a second pointer: no quote, no position. Present
   * only when non-empty; absent for facts updated before schema v18.
   * `forget({ eventId })` matches it.
   */
  derived_events?: string[];
}

export interface WikiTask {
  id: string;
  entity_id: string;
  description: string;
  status: 'pending' | 'in_progress' | 'done' | 'abandoned';
  priority: number;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
  deleted_at: number | null;
  /** Verbatim OKF `type:` frontmatter value when this task originated from an OKF bundle. */
  okf_type?: string | null;
  // --- OKF v0.2 surface (additive; see spec §4.6) ---
  /** Mirrors {@link WikiFact.lifecycle_status}; write APIs keep the three-value union (specs/okf-v03 §B4). */
  lifecycle_status?: 'draft' | 'stable' | 'deprecated' | (string & {});
  stale_after?: number | null;
  generated_by?: string | null;
  okf_sources?: OkfSource[];
  /**
   * Mirrors {@link WikiFact.okf_verified}: elements are STORED AND READ RAW.
   * Rows written before the #510 write guards (or by a non-engine writer) can
   * still hold corrupt (non-object) elements wearing this entry type;
   * `deriveTrustTier` filters them on read (an object passes, not necessarily
   * a well-formed entry). `latestVerified` runs when entries are written or
   * parsed, never on a repository read, so `last_verified_*` are stored
   * columns that
   * may disagree with the entries on such a row. A host touching
   * elements directly must apply the #510 plain-object rule itself:
   * `v !== null && typeof v === 'object' && !Array.isArray(v)`.
   */
  okf_verified?: OkfVerifiedEntry[];
  okf_usage_window?: OkfSourceUsageWindow | null;
  /** Mirrors {@link WikiFact.stale_after_raw} (specs/okf-v03 §B3). */
  stale_after_raw?: string | null;
  /** Mirrors {@link WikiFact.okf_extra} (specs/okf-v03 §B8). */
  okf_extra?: Record<string, unknown> | null;
  last_verified_at?: number | null;
  last_verified_by?: string | null;
  /**
   * Hydrated at read time: `isStaleAfter(stale_after, now)`, plus the §B3
   * read rule — non-null `stale_after_raw` ⇒ `true` (never fresh, §5.5).
   * Mirrors {@link WikiFact.isStale} (spec §2.5 + §5.3 treat stale_after
   * symmetrically for tasks and facts). Always present on read paths that go
   * through `mapRowToTask`.
   */
  isStale?: boolean;
  /**
   * Hydrated at read time: `deriveTrustTier(okf_verified)`. Mirrors
   * {@link WikiFact.trustTier}. Always present on read paths that go through
   * `mapRowToTask`.
   */
  trustTier?: 'unverified' | 'machine-confirmed' | 'human-reviewed';
}

export interface WikiEvent {
  id: string;
  entity_id: string;
  event_type: 'observation' | 'decision' | 'action' | 'outcome';
  summary: string;
  related_entry_id?: string | null;
  created_at: number;
  /** Real-world time of the event (epoch ms). `created_at` stays ingestion time and remains the ordering key. */
  occurred_at?: number | null;
  /**
   * Epoch ms the host forgot this event with `forget({ eventId })`; absent
   * (never null on a read) while the event is live. A forgotten event is no
   * longer raw material: no librarian pass, heal prompt, `read()` bundle or
   * non-backup export carries it, and prune then `erase()` hard-delete it
   * (specs/forget-event-exclusion).
   */
  forgotten_at?: number | null;
}

export interface WikiEdge {
  id: string;
  entity_id: string;
  source_id: string;
  target_id: string;
  edge_type: string;
  created_at: number;
}

export interface GraphTraversalOptions {
  sourceId: string;
  /** Hop count. Default 1. Clamped to [1, 3] regardless of input. */
  maxDepth?: number;
  /** Default 'both'. Falls back to WikiConfig.traversalDirection, then 'both'. */
  direction?: 'inbound' | 'outbound' | 'both';
  /**
   * Allowed edge types. `undefined` = no filter (all types).
   * `[]` (explicit empty array) = match nothing — distinct from `undefined`.
   */
  edgeTypes?: string[];
  /** Total node cap (anchor + neighbors). Default 20 via WikiConfig.maxTraversalNodes. */
  maxTraversalNodes?: number;
  /** Minimum confidence tier for *discovered* nodes. Does not gate the anchor. Default 'tentative'. */
  minTraversalConfidence?: 'certain' | 'inferred' | 'tentative';
  /** source_type values to dead-end on for *discovered* nodes. Does not gate the anchor. Default []. */
  excludeSourceTypes?: Array<WikiFact['source_type']>;
  /**
   * When true, draft facts are dead ends for *discovered* nodes (not
   * discovered, not traversed through), as are facts with an unknown status —
   * a fact passes when its `lifecycle_status` is `'stable'` or `'deprecated'`
   * (spec okf-v03 §B4). Does not gate the anchor.
   * Resolves call → `WikiConfig.excludeDrafts` → false.
   */
  excludeDrafts?: boolean;
  /** Valid-time snapshot for traversal (epoch ms); an edge is walkable only when both endpoints are live at this instant. Omitted ⇒ now. */
  asOf?: number;
  /** Pack nodes (anchor first, then BFS order) into roughly this many tokens; edges to dropped nodes are removed. */
  tokenBudget?: number;
}

export interface GraphNeighborhood {
  /** Anchor node first, then discovered neighbors ordered by depth ASC, then updated_at DESC. */
  nodes: WikiFact[];
  /** Only edges where both endpoints are present in `nodes`. */
  edges: WikiEdge[];
}

export interface WikiCheckpoint {
  entity_id: string;
  heal_checkpoint: number;
  memory_checkpoint: number;
}

export interface ExtractedFact {
  title: string;
  body: string;
  tags: string[];
  confidence: 'certain' | 'inferred' | 'tentative';
  /** Quotes the model copied from its source; see `WikiConfig.grounding`. Never persisted. */
  evidence?: string[];
}

export interface ExtractedFactWithOntology extends ExtractedFact {
  okf_type?: string;
  edges?: ExtractedFactEdge[];
}

export interface ExtractedTask {
  description: string;
  priority: number;
}

export interface LLMProvider {
  /**
   * Generates text using the developer's LLM of choice.
   * Expected to return the raw text response (typically a JSON string).
   * Called with the provider as `this`, so class-based adapters may keep
   * SDK handles and config on the instance.
   */
  generateText: (params: { systemPrompt: string; userPrompt: string }) => Promise<string>;
  /**
   * Optional. When present, core calls this instead of `generateText` and
   * meters the reported usage (spec 2026-09-29 §6.3). Called with the provider
   * as `this`. Omit `usage` (or return malformed numbers) to fall back to the
   * chars/4 estimate.
   */
  generateTextWithUsage?: (params: { systemPrompt: string; userPrompt: string }) => Promise<{
    text: string;
    usage?: { inputTokens: number; outputTokens: number };
  }>;
  /**
   * Optional. When provided, enables semantic similarity search in `read()`.
   * Must return a stable-dimension float array for any input text.
   * Called once per fact on creation/update, and once per `read()` query.
   * When absent or throws, `read()` falls back to MiniSearch.
   * Called with the provider as `this` (never detached), same as
   * `generateText`, so class-based adapters may read their own state.
   */
  embed?: (text: string) => Promise<number[]>;
  /**
   * Optional. The provider's hard output-token ceiling for `generateText`.
   * Core cannot observe it — the token budget lives entirely in the host's
   * adapter — so maintenance passes that generate response-size-proportional
   * output size their batches blind unless this is declared.
   *
   * When absent, batching falls back to a conservative default and adapts
   * downward on failure. When present, it is used as a sizing hint only and is
   * never trusted as a guarantee.
   */
  maxOutputTokens?: number;
  /**
   * Optional non-generative classifier (System-One models such as Jev,
   * OpenJev, or a local ONNX classifier). Core never calls it unless the host
   * opts in (e.g. `WikiConfig.ontology.backfillClassifier: 'auto'`); merely
   * providing it changes nothing (REQ-COMPAT-01.5). Output is validated as
   * untrusted.
   */
  classify?: (request: ClassifyRequest) => Promise<ClassifyResponse>;
}

/** One typed question for a classifier. Vendor-neutral (Jev `noul` ↔ `binary`). */
export type ClassifierQuestion =
  | { kind: 'choice'; options: string[]; instructions?: string }
  | { kind: 'binary'; instructions: string }
  | { kind: 'score'; levels: string[]; instructions?: string };

/** One state evaluated against a map of questions (many questions per state, one state per call). */
export interface ClassifyRequest {
  state: string;
  questions: Record<string, ClassifierQuestion>;
}

export type ClassifierAnswer =
  | { kind: 'choice'; choice: string; confidence: number; probabilities: Record<string, number> }
  | { kind: 'binary'; probability: number }
  | { kind: 'score'; score: number; confidence: number; probabilities: number[] };

export interface ClassifyResponse {
  answers: Record<string, ClassifierAnswer>;
  usage?: { inputTokens: number; outputTokens: number };
}

/**
 * Result of semantic ranking for a single fact.
 */
export interface VectorRankerSemanticResult {
  id: string;
  /** Cosine similarity in [-1, 1] when exact; implementations MAY document other monotonic scales. */
  semanticScore: number;
}

/**
 * Arguments passed to VectorRanker.rankBySimilarity.
 */
export interface VectorRankerRankArgs {
  entityId: string;
  /**
   * Query embedding. Treat as readonly — core provides a defensive copy,
   * but adapters MUST NOT mutate this array. Mutation can corrupt
   * WikiMemory's internal vector cache and JS-cosine fallback path.
   */
  queryVec: Float32Array | number[];
  /**
   * When set (MiniSearch pre-filter path): ranker MUST only produce results for ids in this set.
   * When omitted (full-entity semantic path): ranker scopes by entityId per its backing store contract.
   */
  candidateIds?: readonly string[];
  /**
   * Upper bound on how many distinct fact ids should receive a semanticScore in this call.
   * WikiMemory derives this from maxResults / candidate cardinality / documented oversampling policy.
   */
  limit: number;
}

/**
 * Optional backend for semantic candidate scoring / top-k retrieval.
 * When omitted, WikiMemory scores rows with embedding_blob / embedding TEXT in JS (cosine).
 */
export interface VectorRanker {
  /**
   * Return semantic scores for facts in scope, sorted descending by semanticScore (stable tie-breaking
   * not required — WikiMemory reapplies existing tie-breakers after blending).
   * Implementations SHOULD omit facts with no usable vector; callers treat missing ids like today's
   * "no embedding" rows (pure semantic: -2; hybrid: keyword-only portion).
   */
  rankBySimilarity(args: VectorRankerRankArgs): Promise<VectorRankerSemanticResult[]>;

  /**
   * Called after a fact's embedding is successfully persisted to embedding_blob (or cleared).
   * Hosts use this to keep sqlite-vec / external indexes consistent with SQLite as source of truth.
   *
   * When a fact is deleted, core records it and calls this hook with `vector: null` until it
   * resolves once for that id, across retries, restarts and crashes. Delivery is at least once:
   * make removal idempotent (a missing id must succeed) and do not resolve without removing.
   * One failing id does not block the others. `forget()` throws `WikiExternalDeletionError` for
   * ids not confirmed; `runPrune()` keeps unconfirmed rows. See the "Deleting data" guide.
   *
   * Treat `vector` as readonly — core provides a defensive copy, but adapters MUST NOT mutate.
   *
   * Optional: if omitted, hosts MUST document "index rebuilt separately" and accept stale ANN until rebuild.
   */
  onEmbeddingPersisted?(event: {
    entityId: string;
    factId: string;
    vector: Float32Array | null; // null = embedding removed / unusable
  }): void | Promise<void>;
}

/**
 * Fallback policy when rankBySimilarity rejects.
 */
export type VectorRankerFallback = 'js-cosine' | 'keyword' | 'empty' | 'throw';

/** Severity is fixed per code (spec §4.2.6). */
export type WikiDiagnosticSeverity = 'info' | 'warn' | 'error';

/**
 * Closed for this release series, but new codes are added in minor versions:
 * hosts must tolerate codes they do not recognize.
 */
export type WikiDiagnosticCode =
  | 'ingest_chunk_failed'
  | 'fact_rejected'
  | 'task_rejected'
  | 'fact_deduplicated'
  | 'edge_dropped'
  | 'embedding_failed'
  | 'hook_failed'
  | 'background_job_failed'
  | 'heal_skipped'
  | 'heal_deleted'
  | 'heal_downgraded'
  | 'grounding_missing'
  | 'grounding_failed'
  | 'classification_low_confidence'
  | 'classification_invalid'
  | 'classification_abstained'
  | 'node_type_assigned'
  | 'context_overflow_skipped'
  | 'llm_usage'
  | 'librarian_gate'
  | 'librarian_op_rejected'
  | 'librarian_rewritten'
  | 'librarian_superseded'
  | 'contradicts_document'
  | 'ontology_backfill_held'
  | 'resolve_failed'
  | 'read_budget'
  | 'event_retention_held'
  | 'prune_checkpoint_incomplete'
  | 'erase_secure_delete_off'
  | 'erase_entity_skipped'
  | 'erase_retired_vtab_undroppable'
  | 'erase_fts_orphan_cleared'
  | 'erase_retired_remaining'
  | 'erase_tombstones_remaining'
  | 'erase_retired_read_failed'
  | 'erase_registry_sweep_skipped'
  | 'import_tombstone_skipped'
  | 'event_created_at_clamped'
  | 'event_created_at_restamped'
  | 'external_deletion_pending'
  | 'supersede_scheduled_end_replaced'
  | 'external_deletion_discarded'
  | 'vector_removals_backlog'
  | 'vector_removals_trim_failed'
  | 'guidance_too_long'
  | 'guidance_resolver_failed'
  | 'source_pointer_unresolved'
  | 'source_pointer_invalid'
  | 'source_event_gone'
  | 'derived_events_invalid'
  | 'okf_extra_invalid'
  | 'okf_verified_corrupt_dropped'
  | 'okf_nonfinite_row_field_omitted'
  | 'okf_sources_corrupt_dropped'
  | 'okf_usage_window_corrupt_dropped'
  | 'okf_bundle_metadata_invalid'
  | 'source_store_source_too_large'
  | 'source_store_budget_exceeded'
  | 'source_store_hash_mismatch'
  | 'source_store_duplicate_hash'
  | 'source_store_text_not_storable'
  | 'node_type_dropped'
  | 'node_type_folded'
  | 'ontology_update_rejected'
  | 'ingest_zero_facts';

/** The service run that emitted the diagnostic. */
export type WikiDiagnosticOperation =
  | 'ingest' | 'upsertGraph' | 'librarian' | 'heal' | 'ontologyBackfill' | 'reembed' | 'importDump' | 'exportDump' | 'write' | 'supersede' | 'remember' | 'read' | 'prune' | 'externalDeletion' | 'sourceStore' | 'erase';

/** `'auto'` when a write threshold started the run (auto-librarian / auto-heal); `'call'` when the host did. */
export type WikiDiagnosticTrigger = 'call' | 'auto';

/** Identifiers only — never titles, bodies, quotes, LLM output, provider messages, or hashes of content. */
export interface WikiDiagnosticDetail {
  /** The FTS5 surface the diagnostic names. */
  table?: string;
  factId?: string;
  /** The task a diagnostic concerns (`okf_extra_invalid` on a task row). */
  taskId?: string;
  /** Frontmatter key paths affected (`okf_nonfinite_row_field_omitted`). */
  keys?: string[];
  sourceRef?: string;
  chunkIndex?: number;
  edgeType?: string;
  /** Manifest slug of the edge source, when resolved. */
  sourceNodeType?: string;
  /** Manifest slug of the edge target, when resolved. */
  targetNodeType?: string;
  /** Position of a rejected item in the LLM response array. */
  itemIndex?: number;
  /** Machine-readable sub-reason, e.g. `'target_not_found'`. */
  reason?: string;
  /** Aggregated `ingest_chunk_failed` only; the first 20 failed chunk indexes. */
  chunkIndexes?: number[];
  /** Aggregated emissions only. */
  count?: number;
  /** `llm_usage` only. */
  inputTokens?: number;
  /** `llm_usage` only. */
  outputTokens?: number;
  /** `llm_usage` only: true when a figure is the chars/4 estimate. */
  estimated?: boolean;
  /** librarian_gate only. */
  gateNoop?: number;
  /** librarian_gate only. */
  gateAdd?: number;
  /** librarian_gate only. */
  gateAmbiguous?: number;
  /** read_budget only. */
  candidates?: number;
  /** read_budget only. */
  packed?: number;
  /** read_budget only. */
  tokensUsed?: number;
  /** external_deletion_pending / vector_removals_backlog: epoch milliseconds (second resolution) of the oldest pending row. */
  oldestEnqueuedAt?: number;
  /** external_deletion_pending / vector_removals_backlog: highest attempt count among pending rows. */
  maxAttempts?: number;
  /** supersede_scheduled_end_replaced only: epoch ms of the scheduled end the supersede overwrote (a timestamp, not content). */
  priorValidTo?: number;
  /** guidance_too_long only: length of the refused value in UTF-16 code units. */
  guidanceLength?: number;
  /** guidance_too_long only: which configured value was refused. */
  guidanceSource?: 'per_entity' | 'default';
  /** `erase_retired_remaining` only: retired FTS table names still present after reclamation. */
  tables?: string[];
  /** `node_type_dropped` / `node_type_folded` only: the manifest slug involved (slug only, ≤ 64 chars). */
  nodeType?: string;
  /** `node_type_folded` only: the slug as supplied, before normalization (≤ 64 chars). */
  from?: string;
  /** `node_type_folded` only: the manifest's canonical slug (≤ 64 chars). */
  to?: string;
  /** `node_type_folded` only: always `'normalize'`. */
  via?: 'normalize';
  /** `librarian_superseded` only: the id of the fact that replaced `factId`. */
  replacementId?: string;
  /** `node_type_assigned` only: the manifest slug the fact was typed with (≤ 64 chars). */
  okfType?: string;
  /** `node_type_assigned` only: which path typed the fact. */
  writer?: 'classifier' | 'llm' | 'inherited';
  /** `node_type_assigned` only: classifier confidence, when the path carries one. */
  confidence?: number;
  /** `ingest_zero_facts` only: chunk count of the empty re-ingest. */
  chunks?: number;
}

export interface WikiDiagnostic {
  code: WikiDiagnosticCode;
  severity: WikiDiagnosticSeverity;
  operation: WikiDiagnosticOperation;
  trigger: WikiDiagnosticTrigger;
  /** Entity the diagnostic concerns; `''` means store-wide (e.g. the setup removal drain's `background_job_failed`). */
  entityId: string;
  /** Epoch ms, sampled at emission. */
  at: number;
  /** Fixed template per code. Never contains content. */
  message: string;
  detail?: WikiDiagnosticDetail;
}

export interface WikiOptions {
  config?: WikiConfig;
  llmProvider: LLMProvider;
  /**
   * Called when embedding-based retrieval is degraded or unavailable during `read()`.
   * This can happen when:
   * - `embed()` throws (e.g. network error, model unavailable) → falls back to keyword search
   * - `embed()` returns a vector with non-finite values (NaN / Infinity) → falls back to keyword search
   * - The query vector's dimension doesn't match stored embeddings (model switch;
   *   resolve by calling `runReembed()`) → falls back to keyword search
   * - `vectorRanker` returns IDs that don't belong to the requested entity or don't exist
   *   (ranker integrity issue; returned rows will be filtered out, reducing result count) →
   *   may still use semantic ranking, but with degraded quality
   *
   * `read()` returns results (keyword fallback or degraded semantic) — this is a notification, not an error path.
   */
  onRetrievalFallback?: (error: Error) => void;

  /**
   * Optional backend for semantic candidate scoring / top-k retrieval.
   * When omitted, WikiMemory scores rows with embedding_blob / embedding TEXT in JS (cosine).
   */
  vectorRanker?: VectorRanker;

  /**
   * When rankBySimilarity throws. Default `'js-cosine'`.
   * Ignored when vectorRanker is undefined.
   */
  vectorRankerFallback?: VectorRankerFallback;

  /**
   * Called only when rankBySimilarity rejects (after embeddings path succeeded).
   * Invoked before applying vectorRankerFallback when that policy recovers or before rejecting when policy is 'throw'.
   */
  onVectorRankerFallback?: (info: {
    error: Error;
    /** Effective policy core will apply for this read (same as WikiOptions.vectorRankerFallback, default js-cosine). */
    policy: VectorRankerFallback;
  }) => void;

  /**
   * When true: after rankBySimilarity failure, once the recoverable fallback has finished
   * and read() will resolve, invoke onRetrievalFallback — after onVectorRankerFallback if set.
   * Ignored when vectorRankerFallback is 'throw'. Default false.
   */
  propagateRankerFailureToRetrievalFallback?: boolean;

  /**
   * When true (default), sanitize ranker errors before exposing via error.cause
   * to prevent credential leakage in host telemetry. Disable only when you
   * control the ranker implementation.
   *
   * Sanitization replaces error message/stack with a generic message preserving
   * only the error type (constructor name).
   */
  sanitizeRankerErrors?: boolean;

  /**
   * Timeout (ms) for onEmbeddingPersisted hook on GDPR deletion paths
   * (forget, _doPrune). Hook must complete within this window or the
   * deletion operation rejects. Default 30000.
   * Lower for interactive deletes; raise for slow remote ANN backends.
   */
  deletionHookTimeoutMs?: number;

  /**
   * Escape hatch: skip onEmbeddingPersisted on deletion paths entirely.
   * Use ONLY when the ANN backend is permanently decommissioned. Vectors
   * orphaned in the (unreachable) external index are accepted as a tradeoff.
   * Means the index is decommissioned: no removal call is made on any path
   * (forget, prune, heal, ingest, import), and owed removals are discarded
   * (`external_deletion_discarded`). NOT GDPR-safe for live indexes. Default false.
   */
  forceDeleteIgnoreRankerHook?: boolean;

  /**
   * Opt in to a background drain of owed removals after `setup()`: when a
   * removal hook is configured and removals are owed, `setup()` starts one
   * drain (not awaited; `drain()` joins it, 10 s deadline, backoff).
   *
   * Default false. The drain opens short transactions on the connection you
   * gave `createWiki`; a transaction you open on that connection yourself (for
   * example `db.withTransactionAsync(tx => wiki.upsertGraph(…, tx))`) throws
   * "cannot start a transaction within a transaction" while one of them is
   * open. Turn it on only if you never open your own transactions on it.
   * When off, `setup()` emits `external_deletion_pending` per entity with
   * owed removals. `runPendingMaintenance()` and `runExternalDeletions()`
   * deliver them; `forget()` and `runPrune()` deliver the ids they touch.
   */
  drainExternalDeletionsOnSetup?: boolean;

  /**
   * Receives typed, content-free diagnostics for events core previously
   * dropped silently or only logged (spec §4). Synchronous; a returned promise
   * is ignored. A throwing or rejecting hook never affects the operation that
   * emitted the diagnostic. Existing console output is unchanged whether or
   * not this is set.
   */
  onDiagnostic?: (diagnostic: WikiDiagnostic) => void;
}

/** One windowed stored-source passage in a `read()` `sources` group (spec source-store section 7). */
export interface SourcePassage {
  entityId: string;
  sourceRef: string;
  sourceHash: string;
  seq: number;
  /** UTF-16 offset of `text` within the stored source, inclusive. */
  startOffset: number;
  /** UTF-16 offset, exclusive: `storedText.slice(startOffset, endOffset) === text`. */
  endOffset: number;
  /** True when `text` is a window cut from a larger passage. */
  truncated: boolean;
  text: string;
}

export interface MemoryBundle {
  facts: WikiFact[];
  /** Present only when `read()` was given the `sources` option. Per-entity groups, never merged. */
  sources?: SourcePassage[];
  tasks: WikiTask[];
  events: WikiEvent[];
  edges?: WikiEdge[];
  /** Entity summary prose for OKF profile ≥ 1 round-trip. Omitted = no summary (Clanker default). */
  summary?: string;
  /**
   * Root-index metadata record of this entity's OKF bundle (§B7): every
   * root-index frontmatter key except the builder-owned `okf_version`/
   * `profile`, verbatim (a root key handed back unparsed rides the reserved
   * `x-llm-wiki-raw` slot). Omitted = the entity carries none. Rides the
   * dump's entity object through `exportDump`/`importDump` and persists per
   * entity in `{prefix}meta` under `okf_bundle_metadata:${entityId}`.
   */
  bundleMetadata?: Record<string, OkfFrontmatterValue>;
  /**
   * The exporting database's librarian position. Set by export only; the
   * importer trusts events at or before it as consolidated at the exporting
   * database. (Not the source text store; spec source-store §8 naming note.)
   */
  librarian_watermark?: { at: number; id: string };
  factScores?: Record<string, number>;
  metadata?: {
    query: string;
    entityIds: string[];
    tierWeights?: Record<string, number>;
    /** Sanitized per-entity result floors, when `tierFloors` was supplied and non-empty. */
    tierFloors?: Record<string, number>;
  };
}

/** Result of `storeSource` (spec source-store §7). Refusals return `stored: false` with their diagnostics. */
export type StoreSourceResult =
  | {
      stored: true;
      sourceRef: string;
      sourceHash: string;
      charCount: number;
      passageCount: number;
      storedAt: number;
    }
  | { stored: false; diagnostics: WikiDiagnostic[] };

/** A stored source's text and metadata, as returned by `getStoredSource`. */
export interface StoredSource {
  sourceRef: string;
  sourceHash: string;
  text: string;
  charCount: number;
  storedAt: number;
}

/** Options for the paged `listStoredSources` (spec source-store §7).
 * Omitted or `undefined` keys count as absent; `null` is a defined value and throws. */
export interface ListStoredSourcesOptions {
  /** Keyset cursor: the last sourceRef of the previous page. A defined key starts paging. */
  afterSourceRef?: string;
  /** In paging mode: default 200; invalid args throw. */
  limit?: number;
}

/** One entry of `listStoredSources`. */
export interface StoredSourceSummary {
  sourceRef: string;
  sourceHash: string;
  charCount: number;
  passageCount: number;
  storedAt: number;
}

/** One stored source in a `MemoryDump` (spec source-store §8). Import re-derives passages and `text_hash` from `text`. */
export interface StoredSourceDump {
  sourceRef: string;
  sourceHash: string;
  text: string;
  textHash: string;
  charCount: number;
  storedAt: number;
  /** Fidelity only: import ignores this and re-cuts from `text`. */
  passages: Array<{ seq: number; startOffset: number; endOffset: number }>;
}

/** Result of `importDump` (spec source-store §8): sources the import refused. */
export interface ImportDumpResult {
  skippedSources: Array<{ sourceRef: string; code: WikiDiagnosticCode }>;
}

/** A dump entity: the bundle plus its stored sources (dump-only; `MemoryBundle` stays the read shape). */
export type MemoryDumpEntity = MemoryBundle & { storedSources?: StoredSourceDump[] };

/**
 * OKF parse report (spec okf-v03 §B13): the files `parseOkfBundle` skipped and
 * the values it dropped at parse — bundle paths, key names and reason slugs,
 * never a value. Present only when it has entries.
 */
export interface OkfParseReport {
  /**
   * Files the importer skipped: a type-less/empty-`type` `.md` under
   * `facts/`/`tasks/` in a v0.3 bundle (`no_type`, §B6) and a file outside
   * the path allow-list (`path_not_allowed`). Capped at 100 entries;
   * `skippedFilesOmitted` holds the rest as a count.
   */
  skippedFiles?: Array<{ path: string; reason: string }>;
  /** How many skipped files beyond the cap are not listed. */
  skippedFilesOmitted?: number;
  /**
   * Values dropped at parse, keyed by bundle path (covers the root
   * `index.md`): an unreadable mapped key or a key dropped for an anchor or
   * alias (reason from the parser's `issues`), the reserved `x-llm-wiki-raw`
   * wire key (`reserved_key`), a non-scalar `status` (`not_scalar`, §B4),
   * `sources` entries ignored for a missing `resource`
   * (`sources_entry_invalid:<n>`, §B5), a mapped key with a wrong-typed
   * value (`wrong_type`), `verified` entries without `by`/`at`
   * (`verified_entry_invalid:<n>`), a `generated` with no `by`
   * (`generated_without_by`), and `x-llm-wiki-lifecycle` on a bundle where
   * it is not restored (`not_applicable`, §B9).
   */
  droppedValues?: Array<{ path: string; key: string; reason: string }>;
}

export interface MemoryDump {
  generatedAt: number;
  entities: Record<string, MemoryDumpEntity>;
  /**
   * Source-pointer parse report (specs/source-pointers §Export, import, and OKF).
   * Present ONLY when `parseOkfBundle` dropped a malformed `source_pointer`
   * value: entry ids and a reason slug — never raw pointer values, because a
   * pointer can carry quote text. Also carries `derived_events_malformed`
   * entries for a dropped OKF `derived_events` list. Export-only metadata;
   * `importDump` ignores it.
   */
  dropped_pointer_values?: Array<{ factId: string; reason: string }>;
  /**
   * OKF parse report (spec okf-v03 §B13): the files and values the importer
   * skipped or dropped at parse — see {@link OkfParseReport}. Present ONLY
   * when it has entries. Export-only metadata; `importDump` ignores it.
   */
  okf_parse_report?: OkfParseReport;
  /**
   * Programmatic emission override (§B7): when set on a dump handed to
   * `formatOkfBundle`, this record is emitted on the bundle-root index in
   * place of any entity's (a multi-entity dump otherwise emits none).
   * Export never sets it; `importDump` ignores it — only the entity-level
   * field is read.
   */
  bundleMetadata?: Record<string, OkfFrontmatterValue>;
}

export interface FormattedMemoryDump {
  manifest: string;
  files: Array<{ name: string; content: string }>;
}

export interface FormatContextOptions {
  format?: 'markdown' | 'plain';
  maxFacts?: number;
  maxTasks?: number;
  maxEvents?: number;
  includeConfidence?: boolean;
  includeTags?: boolean;
  includeEntityIds?: boolean;
  includeFactScores?: boolean;
  /** Title + body only; overrides every include* flag. Default false. */
  compact?: boolean;
  factWeights?: {
    confidence?: number;
    accessCount?: number;
    recency?: number;
  };
}

export interface EntityStatus {
  ingesting: boolean;
  librarian: boolean;
  heal: boolean;
}

/**
 * All operations that can appear in a {@link WikiBusyError}.
 *
 * @remarks **Breaking change from v2.x** — the union previously only contained
 * `'ingest' | 'librarian' | 'heal' | 'prune' | 'reembed'`. The values `'import'`
 * and `'forget'` were added in v3.0. `'ontologyBackfill'` was added afterward.
 * Exhaustive `switch` / narrowing on this type must be updated (or given a
 * `default` arm) to compile without errors.
 *
 * `'erase'` was added by a MINOR release (forget-erasure spec §2, ruling F).
 * Exhaustive switches over this type must add a `default` arm; widening this
 * union rides the MINOR by policy and does not recur as a breaking change.
 */
export type WikiBusyOperation =
  | 'ingest'
  | 'librarian'
  | 'heal'
  | 'prune'
  | 'reembed'
  | 'import'
  | 'forget'
  | 'ontologyBackfill'
  | 'store'
  | 'erase';

/**
 * Thrown when a background mutator is already running for the requested entity.
 */
export class WikiBusyError extends Error {
  readonly operation: WikiBusyOperation;
  readonly entityId: string;

  constructor(operation: WikiBusyOperation, entityId: string) {
    super(`${operation} already running for entity ${entityId}`);
    this.name = 'WikiBusyError';
    this.operation = operation;
    this.entityId = entityId;
  }
}

/**
 * Thrown by forget() when the external vector index has not confirmed the
 * removal of every selected id. The local delete stays committed and the
 * unconfirmed ids stay owed in the ledger.
 */
export class WikiExternalDeletionError extends Error {
  readonly code = 'WIKI_EXTERNAL_DELETION' as const;
  readonly entityId: string;
  /** At most 100 ids; see unconfirmedCount for the full count. */
  readonly unconfirmedIds: string[];
  readonly unconfirmedCount: number;
  readonly timedOut: boolean;

  constructor(
    message: string,
    params: { entityId: string; unconfirmedIds: string[]; unconfirmedCount: number; timedOut: boolean; cause?: Error },
  ) {
    super(message, params.cause ? { cause: params.cause } : undefined);
    this.name = 'WikiExternalDeletionError';
    this.entityId = params.entityId;
    this.unconfirmedIds = params.unconfirmedIds;
    this.unconfirmedCount = params.unconfirmedCount;
    this.timedOut = params.timedOut;
  }
}

/**
 * Thrown by `ingestDocument({ onDuplicateHash: 'throw' })` when a different
 * source_ref in the same entity already holds the supplied source_hash against
 * a live row. Mirrors {@link WikiBusyError}'s anchoring of canonical metadata
 * on the error instance for stable observability.
 */
export class WikiDuplicateHashError extends Error {
  readonly canonical: string;
  readonly sourceHash: string;
  readonly entityId: string;

  constructor(params: { canonical: string; sourceHash: string; entityId: string }) {
    super(`Duplicate source hash for entity ${params.entityId}; another ref already holds this content`);
    this.name = 'WikiDuplicateHashError';
    this.canonical = params.canonical;
    this.sourceHash = params.sourceHash;
    this.entityId = params.entityId;
  }
}

/**
 * Thrown by `WikiMemory.upsertGraph` when the persisted ontology mode for the
 * entity is `'strict'` and a caller-supplied node or edge `type` does not
 * resolve against the entity's manifest. Mirrors {@link WikiBusyError}'s
 * anchoring of canonical metadata on the error instance for stable
 * observability. Per C4, the check is pre-flight and all-or-nothing — the
 * first invalid item throws; NONE are written.
 */
export class WikiStrictOntologyViolation extends Error {
  readonly entityId: string;
  readonly kind: 'node' | 'edge';
  readonly type: string;
  readonly code = 'WIKI_STRICT_ONTOLOGY_VIOLATION' as const;

  constructor(entityId: string, kind: 'node' | 'edge', type: string) {
    super(
      `Out-of-manifest ${kind} type "${type}" for entity "${entityId}" under strict mode.`,
    );
    this.entityId = entityId;
    this.kind = kind;
    this.type = type;
    this.name = 'WikiStrictOntologyViolation';
  }
}

/**
 * Thrown by `WikiMemory.upsertGraph`'s C2 probe when the supplied
 * `sourceHash` is already mapped to a *different* `sourceRef` for the same
 * entity. Indicates either a caller-side id-derivation collision, a race with
 * another writer, or — per the C2 known-limitation note in the spec — two
 * source files with genuinely identical content (byte-identical barrel
 * re-exports, blank stubs, vendored boilerplate). In all cases: fail loud.
 */
export class WikiSourceRefHashCollision extends Error {
  readonly entityId: string;
  readonly sourceHash: string;
  readonly existingSourceRef: string;
  readonly attemptedSourceRef: string;
  readonly code = 'WIKI_SOURCE_REF_HASH_COLLISION' as const;

  constructor(params: {
    entityId: string;
    sourceHash: string;
    existingSourceRef: string;
    attemptedSourceRef: string;
  }) {
    super(
      `Source hash "${params.sourceHash}" for entity "${params.entityId}" ` +
        `is already mapped to sourceRef "${params.existingSourceRef}"; ` +
        `cannot remap to "${params.attemptedSourceRef}".`,
    );
    this.entityId = params.entityId;
    this.sourceHash = params.sourceHash;
    this.existingSourceRef = params.existingSourceRef;
    this.attemptedSourceRef = params.attemptedSourceRef;
    this.name = 'WikiSourceRefHashCollision';
  }
}

/**
 * Thrown when a graph node ID is already owned by another entity.
 *
 * Raised by `WikiMemory.upsertGraph`'s node-ownership pre-flight and,
 * independently, by `EntryRepository.upsert` for every caller — which is why
 * `ingestDocument` can surface it too (it shares `upsertGraphCore` on its full
 * path and `EntryRepository.upsert` on its partial path).
 *
 * Deliberately carries NO context: no owner entity, node ID, stored content,
 * provenance, or `cause`. A rejection is reachable by whatever supplies the
 * node IDs, so the error must not become a channel for reading another
 * entity's identifiers. The `WIKI_`-prefixed code and fixed message also keep
 * it clear of `extractSqliteCode`, so it passes through the serialized
 * transaction wrapper unwrapped.
 */
export class WikiGraphNodeOwnershipConflict extends Error {
  readonly code = 'WIKI_GRAPH_NODE_OWNERSHIP_CONFLICT' as const;

  /**
   * Privacy-preserving constructor: accepts no arguments, so neither the foreign
   * owner, the conflicting node ID, the stored content, nor any provenance can
   * leak through this error. The fixed message and `code` are the entire signal.
   *
   * @returns a contextless `WikiGraphNodeOwnershipConflict` instance. See the
   *   class-level JSDoc for the privacy rationale.
   */

  constructor() {
    super('Graph write rejected because a node ID is unavailable for this entity.');
    this.name = 'WikiGraphNodeOwnershipConflict';
  }
}

/**
 * Thrown by the serialized transaction wrapper when a SQLite driver error
 * escapes a transaction callback (nested BEGIN, SQLITE_BUSY, constraint
 * violation). Domain errors thrown from callback logic pass through unwrapped.
 * Stable `instanceof` target for observability, mirroring {@link WikiBusyError}.
 */
export class WikiTransactionError extends Error {
  /** Best-effort SQLite code lifted from the driver error, e.g. 'SQLITE_BUSY'. */
  readonly sqliteErrorCode?: string;

  constructor(message: string, options: { cause: unknown }) {
    super(message, options);
    this.name = 'WikiTransactionError';
    this.sqliteErrorCode = extractSqliteCode(options.cause);
  }
}

/** Selectors for {@link WikiMemory.forget}. `clearAll` excludes the other selectors. */
export interface ForgetParams {
  entryId?: string;
  /**
   * With `entryId` only: also forget the entry's supersession chain (every
   * predecessor and successor reached by walking `superseded_by` links, capped
   * at 100 per direction). The walk is NOT the connected component: with
   * fan-in A→C←B, forgetting A reaches C but not B. The forward walk deletes
   * the live current fact. Does not compose with other selectors (including
   * `eventId`).
   */
  includeChain?: boolean;
  taskId?: string;
  sourceRef?: string;
  sourceHash?: string;
  /**
   * Soft-delete every librarian fact whose `source_pointer` names this event
   * id, or whose `derived_events` list contains it (a fact the librarian
   * merged this event's text into is deleted whole; entity-scoped; exact match, no normalization — event ids are
   * engine-generated). Mutually exclusive with every other selector;
   * `clearAll` excludes it. Removal reports through the return value and the
   * per-row outbox DELETE events. The event row itself is also marked
   * forgotten (`forgotten_at`), so no librarian pass, heal prompt, `read()`
   * bundle or non-backup export carries its text again; prune then `erase()`
   * hard-delete it. See `specs/forget-by-event-id/` (issue #386) and
   * `specs/forget-event-exclusion/` (issue #472).
   */
  eventId?: string;
  /** Soft-delete every fact and task of the entity, delete its edges, and delete its source-ref index rows. */
  clearAll?: boolean;
  /**
   * With `clearAll: true` only: also hard-delete every event of the entity,
   * read by the librarian or not, and reset the librarian's position. Without
   * it, events stay and a later maintenance run can read them into facts again.
   */
  includeEvents?: boolean;
}

/**
 * Result of {@link WikiMemory.forget}. `deleted.events` is present with
 * `includeEvents` (rows hard-deleted) and with the `eventId` selector (`0 | 1`:
 * whether the event row itself was marked forgotten).
 */
export interface ForgetResult {
  deleted: { entries: number; tasks: number; events?: number };
  metadataReset?: boolean;
  /** With `includeChain`: the chain ids forgotten alongside `entryId` (excludes `entryId`). */
  chainEntryIds?: string[];
  /** With `includeChain`: true when the walk hit the depth cap and the chain was cut short. */
  truncated?: boolean;
  /** Present with `truncated`: the depth-cap notice. */
  notice?: string;
}

/**
 * Thrown by `runPrune()` after it has finished its other work, when the host's
 * removal hook did not confirm some prunable facts. Those rows are kept, every
 * other prunable row is hard-deleted. The deleted and kept rows are not
 * contiguous: `deleted` counts rows hard-deleted, `remaining` counts rows kept,
 * and `failedAt` names the first unconfirmed id in drain order.
 */
export class PrunePartialFailureError extends Error {
  readonly deleted: number;
  readonly failedAt: string;
  readonly remaining: number;
  readonly deletedTasks: number;
  readonly deletedEvents: number;
  override readonly cause: Error;

  constructor(
    deleted: number,
    failedAt: string,
    remaining: number,
    cause: Error,
    deletedTasks: number = 0,
    deletedEvents: number = 0,
  ) {
    super(`Prune partially failed: deleted ${deleted}, failed at ${failedAt}, ${remaining} remaining`);
    this.name = 'PrunePartialFailureError';
    this.deleted = deleted;
    this.failedAt = failedAt;
    this.remaining = remaining;
    this.deletedTasks = deletedTasks;
    this.deletedEvents = deletedEvents;
    this.cause = cause;
  }
}

export const HOOK_TIMEOUT_MARKER = Symbol('WikiMemoryHookTimeout');

/**
 * Failure kinds eligible for a persisted embedding failure marker (spec §3.3).
 * `no_provider` never marks (nothing to retry against), and `storage_error`
 * never marks (D3 — a marker is itself a DB write). Defined here, neutral
 * between repositories and services, so EntryRepository can type-narrow the
 * marker kind without importing from services.
 */
export type EmbeddingMarkerKind =
  | 'invalid_vector'
  | 'float32_overflow'
  | 'provider_error';

/**
 * Failure record for a single chunk that could not be ingested. Produced by
 * `IngestionService.ingestDocument` and surfaced on the result's `parseFailures`
 * array. `source === 'parse'` for `WikiParseError`-shaped failures (then `tier`
 * is set); `source === 'llm'` for `generateText` rejections (no `tier`).
 *
 * Note: `'ontologyContext'` is reserved but NEVER produced. `buildPromptContext`
 * failures are DB-systemic and propagate as raw throws, not as `parseFailures`.
 */
export interface ChunkFailure {
  chunkIndex: number;
  sourceRef: string;
  source: 'parse' | 'llm';
  tier?: 'strict' | 'repair' | 'all';
  position: number | null;
  message: string;
}

/**
 * Result of `IngestionService.ingestDocument`. The shape WIDENS relative to
 * earlier versions: `ingestedChunks` and `failedChunks` are always present;
 * `parseFailures` is present iff at least one chunk failed.
 *
 * Hosts that destructure `{ truncated, chunks }` see no behavior change.
 * Hosts pattern-matching the entire shape must update to the new fields.
 */
export interface IngestDocumentResult {
  truncated: boolean;
  chunks: number;
  ingestedChunks: number;
  failedChunks: number;
  duplicateOf?: string;
  parseFailures?: ChunkFailure[];
  /** Ingest-time typing counters (specs/ingest-time-typing §9). Present only when
   * `systemOne.typeOnIngest: 'auto'` engaged for this call. There is no `unattempted`
   * field: `ingestDocument()` carries no token budget. */
  typing?: IngestTypingCounters;
}

/**
 * Thrown by `parseJsonResponse` when both the strict scanner pass and the
 * container-aware repair pass fail to produce a parsable candidate.
 *
 * - `tier: 'strict'` — the existing scanner produced no usable slice (no
 *   `{`/`[` at all, or no balanced close). `slice` is the full input text;
 *   `position` is the offset of the first `{`/`[`, or `null` when none found.
 * - `tier: 'repair'` — tier 1 found a slice but `JSON.parse` failed; tier 2
 *   produced no parsable candidate within `MAX_REPAIR_CANDIDATES`. `slice` is
 *   the largest balanced span the walker found; `position` is the offset of
 *   the first parse failure within that candidate when known.
 * - `tier: 'all'` — generic catch-all.
 */
export class WikiParseError extends Error {
  readonly tier: 'strict' | 'repair' | 'all';
  readonly position: number | null;
  readonly slice: string;

  constructor(
    message: string,
    opts: { tier: WikiParseError['tier']; position?: number | null; slice?: string },
  ) {
    super(message);
    this.name = 'WikiParseError';
    this.tier = opts.tier;
    this.position = opts.position ?? null;
    this.slice = opts.slice ?? '';
  }
}

/**
 * Thrown by `IngestionService.ingestDocument` when every chunk of a document
 * failed (either `parseJsonResponse` or `generateText`). A silent zero-fact
 * ingest is a worse regression than a typed throw — matches existing host
 * semantics (`aws-cloud-agent` Writer Lambda today sees `ingestDocument`
 * throw on any failure).
 */
export class WikiIngestEmptyError extends Error {
  readonly parseFailures: ChunkFailure[];
  readonly sourceRef: string;
  readonly chunks: number;

  constructor(params: { parseFailures: ChunkFailure[]; sourceRef: string; chunks: number }) {
    const summary = `All ${params.chunks} chunks failed for sourceRef "${params.sourceRef}"; see parseFailures for per-chunk detail`;
    super(summary);
    this.name = 'WikiIngestEmptyError';
    this.parseFailures = params.parseFailures;
    this.sourceRef = params.sourceRef;
    this.chunks = params.chunks;
  }
}

/**
 * Thrown by `read()` when `ReadOptions` contains a request that cannot be
 * satisfied by construction — as opposed to one that merely finds no data.
 */
export class WikiInvalidReadOptions extends Error {
  readonly field: string;
  readonly reason: string;

  constructor(field: string, reason: string) {
    super(`Invalid ReadOptions.${field}: ${reason}`);
    this.name = 'WikiInvalidReadOptions';
    this.field = field;
    this.reason = reason;
    Object.setPrototypeOf(this, WikiInvalidReadOptions.prototype);
  }
}

/**
 * Thrown by `promoteDraft` when no live draft with that id exists for the
 * entity: missing, soft-deleted, owned by another entity, or not a draft.
 * Contextless for the same reason as {@link WikiGraphNodeOwnershipConflict}.
 * The `WIKI_` code keeps it clear of `extractSqliteCode`, so it passes through
 * the serialized transaction wrapper unwrapped.
 */
export class WikiDraftNotFound extends Error {
  readonly code = 'WIKI_DRAFT_NOT_FOUND' as const;

  constructor() {
    super('No draft fact with that id exists for this entity.');
    this.name = 'WikiDraftNotFound';
    Object.setPrototypeOf(this, WikiDraftNotFound.prototype);
  }
}

export type WikiSupersedeReason = 'not_found' | 'already_superseded' | 'immutable_target' | 'cycle' | 'cross_entity' | 'already_expired' | 'invalid_interval' | 'not_superseded' | 'successor_live';

/** Thrown by `supersede()`, `expire()` and `reopen()` (spec §4.3). Contextless like {@link WikiDraftNotFound}. */
export class WikiSupersedeError extends Error {
  readonly code = 'WIKI_SUPERSEDE_REJECTED' as const;
  readonly reason: WikiSupersedeReason;

  constructor(reason: WikiSupersedeReason, verb = 'supersede()') {
    super(`${verb} rejected: ${reason}`);
    this.name = 'WikiSupersedeError';
    this.reason = reason;
    Object.setPrototypeOf(this, WikiSupersedeError.prototype);
  }
}

/** A new fact to create as the replacement, or the id of an existing fact. */
export type SupersedeReplacement =
  | string
  | {
      title: string;
      body: string;
      tags?: string[];
      confidence?: WikiFact['confidence'];
      source_type?: 'user_stated' | 'user_confirmed' | 'librarian_inferred';
      valid_from?: number;
    };

/**
 * Input to `WikiMemory.remember()` (spec `specs/core-remember/spec.md` §3.1).
 * Only mutable, host-stated facts: `immutable_document` is reserved for
 * `ingestDocument()`, `librarian_inferred` for the librarian.
 */
export interface RememberInput {
  /** Required; must be non-empty after trim. Stored verbatim. */
  title: string;
  /** Required; any string, '' allowed. Stored verbatim. */
  body: string;
  /** Default []. Stored verbatim: no trim, no lowercasing, no cap. */
  tags?: string[];
  /** Default 'certain'. Explicit `null` is rejected with TypeError (only absence takes the default). */
  confidence?: WikiFact['confidence'];
  /** Default 'user_stated'. Explicit `null` is rejected with TypeError (only absence takes the default). */
  source_type?: 'user_stated' | 'user_confirmed';
  /** Resolved against the entity's ontology manifest like an `upsertGraph` node type (spec §3.4). Default null. */
  okf_type?: string | null;
  /** Epoch ms the fact became true. Absent ⇒ since `created_at`. */
  valid_from?: number;
}

/** One page of `listDrafts`. `nextCursor` is opaque; pass it back unchanged. */
export interface DraftPage {
  facts: WikiFact[];
  nextCursor: string | null;
}

/**
 * `pendingSources` status (spec §8.2). `partial`: live rows exist for the ref
 * but none carries a hash, which is the intended retry state after a partial
 * ingest. `current` is exactly the case where `hasChanged` returns false.
 */
export type PendingSourceStatus = 'new' | 'changed' | 'partial' | 'current';

/** Read-only maintenance report for one entity (spec §8.1). Counts cover live rows only. */
export interface WikiLintReport {
  /** Edges whose source or target is missing, soft-deleted, or owned by another entity. */
  danglingEdges: number;
  /** Live-endpoint edges whose (source type, edge type, target type) is not in the effective manifest. 0 when ontology is off or the manifest is empty. */
  manifestViolations: number;
  /** Live facts with `okf_type` NULL. */
  untypedFacts: number;
  /** Live facts whose stored `okf_type` is not resolvable against the effective manifest (normalized resolver). 0 when ontology is off or the manifest has no node_types. */
  nodeTypeViolations: number;
  /** Live facts with `lifecycle_status = 'draft'`. */
  drafts: number;
  /**
   * Live facts whose `lifecycle_status` is none of `'stable'`, `'draft'`,
   * `'deprecated'` (spec okf-v03 §B4). Default reads return them with the raw
   * value, but `excludeDrafts` filters exclude them. The way out is
   * `setLifecycleStatus(id, entityId, 'stable')`; `promoteDraft` does not
   * apply (it matches `'draft'` only).
   */
  unknownStatus: number;
  /** Live `librarian_inferred` facts with an empty `okf_verified`. */
  unverifiedInferred: number;
  /** Up to 20 ids each, ascending. */
  sample: { danglingEdgeIds: string[]; manifestViolationEdgeIds: string[]; nodeTypeViolationIds: string[] };
}

/**
 * Effective system prompts (spec §8.3): defaults with `WikiConfig.prompts`
 * overrides applied and the ontology block appended. Templates only: data
 * placeholders such as `{{documentChunk}}` stay verbatim, and no events,
 * chunks or facts are ever included. Overrides are returned as written, so
 * never put secrets or private data in `WikiConfig.prompts`.
 */
export interface WikiInstructions {
  ingest: string;
  librarian: string;
  heal: string;
  /**
   * Template only: the run-time user prompt additionally carries per-fact
   * CANDIDATE TARGETS sections (a top-k shortlist of the entity's typed node
   * titles, after the Facts JSON) — see `buildCandidateSections` and the
   * Errata in `specs/backfill-shortlist-wiring/spec.md`, which supersede the
   * earlier title-catalog data-scope note (PR #425).
   */
  ontologyBackfill: string;
}

export type MaintenanceJob = 'librarian' | 'heal' | 'reembed' | 'externalDeletions' | 'ontologyBackfill';

/** The jobs that hold a per-entity lock (everything but `externalDeletions`). */
export type LockedMaintenanceJob = Exclude<MaintenanceJob, 'externalDeletions'>;

export interface PendingMaintenance {
  entityId: string;
  /** Events after the librarian watermark. */
  pendingEvents: number;
  /** ceil(sum of pending event summary chars / 4). */
  pendingTokensEstimate: number;
  /** Same rule as auto-heal: events since the heal checkpoint >= autoHealThreshold. */
  healDue: boolean;
  /**
   * Non-deleted facts (superseded history rows included, matching what
   * `runReembed` sweeps) with no stored embedding that are still retryable.
   * Always false without `embed`.
   */
  reembedPending: boolean;
  /** Removals still owed to the host's vector index for this entity (absent when none). */
  pendingExternalDeletions?: number;
  /**
   * Untyped facts still eligible for ontology typing (absent when none).
   * Counts only facts outside the recheck cooldown — `deferred` ones are
   * waiting, not work the next pass will attempt. Always false-shaped (absent)
   * while ontology is off for the entity.
   */
  pendingOntologyBackfill?: number;
}

export interface RunPendingMaintenanceOptions {
  /** Default: every entity with pending work. */
  entityIds?: string[];
  /**
   * generateText and classify tokens (provider-reported or chars/4). Omitted = unbounded.
   * Calls in flight hold budget before they start; admission tests the input
   * estimate, so a call's own output can pass the budget.
   */
  tokenBudget?: number;
  /** Wall-clock milliseconds from the call. Checked between units; a unit in flight is never interrupted. */
  deadlineMs?: number;
  /** Default all five. `externalDeletions` runs first and is not metered by `tokenBudget`. */
  jobs?: MaintenanceJob[];
}

export type MaintenanceStopReason =
  | { reason: 'complete' }
  | { reason: 'deadline' }
  | { reason: 'budget_exhausted' }
  | { reason: 'budget_too_small'; job: 'librarian' | 'heal' | 'ontologyBackfill'; entityId: string; requiredEstimate: number };

export interface EntityMaintenanceReport {
  entityId: string;
  librarianPasses: number;
  factsWritten: number;
  healPasses: number;
  reembedded: boolean;
  /** Scheduler-driven ontology-backfill passes run for this entity (0 when the job was off). */
  ontologyBackfillPasses: number;
  /** Facts that received an okf_type during this run's ontology-backfill passes. */
  typed: number;
  /**
   * Facts typed by the classifier at the librarian write door during this run
   * (`systemOne.typeOnWrite: 'auto'`). Absent unless write-time typing engaged
   * for at least one pass. Kept apart from `typed` (backfill): two writers, two counters.
   */
  typedOnWrite?: number;
  /** Set when a lock was held elsewhere; nothing ran for that job. */
  busy?: LockedMaintenanceJob[];
  /**
   * Set when keyword search is unavailable and the job could not run for this
   * entity (spec #280). Its watermark/checkpoint is kept; retry after
   * `syncSearchIndex()` restores keyword search.
   */
  searchUnavailable?: LockedMaintenanceJob[];
}

export interface RunPendingMaintenanceResult {
  perEntity: EntityMaintenanceReport[];
  tokensUsed: number;
  /** True when any usage figure was a chars/4 estimate. */
  estimated: boolean;
  /** null when no tokenBudget was given. */
  remaining: number | null;
  stoppedReason: MaintenanceStopReason;
  /** Vector-index removals this run confirmed, and those still owed (all entities in scope). */
  externalDeletions: { confirmed: number; pending: number };
}

export type MigrationPolicy = 'allow' | 'refuse' | 'auto';

/** Work the migration gate found pending on an existing store. Watermarks are resume rowids (0 = not started). */
export type PendingMigrationWork =
  | { type: 'schema_migration'; fromVersion: number; toVersion: number }
  | { type: 'source_ref_normalize'; entriesWatermark: number; sourceRefIndexWatermark: number };

export class WikiMigrationRequiredError extends Error {
  public readonly code = 'WIKI_MIGRATION_REQUIRED';
  public readonly pendingWork: PendingMigrationWork;

  constructor(message: string, pendingWork: PendingMigrationWork) {
    super(message);
    this.name = 'WikiMigrationRequiredError';
    this.pendingWork = pendingWork;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, WikiMigrationRequiredError);
    }
  }
}


/**
 * Thrown per keyword-search query while the keyword index is unavailable
 * (FTS5 init failed after its retry; spec #280 Change 4). Writes keep working
 * and the index converges once a later open or no-arg syncSearchIndex()
 * re-inits successfully. `cause` is the underlying init error.
 */
export class WikiSearchUnavailableError extends Error {
  constructor(message = 'Keyword search is temporarily unavailable', cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'WikiSearchUnavailableError';
  }
}

/** Proxy-safe `instanceof WikiSearchUnavailableError` (issue #96). */
export function isWikiSearchUnavailableError(err: unknown): boolean {
  try { return err instanceof WikiSearchUnavailableError; } catch { return false; }
}
