import { canEngageWriteTyping, canEngageIngestTyping } from './services/typing/typeOnWrite';
import type { SQLiteAdapter } from './types';
import type { WikiOutboxEvent } from './outbox/types';
import { emitDiagnostic } from './utils/diagnostics';
import { setupDatabaseWithGate } from './db/migrationGate';
import { detectSchemaVersion, runSourceRefNormalize, writeNormalizeStamp } from './db/sourceRefNormalize';
import { withSerializedTransactions } from './db/serializedAdapter';
import { MIGRATIONS, CURRENT_SCHEMA_VERSION, createLegacySourceTypeIndex, createEntriesDeletedIndex, createEventsForgottenIndex } from './db/migrations';
import {
  WikiOptions,
  MemoryBundle,
  MemoryDump,
  WikiEvent,
  EntityStatus,
  ReadOptions,
  WikiSourceRefHashCollision,
  WikiDraftNotFound,
  WikiSupersedeError,
} from './types';
import type { DraftPage, MigrationPolicy, ForgetParams, ForgetResult } from './types';
import type { PendingSourceStatus, WikiLintReport, WikiInstructions, PendingMaintenance, RunPendingMaintenanceOptions, RunPendingMaintenanceResult } from './types';
import { EntryRepository } from './repositories/EntryRepository';
import { OutboxRepository } from './repositories/OutboxRepository';
import { SourceRefIndexRepository } from './repositories/SourceRefIndexRepository';
import { TaskRepository } from './repositories/TaskRepository';
import { EventRepository } from './repositories/EventRepository';
import { EdgeRepository } from './repositories/EdgeRepository';
import { MetadataRepository, entitySummaryMetaKey } from './repositories/MetadataRepository';
import { SearchService } from './services/SearchService';
import { SourceStoreService } from './services/SourceStoreService';
import type { ListStoredSourcesOptions, StoreSourceResult, StoredSource, StoredSourceSummary } from './types';
import { MiniSearchIndexStrategy } from './services/search/MiniSearchIndexStrategy';
import { createIndexStrategy } from './services/search/createIndexStrategy';
import { monotonicNow } from './utils/monotonicNow';
import { DEFAULT_SETUP_BUDGET_MS } from './utils/setupDefaults';
import { JobManager } from './services/JobManager';
import { normalizeSourceRef, normalizeSourceHash, validateFact, validateTask, clip, chunkText } from './utils/pure';
import { resolveGrounding } from './utils/grounding';
import { IngestionService } from './services/IngestionService';
import { MaintenanceService, type EraseReport } from './services/MaintenanceService';
import { MaintenanceScheduler } from './services/MaintenanceScheduler';
import { ImportExportService } from './services/ImportExportService';
import { EmbeddingService } from './services/EmbeddingService';
import { VectorRemovalService } from './services/VectorRemovalService';
import { VectorRemovalRepository } from './repositories/VectorRemovalRepository';
import { RetrievalService } from './services/RetrievalService';
import { WriteService } from './services/WriteService';
import { PromptService } from './services/PromptService';
import { OntologyService } from './services/OntologyService';
import { GraphTraversalService } from './services/GraphTraversalService';
import { LintRepository } from './repositories/LintRepository';
import { LintService } from './services/LintService';
import { OkfTrustWritesRepository } from './db/okf-trust-writes';
import { TemporalService } from './services/TemporalService';
import { RememberService } from './services/RememberService';
import { validateManifest, isReservedAbstainSlug, ONTOLOGY_ABSTAIN_SENTINEL } from './utils/ontology';
import { DiagnosticBuffer } from './utils/diagnostics';
import type { OntologyManifest, OntologyMode, GraphTraversalOptions, GraphNeighborhood, OntologyBackfillResult, HealResult, IngestDocumentResult, ReembedResult, SupersedeReplacement, WikiFact, RememberInput } from './types';
import { resolveLibrarianStrategy, warnChangedDefaultsOnce, resolveContextBudgetOrThrow } from './utils/engineDefaults';

export { WikiBusyError, WikiTransactionError, PrunePartialFailureError, HOOK_TIMEOUT_MARKER, WikiStrictOntologyViolation, WikiSourceRefHashCollision, WikiParseError, WikiIngestEmptyError, WikiGraphNodeOwnershipConflict } from './types';

const TABLE_PREFIX_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,30}_$/;
/**
 * Backoff between failed no-arg syncSearchIndex() re-init attempts (spec #280
 * Change 4): doubles per consecutive failure from the base up to the cap, and
 * is never shorter than SEARCH_REINIT_COST_FACTOR × the failed attempt's own
 * duration, so a slow attempt (backoff + rebuild under the write lock) can
 * take at most ~1/(factor+1) of wall time.
 */
const SEARCH_REINIT_COOLDOWN_MS = 5_000;
const SEARCH_REINIT_COOLDOWN_MAX_MS = 5 * 60_000;
const SEARCH_REINIT_COST_FACTOR = 10;

/** Typed escape hatch for tests — not part of the supported consumer API. */
export interface WikiMemoryTestAccess {
  embeddingService: EmbeddingService;
  importExportService: ImportExportService;
  ingestionService: IngestionService;
  maintenanceService: MaintenanceService;
  maintenanceScheduler: MaintenanceScheduler;
  retrievalService: RetrievalService;
  searchService: SearchService;
  writeService: WriteService;
  promptService: PromptService;
  graphTraversalService: GraphTraversalService;
  temporalService: TemporalService;
  rememberService: RememberService;
  entryRepo: EntryRepository;
  sourceRefIndexRepo: SourceRefIndexRepository;
  metadataRepo: MetadataRepository;
  jobManager: JobManager;
}

/** `listDrafts` cursors are `${created_at}:${id}`; opaque to callers. */
function decodeDraftCursor(cursor: unknown): { createdAt: number; id: string } {
  const sep = typeof cursor === 'string' ? cursor.indexOf(':') : -1;
  const createdAt = sep > 0 ? Number((cursor as string).slice(0, sep)) : Number.NaN;
  const id = sep > 0 ? (cursor as string).slice(sep + 1) : '';
  if (!Number.isSafeInteger(createdAt) || id.length === 0) {
    throw new TypeError('Invalid listDrafts cursor.');
  }
  return { createdAt, id };
}

export class WikiMemory {
  /** Emits `__testAccess` console warning at most once per instance when NODE_ENV ≠ "test". */
  #testAccessNonTestEnvWarned = false;

  private db: SQLiteAdapter;
  private prefix: string;
  private options: WikiOptions;
  private entryRepo: EntryRepository;
  private outboxRepo: OutboxRepository;
  private sourceRefIndexRepo: SourceRefIndexRepository;
  private taskRepo: TaskRepository;
  private eventRepo: EventRepository;
  private edgeRepo: EdgeRepository;
  private metadataRepo: MetadataRepository;
  private embeddingService: EmbeddingService;
  private vectorRemovalRepo: VectorRemovalRepository;
  private vectorRemovalService: VectorRemovalService;
  private searchService: SearchService;
  private jobManager: JobManager;
  private ingestionService: IngestionService;
  private maintenanceService: MaintenanceService;
  private maintenanceScheduler: MaintenanceScheduler;
  private importExportService: ImportExportService;
  private retrievalService: RetrievalService;
  private writeService: WriteService;
  private sourceStoreService: SourceStoreService;
  private promptService: PromptService;
  private ontologyService: OntologyService;
  private graphTraversalService: GraphTraversalService;
  private lintRepo: LintRepository;
  private lintService: LintService;
  private temporalService: TemporalService;
  private rememberService: RememberService;
  private readonly okfTrustWrites: OkfTrustWritesRepository;

  constructor(db: SQLiteAdapter, options: WikiOptions) {
    // Serialize transactions on the single shared connection before the adapter
    // reaches any repository or service. See docs/superpowers/specs/2026-07-09-transaction-serialization-spec.md.
    this.db = withSerializedTransactions(db);
    this.options = options;
    warnChangedDefaultsOnce(options.config);
    // Fail-fast: an invalid `config.context` section throws at construction,
    // never mid-pass (specs/context-budget T4).
    resolveContextBudgetOrThrow(options.config);
    this.prefix = options.config?.tablePrefix ?? 'llm_wiki_';
    if (!TABLE_PREFIX_PATTERN.test(this.prefix)) {
      throw new Error(
        `Invalid tablePrefix: ${JSON.stringify(this.prefix)}. ` +
          `Must match ${TABLE_PREFIX_PATTERN} (letter, then alphanumeric/underscore, ending in "_", max 32 chars total).`,
      );
    }
    this.outboxRepo = new OutboxRepository(this.db, this.prefix, !!options.config?.enableOutbox);
    this.entryRepo = new EntryRepository(this.db, this.prefix, this.outboxRepo);
    this.sourceRefIndexRepo = new SourceRefIndexRepository(this.db, this.prefix);
    this.taskRepo = new TaskRepository(this.db, this.prefix, this.outboxRepo);
    this.eventRepo = new EventRepository(this.db, this.prefix);
    this.edgeRepo = new EdgeRepository(this.db, this.prefix);
    this.metadataRepo = new MetadataRepository(this.db, this.prefix);
    this.lintRepo = new LintRepository(this.db, this.prefix);
    this.ontologyService = new OntologyService(
      this.metadataRepo,
      this.edgeRepo,
      options.config?.ontology,
    );
    this.lintService = new LintService(this.lintRepo, this.ontologyService);
    this.embeddingService = new EmbeddingService(this.db, this.options, this.entryRepo, this.metadataRepo);
    this.vectorRemovalRepo = new VectorRemovalRepository(this.db, this.prefix);
    this.vectorRemovalService = new VectorRemovalService(this.db, this.options, this.vectorRemovalRepo, this.embeddingService, this.metadataRepo);
    this.embeddingService.attachVectorRemoval(this.vectorRemovalService, this.vectorRemovalRepo);
    this.searchService = new SearchService(
      this.entryRepo,
      new MiniSearchIndexStrategy(),
    );
    this.temporalService = new TemporalService(this.db, this.options, this.entryRepo, this.searchService, this.embeddingService);
    this.rememberService = new RememberService(this.db, this.entryRepo, this.ontologyService, this.searchService, this.embeddingService, this.options);
    this.jobManager = new JobManager(this.prefix);
    this.promptService = new PromptService(options.config?.prompts, resolveGrounding(options.config?.grounding));
    this.ingestionService = new IngestionService(
      this.db,
      this.prefix,
      this.options,
      this.entryRepo,
      this.sourceRefIndexRepo,
      this.metadataRepo,
      this.edgeRepo,
      this.searchService,
      this.jobManager,
      this.embeddingService,
      this.promptService,
      this.ontologyService,
      this.vectorRemovalService,
    );
    this.maintenanceService = new MaintenanceService(
      this.db,
      this.prefix,
      this.options,
      this.entryRepo,
      this.sourceRefIndexRepo,
      this.taskRepo,
      this.eventRepo,
      this.metadataRepo,
      this.searchService,
      this.jobManager,
      this.embeddingService,
      this.promptService,
      this.ontologyService,
      this.edgeRepo,
      this.vectorRemovalService,
      this.vectorRemovalRepo,
    );
    this.maintenanceScheduler = new MaintenanceScheduler(
      this.db,
      this.options,
      this.maintenanceService,
      this.metadataRepo,
      this.eventRepo,
      this.entryRepo,
      this.jobManager,
      this.vectorRemovalService,
      this.vectorRemovalRepo,
    );
    this.importExportService = new ImportExportService(
      this.db,
      this.entryRepo,
      this.taskRepo,
      this.eventRepo,
      this.edgeRepo,
      this.metadataRepo,
      this.searchService,
      this.jobManager,
      this.embeddingService,
      this.options,
      this.vectorRemovalService,
      this.prefix,
    );
    this.retrievalService = new RetrievalService(
      this.options,
      this.entryRepo,
      this.taskRepo,
      this.eventRepo,
      this.metadataRepo,
      this.searchService,
    );
    this.sourceStoreService = new SourceStoreService(this.db, this.prefix, this.options, this.jobManager);
    this.writeService = new WriteService(
      this.db,
      this.options,
      this.entryRepo,
      this.eventRepo,
      this.metadataRepo,
      this.jobManager,
      this.maintenanceService,
    );
    this.graphTraversalService = new GraphTraversalService(
      this.edgeRepo,
      this.entryRepo,
      this.options.config ?? {},
    );
    this.okfTrustWrites = new OkfTrustWritesRepository(this.db, this.prefix);
  }

  /**
   * Explicit escape hatch for test suites: typed access to composed services for mocks/spies.
   * If `NODE_ENV` is not `"test"`, emits a single `console.warn` per instance (skipped when `process` is undefined).
   */
  get __testAccess(): WikiMemoryTestAccess {
    const processEnv = typeof globalThis !== 'undefined'
      ? (globalThis as any).process?.env
      : undefined;

    if (
      processEnv !== undefined &&
      processEnv.NODE_ENV !== 'test' &&
      !this.#testAccessNonTestEnvWarned
    ) {
      this.#testAccessNonTestEnvWarned = true;
      console.warn('Warning: WikiMemory.__testAccess is intended for tests (NODE_ENV !== "test").');
    }
    return {
      embeddingService: this.embeddingService,
      importExportService: this.importExportService,
      ingestionService: this.ingestionService,
      maintenanceService: this.maintenanceService,
      maintenanceScheduler: this.maintenanceScheduler,
      retrievalService: this.retrievalService,
      searchService: this.searchService,
      writeService: this.writeService,
      promptService: this.promptService,
      graphTraversalService: this.graphTraversalService,
      temporalService: this.temporalService,
      rememberService: this.rememberService,
      entryRepo: this.entryRepo,
      sourceRefIndexRepo: this.sourceRefIndexRepo,
      metadataRepo: this.metadataRepo,
      jobManager: this.jobManager,
    };
  }

  /** Max upsertGraph node and superseded-fact ids held for their post-commit sync (spec #280 id threading). */
  static readonly UPSERT_ID_STASH_CAP = 10_000;
  /**
   * upsertGraph node and superseded-fact ids per entity, awaiting syncSearchIndex(), each with the
   * generation of its latest stash. Ids leave the stash only once a drain
   * succeeded, so a failed drain retries them next call.
   */
  private upsertIdStash = new Map<string, Map<string, number>>();
  /** Total ids across upsertIdStash, kept in step so the cap check is O(1). */
  private upsertIdStashSize = 0;
  /** Bumped per stashed id; a re-stash during an in-flight drain outlives that drain's drop. */
  private upsertIdStashGen = 0;

  private stashUpsertIds(entityId: string, ids: readonly string[]): void {
    // Only a ledger strategy drains the search index by id; MiniSearch rebuilds the stale entity instead.
    // (Removal delivery has its own stash, stashRemovalIds, independent of the strategy.)
    if (!this.searchService.hasLedger()) return;
    const cap = (this.constructor as typeof WikiMemory).UPSERT_ID_STASH_CAP;
    const stash = this.upsertIdStash.get(entityId) ?? new Map<string, number>();
    for (const id of ids) {
      if (!stash.has(id)) {
        if (this.upsertIdStashSize >= cap) continue; // overflow: the entity-targeted / full-quantum drain covers the rest
        this.upsertIdStashSize++;
      }
      stash.set(id, ++this.upsertIdStashGen);
    }
    if (stash.size > 0) this.upsertIdStash.set(entityId, stash);
  }

  /** Max superseded-fact ids held for post-commit removal delivery. */
  static readonly REMOVAL_STASH_CAP = 10_000;
  /** Superseded fact ids per entity awaiting a post-commit delivery from syncSearchIndex(). */
  private removalStash = new Map<string, Set<string>>();
  private removalStashSize = 0;

  /**
   * Overflow past the cap drops the id from the stash only: the trigger already
   * put it on the ledger, so it stays owed and runExternalDeletions or
   * runPendingMaintenance delivers it later.
   */
  private stashRemovalIds(entityId: string, ids: readonly string[]): void {
    const cap = (this.constructor as typeof WikiMemory).REMOVAL_STASH_CAP;
    const stash = this.removalStash.get(entityId) ?? new Set<string>();
    for (const id of ids) {
      if (stash.has(id)) continue;
      if (this.removalStashSize >= cap) continue;
      stash.add(id);
      this.removalStashSize++;
    }
    if (stash.size > 0) this.removalStash.set(entityId, stash);
  }

  /** Removes and returns the stashed removal ids (one entity, or all). */
  private takeRemovalIds(entityId?: string): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const [e, set] of [...this.removalStash]) {
      if (entityId !== undefined && e !== entityId) continue;
      out.set(e, [...set]);
      this.removalStashSize -= set.size;
      this.removalStash.delete(e);
    }
    return out;
  }

  /** Snapshot of the stash (one entity, or all) with generations, without removing anything. */
  private peekStashedIds(entityId?: string): Map<string, Map<string, number>> {
    const snapshot = new Map<string, Map<string, number>>();
    for (const [id, stash] of this.upsertIdStash) {
      if (entityId === undefined || id === entityId) snapshot.set(id, new Map(stash));
    }
    return snapshot;
  }

  /**
   * Removes a drained snapshot. An id re-stashed after the peek has a newer
   * generation and stays: the drain may have run before that write committed.
   */
  private dropStashedIds(snapshot: Map<string, Map<string, number>>): void {
    for (const [entityId, drained] of snapshot) {
      const stash = this.upsertIdStash.get(entityId);
      if (!stash) continue;
      for (const [id, gen] of drained) {
        if (stash.get(id) === gen && stash.delete(id)) this.upsertIdStashSize--;
      }
      if (stash.size === 0) this.upsertIdStash.delete(entityId);
    }
  }

  /** `config.setupBudgetMs` or the default, validated: a positive finite number. */
  private setupBudgetMs(): number {
    const budget = this.options.config?.setupBudgetMs ?? DEFAULT_SETUP_BUDGET_MS;
    if (typeof budget !== 'number' || !Number.isFinite(budget) || budget <= 0) {
      throw new TypeError(`setupBudgetMs must be a positive finite number; got ${String(budget)}`);
    }
    return budget;
  }

  private reinitSearch: Promise<void> | null = null;
  /** Monotonic time before which a no-arg syncSearchIndex() skips the re-init (0 = no cooldown). */
  private reinitRetryAt = 0;
  /** Consecutive failed re-inits; drives the exponential backoff. */
  private reinitFailures = 0;

  /**
   * Opens the store: migration gate, DDL, schema migrations, then the stamped
   * source_ref normalize. Await it before any other call on this instance — the
   * normalize commits in chunks, so a sourceRef-keyed call (forget, upsertGraph,
   * hasChanged, ingest) issued before setup() resolves can see partially
   * normalized refs.
   *
   * Pass `{ migrations: 'refuse' }` from inside a writer lease: pending one-time
   * work then throws WikiMigrationRequiredError before any mutation, and the
   * host runs a plain `setup()` outside the lease.
   *
   * Keyword-index catch-up work is bounded by `config.setupBudgetMs`; anything
   * left converges on later opens, and on no-arg `syncSearchIndex()` calls for
   * the entries ledger. Passage-ledger leftover converges on later opens and on
   * passage-store writes for the entity (`storeSource`, `forget`,
   * `importDump`), which drain that entity's rows; no-arg calls do not touch
   * the passage ledger. Not bounded: an index reset (tokenizer change, re-attach
   * after detach, a lost or inconsistent index), which runs as one unchunked
   * transaction.
   */
  async setup(opts?: { migrations?: MigrationPolicy }) {
    // Always-on erasure substrate (forget-erasure spec §1, ruling B): no opt-out, no option.
    // secure_delete is connection-wide and ATTACH-wide: it covers every database on this
    // connection. Hosts whose own code writes wiki tables through a different connection
    // (or re-opens the file) must set `PRAGMA secure_delete=ON` there too.
    // A refusal only warns; the honest failure belongs to erase's step 0, not setup.
    // "FULL" is the spec's name for full zeroing; SQLite spells it `ON` (1) — `FULL` is not a
    // SQLite value (reads back 0 on 3.53.4) and `FAST` (2) only zeroes partially.
    await this.db.execAsync('PRAGMA secure_delete=ON');
    const secureDelete = await this.db.getFirstAsync<{ secure_delete: number }>('PRAGMA secure_delete');
    if (!secureDelete || Number(secureDelete.secure_delete) !== 1) {
      console.warn(
        '[WikiMemory] PRAGMA secure_delete=ON (full zeroing) was not honored by this SQLite runtime; ' +
        'deleted content may remain recoverable in the database file until erase() verifies it.',
      );
    }
    const setupBudgetMs = this.setupBudgetMs();
    // One deadline per open (spec #280 Change 3): captured here, never re-budgeted per turn.
    const openDeadline = monotonicNow() + setupBudgetMs;
    const entriesExistedBeforeSetup = await this.metadataRepo.tableExists(`${this.prefix}entries`);

    // The gate runs before any mutation: 'refuse' throws before tables are touched,
    // 'auto' lets only a pending source_ref normalize through (run below), 'allow' just sets up.
    const migrationPolicy = opts?.migrations ?? this.options.config?.migrations ?? 'allow';
    await setupDatabaseWithGate(this.db, this.prefix, this.metadataRepo, migrationPolicy);

    let currentVersion: number;

    if (!entriesExistedBeforeSetup) {
      // One transaction: a crash must never leave schema_version without its indexes,
      // since no migration would rebuild it on the next open.
      await this.db.withTransactionAsync(async (tx) => {
        await createLegacySourceTypeIndex(tx, this.prefix);
        await createEntriesDeletedIndex(tx, this.prefix);
        await createEventsForgottenIndex(tx, this.prefix);
        await writeNormalizeStamp(this.metadataRepo, tx);
        await this.metadataRepo.setMeta('schema_version', String(CURRENT_SCHEMA_VERSION), tx);
      });
      currentVersion = CURRENT_SCHEMA_VERSION;
    } else {
      currentVersion = await detectSchemaVersion(this.metadataRepo, this.prefix);
    }

    // Schema migrations. Under 'refuse'/'auto' the gate has already thrown if any are pending.
    for (const migration of MIGRATIONS) {
      if (migration.version > currentVersion) {
        await migration.run(this.db, this.prefix);
        await this.metadataRepo.setMeta('schema_version', String(migration.version), this.db);
        currentVersion = migration.version;
      }
    }

    if (entriesExistedBeforeSetup) {
      const schemaVersionCheck = await this.metadataRepo.getMeta('schema_version');
      if (!schemaVersionCheck) {
        await this.metadataRepo.setMeta('schema_version', String(currentVersion), this.db);
      }
      await this.importExportService.assertNoLegacySourceTypes();
      // Stamped, watermark-resumable normalization; no-op once the stamp matches.
      await runSourceRefNormalize(this.db, this.prefix, this.metadataRepo);
    }

    this.searchService.setIndexStrategy(
      await createIndexStrategy(
        this.db,
        this.prefix,
        this.metadataRepo,
        this.options.config?.indexStrategy ?? 'auto',
        { setupBudgetMs, entriesExisted: entriesExistedBeforeSetup },
      ),
    );
    // FTS5: one budgeted quantum (no global read). MiniSearch: full rebuild, as before.
    await this.searchService.sync(undefined, { deadline: openDeadline });
    // Spec source-store §6: FTS5 drains the passage ledger; the fallback re-indexes every stored entity at open.
    await this.searchService.syncPassages(this.db, this.prefix, undefined, openDeadline);
    await this.startSetupRemovalDrain();
  }

  private setupRemovalDrain: Promise<void> | null = null;

  /** Marks the external index in use, then drains owed removals in the background (spec §5.7). */
  private async startSetupRemovalDrain(): Promise<void> {
    if (this.setupRemovalDrain) return; // a second setup() reuses the running drain
    const gate = this.vectorRemovalService.gate();
    if (gate === 'none') return;
    // Assigned before the first await so a concurrent setup() sees it.
    const prelude = (async (): Promise<{ drain: Promise<void> | null }> => {
      if (gate === 'hook' && !(await this.vectorRemovalService.externalIndexInUse())) {
        await this.db.withTransactionAsync((tx) => this.vectorRemovalService.markExternalIndexInUse(tx));
      }
      if ((await this.vectorRemovalRepo.pendingStats()).count === 0) {
        // Under force nothing is owed, so the marker has nothing left to guard (spec §5.3).
        if (gate === 'force') await this.vectorRemovalService.clearExternalIndexMarker();
        return { drain: null };
      }
      if (this.options.drainExternalDeletionsOnSetup !== true) {
        if (gate === 'hook') await this.vectorRemovalService.emitPending(undefined, 'auto');
        return { drain: null };
      }
      const drain = (async () => {
        try {
          const r = await this.vectorRemovalService.drain(
            { all: true },
            { backoff: true, deadlineAt: Date.now() + 10_000, trigger: 'auto' },
          );
          if (r.pending > 0) await this.vectorRemovalService.emitPending(undefined, 'auto');
        } catch {
          emitDiagnostic(this.options, {
            code: 'background_job_failed', operation: 'externalDeletion', trigger: 'auto', entityId: '', // store-wide drain
            detail: { reason: 'unhandled_rejection' },
          });
        }
      })();
      return { drain };
    })();
    const joined: Promise<void> = prelude.then((r) => r.drain ?? undefined, () => undefined);
    this.setupRemovalDrain = joined;
    void joined.then(() => { if (this.setupRemovalDrain === joined) this.setupRemovalDrain = null; });
    await prelude; // marker or ledger errors surface from setup()
  }

  /**
   * Delivers owed vector-index removals now (spec §5.9). No backoff. With an
   * entity id only that entity's rows; otherwise all. `deadlineMs` is a duration.
   * `transient: true` means a ledger read or write could not run (for example,
   * you held a transaction open on the connection); the rows stay pending.
   */
  async runExternalDeletions(
    entityId?: string,
    opts?: { deadlineMs?: number },
  ): Promise<{ confirmed: number; pending: number; failedIds: string[]; timedOut: boolean; transient?: boolean }> {
    if (entityId !== undefined) assertEntityId(entityId);
    const ms = opts?.deadlineMs;
    if (ms !== undefined && (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0)) {
      throw new TypeError('deadlineMs must be a finite number >= 0');
    }
    // A store whose setup() never ran has no ledger: nothing is recorded as owed.
    if (!(await this.vectorRemovalService.ledgerPresent())) {
      return { confirmed: 0, pending: 0, failedIds: [], timedOut: false };
    }
    const r = await this.vectorRemovalService.drain(
      entityId === undefined ? { all: true } : { entityId },
      { trigger: 'call', ...(ms !== undefined ? { deadlineAt: Date.now() + ms } : {}) },
    );
    return {
      confirmed: r.confirmed, pending: r.pending, failedIds: r.failedIds, timedOut: r.timedOut,
      ...(r.transient ? { transient: true } : {}),
    };
  }

  /** Removals still owed to the host's vector index (all entities, or one). */
  async getPendingExternalDeletions(
    entityId?: string,
  ): Promise<{ count: number; oldestEnqueuedAt: number | null; maxAttempts: number }> {
    if (entityId !== undefined) assertEntityId(entityId);
    if (!(await this.vectorRemovalService.ledgerPresent())) return { count: 0, oldestEnqueuedAt: null, maxAttempts: 0 };
    return this.vectorRemovalRepo.pendingStats(entityId);
  }

  async hasChanged(
    entityId: string,
    sourceRef: string,
    sourceHash: string,
  ): Promise<boolean>;
  /**
   * Batched overload.
   *
   * `duplicateOf`, when present, is the canonical stored DIFFERENT `source_ref`
   * holding the same hash — never the incoming ref itself (the incoming ref is
   * excluded from the canonical-sort set so a self-reference is impossible).
   * `duplicateOf` reflects the *DB-side* normalized spelling; `sourceRef` in
   * each result echoes the raw caller value. Hosts should not compare these
   * two fields directly to infer canonical status.
   */
  async hasChanged(
    entityId: string,
    entries: Array<{ sourceRef: string; sourceHash: string }>,
  ): Promise<Array<{ sourceRef: string; changed: boolean; duplicateOf?: string }>>;
  async hasChanged(
    entityId: string,
    sourceRefOrEntries: string | Array<{ sourceRef: string; sourceHash: string }>,
    sourceHashArg?: string,
  ): Promise<boolean | Array<{ sourceRef: string; changed: boolean; duplicateOf?: string }>> {
    // Single-doc path: delegate to existing semantics.
    if (typeof sourceRefOrEntries === 'string') {
      const sourceRef = normalizeSourceRef(sourceRefOrEntries);
      if (!sourceRef) {
        throw new Error(`Invalid sourceRef: ${JSON.stringify(sourceRefOrEntries)}`);
      }
      const sourceHash = normalizeSourceHash(sourceHashArg!);
      if (!sourceHash) {
        throw new Error('Invalid sourceHash: must be a 64-character hex string (normalized to lowercase)');
      }
      const storedHash = await this.entryRepo.findLatestSourceHash(entityId, sourceRef);
      if (storedHash === null) return true;
      const normalizedStoredHash = normalizeSourceHash(storedHash);
      return normalizedStoredHash !== sourceHash;
    }

    // Batched path: empty input -> empty result, zero SQL calls.
    const entries = sourceRefOrEntries;
    if (entries.length === 0) return [];

    // Normalize all inputs (validation up front). Preserve the raw ref so the
    // result echoes the caller's spelling (DB refs are normalized on setup,
    // but the caller hasn't seen that normalization yet).
    const normalized = entries.map(e => {
      const r = normalizeSourceRef(e.sourceRef);
      if (!r) throw new Error(`Invalid sourceRef: ${JSON.stringify(e.sourceRef)}`);
      const h = normalizeSourceHash(e.sourceHash);
      if (!h) throw new Error('Invalid sourceHash: must be a 64-character hex string (normalized to lowercase)');
      return { rawSourceRef: e.sourceRef, sourceRef: r, sourceHash: h };
    });

    // 1 + H SQL queries: one batched latest-hash lookup, plus one source_ref_index
    // lookup per distinct input hash. Lookups are issued in parallel — the bound
    // is the SQL-query count, not the await count.
    const latestHashes = await this.entryRepo.findLatestSourceHashes(entityId, normalized.map(e => e.sourceRef));

    const distinctHashes = Array.from(new Set(normalized.map(e => e.sourceHash)));
    const dupRefs = await Promise.all(
      distinctHashes.map(h => this.sourceRefIndexRepo.findActiveByEntityAndHash(entityId, h)),
    );
    const dupMap = new Map<string, string | null>(); // hash -> canonical sourceRef (or null)
    for (let i = 0; i < distinctHashes.length; i++) {
      dupMap.set(distinctHashes[i], dupRefs[i]);
    }

    return normalized.map(e => {
      const stored = latestHashes.get(e.sourceRef);
      const changed = stored === undefined || stored === null || normalizeSourceHash(stored) !== e.sourceHash;
      const canonical = dupMap.get(e.sourceHash) ?? null;
      if (canonical === null || canonical === e.sourceRef) {
        return { sourceRef: e.rawSourceRef, changed };
      }
      // Canonical: the single sourceRef from source_ref_index that holds
      // this hash, if any. Because the partial UNIQUE index allows at most
      // one live row per (entity, hash), the canonical cannot be the
      // incoming ref (it would be the same sourceRef) — we filter that out
      // above. Non-ASCII sourceRefs are still compared by the DB's
      // source_ref index, so the canonical matches the DB ordering.
      return { sourceRef: e.rawSourceRef, changed, duplicateOf: canonical };
    });
  }

  /**
   * Batch pending state per source (spec §8.2). `current` exactly when
   * `hasChanged` is false; `partial` when live rows exist but none carries a
   * hash (a first ingest with a failed chunk, or imported rows without a
   * hash). A failed re-ingest of an already-hashed ref reports `changed`. Validation and raw-ref echo match
   * batched `hasChanged`. Input order and duplicates are preserved. A
   * non-array `sources`, or an entry that is not an object (including a hole
   * in a sparse array), throws a `TypeError` before any SQL runs.
   */
  async pendingSources(
    entityId: string,
    sources: Array<{ sourceRef: string; sourceHash: string }>,
  ): Promise<Array<{ sourceRef: string; status: PendingSourceStatus }>> {
    assertEntityId(entityId);
    if (!Array.isArray(sources)) {
      throw new TypeError('Invalid sources: must be an array of { sourceRef, sourceHash } objects.');
    }
    if (sources.length === 0) return [];
    // Array.from visits holes as undefined, so a sparse array fails the entry check.
    const normalized = Array.from(sources, (s: unknown, i) => {
      if (s === null || typeof s !== 'object') {
        throw new TypeError(`Invalid sources[${i}]: must be a { sourceRef, sourceHash } object.`);
      }
      const { sourceRef: rawSourceRef, sourceHash: rawSourceHash } = s as { sourceRef: string; sourceHash: string };
      const sourceRef = normalizeSourceRef(rawSourceRef);
      if (!sourceRef) {
        // JSON.stringify throws on a bigint; name the type for non-strings instead.
        const shown = typeof rawSourceRef === 'string' ? JSON.stringify(rawSourceRef) : `<${typeof rawSourceRef}>`;
        throw new Error(`Invalid sourceRef: ${shown}`);
      }
      const sourceHash = normalizeSourceHash(rawSourceHash);
      if (!sourceHash) throw new Error('Invalid sourceHash: must be a 64-character hex string (normalized to lowercase)');
      return { rawSourceRef, sourceRef, sourceHash };
    });
    const states = await this.entryRepo.findSourceStates(entityId, normalized.map((n) => n.sourceRef));
    return normalized.map((n) => {
      const state = states.get(n.sourceRef);
      let status: PendingSourceStatus;
      if (!state) status = 'new';
      else if (!state.anyHashed) status = 'partial';
      else if (state.latestHash !== null && normalizeSourceHash(state.latestHash) === n.sourceHash) status = 'current';
      else status = 'changed';
      return { sourceRef: n.rawSourceRef, status };
    });
  }

  /** Read-only maintenance report for one entity (spec §8.1). Reports, never repairs. */
  async lint(entityId: string): Promise<WikiLintReport> {
    assertEntityId(entityId);
    return this.lintService.lint(entityId);
  }

  /**
   * Effective system prompts for ingest, librarian, heal and ontology backfill
   * (spec §8.3). Backs the `instructions_get` tool (formerly `wiki_get_instructions`). Templates only;
   * overrides are returned verbatim, so keep secrets out of `WikiConfig.prompts`.
   */
  async getInstructions(entityId: string): Promise<WikiInstructions> {
    assertEntityId(entityId);
    // Write builders get the write context, backfill its own (specs/type-on-write §5).
    // The librarian context reflects write-time typing engagement, so what the host
    // reads is what the pass sends; ingest reflects `typeOnIngest` the same way; heal and backfill are unchanged.
    const state = await this.ontologyService.getEffectiveState(entityId);
    const engaged = canEngageWriteTyping(this.options.config, this.options.llmProvider, state.mode, state.manifest);
    const writeContext = await this.ontologyService.buildWritePromptContext(entityId, { engaged });
    // Ingest reflects its own engagement (specs/ingest-time-typing §5): engaged -> no
    // manifest block; otherwise today's context (equal to `writeContext` unless the
    // librarian alone is engaged).
    const ingestEngaged = canEngageIngestTyping(this.options.config, this.options.llmProvider, state.mode, state.manifest);
    const ingestContext = ingestEngaged
      ? null
      : engaged
        ? await this.ontologyService.buildWritePromptContext(entityId, { engaged: false })
        : writeContext;
    const backfillContext = await this.ontologyService.buildPromptContext(entityId);
    // Specs/librarian-guidance: same resolution as the write paths. A read
    // path that silently drops over-cap guidance would be the one place
    // guidance disappears without a signal, so over-cap emits here too.
    const { guidance, diagnostic } = PromptService.resolveGuidance(this.options.config, entityId);
    if (diagnostic) {
      emitDiagnostic(this.options, {
        code: diagnostic.code,
        operation: 'read',
        trigger: 'call',
        entityId,
        detail: diagnostic.detail,
      });
    }
    return this.promptService.buildInstructionTemplates(writeContext, resolveLibrarianStrategy(this.options.config), guidance, backfillContext, ingestContext);
  }

  /**
   * Returns the live source_refs for an entity, one row per ref, with the most
   * recently-updated live `source_hash` and a live fact count. Refs are sorted
   * `COLLATE BINARY` (no locale dependency). Used by hosts to reconcile stored
   * state against a live source, or audit duplicate-hash collisions via
   * `findSourceRefsByHash`.
   */
  async listSourceRefs(entityId: string): Promise<Array<{
    sourceRef: string;
    sourceHash: string | null;
    factCount: number;
    lastIngestedAt: number;
    stored: { charCount: number; staleHash?: true } | null;
  }>> {
    return this.entryRepo.listSourceRefs(entityId);
  }

  /**
   * Returns the live source_refs for an entity that hold the given source_hash.
   * With v9, source_ref_index is the source of truth for the sourceRef-level
   * TOCTOU-race invariant: at most one sourceRef can hold a given
   * (entity_id, source_hash). The result is either a single-element array
   * (one canonical ref) or empty (no live ref holds the hash). Returned as
   * an array to preserve the existing public-API shape used by hosts
   * auditing duplicate-content collisions.
   */
  async findSourceRefsByHash(entityId: string, sourceHash: string): Promise<string[]> {
    const canonical = await this.sourceRefIndexRepo.findActiveByEntityAndHash(entityId, sourceHash);
    return canonical === null ? [] : [canonical];
  }

  /**
   * Returns the set of `entity_id` values with at least one row in this
   * database, INCLUDING entities whose only remaining rows are soft-deleted
   * — sorted ascending `entity_id COLLATE BINARY`. Empty array when the
   * database has no entities.
   *
   * The deliberate inclusion of soft-deleted-only entities closes the
   * decommissioned-scope leak: a scoped namespace whose documents have all
   * been forgotten or superseded must still appear so host maintenance
   * sweeps (`runLibrarian`, `runHeal`, `runOntologyBackfill`, `runPrune`)
   * can visit it and reap the soft-deleted rows.
   *
   * Read-only. Never acquires a lock. Never opens a transaction. Propagates
   * underlying read errors.
   *
   * @param options.prefix - Optional string filter applied as
   *   `id.startsWith(prefix)`. O(n) over distinct ids because the
   *   `(entity_id, source_ref)` index is not seekable on `entity_id`-only
   *   prefix. Empty-string prefix matches every id.
   *
   * Note: this widens the coverage of `exportDump` (which delegates to
   * `MetadataRepository.getDistinctEntityIds`); exported dumps now include
   * orphaned entities. This is a deliberate widening for backup/migration
   * coverage, not a breaking change to `exportDump`'s return shape.
   */
  async listEntityIds(options?: { prefix?: string }): Promise<string[]> {
    const ids = await this.metadataRepo.getDistinctEntityIds();
    if (options?.prefix === undefined) return ids;
    return ids.filter(id => id.startsWith(options.prefix!));
  }

  /**
   * Erase everything soft-deleted, store-wide, and verify it (forget-erasure
   * spec §2). Throws `EraseStepError` (partial report, `verified: false`) when
   * a step fails; skipped entities report `verified: false`.
   * `{ rebuild: true }` additionally restarts the FTS rebuild.
   */
  async erase(options?: { rebuild?: boolean }): Promise<EraseReport> {
    return this.maintenanceService.erase(options);
  }

  async runPrune(
    entityId: string,
    options?: {
      retainSoftDeletedFor?: number | null;
      retainEventsFor?: number | null;
      vacuum?: boolean;
    },
  ): Promise<{ entries: number; tasks: number; events: number }> {
    return this.maintenanceService.runPrune(entityId, options);
  }

  async read(entityId: string | string[], query: string, options?: ReadOptions): Promise<MemoryBundle> {
    return this.retrievalService.read(entityId, query, options);
  }

  async traverseGraph(entityId: string, options: GraphTraversalOptions): Promise<GraphNeighborhood> {
    return this.graphTraversalService.traverseGraph(entityId, options);
  }

  async getMemoryBundle(entityId: string): Promise<MemoryBundle> {
    return this.importExportService.getFullBundle(entityId, { maxEvents: 10 });
  }

  async write(entityId: string, event: Omit<WikiEvent, 'id' | 'entity_id' | 'created_at'>): Promise<void> {
    return this.writeService.write(entityId, event);
  }

  /** Await auto-mode background librarian/heal jobs started by write(), and the removal drain `setup()` started under `drainExternalDeletionsOnSetup`. */
  async drain(): Promise<void> {
    await this.setupRemovalDrain;
    return this.writeService.drain();
  }

  /**
   * Report which entities have pending maintenance work (librarian events
   * behind the watermark, heal backlog, unembedded facts) without running
   * anything. Entities with no pending work are omitted; sorted by
   * `pendingEvents` desc then `entityId` asc.
   */
  async getPendingMaintenance(entityIds?: string[]): Promise<PendingMaintenance[]> {
    return this.maintenanceScheduler.getPending(entityIds);
  }

  /** Run pending removals, librarian, heal and reembed work under an optional token budget and deadline (spec §6.2). Awaits the setup removal drain first, when `drainExternalDeletionsOnSetup` started one. */
  async runPendingMaintenance(options?: RunPendingMaintenanceOptions): Promise<RunPendingMaintenanceResult> {
    let opts = options;
    const ms = options?.deadlineMs;
    // Reject a bad deadline before waiting: unchecked, it would skip the bounded
    // wait below and block on the whole setup drain before the scheduler throws.
    if (ms !== undefined && (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0)) {
      throw new TypeError('deadlineMs must be a finite number >= 0');
    }
    const setupDrain = this.setupRemovalDrain;
    if (setupDrain) {
      if (ms !== undefined) {
        // Bound the wait by deadlineMs and hand the scheduler only what is left.
        const started = Date.now();
        let handle: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          setupDrain,
          new Promise<void>((resolve) => { handle = setTimeout(resolve, ms); }),
        ]).finally(() => { if (handle) clearTimeout(handle); });
        opts = { ...options, deadlineMs: Math.max(0, ms - (Date.now() - started)) };
      } else {
        await setupDrain;
      }
    }
    return this.maintenanceScheduler.run(opts);
  }

  /**
   * @param options.promptOverride - Applies only to this manual call. Does NOT affect
   * WriteService-triggered auto-runs. For persistent prompt customization across auto-runs,
   * set `options.config.prompts.guidance` at WikiMemory construction time.
   */
  async runLibrarian(entityId: string, options?: { promptOverride?: string }): Promise<void> {
    return this.maintenanceService.runLibrarian(entityId, options);
  }

  /**
   * Reviews stored facts with the LLM: removes orphans, downgrades stale
   * inferences, synthesizes corrections.
   *
   * Bounded per call: covers at most `batchSize` candidates (default 25), so
   * one call no longer sweeps the whole entity. Hosts own the cadence; loop
   * `while (result.remaining > 0)` for convergence.
   *
   * `remaining === 0` means "every mutable fact is inside the 7-day recheck
   * cooldown", not "there is no more work" — heal's candidate set is the live
   * mutable corpus, not a draining backlog, so it climbs back as the cooldown
   * lapses and as new facts are written. Do not write a loop expecting a drain.
   *
   * @param options.promptOverride - Applies only to this manual call. Does NOT affect
   * WriteService-triggered auto-runs. For persistent prompt customization across auto-runs,
   * set `options.config.prompts.healSystemPrompt` at WikiMemory construction time.
   * @param options.batchSize - Candidates per run (default 25) for providers with
   * tighter context limits.
   */
  async runHeal(
    entityId: string,
    options?: { promptOverride?: string; batchSize?: number },
  ): Promise<HealResult> {
    return this.maintenanceService.runHeal(entityId, options);
  }

  /**
   * Types already-persisted untyped facts (okf_type IS NULL) in place via one
   * librarian-style LLM call. Strictly additive: never creates, deletes, or
   * rewrites facts; never overwrites an existing okf_type. Free when there is
   * nothing to do (ontology off, or zero eligible untyped facts).
   *
   * Hosts own the trigger cadence (e.g. after each sync); loop `while
   * result.remaining > 0` for convergence. Throws WikiBusyError when another
   * backfill (or conflicting maintenance op) is running for the entity.
   *
   * @param options.promptOverride - Applies only to this call. For persistent
   * customization set `options.config.prompts.ontologyBackfillSystemPrompt`.
   * @param options.batchSize - Facts per run (default 25) for providers with
   * tighter context limits.
   */
  async runOntologyBackfill(
    entityId: string,
    options?: {
      promptOverride?: string;
      batchSize?: number;
      classifier?: 'auto' | 'llm';
      tokenBudget?: number;
      /** Overrides the default recheck cooldown: facts stamped after this epoch ms stay deferred. */
      recheckCheckedBefore?: number;
    },
  ): Promise<OntologyBackfillResult> {
    return this.maintenanceService.runOntologyBackfill(entityId, options);
  }

  async runReembed(
    entityId?: string,
    opts?: { force?: boolean; skipExisting?: boolean },
  ): Promise<ReembedResult> {
    return this.maintenanceService.runReembed(entityId, opts);
  }

  getEntityStatus(entityId: string): EntityStatus {
    return this.jobManager.getEntityStatus(entityId);
  }

  subscribeEntityStatus(
    entityId: string,
    callback: (status: EntityStatus) => void,
  ): () => void {
    return this.jobManager.subscribeEntityStatus(entityId, callback);
  }

  clearVectorCache(): void {
    this.searchService.evictCache();
  }

  /**
   * Brings the keyword search index up to date with SQLite after a host
   * transaction that used `upsertGraph` has committed. Core never sees that
   * commit, so without this the nodes stay out of keyword, hybrid and
   * fallback retrieval until the entity's next core write.
   *
   * With `entityId`: drains that entity's pending `upsertGraph` ids (its new
   * nodes and the facts they superseded) first, to completion, then at most
   * one more ledger chunk — so its new nodes are searchable, and the
   * superseded facts gone, when the call resolves, under any backlog. Without an
   * argument: drains every stashed `upsertGraph` id across entities first,
   * then runs one keyword-index quantum bounded by `config.setupBudgetMs`
   * (backlog drain, then rebuild work while the index is rebuilding). Hosts
   * with a long-lived process should call the no-arg form on their own
   * schedule: that is what converges a rebuilding index. While keyword search
   * is unavailable it first retries the index init; after a failed attempt it
   * waits at least 5 s, doubling per consecutive failure up to 5 min (longer
   * when an attempt is itself slow), before retrying again.
   *
   * It also calls the host's removal hook (`onEmbeddingPersisted(…, null)`) for
   * the stashed ids that `upsertGraph` superseded, and can take up to
   * `deletionHookTimeoutMs` per id when the host's index is slow. It never
   * drains an entity's wider removal backlog.
   *
   * Call only after the host's transaction commits: called inside it, the
   * rebuild may index rows that later roll back, or miss them and clear the
   * stale flag anyway. Serialized with core's internal index syncs and takes
   * no maintenance lock. Never rejects for a valid `entityId` — on failure the
   * entity stays stale and the next call retries it. Does not compute
   * embeddings; that remains the maintenance sweep's job.
   *
   * With the FTS5 index strategy this drains the index ledger in its own
   * transactions, so it MUST be called after the host transaction commits,
   * never from inside a `withTransactionAsync` callback. Calling it inside
   * one waits on the transaction mutex that the callback holds.
   *
   * @throws {TypeError} when `entityId` is given but is not a non-empty string.
   */
  async syncSearchIndex(entityId?: string): Promise<void> {
    if (entityId !== undefined) assertEntityId(entityId);
    // Capture the removal ids before the sync; delivery is non-throwing and
    // leaves anything unconfirmed owed on the ledger.
    const removals = this.takeRemovalIds(entityId);
    try {
      await this.syncSearchIndexCore(entityId);
    } catch (err) {
      // Put the ids back so the next call delivers them (the cap still applies;
      // overflow stays owed on the ledger).
      for (const [e, ids] of removals) this.stashRemovalIds(e, ids);
      throw err;
    }
    for (const [e, ids] of removals) {
      await this.vectorRemovalService.deliverRemovals(e, ids, 'upsertGraph', 'call');
    }
  }

  private async syncSearchIndexCore(entityId?: string): Promise<void> {
    if (entityId === undefined) {
      // A long-lived host that never re-opens still recovers from a failed init (spec #280 Change 4).
      // After a failed re-init, back off before the next: each attempt costs
      // the 250 ms retry backoff plus up to two rebuild transactions under the
      // write lock, and hosts call this after every write.
      if (!this.searchService.isKeywordAvailable() && monotonicNow() >= this.reinitRetryAt) {
        // One re-init at a time; concurrent callers share it.
        this.reinitSearch ??= (async () => {
          const started = monotonicNow();
          try {
            const strategy = await createIndexStrategy(
              this.db, this.prefix, this.metadataRepo, this.options.config?.indexStrategy ?? 'auto',
              { setupBudgetMs: this.setupBudgetMs() });
            this.searchService.setIndexStrategy(strategy);
            // A new MiniSearch index starts empty and needs the full sync. A ledger
            // strategy gets its one quantum from the syncStale() below (#284 review).
            if (this.searchService.isKeywordAvailable() && !this.searchService.hasLedger()) await this.searchService.sync();
            if (this.searchService.isKeywordAvailable()) await this.searchService.syncPassages(this.db, this.prefix);
          } finally {
            if (this.searchService.isKeywordAvailable()) {
              this.reinitFailures = 0;
              this.reinitRetryAt = 0;
            } else {
              const now = monotonicNow();
              const backoff = Math.min(SEARCH_REINIT_COOLDOWN_MS * 2 ** this.reinitFailures, SEARCH_REINIT_COOLDOWN_MAX_MS);
              this.reinitFailures++;
              this.reinitRetryAt = now + Math.max(backoff, SEARCH_REINIT_COST_FACTOR * (now - started));
            }
            this.reinitSearch = null;
          }
        })();
        await this.reinitSearch;
      }
      const stashed = this.peekStashedIds();
      const ids = [...stashed.values()].flatMap((m) => [...m.keys()]);
      if (await this.syncDrained(this.searchService.syncStale({ ids }))) this.dropStashedIds(stashed);
      return;
    }
    assertEntityId(entityId);
    const stashed = this.peekStashedIds(entityId);
    if (await this.syncDrained(this.searchService.syncEntries(entityId, stashed.get(entityId)?.keys() ?? []))) {
      this.dropStashedIds(stashed);
    }
  }

  /**
   * True when a sync applied the stashed ids. While keyword search is
   * unavailable the stand-in strategy's drain is a no-op that reports success,
   * so the ids stay stashed for the first sync after a re-init (#284 review).
   */
  private async syncDrained(sync: Promise<boolean>): Promise<boolean> {
    return (await sync) && this.searchService.isKeywordAvailable();
  }

  async exportDump(entityIds?: string[], opts?: { includeForgotten?: boolean }): Promise<MemoryDump> {
    return this.importExportService.exportDump(entityIds, opts);
  }

  /**
   * The retention windows `runPrune()` uses when the host runs it (shipped
   * defaults plus host overrides), for GDPR disclosure. Nothing prunes
   * automatically; `erase()` ignores `retainSoftDeletedFor`. Days; `null`
   * means "keep forever". Read-only.
   */
  getRetentionPolicy(): {
    retainSoftDeletedFor: number;
    retainEventsFor: number | null;
    pruneSupersededAfter: number | null;
  } {
    const c = this.options.config;
    return {
      retainSoftDeletedFor: c?.pruneRetainSoftDeletedFor ?? 7,
      retainEventsFor: c?.pruneEventsAfter ?? 30,
      pruneSupersededAfter: c?.pruneSupersededAfter ?? null,
    };
  }

  /** Entity summary prose persisted from an OKF profile ≥ 1 import; null when none stored. */
  async getEntitySummary(entityId: string): Promise<string | null> {
    return this.metadataRepo.getMeta(entitySummaryMetaKey(entityId));
  }

  async importDump(dump: MemoryDump, opts?: { merge?: boolean }): Promise<import('./types').ImportDumpResult> {
    try {
      return await this.importExportService.importDump(dump, opts);
    } finally {
      // Import re-cuts stored sources inside its transaction; index them once it committed (spec §6, §8).
      // Also runs after a failed import (e.g. WikiBusyError): intentional and harmless — it reads committed state and never rejects.
      // Scoped to the dump's entities so MiniSearch does not re-read every stored entity.
      for (const entityId of Object.keys(dump?.entities ?? {})) {
        await this.searchService.syncPassages(this.db, this.prefix, entityId);
      }
    }
  }

  /**
   * Soft-delete facts and tasks by id, by source, by source-pointer event id,
   * or all of them (`clearAll`).
   * `clearAll` also deletes the entity's edges and its source-ref index rows.
   * Add `includeEvents: true` to `clearAll` to hard-delete every event too,
   * read or not, and reset the librarian's position: without it a later
   * maintenance run can read the events into facts again. `runPrune()` then
   * hard-deletes the soft-deleted rows once they are older than
   * `retainSoftDeletedFor` (7 days by default; pass 0 to remove them now).
   * `dryRun` previews the counts.
   *
   * With a removal hook (`vectorRanker.onEmbeddingPersisted`), the deleted
   * facts are recorded as owed in the same transaction and then delivered to
   * the hook before this resolves.
   *
   * @throws {WikiExternalDeletionError} when the hook didn't confirm every
   *   removal. The local delete stays committed and the rest stay owed; retry,
   *   or call `runExternalDeletions()`.
   */
  async forget(
    entityId: string,
    params: ForgetParams,
    opts?: { dryRun?: boolean },
  ): Promise<ForgetResult> {
    try {
      return await this.maintenanceService.forget(entityId, params, opts);
    } finally {
      // Spec §5/§6: removal sync for stored passages, after the delete committed (also when the
      // external-deletion hook threw, since the local delete stays committed; a sync after any other
      // failure is intentional and harmless — it reads committed state and never rejects). clearAll
      // wipes only THIS entity (MaintenanceService deletes WHERE entity_id = ?), so the sync is
      // entity-scoped like every other forget shape; a store-wide sync would drain other entities'
      // ledgers (FTS5) or re-read every stored entity's text (MiniSearch) on an ordinary call.
      if (!opts?.dryRun) {
        await this.searchService.syncPassages(this.db, this.prefix, entityId);
      }
    }
  }

  /** Store a source's text (spec source-store §7). Refusals return `stored: false`; a busy lock throws. */
  async storeSource(
    entityId: string,
    params: { sourceRef: string; sourceHash: string; text: string },
  ): Promise<StoreSourceResult> {
    assertEntityId(entityId);
    const result = await this.sourceStoreService.storeSource(entityId, params);
    if (result.stored) await this.searchService.syncPassages(this.db, this.prefix, entityId);
    return result;
  }

  async getStoredSource(entityId: string, sourceRef: string): Promise<StoredSource | null> {
    assertEntityId(entityId);
    return this.sourceStoreService.getStoredSource(entityId, sourceRef);
  }

  async listStoredSources(entityId: string, opts?: ListStoredSourcesOptions): Promise<StoredSourceSummary[]> {
    assertEntityId(entityId);
    return this.sourceStoreService.listStoredSources(entityId, opts);
  }

  /** Spec source-store-paging §2: point probe passthrough; a bad entityId throws here, never a silent false. */
  async hasStoredSource(entityId: string, sourceRef: string): Promise<boolean> {
    assertEntityId(entityId);
    return this.sourceStoreService.hasStoredSource(entityId, sourceRef);
  }

  /**
   * End `oldId`'s validity and link it to its replacement (spec §4.3). One
   * transaction. Throws `WikiSupersedeError` for missing, foreign, already
   * superseded, already expired, immutable-document, or cyclic targets, and
   * for an inverted or empty interval (`invalid_interval`). When the old
   * fact carried a future `valid_to`, that scheduled end is overwritten but
   * kept in `prior_valid_to` (restored by `reopen()`) and reported as the
   * `supersede_scheduled_end_replaced` diagnostic.
   */
  async supersede(
    entityId: string,
    oldId: string,
    replacement: SupersedeReplacement,
    options?: { validFrom?: number },
  ): Promise<{ newId: string }> {
    return this.temporalService.supersede(entityId, oldId, replacement, options);
  }

  /**
   * End `factId`'s validity without a replacement — an archive, not a
   * deletion (INTENT rule 12). Sets `valid_to` only: `superseded_by`,
   * `superseded_at` and `deleted_at` stay untouched, and an `asOf` read at
   * `T` with `COALESCE(valid_from, created_at) <= T < valid_to` still returns
   * the fact. Throws `WikiSupersedeError` for
   * a missing, foreign, already superseded, immutable-document, or already
   * expired target, and for an inverted or empty interval (`invalid_interval`).
   */
  async expire(entityId: string, factId: string, options?: { at?: number }): Promise<void> {
    return this.temporalService.expire(entityId, factId, options);
  }

  /**
   * Return a superseded fact to live once its replacement has been forgotten
   * or hard-deleted (INTENT rule 12). Clears `superseded_by`/`superseded_at`
   * and restores `valid_to` to the scheduled end `supersede()` overwrote
   * (`prior_valid_to`), or null when the fact was open-ended. Resolves with
   * the restored `valid_to`. Throws `WikiSupersedeError` for a missing or
   * foreign fact, one that is not superseded (an `expire()`-ended fact is
   * not reopened), an immutable-document fact, or `successor_live` while the
   * direct replacement is still live. A restored end that has already passed
   * leaves the fact expired.
   */
  async reopen(entityId: string, factId: string): Promise<{ valid_to: number | null }> {
    return this.temporalService.reopen(entityId, factId);
  }

  /** The supersession chain containing `factId`, oldest first. [] when unknown. */
  async history(entityId: string, factId: string): Promise<WikiFact[]> {
    return this.temporalService.history(entityId, factId);
  }

  /**
   * Store one mutable fact directly, with no LLM step (spec
   * `specs/core-remember/spec.md`). One transaction; resolves with the stored
   * row read back (`id`, timestamps, defaults, `isStale`, `trustTier`). Never
   * starts the librarian or heal and writes no event, in `'auto'` and
   * `'deferred'` mode alike. Embeds through `llmProvider.embed` when present;
   * keyword-only otherwise. Not idempotent. To replace an existing fact use
   * `supersede()` so history is kept. Opens its own transaction: do not call
   * it inside `withTransactionAsync` (the serialized adapter would deadlock).
   *
   * Throws `TypeError` on invalid input and `WikiStrictOntologyViolation` for
   * an `okf_type` the entity's strict manifest does not define; nothing is
   * written in either case.
   */
  async remember(entityId: string, input: RememberInput): Promise<WikiFact> {
    return this.rememberService.remember(entityId, input);
  }

  /**
   * Full and partial ingestion both reject foreign-owned generated fact IDs with
   * `WikiGraphNodeOwnershipConflict`. Such collisions are unexpected. Ingestion
   * may already have persisted ontology or other state before rejection; unlike
   * direct graph preflight, it relies on transaction rollback for atomicity.
   *
   * @param params.promptOverride - Overrides the system prompt for this ingest call only.
   * For persistent customization, set `options.config.prompts.ingestSystemPrompt` at
   * WikiMemory construction time.
   */
  async ingestDocument(
    entityId: string,
    params: {
      sourceRef: string;
      sourceHash: string;
      documentChunk: string;
      maxChunkLength?: number;
      chunkOverlap?: number;
      chunkConcurrency?: number;
      promptOverride?: string;
    },
    opts?: { onDuplicateHash?: 'ingest' | 'skip' | 'throw' },
  ): Promise<IngestDocumentResult> {
    return this.ingestionService.ingestDocument(entityId, params, opts);
  }

  /**
   * Deterministic write path into the graph. Accepts caller-supplied
   * `(nodes, edges)` and writes them under `(sourceRef, sourceHash)`
   * semantics identical to `ingestDocument`, minus the LLM extraction step.
   *
   * MUST be called from inside an open `db.withTransactionAsync` callback —
   * the third argument is the caller's `tx`, and that transaction must be
   * opened through the adapter given to `createWiki` (the removal ledger is
   * filled by triggers inside it, and a rollback discards the rows). The method does not open a
   * nested transaction, does not acquire any lock, and does not perform
   * post-commit work (search sync, embedding, cache eviction). After the
   * transaction commits, call `syncSearchIndex(entityId)` — or
   * `syncSearchIndex()` after writing several entities in one transaction —
   * to make the new nodes keyword-searchable and to deliver, through the
   * host's removal hook, the vectors of any facts the call superseded: both forms drain this call's node ids
   * first, to completion, so the nodes are searchable under any backlog (up to
   * `WikiMemory.UPSERT_ID_STASH_CAP` pending ids; beyond that they converge with
   * the backlog). Embeddings still come from the maintenance
   * sweep (`runLibrarian` / `runHeal` / `runOntologyBackfill` / `runPrune`,
   * scoped via `listEntityIds`).
   *
   * Contract (full pre-flight validation lives inside
   * `IngestionService.upsertGraphCore`, which this method delegates to):
   * - C2: no-op when `(entityId, sourceHash)` is already mapped to
   *   `params.sourceRef`; throws `WikiSourceRefHashCollision` if mapped to
   *   a different `sourceRef`.
   * - C3: edges with dangling `targetId` are stored verbatim (no FK, no
   *   resolution).
   * - C4: under persisted ontology mode `'strict'`, an out-of-manifest node
   *   or edge `type` throws `WikiStrictOntologyViolation` (pre-flight,
   *   all-or-nothing — NONE written on failure).
   *
   * Entry IDs share one database-wide namespace. Existing rows, including
   * soft-deleted rows, reserve their IDs for their entity; same-entity updates
   * and resurrection remain supported. Hosts authenticate callers and select
   * the authorized entity ID; entity-qualified IDs are optional, not required.
   * After the live-only C2 probe above, a foreign node ID throws the fixed,
   * privacy-preserving `WikiGraphNodeOwnershipConflict` before persistent writes
   * (including seed manifests). Deleted source mappings do not trigger C2.
   *
   * Propagate later failures to roll back the host transaction. In particular,
   * foreign edge-ID collisions remain late bare `Error`s: the foreign edge is
   * not overwritten, but catching and committing can retain earlier writes.
   * This method neither commits nor rolls back the caller's transaction.
   *
   * @returns Counts: nodesWritten (validated nodes persisted), edgesWritten
   *   (manifest-valid edges persisted), superseded (prior facts soft-deleted
   *   plus prior source-ref edges hard-deleted).
   */
  async upsertGraph(
    entityId: string,
    params: {
      sourceRef: string;
      sourceHash: string;
      nodes: readonly { id: string; type: string; title: string; body?: string }[];
      edges: readonly { type: string; sourceId: string; targetId: string; id?: string }[];
    },
    adapter: SQLiteAdapter,
  ): Promise<{ nodesWritten: number; edgesWritten: number; superseded: number }> {
    const sourceRef = normalizeSourceRef(params.sourceRef);
    if (!sourceRef) throw new Error('Invalid sourceRef');
    const sourceHash = normalizeSourceHash(params.sourceHash);
    if (!sourceHash) throw new Error('Invalid sourceHash (must be 64-char hex string)');

    // C2 probe — runs inside the caller's tx so it sees the in-flight state.
    const canonical = await this.sourceRefIndexRepo.findActiveByEntityAndHash(entityId, sourceHash, adapter);
    if (canonical !== null && canonical === sourceRef) {
      return { nodesWritten: 0, edgesWritten: 0, superseded: 0 };
    }
    if (canonical !== null && canonical !== sourceRef) {
      throw new WikiSourceRefHashCollision({
        entityId,
        sourceHash,
        existingSourceRef: canonical,
        attemptedSourceRef: sourceRef,
      });
    }

    // Delegate to upsertGraphCore for steps a–j (manifest read, validation,
    // supersession, writes, returns counts). No opts.strict override — let
    // the persisted ontology mode drive strictness per the spec.
    // The host owns this transaction and core never sees its commit, so
    // diagnostics are delivered when upsertGraph resolves (spec §4.2.4).
    // Hosts that roll back should disregard them.
    const diagBuffer = new DiagnosticBuffer();
    const { supersededFactIds, ...result } = await this.ingestionService.upsertGraphCore(
      entityId,
      { sourceRef, sourceHash, nodes: params.nodes, edges: params.edges },
      adapter,
      { diag: { buffer: diagBuffer, operation: 'upsertGraph' } },
    );
    // Core never sees this commit. Under a ledger strategy the triggers already
    // recorded the rows: stash the node ids and superseded ids for the search
    // drain. The superseded ids also go in the removal stash (any strategy), so
    // the host's post-commit syncSearchIndex() delivers their removals.
    // MiniSearch has no ledger: markStale makes that sync rebuild the entity.
    this.stashUpsertIds(entityId, [...supersededFactIds, ...params.nodes.map((n) => n.id)]);
    this.stashRemovalIds(entityId, supersededFactIds);
    this.searchService.markStale(entityId);
    diagBuffer.flush(this.options);
    return result;
  }

  /**
   * Returns up to `limit` unprocessed outbox events, oldest first.
   * Works regardless of enableOutbox value — allows draining after disabling.
   */
  async getUnprocessedOutboxEvents(limit = 100): Promise<WikiOutboxEvent[]> {
    if (Number.isFinite(limit) && limit <= 0) return [];
    const safeLimit = Number.isFinite(limit) && limit >= 1 ? Math.trunc(limit) : 100;
    const rows = await this.outboxRepo.fetchPending(safeLimit);
    return rows.map(row => {
      let payload: unknown = null;
      try {
        payload = JSON.parse(row.payload);
      } catch {
        // corrupted row — surface null payload rather than poisoning the batch
      }
      return { ...row, payload } as WikiOutboxEvent;
    });
  }

  /**
   * Deletes the given event IDs from the outbox table.
   * Call after successfully committing events to the external system.
   */
  async markOutboxEventsProcessed(eventIds: string[]): Promise<void> {
    await this.outboxRepo.acknowledge(eventIds);
  }

  /**
   * Returns the effective ontology mode and manifest for an entity.
   * Resolution order: persisted DB row → `WikiConfig.ontology.seedManifests[entityId]` → `null`.
   */
  async getOntologyManifest(entityId: string): Promise<{
    mode: OntologyMode;
    manifest: OntologyManifest;
  } | null> {
    const row = await this.metadataRepo.getManifest(entityId);
    if (row) return { mode: this.ontologyService.resolveMode(row.mode), manifest: row.manifest };
    const seed = this.options.config?.ontology?.seedManifests?.[entityId];
    if (seed) {
      return {
        mode: this.ontologyService.resolveMode(seed.mode),
        manifest: seed.manifest,
      };
    }
    return null;
  }

  /**
   * Seeds or replaces an entity's ontology manifest and optional mode override.
   * Validates manifest invariants (unique type slugs, edge endpoints reference node types).
   * Invalidates the in-memory ontology cache for this entity.
   *
   * Delegates to `setOntologyManifests` so there is a single write path. The
   * observable contract is unchanged: same upsert semantics, same cache
   * invalidation, same `void` result.
   */
  async setOntologyManifest(
    entityId: string,
    manifest: OntologyManifest,
    options?: { mode?: OntologyMode },
  ): Promise<void> {
    await this.setOntologyManifests([{ entityId, manifest, mode: options?.mode }]);
  }

  /**
   * Write several entities' ontology manifests in a single transaction.
   *
   * All succeed or none do. The transaction is opened on this instance's
   * serialized adapter — callers pass data, never a transaction handle, because
   * a consumer holds the unwrapped adapter and a transaction opened on it would
   * bypass the serialization mutex applied in the constructor.
   *
   * Returns which entities were written. `skipped` is only ever non-empty under
   * `opts.ifAbsent`.
   *
   * Sharp edge: `ifAbsent` checks for a PERSISTED row, not for an effective
   * manifest. An entity whose manifest currently comes from
   * `WikiConfig.ontology.seedManifests` has no row until the seed is
   * materialized on first access that supplies a transaction (in practice, an
   * ingest). Until then `ifAbsent` treats the entity as absent, writes the new
   * manifest over the configured seed, and reports it in `written`; the same
   * call after the seed has been materialized reports it in `skipped`. See the
   * `ifAbsent` notes in the package README.
   */
  async setOntologyManifests(
    entries: Array<{
      entityId: string;
      manifest: OntologyManifest;
      mode?: OntologyMode;
    }>,
    opts?: { ifAbsent?: boolean },
  ): Promise<{ written: string[]; skipped: string[] }> {
    // Nothing to do — and deliberately no transaction, so an empty batch never
    // takes the serialization mutex.
    if (entries.length === 0) return { written: [], skipped: [] };

    // Two entries naming one entity express ambiguous intent. Applying the last
    // one silently would hide a caller bug whose symptom — a manifest that is
    // not the one the caller believed it wrote — surfaces far from its cause.
    const seen = new Set<string>();
    for (const entry of entries) {
      if (seen.has(entry.entityId)) {
        throw new Error(`Duplicate entityId in batch: ${entry.entityId}`);
      }
      seen.add(entry.entityId);
    }

    // Validate every manifest BEFORE opening the transaction, so a doomed batch
    // never reaches the database and never takes the mutex. `setManifest`
    // validates again inside the transaction; that is the invariant protecting
    // every other repository caller, and is not redundant with this gate.
    // The reserved abstain sentinel is rejected here on the write path
    // (specs/system-one-config §5, decree C4); per-read validateManifest is
    // deliberately untouched so legacy manifests carrying the slug still read.
    for (const entry of entries) {
      validateManifest(entry.manifest);
      for (const nodeType of entry.manifest.node_types ?? []) {
        if (isReservedAbstainSlug(nodeType.type)) {
          throw new Error(
            `Invalid node type '${nodeType.type}': '${ONTOLOGY_ABSTAIN_SENTINEL}' is reserved for classifier abstention and cannot be declared in a manifest`,
          );
        }
      }
    }

    const written: string[] = [];
    const skipped: string[] = [];

    await this.db.withTransactionAsync(async (tx) => {
      for (const entry of entries) {
        const mode = entry.mode ?? this.ontologyService.resolveMode();
        const wrote = await this.metadataRepo.setManifest(
          entry.entityId,
          { mode, manifest: entry.manifest },
          tx,
          { ifAbsent: opts?.ifAbsent === true },
        );
        (wrote ? written : skipped).push(entry.entityId);
      }
    });

    // After a successful commit, and for EVERY entry rather than just the
    // written ones: under `ifAbsent` a skipped entry means another writer won
    // the race, so this instance's cached copy may be stale and dropping it is
    // more correct than keeping it. A failed transaction throws above and never
    // reaches this loop, which is fine — a rolled-back batch changed nothing,
    // so the cache is still consistent with the database. Invalidating is cheap
    // either way: it only drops a cached copy, and the next read reloads from
    // the database.
    for (const entry of entries) {
      this.ontologyService.invalidateCache(entry.entityId);
    }

    return { written, skipped };
  }

  /** Per-call drop buffer when a diagnostic hook is wired, else undefined
   * (T4-D1 m5: unwired hosts get no counting work; T4-D3 m4: one gate,
   * three call sites). */
  private okfDropsBuffer(): DiagnosticBuffer | undefined {
    return typeof this.options?.onDiagnostic === 'function' ? new DiagnosticBuffer() : undefined;
  }

  /** Append a verification event to a fact. Does NOT touch `updated_at`. */
  async writeOkfTrust(entryId: string, entityId: string, verified: { by: string; at: string }[]): Promise<void> {
    // Per-call buffer (T4-D2 M1): a throw from the count read or the UPDATE
    // before flush drops the buffer — nothing delivered (INTENT §6 / spec
    // §4.2.4 precedent). A HOST-owned transaction around this call is
    // outside the engine's view: its rollback cannot be detected, and the
    // drop diagnostic stays delivered (accepted bound 2,
    // okf-trust-writes.ts header / diagnostics guide).
    const drops = this.okfDropsBuffer();
    await this.okfTrustWrites.writeOkfTrust(entryId, entityId, verified, undefined, drops);
    drops?.flush(this.options);
  }

  /** Replace a fact's source list. Does NOT touch `updated_at`. */
  async writeOkfSources(entryId: string, entityId: string, sources: Array<{ resource: string; [k: string]: unknown }>): Promise<void> {
    return this.okfTrustWrites.writeOkfSources(entryId, entityId, sources as any);
  }

  /** Set a fact's OKF v0.2 lifecycle status. Does NOT touch `updated_at`. */
  async setLifecycleStatus(entryId: string, entityId: string, status: 'draft' | 'stable' | 'deprecated'): Promise<void> {
    return this.okfTrustWrites.setLifecycleStatus(entryId, entityId, status);
  }

  /**
   * Live draft facts for one entity, newest first (spec §5.2). Default page
   * size 50, clamped to [1, 500]. Pass `nextCursor` back unchanged for the next page.
   */
  async listDrafts(entityId: string, options?: { limit?: number; cursor?: string }): Promise<DraftPage> {
    const rawLimit = options?.limit;
    const limit = typeof rawLimit === 'number' && Number.isFinite(rawLimit)
      ? Math.min(500, Math.max(1, Math.floor(rawLimit)))
      : 50;
    const after = options?.cursor === undefined ? null : decodeDraftCursor(options.cursor);
    const rows = await this.entryRepo.listDraftsByEntityId(entityId, limit + 1, after);
    const facts = rows.slice(0, limit);
    const last = facts[facts.length - 1];
    return {
      facts,
      nextCursor: rows.length > limit && last ? `${last.created_at}:${last.id}` : null,
    };
  }

  /**
   * Promote a draft to `stable` and record who reviewed it, atomically
   * (spec §5.2). Metadata writes only: `updated_at` is not bumped and no
   * outbox event is pushed. Pass `by: 'human:<id>'` so `trustTier` becomes
   * `'human-reviewed'`.
   *
   * @throws WikiDraftNotFound when no live draft with that id exists for the entity.
   */
  async promoteDraft(entryId: string, entityId: string, reviewer: { by: string }): Promise<void> {
    const by = reviewer?.by;
    if (typeof by !== 'string' || by.trim().length === 0) {
      throw new TypeError('promoteDraft requires reviewer.by to be a non-empty string.');
    }
    const drops = this.okfDropsBuffer();
    await this.db.withTransactionAsync(async (tx) => {
      if (!(await this.entryRepo.isLiveDraft(entryId, entityId, tx))) {
        throw new WikiDraftNotFound();
      }
      await this.okfTrustWrites.setLifecycleStatus(entryId, entityId, 'stable', tx);
      await this.okfTrustWrites.writeOkfTrust(entryId, entityId, [{ by, at: new Date().toISOString() }], tx, drops);
    });
    // Flush AFTER the transaction resolved (T4-D1 m2 / T4-D2 M1): a
    // thrown/rolled-back promotion drops the buffer — nothing delivered
    // (INTENT §6 / spec §4.2.4 precedent).
    drops?.flush(this.options);
  }

  /** Set a fact's stale_after (epoch ms) or clear it. Does NOT touch `updated_at`. */
  async setStaleAfter(entryId: string, entityId: string, date: number | null): Promise<void> {
    return this.okfTrustWrites.setStaleAfter(entryId, entityId, date);
  }

  /** Set a fact's generated_by actor string. Does NOT touch `updated_at`. */
  async setGeneratedBy(entryId: string, entityId: string, actor: string): Promise<void> {
    return this.okfTrustWrites.setGeneratedBy(entryId, entityId, actor);
  }

  /** Task variants of the same five DAO methods. Symmetric per spec §2.5. */
  async writeOkfTrustTask(taskId: string, entityId: string, verified: { by: string; at: string }[]): Promise<void> {
    const drops = this.okfDropsBuffer();
    await this.okfTrustWrites.writeOkfTrustTask(taskId, entityId, verified, undefined, drops);
    drops?.flush(this.options);
  }
  async writeOkfSourcesTask(taskId: string, entityId: string, sources: Array<{ resource: string; [k: string]: unknown }>): Promise<void> {
    return this.okfTrustWrites.writeOkfSourcesTask(taskId, entityId, sources as any);
  }
  async setLifecycleStatusTask(taskId: string, entityId: string, status: 'draft' | 'stable' | 'deprecated'): Promise<void> {
    return this.okfTrustWrites.setLifecycleStatusTask(taskId, entityId, status);
  }
  async setStaleAfterTask(taskId: string, entityId: string, date: number | null): Promise<void> {
    return this.okfTrustWrites.setStaleAfterTask(taskId, entityId, date);
  }
  async setGeneratedByTask(taskId: string, entityId: string, actor: string): Promise<void> {
    return this.okfTrustWrites.setGeneratedByTask(taskId, entityId, actor);
  }
}

/**
 * Shape check for the read-only reports. Deliberately looser than `write()`'s
 * rule: ingestDocument and upsertGraph accept any string id, so a report must
 * too. The value is never echoed; JSON.stringify throws on a bigint.
 */
function assertEntityId(entityId: unknown): asserts entityId is string {
  if (typeof entityId !== 'string' || entityId.length === 0) {
    throw new TypeError('Invalid entityId: must be a non-empty string.');
  }
}

export const __testables = { validateFact, validateTask, clip, chunkText };
