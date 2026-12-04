import { chunkText, withConcurrency, validateFact, factRejectionReason, parseJsonResponse, normalizeSourceRef, normalizeSourceHash, safeErrorToString } from '../utils/pure';
import { normalizeTitleKey, typeSatisfies, resolveEdgeDefinitions } from '../utils/ontology';
import { DiagnosticBuffer, emitDiagnostic, edgeDropDiagnostic, shouldEmitOntologyReceipt, nodeTypeReceipts } from '../utils/diagnostics';
import type { WikiDiagnosticInput } from '../utils/diagnostics';
import type { EdgeDrop } from '../utils/ontology';
import { generateId } from '../utils/ids';
import { WikiParseError, WikiIngestEmptyError, WikiDuplicateHashError, WikiTransactionError, WikiStrictOntologyViolation, WikiGraphNodeOwnershipConflict } from '../types';
import type { ChunkFailure, WikiOptions, ExtractedFact, ExtractedFactEdge, ExtractedFactWithOntology, WikiFact, OntologyUpdates, WikiEdge, IngestDocumentResult } from '../types';
import type { SQLiteAdapter } from '../types';
import { extractSqliteCode } from '../db/sqliteCodes';
import type { EntryRepository } from '../repositories/EntryRepository';
import type { SourceRefIndexRepository } from '../repositories/SourceRefIndexRepository';
import type { MetadataRepository } from '../repositories/MetadataRepository';
import type { EdgeRepository } from '../repositories/EdgeRepository';
import type { SearchService } from './SearchService';
import type { JobManager } from './JobManager';
import type { EmbeddingService } from './EmbeddingService';
import type { VectorRemovalService } from './VectorRemovalService';
import type { OntologyService, TitleIndexEntry } from './OntologyService';
import { PromptService } from './PromptService';
import { DEFAULT_CHUNK_OVERLAP } from '../utils/chunkingDefaults';
import { resolveContextBudget, resolveDefaultChunkLength } from '../config/context';
import { resolveGrounding, buildGroundingCorpus, checkGrounding, groundingOutcome } from '../utils/grounding';
import type { GroundingTrust, GroundingVerdict } from '../utils/grounding';
import { callLlm } from '../utils/llmCall';
import { normalizeForWrite, emptyTypingCounters, toIngestCounters, canEngageIngestTyping, classifyFactsForWrite, tallyTypingOutcome, volunteeredTypeResolves } from './typing/typeOnWrite';
import { resolveTypingMinConfidence, ENGINE_ACTOR } from '../utils/engineDefaults';
import type { TypingOutcome } from './typing/typeOnWrite';

type ChunkResult =
  | { status: 'ok'; facts: ExtractedFact[]; itemIndexes: number[]; rejected: Array<{ itemIndex: number; reason: ReturnType<typeof factRejectionReason> }>; verdicts: GroundingVerdict[]; ontology_updates?: OntologyUpdates }
  | { status: 'failed'; error: ChunkFailure };

/** Where a kept fact sat in the LLM response, plus its grounding verdict when
 * grounding ran. Keyed by fact object identity; the same objects flow through
 * the full path and the partial path, so both can report the position a
 * diagnostic refers to. `verdict` is null when grounding is off — that means
 * "no grounding ran", NOT "ungrounded", so consumers gate on the verdict and
 * never on the entry's presence. */
type FactLedger = Map<ExtractedFact, { verdict: GroundingVerdict | null; chunkIndex: number; itemIndex: number }>;
/** Per-call typing state shared by both write paths (specs/ingest-time-typing §3, §4):
 * one classifier outcome per asked fact, keyed by fact object identity, and the
 * counters the write paths increment where the classifier's type reached the row. */
interface IngestTyping {
  outcomes: ReadonlyMap<ExtractedFact, TypingOutcome>;
  counters: import('./typing/typeOnWrite').TypingCounters;
}
type ReadonlyFactLedger = ReadonlyMap<ExtractedFact, { verdict: GroundingVerdict | null; chunkIndex: number; itemIndex: number }>;

/** Diagnostics that describe the LLM pass rather than the database write.
 * When the write loses a duplicate-hash race the transaction is rolled back,
 * but these are still true: the extraction ran and the host paid for it. Any
 * buffered code outside this set carries a `factId` minted inside the aborted
 * transaction and would point at a row that does not exist (#221).
 *
 * `ingest_chunk_failed` is listed for completeness but cannot currently reach
 * a racing flush: only `runFullUpsertGraph` writes `source_ref_index`, so only
 * a `failedChunks === 0` ingest can trip its UNIQUE index. A partial ingest
 * never claims the hash and so never races. Listing it keeps the set defined
 * by category rather than by that incidental reachability. */
const LLM_PASS_DIAGNOSTIC_CODES = ['ingest_chunk_failed', 'fact_rejected', 'fact_deduplicated'] as const;

/** Build the `fact_deduplicated` input for an ingest title dedupe. Both ingest
 * sites — the cross-chunk dedupe and the partial path's dedupe against
 * already-stored facts — go through here, so one code from one operation
 * cannot drift back into two shapes (#220). A caller with no ledger entry for
 * the fact omits the locators rather than sending undefined, matching
 * `edgeDropDiagnostic`'s rule for unknown locators. */
function dedupDiagnostic(
  entityId: string,
  sourceRef: string,
  locator?: { chunkIndex: number; itemIndex: number },
): WikiDiagnosticInput {
  return {
    entityId, operation: 'ingest', trigger: 'call', code: 'fact_deduplicated',
    detail: locator
      ? { sourceRef, chunkIndex: locator.chunkIndex, itemIndex: locator.itemIndex, reason: 'exact_title' }
      : { sourceRef, reason: 'exact_title' },
  };
}

/** Shape returned by {@link IngestionService.ingestDocument} when no chunks
 * ran — used for both the `chunks.length === 0` early-return and the
 * `onDuplicateHash: 'skip'` early-return. `duplicateOf` is present as an own
 * key ONLY when the skip is owed to a duplicate-hash collision — hosts using
 * `'duplicateOf' in result` to detect that case must not see the key on the
 * empty-document path (matching the pre-widening contract). */
function zeroChunkResult(duplicateOf?: string): IngestDocumentResult {
  const result: IngestDocumentResult = {
    truncated: false,
    chunks: 0,
    ingestedChunks: 0,
    failedChunks: 0,
  };
  if (duplicateOf !== undefined) result.duplicateOf = duplicateOf;
  return result;
}

export class IngestionService {
  private promptService: PromptService;

  constructor(
    private db: SQLiteAdapter,
    private prefix: string,
    private options: WikiOptions,
    private entryRepo: EntryRepository,
    private sourceRefIndexRepo: SourceRefIndexRepository,
    private metadataRepo: MetadataRepository,
    private edgeRepo: EdgeRepository,
    private searchService: SearchService,
    private jobManager: JobManager,
    private embeddingService: EmbeddingService,
    promptService?: PromptService,
    private ontologyService?: OntologyService,
    private vectorRemoval?: VectorRemovalService,
  ) {
    // Fallback for direct instantiation outside WikiMemory facade (e.g. isolated tests).
    this.promptService = promptService ?? new PromptService(this.options.config?.prompts, resolveGrounding(this.options.config?.grounding));
  }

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
    const sourceRef = normalizeSourceRef(params.sourceRef);
    if (!sourceRef) throw new Error('Invalid sourceRef');

    const sourceHash = normalizeSourceHash(params.sourceHash);
    if (!sourceHash) throw new Error('Invalid sourceHash (must be 64-char hex string)');

    const maxChunkLength = params.maxChunkLength ?? this.options.config?.maxChunkLength ?? resolveDefaultChunkLength(resolveContextBudget(this.options.config));
    const rawOverlap = params.chunkOverlap ?? this.options.config?.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;
    const chunkOverlap = Math.min(
      Number.isFinite(rawOverlap) && rawOverlap >= 0 ? Math.floor(rawOverlap) : DEFAULT_CHUNK_OVERLAP,
      maxChunkLength - 1
    );

    const rawConcurrency = params.chunkConcurrency ?? this.options.config?.chunkConcurrency ?? 1;
    const chunkConcurrency = Number.isFinite(rawConcurrency) && rawConcurrency >= 1 ? Math.floor(rawConcurrency) : 1;

    if (typeof params.documentChunk !== 'string') {
      throw new Error(`documentChunk must be a string, received ${typeof params.documentChunk}`);
    }

    // Acquire the hash + sourceRef ingest locks BEFORE the duplicate pre-check
    // so concurrent same-hash callers serialize here. Two callers that both
    // observe no duplicate at the pre-check can otherwise both reach the
    // INSERT and trip the v9 UNIQUE constraint — see
    // docs/superpowers/specs/2026-08-07-dependabot-concurrency-release-hygiene-design.md §B.
    const releaseIngestLocks = await this.jobManager.acquireIngestLocks(entityId, sourceRef, sourceHash);

    try {
      // Duplicate-hash guard: runs AFTER acquireIngestLocks but BEFORE chunking
      // and any LLM call. With the per-hash lock held by the previous holder,
      // we are guaranteed to observe any committed write they made before
      // releasing. Early duplicate returns go through the `finally` block
      // below so both locks are released cleanly.
      const onDuplicateHash = opts?.onDuplicateHash ?? 'ingest';
      if (onDuplicateHash !== 'ingest') {
        // Source_ref_index is the source of truth for "who currently holds
        // this hash"; the pre-check queries it directly. At most one sourceRef
        // can hold a given hash, so the result is either null (no live ref)
        // or a single sourceRef (which cannot echo the incoming ref because
        // the source_ref_index row is the OTHER writer's).
        const canonical = await this.sourceRefIndexRepo.findActiveByEntityAndHash(entityId, sourceHash);
        if (canonical !== null && canonical !== sourceRef) {
          if (onDuplicateHash === 'throw') {
            throw new WikiDuplicateHashError({ canonical, sourceHash, entityId });
          }
          // 'skip'
          return zeroChunkResult(canonical);
        }
      }

      const { chunks, truncated } = chunkText(params.documentChunk, maxChunkLength, chunkOverlap);
      if (chunks.length === 0) return zeroChunkResult();

      // Hoist the ontology prompt context out of the per-chunk closure:
      // `buildWritePromptContext(entityId, ...)` depends only on entityId and reads
      // the manifest ONCE; running it per chunk is N-1 wasted DB reads.
      // Hoisting also makes its DB-systemic nature structural — a fault
      // surfaces before any LLM tokens are spent, not buried under
      // `WikiIngestEmptyError` after the first LLM call. See spec §3.
      // Ingest-time typing engagement (specs/ingest-time-typing §2) resolves here,
      // once per call, outside any transaction. When engaged the write context is
      // `null`, so the manifest leaves every chunk prompt (§5); otherwise the
      // context is today's, byte for byte.
      const hoistedState = await this.ontologyService?.getEffectiveState(entityId)
        ?? { mode: 'off' as const, manifest: { node_types: [], edge_types: [] } };
      const engaged = this.ontologyService !== undefined
        && canEngageIngestTyping(this.options.config, this.options.llmProvider, hoistedState.mode, hoistedState.manifest);
      const ontologyContext = await this.ontologyService?.buildWritePromptContext(entityId, { engaged }) ?? null;
      // Specs/librarian-guidance: guidance resolves here — once per ingest
      // call, next to the ontology hoist (after the duplicate-hash and
      // empty-chunk early returns, so a resolver never runs for an ingest
      // that sends no prompt), before the per-chunk loop. Diagnostics emit
      // immediately, not with the commit-time chunk diagnostics.
      const { guidance, diagnostic } = PromptService.resolveGuidance(this.options.config, entityId);
      if (diagnostic) {
        emitDiagnostic(this.options, {
          code: diagnostic.code,
          operation: 'ingest',
          trigger: 'call',
          entityId,
          detail: diagnostic.detail,
        });
      }
      const ingestGrounding = this.promptService.groundingFor('ingest');

      const chunkResults = await withConcurrency(
        chunks.map((chunk, chunkIndex) => async () => {
          // Prompt building is INTENTIONALLY outside the try — it's a
          // template-driven step whose failures (malformatted
          // `promptOverride`, configured-template regression) are systemic
          // and identical for every chunk. Surfacing as a raw throw means
          // the host sees the real cause on the first chunk instead of
          // after `chunks.length` LLM calls under a `WikiIngestEmptyError`.
          // See spec §3.
          const { systemPrompt, userPrompt } = this.promptService.buildIngestPrompt(
            chunk,
            params.promptOverride,
            ontologyContext,
            guidance,
          );
          try {
            const responseText = await callLlm(this.options, { operation: 'ingest', entityId, trigger: 'call' }, { systemPrompt, userPrompt });
            const result = parseJsonResponse<{ facts: ExtractedFact[]; ontology_updates?: OntologyUpdates }>(responseText);
            const rawFacts: unknown[] = Array.isArray(result.facts) ? result.facts : [];
            const facts: ExtractedFact[] = [];
            const itemIndexes: number[] = [];
            const rejected: Array<{ itemIndex: number; reason: ReturnType<typeof factRejectionReason> }> = [];
            rawFacts.forEach((raw, itemIndex) => {
              const valid = validateFact(raw);
              if (valid) {
                facts.push(valid);
                itemIndexes.push(itemIndex);
              } else {
                rejected.push({ itemIndex, reason: factRejectionReason(raw) });
              }
            });
            // Spec §6.3: the ingest corpus is exactly the chunk the model was shown.
            const verdicts: GroundingVerdict[] = ingestGrounding
              ? (() => {
                  const corpus = buildGroundingCorpus([chunk]);
                  return facts.map((f) => checkGrounding(f.evidence, corpus, ingestGrounding));
                })()
              : [];

            return {
              status: 'ok' as const,
              facts,
              itemIndexes,
              rejected,
              verdicts,
              ontology_updates: result.ontology_updates,
            };
          } catch (e) {
            const failure: ChunkFailure = e instanceof WikiParseError
              ? {
                  chunkIndex,
                  sourceRef,
                  source: 'parse',
                  tier: e.tier,
                  position: e.position,
                  message: e.message,
                }
              : {
                  chunkIndex,
                  sourceRef,
                  source: 'llm',
                  // `safeErrorToString` is a non-throwing coercion: an LLM
                  // provider may reject with a non-Error value, and even
                  // `String(e)` itself can throw when `e.toString()` throws.
                  // Letting such an exception escape this catch would cause
                  // `withConcurrency` to reject, discarding every sibling
                  // chunk's results — the exact failure mode this per-chunk
                  // try/catch exists to prevent. Keeping the value in the
                  // `ChunkFailure` preserves the typed diagnostic for
                  // callers (see parseFailures) without unwinding the loop.
                  position: null,
                  message: safeErrorToString(e),
                };
            // Spec §2: log once per failure, NEVER include the raw response.
            // We deliberately omit `failure.message` here:
            //  - For `source: 'parse'` the message is the parser's diagnostic
            //    (safe) but in the interest of a single, narrow warn format we
            //    surface only the tier (and position when known) on the log.
            //  - For `source: 'llm'` the message is provider-controlled: an
            //    LLM SDK commonly surfaces the raw response body, document
            //    content, or a multi-megabyte HTTP error in `Error.message`.
            //    Even a parser-diagnostic message that happens to share bytes
            //    with a never-logged raw response would leak if we printed
            //    it verbatim. The full message stays in `parseFailures` for
            //    callers that want it; the warn line is intentionally narrow.
            const total = chunks.length;
            const tags: string[] = [];
            if (failure.tier) tags.push(`tier=${failure.tier}`);
            if (failure.position !== null) tags.push(`position=${failure.position}`);
            const tagsSuffix = tags.length > 0 ? `; ${tags.join(' ')}` : '';
            console.warn(
              `[WikiMemory] ingest chunk ${chunkIndex + 1}/${total} ${failure.source} failed (sourceRef=${sourceRef}${tagsSuffix})`,
            );
            return { status: 'failed' as const, error: failure };
          }
        }),
        chunkConcurrency
      );

      // Pass 1: collect failures, count chunks, and pick one winner per
      // normalized title across chunks. A grounded duplicate beats an
      // ungrounded one; on a tie the first seen wins. With grounding off
      // every rank is 0, so the first seen always wins (the pre-grounding
      // rule). Each loser gets exactly one `fact_deduplicated` carrying its
      // own locators.
      let ingestedChunks = 0;
      let failedChunks = 0;
      const failures: ChunkFailure[] = [];
      const winners = new Map<string, { chunkIndex: number; k: number; itemIndex: number; rank: number }>();
      const diagBuffer = new DiagnosticBuffer();
      const diagBase = { entityId, operation: 'ingest' as const, trigger: 'call' as const };
      const pushDeduplicated = (chunkIndex: number, itemIndex: number) => {
        diagBuffer.push(dedupDiagnostic(entityId, sourceRef, { chunkIndex, itemIndex }));
      };
      for (const [chunkIndex, slot] of chunkResults.entries()) {
        if (slot.status === 'failed') {
          failedChunks++;
          failures.push(slot.error);
          continue;
        }
        ingestedChunks++;
        for (const r of slot.rejected) {
          diagBuffer.push({ ...diagBase, code: 'fact_rejected', detail: { sourceRef, chunkIndex, itemIndex: r.itemIndex, reason: r.reason } });
        }
        slot.facts.forEach((fact, k) => {
          const key = normalizeTitleKey(fact.title);
          const candidate = { chunkIndex, k, itemIndex: slot.itemIndexes[k], rank: slot.verdicts[k]?.status === 'grounded' ? 1 : 0 };
          const current = winners.get(key);
          if (!current) {
            winners.set(key, candidate);
          } else if (candidate.rank > current.rank) {
            pushDeduplicated(current.chunkIndex, current.itemIndex);
            winners.set(key, candidate);
          } else {
            pushDeduplicated(candidate.chunkIndex, candidate.itemIndex);
          }
        });
      }

      // Pass 2: each winner stays in its own chunk's slot, never the slot of
      // the duplicate it displaced. Emergent `ontology_updates` merge per
      // slot before that slot's facts are validated, so a winner must sit
      // with the chunk whose manifest additions it may depend on.
      const orderedChunkFacts: Array<{ facts: ExtractedFact[]; ontology_updates?: OntologyUpdates }> = [];
      // Keyed by fact object identity: the same objects flow through the
      // full path and the partial path. Populated for every kept fact
      // whether grounding is on or off — the locators are what the dedup
      // diagnostics report (#220), and they exist independently of
      // grounding. `verdict` is null when grounding is off; a null verdict
      // means "no grounding ran", never "ungrounded", so every consumer
      // gates on the verdict rather than on the entry's presence.
      const factLedger: FactLedger = new Map();
      for (const [chunkIndex, slot] of chunkResults.entries()) {
        if (slot.status === 'failed') continue;
        const keptFacts: ExtractedFact[] = [];
        slot.facts.forEach((fact, k) => {
          const winner = winners.get(normalizeTitleKey(fact.title));
          if (winner?.chunkIndex !== chunkIndex || winner.k !== k) return;
          keptFacts.push(fact);
          factLedger.set(fact, {
            verdict: ingestGrounding ? slot.verdicts[k] : null,
            chunkIndex,
            itemIndex: winner.itemIndex,
          });
        });
        orderedChunkFacts.push({ facts: keptFacts, ontology_updates: slot.ontology_updates });
      }

      for (const reason of ['parse', 'llm'] as const) {
        const ofReason = failures.filter((f) => f.source === reason);
        if (ofReason.length === 0) continue;
        diagBuffer.push({
          ...diagBase, code: 'ingest_chunk_failed',
          detail: {
            sourceRef, reason, count: ofReason.length,
            chunkIndexes: ofReason.map((f) => f.chunkIndex).sort((a, b) => a - b).slice(0, 20),
          },
        });
      }

      // Total failure: throw WikiIngestEmptyError before any persistence runs.
      // A silent zero-fact ingest is a worse regression than a typed throw.
      if (failedChunks === chunks.length) {
        throw new WikiIngestEmptyError({
          parseFailures: failures,
          sourceRef,
          chunks: chunks.length,
        });
      }

      // Pre-transaction typing outcomes (specs/ingest-time-typing §3); empty until the typing stage runs.
      const typing = { outcomes: new Map<ExtractedFact, TypingOutcome>(), counters: emptyTypingCounters() };
      // Default `onDuplicateHash: 'ingest'` has no pre-check, and a full write whose hash
      // another live sourceRef holds loses the UNIQUE race and rolls back. The hash lock is
      // held, so look now and spend no classify call on a write that cannot commit
      // (specs/ingest-time-typing §9). Partial writes never claim the hash.
      let hashHeldElsewhere = false;
      if (engaged && failedChunks === 0 && onDuplicateHash === 'ingest') {
        const holder = await this.sourceRefIndexRepo.findActiveByEntityAndHash(entityId, sourceHash);
        hashHeldElsewhere = holder !== null && holder !== sourceRef;
      }
      if (engaged && !hashHeldElsewhere) {
        // The typing stage (specs/ingest-time-typing §3): one classify call per kept
        // winner whose own slug does not already resolve. No database write, no
        // transaction, no meter (§6); every call is reported through `llm_usage`.
        const asked: ExtractedFact[] = [];
        for (const slot of orderedChunkFacts) {
          for (const fact of slot.facts) {
            if (!volunteeredTypeResolves((fact as ExtractedFactWithOntology).okf_type, hoistedState.manifest)) asked.push(fact);
          }
        }
        const outcomes = await classifyFactsForWrite(
          this.options,
          { entityId, trigger: 'call', operation: 'ingest' },
          asked,
          hoistedState.manifest,
          resolveTypingMinConfidence(this.options.config),
          { concurrency: chunkConcurrency },
        );
        asked.forEach((fact, i) => {
          typing.outcomes.set(fact, outcomes[i]);
          tallyTypingOutcome(typing.counters, outcomes[i]);
        });
      }

      const insertedFacts: Array<{ id: string; entity_id: string; title: string; body: string; tags: string }> = [];
      const deletedSourceFactIds: string[] = [];

      try {
        if (failedChunks === 0) {
          // Happy path — full upsertGraphCore supersession + ownership.
          const fullResult = await this.db.withTransactionAsync(async (tx) => {
            return await this.runFullUpsertGraph(entityId, sourceRef, sourceHash, orderedChunkFacts, tx, diagBuffer, factLedger, typing);
          });
          deletedSourceFactIds.push(...fullResult.deletedSourceFactIds);
          insertedFacts.push(...fullResult.insertedFacts);
          // Zero-fact re-ingest receipt (spec §5): a full re-ingest that
          // tombstoned prior facts/edges and then wrote nothing. Emitted
          // only when the ontology is active; the buffer flushes post-commit.
          if (hoistedState.mode !== 'off' && insertedFacts.length === 0 && deletedSourceFactIds.length > 0) {
            diagBuffer.push({
              entityId, operation: 'ingest', trigger: 'call', code: 'ingest_zero_facts',
              detail: { sourceRef, chunks: chunks.length },
            });
          }
        } else {
          // Partial path — append dedup-only, NO supersession, NO ownership update.
          // See spec §4.2. `insertedFacts` carries the per-fact descriptors
          // the post-commit hook loop needs to fire `embedFact` after the
          // partial transaction commits — without this, partial-row facts
          // would never reach the embedding service and the vector ranker
          // would never be notified for them (despite them being live in
          // the entries table). See the copilot review note on
          // `embeddingService.embedFact` vs. the partial-path gate.
          const partialResult = await this.db.withTransactionAsync(async (tx) => {
            const flat: ExtractedFact[] = [];
            for (const slot of orderedChunkFacts) flat.push(...slot.facts);
            return await this.appendPartialFacts(entityId, sourceRef, flat, tx, diagBuffer, factLedger, typing);
          });
          insertedFacts.push(...partialResult.insertedDescriptors);
        }
      } catch (err) {
        // A concurrent ingest for a DIFFERENT sourceRef beat us to the same
        // sourceHash between the pre-check above and this write — the
        // source_ref_index partial UNIQUE index (entity_id, source_hash)
        // rejected the upsert. Translate into the same duplicate-hash
        // outcome the pre-check would have produced, by mode. Any other
        // error re-throws unmodified. With the entries-level UNIQUE gone,
        // every UNIQUE violation inside this transaction originates from
        // source_ref_index, so the single check is sufficient.
        const sqliteCode = err instanceof WikiTransactionError
          ? err.sqliteErrorCode
          : extractSqliteCode(err);
        if (sqliteCode !== 'SQLITE_CONSTRAINT_UNIQUE') throw err;

        // Our write lost a race, and that much is already certain here:
        // `source_ref_index` is the only UNIQUE that can raise inside this
        // transaction (the edges UNIQUE is insert-OR-IGNORE, and the
        // entries-level one went away in migration v9), so a UNIQUE violation
        // means another writer claimed this hash first. The transaction is
        // rolled back, but the LLM pass already ran for every chunk and the
        // host paid for it — emit the diagnostics that describe that work,
        // and drop the ones tied to the aborted write, which carry `factId`s
        // that were never committed (#221).
        //
        // This sits ABOVE the canonical lookup on purpose. Whether we can
        // still name the winner below does not change what the LLM pass did,
        // so all three modes and the re-thrown original error leave through
        // the same flush.
        diagBuffer.flushOnly(this.options, LLM_PASS_DIAGNOSTIC_CODES);

        // Caveat (#403, sqliteCodes.ts): on expo a PRIMARY KEY clash also
        // surfaces as SQLITE_CONSTRAINT_UNIQUE (the message text cannot
        // distinguish the two), while Node drivers report 1555 and re-raise
        // past this check. Unreachable in practice — ids are random.
        const canonical = await this.sourceRefIndexRepo.findActiveByEntityAndHash(entityId, sourceHash);
        // No other live ref holds this hash any more — the racing writer's own
        // row was rolled back or soft-deleted in the meantime. We cannot name
        // a canonical ref, so surface the original error rather than a
        // misleading duplicate-hash result.
        if (canonical === null) throw err;

        if (onDuplicateHash === 'throw' || onDuplicateHash === 'ingest') {
          throw new WikiDuplicateHashError({ canonical, sourceHash, entityId });
        }
        // 'skip'
        return zeroChunkResult(canonical);
      }

      // Post-commit (spec §4.2.4). The duplicate-hash paths in the catch above
      // leave through `flushOnly`: nothing was committed, so only the
      // LLM-pass subset goes out there.
      diagBuffer.flush(this.options);

      // Index only the rows this document retired or inserted (#232), not the
      // whole entity. deletedSourceFactIds is empty on the partial path; the
      // dedupe lives in syncEntries, the public API boundary (r3).
      await this.searchService.syncEntries(
        entityId,
        [...deletedSourceFactIds, ...insertedFacts.map((fact) => fact.id)],
      );

      // Post-commit hook loop. `notifyEmbeddingPersisted(entityId, factId, null)`
      // is the embedding-lifecycle retirement signal — only relevant on the
      // full path, which is the only path that calls `softDeleteBySource`.
      // `embedFact` runs for every newly-inserted fact on EITHER path: the
      // partial path appends live rows, and those rows must participate in
      // semantic retrieval just like full-path facts — otherwise a 6-of-7
      // partial commit would leave the embedded fields null until a later
      // full retry, and a vector ranker wouldn't be notified for them.
      // (The earlier gate `if (failedChunks === 0)` blocked both halves of
      // this block on the partial path and was the bug copilot flagged.)
      if (failedChunks === 0) {
        const uniqueDeletedSourceFactIds = Array.from(new Set(deletedSourceFactIds));
        if (this.vectorRemoval) {
          await this.vectorRemoval.deliverRemovals(entityId, uniqueDeletedSourceFactIds, 'ingest', 'call');
        } else if (this.options.forceDeleteIgnoreRankerHook !== true) {
          for (const factId of uniqueDeletedSourceFactIds) {
            try {
              await this.embeddingService.notifyEmbeddingPersisted(entityId, factId, null);
            } catch (hookErr) {
              console.warn(`[WikiMemory] onEmbeddingPersisted hook failed during ingest for ${factId}:`, hookErr);
              emitDiagnostic(this.options, {
                entityId, operation: 'ingest', trigger: 'call', code: 'hook_failed',
                detail: { factId, reason: 'on_embedding_persisted' },
              });
            }
          }
        }
      }

      for (const fact of insertedFacts) {
        await this.embeddingService.embedFact(fact, { operation: 'ingest', trigger: 'call' });
      }

      this.searchService.evictCache(entityId);

      const result: IngestDocumentResult = {
        truncated,
        chunks: chunks.length,
        ingestedChunks,
        failedChunks,
      };
      if (failedChunks > 0) result.parseFailures = failures;
      if (engaged) result.typing = toIngestCounters(typing.counters);
      return result;

    } finally {
      releaseIngestLocks();
    }
  }

  /**
   * Reject the whole write when any incoming node ID is already owned by a
   * different entity. Runs entirely inside the supplied `tx`, through the
   * repository abstraction, and — being the first thing `upsertGraphCore`
   * does — before ontology resolution, which can itself persist a configured
   * seed manifest.
   *
   * The lookup has no deleted-row filter, so a soft-deleted foreign row keeps
   * its ID reserved. Only the lookup IDs are deduplicated; `params.nodes` and
   * the later write loops keep their ordering and counts.
   *
   * The error is deliberately contextless — see WikiGraphNodeOwnershipConflict.
   *
   * @param entityId - the entity the caller is writing on behalf of. Foreign
   *   rows under a different entity trigger the rejection.
   * @param nodes - incoming node set; only the IDs are inspected, so callers
   *   may pass the public `params.nodes` shape directly without slicing.
   * @param tx - the open transaction. Reuses the same handle every later
   *   statement in `upsertGraphCore` runs against, so atomicity is enforced
   *   by the host transaction's commit/rollback, not by this method.
   */
  private async assertGraphNodeOwnership(
    entityId: string,
    nodes: readonly { id: string }[],
    tx: SQLiteAdapter,
  ): Promise<void> {
    const ids = [...new Set(nodes.map(node => node.id))];
    const existing = await this.entryRepo.findExistingMetadataByIds(ids, tx);
    for (const row of existing) {
      if (row.entity_id !== entityId) {
        throw new WikiGraphNodeOwnershipConflict();
      }
    }
  }

  /**
   * Implements spec §2 data flow steps a–j with the host-facing
   * `{sourceRef, sourceHash, nodes, edges}` parameter shape. Shared between
   * `ingestDocument` (with `{ strict: false }` to preserve current behavior)
   * and `WikiMemory.upsertGraph` (which lets the persisted ontology mode
   * decide strictness).
   *
   * Runs ENTIRELY inside the supplied `tx`. Does not acquire locks, does not
   * open a nested transaction, does not perform post-commit work (search
   * sync, embedding, cache eviction). Those concerns remain in `ingestDocument`.
   *
   * The pre-flight validation (steps a–c) lives INSIDE this method per the
   * spec, so the public `WikiMemory.upsertGraph` can be a thin wrapper that
   * performs only the C2 probe before delegating.
   *
   * @returns Counts: nodesWritten (validated nodes persisted), edgesWritten
   *   (manifest-valid edges persisted), superseded (prior facts soft-deleted
   *   plus prior source-ref edges hard-deleted), and supersededFactIds (the
   *   ids of those soft-deleted facts, for the caller's post-commit index sync).
   *
   * Node-ownership pre-flight (spec §3, REQ-GRAPH-01): the first statement
   * is `assertGraphNodeOwnership(entityId, params.nodes, tx)`, which runs
   * before ontology resolution, seed-manifest persistence, and every other
   * write. A foreign-owned ID throws `WikiGraphNodeOwnershipConflict` with
   * no disclosed owner, node ID, or content; the caller's transaction
   * remains open and must be rolled back by the host. Soft-deleted foreign
   * rows keep their IDs reserved. Duplicate incoming IDs are deduplicated
   * only for the lookup; `params.nodes` and the write loops keep their
   * ordering and counts so success counts match the pre-change contract.
   */
  async upsertGraphCore(
    entityId: string,
    params: {
      sourceRef: string;
      sourceHash: string;
      nodes: readonly { id: string; type: string; title: string; body?: string; tags?: readonly string[]; confidence?: 'certain' | 'inferred' | 'tentative' }[];
      edges: readonly { type: string; sourceId: string; targetId: string; id?: string }[];
    },
    tx: SQLiteAdapter,
    opts?: {
      strict?: boolean;
      diag?: { buffer: DiagnosticBuffer; operation: 'ingest' | 'upsertGraph' };
      /** Insert-time trust by node id. Ingest-only (spec §6.5); the public upsertGraph never passes it, so host nodes are never grounded. */
      nodeTrust?: ReadonlyMap<string, GroundingTrust>;
      /**
       * §C1 (specs/okf-v03) internal authorship flag — NOT public API. True
       * when the ENGINE authored the node text (the ingest path); false for
       * the host `upsertGraph` path, which never stamps (§C1: stamping host
       * text would falsely assert engine authorship). A stored actor is never
       * overwritten either way: the upsert's COALESCE keeps it.
       */
      authoredByEngine?: boolean;
      /**
       * §C5 shared write instant (specs/okf-v03 refinement 32) — NOT public
       * API. The ingest path reads the clock once in `runFullUpsertGraph` and
       * passes it here so the rows' `updated_at` equals the same-pass
       * grounding events' `at` (the `>=` currency test, §A2, reads them
       * current). Absent, the method reads its own clock, as before.
       */
      at?: number;
    },
  ): Promise<{ nodesWritten: number; edgesWritten: number; superseded: number; supersededFactIds: string[] }> {
    // The v14 normalize stamp asserts every stored ref is normalized, so this
    // write surface normalizes itself rather than trusting callers (idempotent).
    const sourceRef = normalizeSourceRef(params.sourceRef);
    if (!sourceRef) throw new Error('Invalid sourceRef');
    params = { ...params, sourceRef };

    // Node-ownership pre-flight FIRST — before ontology resolution and every
    // persistent mutation, so a rejected write leaves no seeded manifest
    // behind. Shared with ingestDocument's full path via runFullUpsertGraph;
    // that is intended. No bypass flag exists by design.
    await this.assertGraphNodeOwnership(entityId, params.nodes, tx);

    // §C5: one instant for every write below (node rows, edge rows) and for
    // the upsert's `updated_at` — the caller's shared read when it carries a
    // same-pass verification, otherwise the method's own clock read.
    const now = opts?.at !== undefined && Number.isFinite(opts.at) ? opts.at : Date.now();

    // (a) Resolve the effective ontology state through OntologyService rather
    // than reading metadataRepo.getManifest directly. OntologyService handles
    // the seedManifests contract (types.ts:65-66 — seeds are persisted on
    // first access when a tx is supplied, and cached otherwise) and the
    // ontologyConfig.mode fallback. Reading the repo directly here would
    // return null for an entity that has only a seedManifests entry, leaving
    // the strict mode silently unwritten and letting out-of-manifest data
    // through even when the host configured strict via the seed.
    const ontologyState = await this.ontologyService?.getEffectiveState(entityId, tx)
      ?? { mode: 'off' as const, manifest: { node_types: [], edge_types: [] } };
    let { mode, manifest } = ontologyState;
    // `opts.strict === false` overrides the persisted mode (used by
    // ingestDocument to preserve its pre-strict-mode silent-drop behavior).
    // `opts.strict === true` forces strict. `opts.strict === undefined`
    // follows the persisted mode.
    const strictEffective = opts?.strict === false
      ? false
      : opts?.strict === true || mode === 'strict';

    // (b) Pre-flight node validation — all-or-nothing under strict mode.
    // Build WikiFacts ready for upsert, with canonical okf_type.
    const wikiFacts: WikiFact[] = [];
    for (const node of params.nodes) {
      const factLike = { okf_type: node.type, edges: [] } as unknown as ExtractedFactWithOntology;
      const normalized = this.ontologyService?.validateAndNormalizeFact(factLike, manifest, {
        strict: strictEffective,
        entityId,
      }) ?? { okf_type: null, edges: [] };
      // Door receipts (spec §4): person/host door. In strict mode the caller
      // never gets here on a miss (the resolver threw), so these are the
      // non-strict non-off cases only.
      if (shouldEmitOntologyReceipt(mode)) {
        for (const receipt of nodeTypeReceipts(
          { entityId, operation: opts?.diag?.operation ?? 'upsertGraph', trigger: 'call' },
          node.id,
          node.type ?? '',
          normalized.okf_type,
          normalized.match,
        )) {
          opts?.diag?.buffer.push({
            ...receipt,
            detail: { ...receipt.detail, sourceRef: params.sourceRef },
          });
        }
      }
      const wikiFact: WikiFact = {
        id: node.id,
        entity_id: entityId,
        title: node.title,
        body: node.body ?? '',
        // Public upsertGraph callers don't supply tags/confidence, so they
        // default to [] / 'certain' for deterministic AST-grade facts.
        // ingestDocument routes through this method for the LLM path and
        // forwards the LLM-supplied tags + confidence, preserving the prior
        // behavior (search filterability, heal-candidate selection, runReembed
        // embedding-text signal).
        tags: node.tags ? Array.from(node.tags) : [],
        confidence: node.confidence ?? 'certain',
        source_type: 'immutable_document',
        source_hash: params.sourceHash,
        source_ref: params.sourceRef,
        created_at: now,
        updated_at: now,
        last_accessed_at: null,
        access_count: 0,
        deleted_at: null,
        okf_type: normalized.okf_type,
        // §C1: only the engine-authored path stamps; the host path passes no
        // flag and binds NULL (the COALESCE still protects any stored actor).
        ...(opts?.authoredByEngine ? { generated_by: ENGINE_ACTOR } : {}),
        ...opts?.nodeTrust?.get(node.id),
      };
      wikiFacts.push(wikiFact);
    }

    // (c) Pre-flight edge validation, grouped by sourceId.
    // C3: dangling targetIds are stored verbatim. We only validate against
    // the manifest's (source_type, edge_type) lookup.
    const sourceIdToType = new Map<string, string | null>();
    for (const fact of wikiFacts) sourceIdToType.set(fact.id, fact.okf_type ?? null);

    // When the manifest is empty (no node_types AND no edge_types), the user
    // has expressed no constraints; edges pass through verbatim. This is
    // the documented "no validation" semantics — the host gets exactly the
    // edges it supplied, including dangling targetIds (C3).
    const hasConstraints = (manifest.node_types?.length ?? 0) > 0 || (manifest.edge_types?.length ?? 0) > 0;

    const validEdges: WikiEdge[] = [];
    for (const edge of params.edges) {
      if (!hasConstraints) {
        validEdges.push({
          id: edge.id ?? generateId(),
          entity_id: entityId,
          source_id: edge.sourceId,
          target_id: edge.targetId,
          edge_type: edge.type,
          created_at: now,
        });
        continue;
      }
      // Per spec step (c): "for each source node `n` in `params.nodes`, validate
      // that node's outgoing edges". Edges whose sourceId references a node
      // OUTSIDE this call's nodes (a prior sourceRef's node) cannot have their
      // source type resolved without a DB lookup, so they pass through verbatim
      // — same lenient treatment C3 gives dangling targetIds.
      if (!sourceIdToType.has(edge.sourceId)) {
        validEdges.push({
          id: edge.id ?? generateId(),
          entity_id: entityId,
          source_id: edge.sourceId,
          target_id: edge.targetId,
          edge_type: edge.type,
          created_at: now,
        });
        continue;
      }
      const sourceType = sourceIdToType.get(edge.sourceId);
      const candidates = resolveEdgeDefinitions(edge.type, manifest).filter(d =>
        typeSatisfies(d.source_type, sourceType ?? '', manifest),
      );
      const match = candidates[0];
      if (!match) {
        if (strictEffective) throw new WikiStrictOntologyViolation(entityId, 'edge', edge.type);
        opts?.diag?.buffer.push({
          entityId, operation: opts.diag.operation, trigger: 'call', code: 'edge_dropped',
          detail: {
            reason: 'manifest_violation', factId: edge.sourceId, edgeType: edge.type,
            ...(sourceType ? { sourceNodeType: sourceType } : {}), sourceRef: params.sourceRef,
          },
        });
        continue;
      }
      validEdges.push({
        id: edge.id ?? generateId(),
        entity_id: entityId,
        source_id: edge.sourceId,
        target_id: edge.targetId,
        edge_type: match.type,
        created_at: now,
      });
    }

    // (d) Supersede prior facts for sourceRef.
    const deletedFactIds = await this.entryRepo.findIdsBySource(entityId, params.sourceRef, null, tx, false);
    await this.entryRepo.softDeleteBySource(entityId, tx, params.sourceRef, null);

    // (e) Supersede prior edges whose source is in deletedFactIds.
    const deletedEdgeCount = await this.edgeRepo.softDeleteBySourceFactIds(entityId, deletedFactIds, tx);

    // (f) Clear prior source_ref_index row for (entity, sourceRef).
    await this.sourceRefIndexRepo.softDeleteByEntityAndSourceRef(entityId, params.sourceRef, tx);

    // (g) Take ownership of (entity, hash).
    await this.sourceRefIndexRepo.upsert(entityId, params.sourceHash, params.sourceRef, tx);

    // (h) Write nodes (per-row outbox INSERT via entryRepo.upsert). §C5: the
    // shared write instant keeps a same-pass verification current (`>=`).
    for (const wikiFact of wikiFacts) {
      await this.entryRepo.upsert(wikiFact, tx, now);
    }

    // (i) Write edges (C3: dangling targets stored verbatim, no FK, no title-index resolution).
    // Count actual inserts via addIgnoreDuplicate; an edge whose id already
    // exists with the same (entity_id, source_id, target_id, edge_type) tuple
    // — e.g. a deterministic edge id reused across two distinct sourceRefs —
    // is silently skipped (returns false) and must NOT be counted as written.
    // Counting `validEdges.length` over-reports when caller-supplied edge ids
    // collide across sourceRefs, breaking the spec's C3 invariant that the
    // caller can rely on `edgesWritten` to assert "did you drop anything?".
    let edgesInsertedCount = 0;
    for (const edge of validEdges) {
      const inserted = await this.edgeRepo.addIgnoreDuplicate(edge, tx);
      if (inserted) edgesInsertedCount++;
    }

    // (j) Return counts.
    return {
      nodesWritten: wikiFacts.length,
      edgesWritten: edgesInsertedCount,
      superseded: deletedFactIds.length + deletedEdgeCount,
      supersededFactIds: deletedFactIds,
    };
  }

  /**
   * Full supersession + ownership path: identical to the pre-issue-#92 behavior
   * for the happy path. Called from the `failedChunks === 0` branch of
   * `ingestDocument`. Runs INSIDE the caller's tx.
   *
   * Returns `{ deletedSourceFactIds, insertedFacts }` so the caller can fire
   * post-commit hooks (embedding lifecycle) AFTER the transaction commits.
   * On the partial path the caller never invokes this method; the empty
   * arrays stay empty.
   */
  private async runFullUpsertGraph(
    entityId: string,
    sourceRef: string,
    sourceHash: string,
    orderedChunkFacts: Array<{ facts: ExtractedFact[]; ontology_updates?: OntologyUpdates }>,
    tx: SQLiteAdapter,
    diagBuffer: DiagnosticBuffer,
    factLedger: ReadonlyFactLedger = new Map(),
    typing?: IngestTyping,
  ): Promise<{ deletedSourceFactIds: string[]; insertedFacts: Array<{ id: string; entity_id: string; title: string; body: string; tags: string }> }> {
    const deletedSourceFactIds: string[] = [];
    const insertedFacts: Array<{ id: string; entity_id: string; title: string; body: string; tags: string }> = [];
    const nodeTrust = new Map<string, GroundingTrust>();
    const diagBase = { entityId, operation: 'ingest' as const, trigger: 'call' as const };

    // Capture the IDs of facts about to be soft-deleted so we can fire
    // onEmbeddingPersisted hooks AFTER the transaction commits. The
    // capture happens BEFORE the softDelete, so even though
    // upsertGraphCore performs its own findIdsBySource for edge
    // supersession, the IDs here are the canonical "what we retired"
    // set for the embedding lifecycle.
    deletedSourceFactIds.push(...(await this.entryRepo.findIdsBySource(entityId, sourceRef, null, tx, false)));

    // Build title index from PRIOR facts EXCLUDING the current sourceRef.
    // Facts from this sourceRef are about to be superseded by
    // upsertGraphCore step (d); seeding them here would let resolveEdges
    // target a soon-to-be-retired fact and leave the new edge pointing
    // at a soft-deleted record (the new edge's source is fresh, so step
    // (e) only retires edges whose SOURCE is in the deleted-fact set).
    // The sourceRef exclusion is applied in SQL (via
    // findRecentByEntityId's excludeSourceRef param) so the 500-row
    // LIMIT applies to usable rows only — a re-ingest where the current
    // sourceRef owns most recent facts otherwise leaves the index empty
    // after the post-query filter, silently losing cross-sourceRef edges
    // that a first ingest would have resolved.
    const titleIndex = new Map<string, TitleIndexEntry>();
    const existingFacts = await this.entryRepo.findRecentByEntityId(entityId, 500, tx, sourceRef);
    for (const existing of existingFacts) {
      titleIndex.set(normalizeTitleKey(existing.title), {
        id: existing.id,
        okf_type: existing.okf_type ?? null,
      });
    }

    let ontologyState = await this.ontologyService?.getEffectiveState(entityId, tx)
      ?? { mode: 'off' as const, manifest: { node_types: [], edge_types: [] } };
    let { mode, manifest } = ontologyState;

    // Two-pass conversion of LLM extraction into host-facing shape.
    // Pass 1 (below) populates hostNodes and stages raw edge requests
    // for every replacement fact — facts from this ingest enter the
    // titleIndex as they're added, so forward references resolve in
    // pass 2 against the FINALIZED index. Pass 2 then resolves each
    // staged request into concrete hostEdges. upsertGraphCore owns the
    // persistence step.
    const hostNodes: { id: string; type: string; title: string; body: string; tags?: readonly string[]; confidence?: 'certain' | 'inferred' | 'tentative' }[] = [];
    const rawEdgeRequests: { sourceId: string; sourceType: string | null; edges: ExtractedFactEdge[] }[] = [];
    // Nodes whose row type is settled after the loop, against the FINAL in-transaction
    // manifest and mode: `upsertGraphCore` has always resolved the model's slug there, so
    // a slug a later chunk's `ontology_updates` introduces still types an earlier chunk's
    // fact (specs/ingest-time-typing §4, §12: default hosts byte-identical).
    const typedAtDoor: { node: { type: string }; fact: ExtractedFactWithOntology; id: string; outcome: TypingOutcome | undefined; slotType: string | null }[] = [];
    const now = Date.now();

    for (const { facts, ontology_updates } of orderedChunkFacts) {
      if (mode === 'emergent' && ontology_updates && this.ontologyService) {
        const { manifest: merged, rejected } = await this.ontologyService.mergeEmergentUpdates(entityId, ontology_updates, tx);
        manifest = merged;
        for (const reason of rejected) {
          diagBuffer.push({ entityId, operation: 'ingest', trigger: 'call', code: 'ontology_update_rejected', detail: { reason } });
        }
        ontologyState = await this.ontologyService.getEffectiveState(entityId, tx);
        mode = ontologyState.mode;
      } else if (mode === 'strict' && ontology_updates) {
        // ontology_updates is parsed model JSON: guard the proposal counts so a
        // malformed `{"node_types":{"length":1e9}}` cannot buffer unbounded
        // diagnostics inside an open transaction (CodeRabbit #441).
        const proposalCount = (Array.isArray(ontology_updates.node_types) ? ontology_updates.node_types.length : 0)
          + (Array.isArray(ontology_updates.edge_types) ? ontology_updates.edge_types.length : 0);
        for (let i = 0; i < proposalCount; i++) {
          diagBuffer.push({ entityId, operation: 'ingest', trigger: 'call', code: 'ontology_update_rejected', detail: { reason: 'mode_strict' } });
        }
      }

      for (const fact of facts) {
        const ontologyFact = fact as ExtractedFactWithOntology;
        const id = generateId('fact_');
        const outcome = typing?.outcomes.get(fact);
        // Slot-time normalization (manifest as merged so far): edge drops, the
        // staged edges and the title-index type, exactly as before. Its receipts
        // are discarded; the door receipts come from the final normalization below.
        const slot = normalizeForWrite(this.ontologyService, ontologyFact, manifest, mode, outcome, diagBase, id);
        const normalized = slot.normalized;
        for (const drop of slot.drops) {
          diagBuffer.push(edgeDropDiagnostic(drop, { entityId, operation: 'ingest', trigger: 'call', sourceRef, factId: id }));
        }
        // Door receipts for the model door are emitted below (specs/ingest-time-typing
        // §4) and `upsertGraphCore` is fed a canonical-or-empty slug, so it emits none
        // for these nodes; its person-door receipts (host `upsertGraph`) are untouched.

        const hostNode = {
          id,
          type: '',
          title: fact.title,
          body: fact.body,
          // Forward the LLM-extracted tags/confidence through the
          // extracted-shape upsertGraphCore path so the entries row
          // stores them (search filterability, heal-candidate
          // selection, runReembed embedding-text signal). The public
          // WikiMemory.upsertGraph API doesn't accept tags/confidence
          // — host-supplied deterministic nodes default to [] and
          // 'certain' as documented.
          tags: fact.tags,
          confidence: fact.confidence,
        };
        hostNodes.push(hostNode);
        typedAtDoor.push({ node: hostNode, fact: ontologyFact, id, outcome, slotType: normalized.okf_type });
        const locator = factLedger.get(fact);
        // Gate on the verdict, not on the entry: the ledger now holds an
        // entry for every kept fact, with a null verdict when grounding is off.
        if (locator?.verdict) {
          const outcome = groundingOutcome(locator.verdict, now);
          nodeTrust.set(id, outcome.trust);
          if (outcome.diagnostic) {
            diagBuffer.push({
              entityId, operation: 'ingest', trigger: 'call', code: outcome.diagnostic.code,
              detail: { factId: id, sourceRef, chunkIndex: locator.chunkIndex, itemIndex: locator.itemIndex, reason: outcome.diagnostic.reason },
            });
          }
        }
        insertedFacts.push({ id, entity_id: entityId, title: fact.title, body: fact.body, tags: JSON.stringify(fact.tags) });

        titleIndex.set(normalizeTitleKey(fact.title), { id, okf_type: normalized.okf_type });

        if (normalized.edges.length > 0) {
          rawEdgeRequests.push({ sourceId: id, sourceType: normalized.okf_type, edges: normalized.edges });
        }
      }
    }

    // Settle each node's type against the FINAL in-transaction manifest and mode
    // (see `typedAtDoor`). Done before Pass 2 so that, for a fact the classifier
    // typed, a title-index entry made stale by a later chunk's `ontology_updates`
    // (the model's own slug now resolves and wins) is refreshed before any edge
    // resolves against it. Only classifier-involved facts are refreshed: a default
    // host's index stays exactly as before (specs/ingest-time-typing §4, §12). The
    // door receipts are buffered here and pushed after Pass 2, where
    // `upsertGraphCore` emitted them.
    const doorReceipts: WikiDiagnosticInput[] = [];
    for (const { node, fact, id, outcome, slotType } of typedAtDoor) {
      const final = normalizeForWrite(this.ontologyService, fact, manifest, mode, outcome, diagBase, id);
      for (const receipt of final.receipts) {
        doorReceipts.push({ ...receipt, detail: { ...receipt.detail, sourceRef } });
      }
      node.type = final.normalized.okf_type ?? '';
      if (final.typedByClassifier && typing) typing.counters.typed++;
      if (outcome?.kind === 'accepted' && final.normalized.okf_type !== slotType) {
        titleIndex.set(normalizeTitleKey(fact.title), { id, okf_type: final.normalized.okf_type });
      }
    }

    // Pass 2: resolve every staged edge against the finalized title
    // index. By this point the index contains both surviving prior
    // facts (excluding this sourceRef) AND every replacement fact from
    // this ingest, so forward references resolve correctly and no
    // resolved edge points at a fact that's about to be soft-deleted.
    const hostEdges: { type: string; sourceId: string; targetId: string }[] = [];
    for (const req of rawEdgeRequests) {
      const resolveDrops: EdgeDrop[] = [];
      const resolved = this.ontologyService?.resolveEdges(
        entityId, req.sourceId, req.sourceType, req.edges, manifest, titleIndex, now, resolveDrops,
      ) ?? [];
      for (const drop of resolveDrops) {
        diagBuffer.push(edgeDropDiagnostic(drop, { entityId, operation: 'ingest', trigger: 'call', sourceRef }));
      }
      for (const e of resolved) {
        hostEdges.push({ type: e.edge_type, sourceId: e.source_id, targetId: e.target_id });
      }
    }

    for (const receipt of doorReceipts) diagBuffer.push(receipt);

    await this.upsertGraphCore(
      entityId,
      { sourceRef, sourceHash, nodes: hostNodes, edges: hostEdges },
      tx,
      // §C1: the engine authored every node here. §C5: `at` shares this pass's
      // clock read (used for the grounding events above) with the row writes,
      // so a grounded fact's verification stays current.
      { strict: false, diag: { buffer: diagBuffer, operation: 'ingest' }, authoredByEngine: true, at: now, ...(nodeTrust.size > 0 ? { nodeTrust } : {}) },
    );

    return { deletedSourceFactIds, insertedFacts };
  }

  /**
   * Partial-commit path for `ingestDocument`. Inserts ONLY facts whose
   * normalized title is not already in the live set for this (entityId,
   * sourceRef). Does NOT call `entryRepo.softDeleteBySource` (no
   * supersession) and does NOT call `sourceRefIndexRepo.upsert` (no
   * ownership). Edges are NOT resolved on this path (no ontology-context
   * build, no `resolveEdges`, no `mergeEmergentUpdates`). Stale edges from
   * prior attempts are recovered on the next full run's supersession.
   *
   * Source-hash is stored as NULL on partial rows. `findLatestSourceHash`
   * reads from the most recently updated live row for the sourceRef, so
   * storing the incoming hash here would cause `hasChanged` to return
   * `false` on a same-hash retry — the failed chunks would never get a
   * second chance. With NULL, a retry sees `storedHash === null`, `hasChanged`
   * returns `true`, and the partial commit's sibling rows remain live
   * (deduped, not superseded) for the next attempt to extend.
   *
   * Runs INSIDE the caller's `tx`. Does not open a nested transaction.
   * Returns `{ inserted, skippedDuplicate }` for observability.
   */
  private async appendPartialFacts(
    entityId: string,
    sourceRef: string,
    dedupedFacts: ExtractedFact[],
    tx: SQLiteAdapter,
    diagBuffer: DiagnosticBuffer,
    factLedger: ReadonlyFactLedger = new Map(),
    typing?: IngestTyping,
  ): Promise<{
    inserted: number;
    skippedDuplicate: number;
    /** Descriptors for the rows this call actually inserted, in the same
     * shape `runFullUpsertGraph` returns — the post-commit hook loop
     * passes these to `embedFact`. Without them, partial-path inserts
     * would skip the embedding service entirely. */
    insertedDescriptors: Array<{ id: string; entity_id: string; title: string; body: string; tags: string }>;
  }> {
    // Partial rows are intentionally stored with `source_hash: null` so
    // `hasChanged` keeps returning true on every retry of the same hash —
    // the failed chunks get a second chance. The full path stamps the actual
    // hash via `runFullUpsertGraph`; this helper deliberately does not.
    // Load the live (sourceRef, *) rows so we can dedup by title against prior
    // partial attempts AND prior full attempts. includeDeleted=false matches
    // the pre-supersession dedup semantics of the full path. Per spec §4.2:
    // `findIdsBySource` returns the ids (already scoped to `entityId` and
    // excluding deleted rows); `findByIds` resolves titles — no entity filter
    // needed because the ids carry that scope already.
    const liveIds = await this.entryRepo.findIdsBySource(entityId, sourceRef, null, tx, false);
    const liveFacts = liveIds.length === 0
      ? []
      : await this.entryRepo.findByIds(liveIds, undefined, tx);
    const liveTitles = new Set(liveFacts.map((f) => normalizeTitleKey(f.title)));

    // Spec §6 (Task 8): partial rows are typed and edge-resolved against the
    // manifest AS IT STANDS — same resolvers and door receipts as the full
    // path, but no emergent merge and no supersession. The title index is
    // seeded below from the entity's live facts across ALL sourceRefs
    // (partial never retires them), plus each inserted fact as it lands,
    // so intra-response and cross-source targets resolve like the full path.
    const ontologyState = await this.ontologyService?.getEffectiveState(entityId, tx)
      ?? { mode: 'off' as const, manifest: { node_types: [], edge_types: [] } };
    const { mode, manifest } = ontologyState;
    // Spec §6 + CodeRabbit #441: partial ingest does NOT supersede this
    // sourceRef's rows, so — unlike the full path — the index must INCLUDE
    // the current sourceRef and reach the entity's live facts across ALL
    // sourceRefs, or edges targeting facts stored under another sourceRef
    // drop as target_not_found. Same lookup the full path uses (the
    // 500-row cap applies), without the sourceRef exclusion.
    const titleIndex = new Map<string, TitleIndexEntry>();
    const indexedFacts = await this.entryRepo.findRecentByEntityId(entityId, 500, tx);
    for (const f of indexedFacts) {
      titleIndex.set(normalizeTitleKey(f.title), { id: f.id, okf_type: f.okf_type ?? null });
    }
    const diagBase = { entityId, operation: 'ingest' as const, trigger: 'call' as const };
    const pendingEdges: Array<{ sourceId: string; sourceType: string | null; edges: ExtractedFactEdge[] }> = [];

    let inserted = 0;
    let skippedDuplicate = 0;
    const now = Date.now();
    const insertedDescriptors: Array<{ id: string; entity_id: string; title: string; body: string; tags: string }> = [];
    for (const fact of dedupedFacts) {
      const normalizedTitle = normalizeTitleKey(fact.title);
      const locator = factLedger.get(fact);
      if (liveTitles.has(normalizedTitle)) {
        // Same code, same shape as the cross-chunk dedup in `ingestDocument`:
        // both name a position in the LLM response. The ledger carries the
        // locators whether or not grounding ran (#220), so a grounding-off
        // partial retry reports them too.
        // A missing ledger entry is only reachable when a caller invokes this
        // helper directly without one; `dedupDiagnostic` then omits the
        // locators rather than sending undefined.
        diagBuffer.push(dedupDiagnostic(entityId, sourceRef, locator));
        skippedDuplicate++;
        continue;
      }
      liveTitles.add(normalizedTitle);

      const id = generateId('fact_');
      const outcome = locator?.verdict ? groundingOutcome(locator.verdict, now) : null;
      if (locator?.verdict && outcome?.diagnostic) {
        diagBuffer.push({
          entityId, operation: 'ingest', trigger: 'call', code: outcome.diagnostic.code,
          detail: { factId: id, sourceRef, chunkIndex: locator.chunkIndex, itemIndex: locator.itemIndex, reason: outcome.diagnostic.reason },
        });
      }
      // Spec §6: partial-path typing — same model-door rules as the full path
      // (strict:false, never throws). This path does NOT go through
      // `upsertGraphCore`, so it emits its own door receipts here, gated on the
      // effective mode, through the shared `normalizeForWrite` (ingest-time-typing §4).
      const ontologyFact = fact as ExtractedFactWithOntology;
      const { normalized, drops: validationDrops, receipts, typedByClassifier } = normalizeForWrite(
        this.ontologyService, ontologyFact, manifest, mode, typing?.outcomes.get(fact),
        diagBase, id,
      );
      for (const drop of validationDrops) {
        diagBuffer.push(edgeDropDiagnostic(drop, { entityId, operation: 'ingest', trigger: 'call', sourceRef, factId: id }));
      }
      for (const receipt of receipts) {
        diagBuffer.push({ ...receipt, detail: { ...receipt.detail, sourceRef } });
      }
      if (typedByClassifier && typing) typing.counters.typed++;
      if (normalized.edges.length > 0) {
        pendingEdges.push({ sourceId: id, sourceType: normalized.okf_type, edges: normalized.edges });
      }
      const wikiFact: WikiFact = {
        id,
        entity_id: entityId,
        title: fact.title,
        body: fact.body,
        tags: fact.tags,
        confidence: fact.confidence,
        source_type: 'immutable_document',
        // source_hash: null on partial rows — see method docstring. The
        // full path stamps the actual hash; partial rows stay hash-less so
        // `hasChanged` keeps returning true for retries.
        source_hash: null,
        source_ref: sourceRef,
        created_at: now,
        updated_at: now,
        last_accessed_at: null,
        access_count: 0,
        deleted_at: null,
        okf_type: normalized.okf_type,
        // §C1: the engine extracted this fact from the document.
        generated_by: ENGINE_ACTOR,
        ...outcome?.trust,
      };
      await this.entryRepo.upsert(wikiFact, tx, now);
      titleIndex.set(normalizeTitleKey(fact.title), { id, okf_type: normalized.okf_type });
      // Mirror the shape `runFullUpsertGraph` returns so the caller's
      // post-commit `embedFact` loop is path-agnostic.
      insertedDescriptors.push({
        id,
        entity_id: entityId,
        title: fact.title,
        body: fact.body,
        tags: JSON.stringify(fact.tags),
      });
      inserted++;
    }
    // Two-phase edge resolution over the finalized title index — same shape
    // as the full path's pass 2. Partial rows are hash-less appends; a later
    // full re-ingest supersedes them and their edges together (spec §6).
    if (pendingEdges.length > 0) {
      for (const req of pendingEdges) {
        const resolveDrops: EdgeDrop[] = [];
        const resolved = this.ontologyService?.resolveEdges(
          entityId, req.sourceId, req.sourceType, req.edges, manifest, titleIndex, now, resolveDrops,
        ) ?? [];
        for (const drop of resolveDrops) {
          diagBuffer.push(edgeDropDiagnostic(drop, { entityId, operation: 'ingest', trigger: 'call', sourceRef }));
        }
        for (const edge of resolved) {
          await this.edgeRepo.addIgnoreDuplicate(edge, tx);
        }
      }
    }
    return { inserted, skippedDuplicate, insertedDescriptors };
  }
}
