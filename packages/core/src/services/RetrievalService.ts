import type { SQLiteAdapter } from '../types';
import type { WikiOptions, MemoryBundle, WikiFact, ReadOptions, SourcePassage } from '../types';
import { WikiInvalidReadOptions, isWikiSearchUnavailableError } from '../types';
import { EntryRepository, EntryRowMetadata, EntryRowWithEmbeddings } from '../repositories/EntryRepository';
import type { TaskRepository } from '../repositories/TaskRepository';
import type { EventRepository } from '../repositories/EventRepository';
import type { MetadataRepository } from '../repositories/MetadataRepository';
import type { SearchService } from './SearchService';
import { applyTierWeight, normalizeEntityIds, sanitizeTierWeights, selectWithFloors, shouldExposeReadMetadata, validateTierFloors } from '../readOptions';
import { sanitizeRankerError, safeErrorToString } from '../utils/pure';
import { packFactsByBudget } from '../utils/budget';
import { emitDiagnostic } from '../utils/diagnostics';
import type { LiveMode } from '../utils/temporal';

type ReadCandidateRowMetadata = EntryRowMetadata;
type ReadCandidateRowWithEmbeddings = EntryRowWithEmbeddings;

const EMPTY_ID_SET: ReadonlySet<string> = new Set<string>();

const DEFAULT_SOURCE_PASSAGES = 8;
const DEFAULT_SOURCE_CHAR_BUDGET = 4000;

const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase()); // length-preserving
const isHigh = (c: number): boolean => c >= 0xD800 && c <= 0xDBFF;
const isLow = (c: number): boolean => c >= 0xDC00 && c <= 0xDFFF;

/**
 * Terms the engine anchors on. Strategies return no matched-term list, so the
 * query's own tokens stand in for "terms the strategy matched" (spec section 7).
 */
function queryTerms(query: string): string[] {
  // No `_`: MiniSearch 7.2.0's default tokenizer splits on
  // /[\n\r\p{Z}\p{P}]+/u, and `_` is Unicode Pc (inside \p{P}) — FTS5's
  // unicode61 treats it as a separator too. A term of underscores alone has
  // no searchable form in either engine, so it must not satisfy §7's
  // at-least-one-searchable-term rule.
  return [...new Set(asciiLower(query).split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 0))];
}

/**
 * Spec source-store section 7: the sources read-option requires a non-empty
 * query on EVERY read path — including the zero-entity early return — so
 * callers get one consistent contract instead of a silent empty group.
 */
function assertSourcesQuery(opt: NonNullable<ReadOptions['sources']> | undefined): void {
  const query = opt?.query;
  if (typeof query !== 'string' || query.trim() === '') {
    throw new WikiInvalidReadOptions('sources.query', 'must be a non-empty string');
  }
  if (queryTerms(query).length === 0) {
    throw new WikiInvalidReadOptions('sources.query', 'must contain at least one searchable term');
  }
}

/**
 * Window `text` (one passage) to at most `budget` UTF-16 units; offsets are
 * relative to `text` (spec section 7). Anchor: earliest literal occurrence of
 * any term, ASCII-case-insensitive; none -> passage start. The window is the
 * WIDEST whitespace-bounded one (edges on whitespace-delimited token
 * boundaries) containing the whole match that fits `budget`, never smaller
 * than the match's own tokens; if those tokens (or the match) exceed the
 * budget, hard-cut `budget` units from the match start, never splitting a
 * surrogate pair.
 */
function windowPassage(text: string, terms: readonly string[], budget: number): { start: number; end: number; truncated: boolean } {
  if (text.length <= budget) return { start: 0, end: text.length, truncated: false };
  const lower = asciiLower(text);
  let a = -1;
  let len = 0;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i >= 0 && (a < 0 || i < a || (i === a && t.length > len))) { a = i; len = t.length; }
  }
  const hardCut = (from: number): { start: number; end: number; truncated: boolean } => {
    let end = Math.min(text.length, from + budget);
    if (end < text.length && isHigh(text.charCodeAt(end - 1)) && isLow(text.charCodeAt(end))) {
      if (end - 1 > from) end -= 1; // keep whole units only: step back inside the window
      else return { start: from, end: from, truncated: true }; // budget 1: no surrogate-safe cut fits
    }
    return { start: from, end, truncated: from > 0 || end < text.length };
  };
  if (a < 0) return hardCut(0);
  if (len > budget) return hardCut(a);
  const toks: Array<[number, number]> = [];
  for (const m of text.matchAll(/\S+/g)) toks.push([m.index!, m.index! + m[0].length]);
  const mEnd = a + len;
  const ti = toks.findIndex(([, e]) => e > a);
  if (ti < 0) return hardCut(a);
  let tj = ti;
  while (tj + 1 < toks.length && toks[tj]![1] < mEnd) tj++;
  if (toks[tj]![1] - toks[ti]![0] > budget) return hardCut(a);
  // Widest token-aligned window [l..r] with l <= ti, r >= tj. As l moves left the
  // furthest fitting r only shrinks, so r is one moving pointer.
  let r = toks.length - 1;
  let best = { start: toks[ti]![0], end: toks[tj]![1] };
  for (let l = ti; l >= 0; l--) {
    const s = toks[l]![0];
    while (r > tj && toks[r]![1] - s > budget) r--;
    if (toks[r]![1] - s > budget) break;
    if (toks[r]![1] - s > best.end - best.start) best = { start: s, end: toks[r]![1] };
  }
  return { ...best, truncated: true };
}

export class RetrievalService {
  constructor(
    private options: WikiOptions,
    private entryRepo: EntryRepository,
    private taskRepo: TaskRepository,
    private eventRepo: EventRepository,
    private metadataRepo: MetadataRepository,
    private searchService: SearchService,
  ) {}

  async read(entityId: string | string[], query: string, options?: ReadOptions): Promise<MemoryBundle> {
    const config = this.options.config;
    const entityIds = normalizeEntityIds(entityId);
    const sanitizedTierWeights = shouldExposeReadMetadata(entityId)
      ? sanitizeTierWeights(entityIds, options?.tierWeights)
      : undefined;
    const exposeMetadata = shouldExposeReadMetadata(entityId);

    // Spec source-store §7: the sources query rule holds on every read path —
    // a blank query throws even when no entities resolve (delta finding A).
    if (options?.sources) assertSourcesQuery(options.sources);

    if (entityIds.length === 0) {
      const empty: MemoryBundle = { facts: [], tasks: [], events: [], edges: [] };
      if (options?.sources) empty.sources = [];
      if (exposeMetadata) {
        empty.metadata = { query, entityIds: [] };
        if (sanitizedTierWeights && Object.keys(sanitizedTierWeights).length > 0) empty.metadata.tierWeights = sanitizedTierWeights;
      }
      return empty;
    }

    const MAX_ENTITY_IDS = 100;
    if (entityIds.length > MAX_ENTITY_IDS) {
      throw new RangeError(`read() accepts at most ${MAX_ENTITY_IDS} entity IDs; received ${entityIds.length}`);
    }
    const nullByteId = entityIds.find(id => id.includes('\x00'));
    if (nullByteId !== undefined) {
      throw new TypeError(`entity_id values must not contain the null byte (\\x00); got "${nullByteId}"`);
    }

    const rawMaxResults = options?.maxResults ?? config?.maxResults ?? config?.maxFtsResults ?? 10;
    const maxResults = Number.isFinite(rawMaxResults)
      ? Math.max(0, Math.trunc(rawMaxResults))
      : 10;
    const excludeDrafts = (options?.excludeDrafts ?? config?.excludeDrafts ?? false) === true;
    const rawAsOf = options?.asOf;
    if (rawAsOf !== undefined && !(typeof rawAsOf === 'number' && Number.isFinite(rawAsOf) && rawAsOf >= 0)) {
      throw new WikiInvalidReadOptions('asOf', 'must be a finite epoch-ms number >= 0');
    }
    const tokenBudget = options?.tokenBudget;
    if (tokenBudget !== undefined && !(typeof tokenBudget === 'number' && Number.isFinite(tokenBudget) && tokenBudget >= 0)) {
      throw new WikiInvalidReadOptions('tokenBudget', 'must be a finite number >= 0');
    }
    const applyBudget = (input: WikiFact[]): WikiFact[] => {
      if (tokenBudget === undefined) return input;
      const packed = packFactsByBudget(input, Math.trunc(tokenBudget), scoreByFactId);
      emitDiagnostic(this.options, {
        code: 'read_budget', operation: 'read', trigger: 'call',
        entityId: entityIds.length === 1 ? entityIds[0] : entityIds.join(','),
        detail: { candidates: packed.candidates, packed: packed.packed, tokensUsed: packed.tokensUsed },
      });
      return packed.items;
    };
    const liveMode: LiveMode = rawAsOf === undefined ? 'current' : 'asOf';
    const liveAt = rawAsOf === undefined ? Date.now() : Math.trunc(rawAsOf);
    const trimmedQuery = query.trim();
    // §3.3 — tierFloors is ignored on the empty-query recency path. Skipping
    // validation here keeps the public contract honest: an empty-query call
    // with floors that would otherwise be invalid must not throw, since the
    // floors are dropped before the cut anyway.
    const sanitizedTierFloors = trimmedQuery && exposeMetadata
      ? validateTierFloors(
          entityIds,
          options?.tierFloors,
          sanitizedTierWeights,
          options?.includeZeroWeightEntities,
          maxResults,
        )
      : undefined;
    const rawPreFilterLimit =
      options?.preFilterLimit === null
        ? undefined
        : (options?.preFilterLimit ?? config?.preFilterLimit);
    const effectivePreFilterLimit =
      rawPreFilterLimit === undefined
        ? undefined
        : Number.isFinite(rawPreFilterLimit)
          ? Math.max(0, Math.trunc(rawPreFilterLimit))
          : undefined;
    const hybridWeight = options?.hybridWeight ?? config?.hybridWeight;
    const weight = hybridWeight !== undefined && !Number.isNaN(hybridWeight)
      ? Math.max(0, Math.min(1, hybridWeight))
      : undefined;
    const skipEmbed = weight === 0;

    let facts: WikiFact[] = [];
    let scoreByFactId: Map<string, number> | undefined;

    if (maxResults === 0) {
      // Fast-path: a zero-capacity result window can never return any facts.
      // Skip embed(), DB scan, and sort — fall through to tasks/events fetch below.
    } else if (trimmedQuery) {
      let usedEmbed = false;
      const scoredEntityIds = this._filterScoredEntities(entityIds, sanitizedTierWeights, options?.includeZeroWeightEntities);

      // Spec §5.1 (drafts), §B4 (unknown statuses) + 2026-09-29 §4.2 (validity):
      // one read each; the union is excluded on every ranking path exactly as
      // drafts always were.
      const notCurrentIds: ReadonlySet<string> = excludeDrafts && scoredEntityIds.length > 0
        ? await this.entryRepo.findNotCurrentIdsByEntityIds(scoredEntityIds)
        : EMPTY_ID_SET;
      const nonLiveIds: ReadonlySet<string> = scoredEntityIds.length > 0
        ? await this.entryRepo.findNonLiveIdsByEntityIds(scoredEntityIds, liveMode, liveAt)
        : EMPTY_ID_SET;
      const excludedIds: ReadonlySet<string> = notCurrentIds.size === 0
        ? nonLiveIds
        : nonLiveIds.size === 0 ? notCurrentIds : new Set([...notCurrentIds, ...nonLiveIds]);
      const excludedPad = excludedIds.size;
      const padLimit = (n: number): number => (n >= Number.MAX_SAFE_INTEGER ? n : n + excludedPad);

      // Fast-path: all entities zero-weight — skip embed(), DB mismatch query, and
      // cosine work entirely. usedEmbed=true suppresses the keyword fallback below.
      if (scoredEntityIds.length === 0) {
        usedEmbed = true;
      } else if (!skipEmbed && typeof this.options.llmProvider.embed === 'function') {
        let rankerShouldRethrow = false;
        let pendingRankerFallbackError: Error | undefined;
        try {
          const queryVec = await this.options.llmProvider.embed(trimmedQuery);

          // Validate that the provider returned a well-formed vector. An empty vector
          // would cause all facts to score 0 (silently bypassing the fallback), and
          // non-finite values (NaN, Infinity) make the sort comparator unstable.
          if (queryVec.length === 0 || !queryVec.every(v => typeof v === 'number' && isFinite(v))) {
            throw new Error(
              'embed() returned an empty or non-finite vector. Falling back to keyword search.'
            );
          }

          // Detect embedding dimension mismatch: if stored dimension differs from the
          // query vector, existing fact embeddings were built with a different model and
          // cosine scoring would silently produce misleading rankings. Fall back to
          // MiniSearch until the caller runs runReembed().
          const storedDimValue = await this.metadataRepo.getMeta('embedding_dimension');
          if (storedDimValue) {
            const storedDim = parseInt(storedDimValue, 10);
            if (storedDim !== queryVec.length) {
              throw new Error(
                `Embedding dimension mismatch: stored ${storedDim}, query has ${queryVec.length}. ` +
                `Call runReembed() to rebuild embeddings with the new model.`
              );
            }
          }

          // Check whether any non-deleted fact for any scored entity has a blob whose
          // dimension differs from the query vector. Uses scoredEntityIds so zero-weight
          // (skipped) entities with stale embeddings do not force keyword fallback.
          const mismatchedCount = await this.entryRepo.countDimensionMismatched(scoredEntityIds, queryVec.length);
          if (mismatchedCount > 0) {
            throw new Error(
              `Some facts have embeddings that do not match the current model dimension. ` +
              `Call runReembed() to rebuild all embeddings consistently.`
            );
          }

          const useRanker = Boolean(this.options.vectorRanker);
          let candidateRows: ReadCandidateRowMetadata[] | ReadCandidateRowWithEmbeddings[] | null; // null = pre-filter returned 0 results
          // Composite cache keys (multi-entity join strings) are never invalidated by write/reembed paths.
          let populateCache = entityIds.length === 1;
          let miniSearchScores: Map<string, number> | undefined;

          if (effectivePreFilterLimit !== undefined) {
            populateCache = false; // partial scan — do not populate cache
            const preResults = (await this.searchService
              .searchKeyword(trimmedQuery, scoredEntityIds, Number.MAX_SAFE_INTEGER))
              .filter((r) => !excludedIds.has(r.id));
            if (preResults.length === 0) {
              candidateRows = null; // empty pre-filter
            } else {
              const topKResults = preResults.slice(0, effectivePreFilterLimit);
              if (topKResults.length === 0) {
                // effectivePreFilterLimit is 0 — treat the same as no candidates
                // (avoids constructing an invalid "WHERE id IN ()" SQL clause)
                candidateRows = null;
              } else {
                const topKIds = topKResults.map(r => r.id);
                if (useRanker) {
                  candidateRows = await this.entryRepo.findMetadataByIds(topKIds);
                } else {
                  candidateRows = await this.entryRepo.findWithEmbeddingsByIds(topKIds);
                }
                if (weight !== undefined && weight < 1) {
                  const maxMsScore = Math.max(1, topKResults[0]?.score ?? 1);
                  miniSearchScores = new Map(topKResults.map(r => [r.id, r.score / maxMsScore]));
                }
              }
            }
          } else {
            // Full scan of scored entities
            // If vectorRanker is configured, skip embedding load for now (ranker will provide ranking)
            // Otherwise fetch embeddings for JS cosine ranking
            if (useRanker) {
              candidateRows = this._withoutIds(await this.entryRepo.findMetadataByEntityIds(scoredEntityIds), excludedIds);
            } else {
              candidateRows = this._withoutIds(await this.entryRepo.findWithEmbeddingsByEntityIds(scoredEntityIds), excludedIds);
            }
            // Collect MiniSearch scores for hybrid blend if weight is set and <1
            if (weight !== undefined && weight < 1) {
              try {
                miniSearchScores = await this.searchService.getKeywordScores(trimmedQuery, scoredEntityIds);
              } catch (err) {
                // Keyword outage degrades the blend, not the read (spec #280 call-site map).
                if (!isWikiSearchUnavailableError(err)) throw err;
                miniSearchScores = new Map();
              }
            }
          }

          if (candidateRows === null) {
            // pre-filter returned 0 candidates — facts = [], skip phase 2, skip access tracking
            usedEmbed = true;
          } else {
            // Rank candidates: use vectorRanker if present, otherwise use JS cosine
            const entityCacheKey = entityIds.length === 1 ? entityIds[0] : entityIds.join('\x00');
            let scored: Array<{ id: string; entity_id: string; score: number; updated_at?: number | null; access_count?: number | null }>;

            if (useRanker) {
              // Build per-entity candidate maps so each ranker call receives one entityId.
              const candidateRowsByEntity = new Map<string, ReadCandidateRowMetadata[]>();
              for (const row of candidateRows as ReadCandidateRowMetadata[]) {
                const rows = candidateRowsByEntity.get(row.entity_id) ?? [];
                rows.push(row);
                candidateRowsByEntity.set(row.entity_id, rows);
              }

              try {
                const rankerResultsByEntity = await Promise.all(
                  scoredEntityIds.filter(id => (candidateRowsByEntity.get(id)?.length ?? 0) > 0).map(async scopedEntityId => {
                    const rowsForEntity = candidateRowsByEntity.get(scopedEntityId) ?? [];
                    const candidateIds = effectivePreFilterLimit !== undefined
                      ? rowsForEntity.map(row => row.id)
                      : undefined;
                    const ranked = await this._rankWithVectorRanker({
                      entityId: scopedEntityId,
                      queryVec,
                      candidateIds,
                      candidateRows: rowsForEntity,
                      weight,
                      miniSearchScores,
                      limit: padLimit(Math.max(maxResults * 2, maxResults + 50)),
                    });
                    return ranked.map(row => ({ ...row, entity_id: scopedEntityId }));
                  }),
                );

                scored = rankerResultsByEntity.flat();

                // Build metadata map only for IDs returned by the ranker (not all candidates)
                // to keep memory proportional to the oversampled result size on constrained runtimes.
                const scoredIds = new Set(scored.map(s => s.id));
                const metadataById = new Map(
                  (candidateRows as ReadCandidateRowMetadata[])
                    .filter(row => scoredIds.has(row.id))
                    .map(row => [row.id, row])
                );
                scored = scored.map(row => {
                  const metadata = metadataById.get(row.id);
                  return {
                    ...row,
                    updated_at: metadata?.updated_at ?? null,
                    access_count: metadata?.access_count ?? null,
                  };
                });

                // Backfill ranker-omitted rows per VectorRanker contract:
                // treat missing ids as "no embedding" (pure semantic: -2, hybrid: keyword-only)

                // Reserve per-entity floor shortfalls from omitted rows BEFORE
                // the global backfill pass. Without this reservation, the global
                // backfill budget caps at `maxResults - scored.length` (pure
                // semantic) or `maxResults` selected by kwScore (hybrid), and
                // either cap can silently drop every row from a floored entity
                // when the ranker returned no scores for it. selectWithFloors
                // cannot reserve a starved entity's floor from a `scored`
                // array that does not contain enough of its rows.
                type CandidateRow = typeof candidateRows[number];
                const floorShortfallByEntity: Record<string, number> = Object.create(null);
                let totalFloorShortfall = 0;
                if (sanitizedTierFloors) {
                  const scoredCounts = new Map<string, number>();
                  for (const s of scored) {
                    scoredCounts.set(s.entity_id, (scoredCounts.get(s.entity_id) ?? 0) + 1);
                  }
                  for (const [entityId, floor] of Object.entries(sanitizedTierFloors)) {
                    if (floor <= 0) continue;
                    const currentCount = scoredCounts.get(entityId) ?? 0;
                    const shortfall = Math.max(0, floor - currentCount);
                    if (shortfall > 0) {
                      floorShortfallByEntity[entityId] = shortfall;
                      totalFloorShortfall += shortfall;
                    }
                  }
                }

                const reservedIds = new Set<string>();
                const reserved: Array<{ row: CandidateRow; kwScore: number }> = [];
                if (totalFloorShortfall > 0) {
                  for (const [entityId, shortfall] of Object.entries(floorShortfallByEntity)) {
                    const entityOmitted: Array<{ row: CandidateRow; kwScore: number }> = [];
                    for (const row of candidateRows) {
                      if (scoredIds.has(row.id) || reservedIds.has(row.id)) continue;
                      if (row.entity_id !== entityId) continue;
                      const kwScore = miniSearchScores?.get(row.id) ?? 0;
                      entityOmitted.push({ row, kwScore });
                    }
                    // Sort within the floored entity by kwScore desc with the
                    // shared tie-break. Within a single entity the kwScore
                    // pool is small, so a full sort is fine here.
                    entityOmitted.sort((a, b) => this._compareScoredRows(
                      { id: a.row.id, score: a.kwScore, updated_at: a.row.updated_at, access_count: a.row.access_count },
                      { id: b.row.id, score: b.kwScore, updated_at: b.row.updated_at, access_count: b.row.access_count },
                    ));
                    for (let i = 0; i < Math.min(shortfall, entityOmitted.length); i++) {
                      reserved.push(entityOmitted[i]);
                      reservedIds.add(entityOmitted[i].row.id);
                    }
                  }
                }

                const isHybrid = weight !== undefined && weight < 1;

                if (reserved.length > 0) {
                  if (isHybrid) {
                    for (const { row, kwScore } of reserved) {
                      scored.push({
                        id: row.id,
                        entity_id: row.entity_id,
                        score: (1 - weight) * kwScore,
                        updated_at: row.updated_at,
                        access_count: row.access_count,
                      });
                    }
                  } else {
                    for (const { row } of reserved) {
                      scored.push({
                        id: row.id,
                        entity_id: row.entity_id,
                        score: -2,
                        updated_at: row.updated_at,
                        access_count: row.access_count,
                      });
                    }
                  }
                }

                // Compute the backfill budget AFTER the reserved rows have been
                // pushed into `scored`, so pure semantic fills only the slots the
                // reservation left over rather than over-materializing by
                // `reserved.length`. Hybrid keeps a global top-K of `maxResults`
                // selected by keyword score, unchanged.
                const maxBackfill = isHybrid
                  ? maxResults
                  : Math.max(0, maxResults - scored.length);

                if (maxBackfill > 0) {
                  if (isHybrid) {
                    // Hybrid mode: prioritize by keyword score using O(N log K) top-K selection
                    // instead of O(N log N) full sort, since K (maxBackfill) is typically << N.
                    const topK: Array<{ row: CandidateRow; kwScore: number }> = [];

                    for (const row of candidateRows) {
                      if (scoredIds.has(row.id) || reservedIds.has(row.id)) continue;
                      const kwScore = miniSearchScores?.get(row.id) ?? 0;
                      const candidate = { row, kwScore };

                      if (topK.length < maxBackfill) {
                        // Array not full yet - insert in sorted position (descending order)
                        let insertIdx = topK.length;
                        for (let i = 0; i < topK.length; i++) {
                          const cmp = this._compareScoredRows(
                            {
                              id: candidate.row.id,
                              score: candidate.kwScore,
                              updated_at: candidate.row.updated_at,
                              access_count: candidate.row.access_count,
                            },
                            {
                              id: topK[i].row.id,
                              score: topK[i].kwScore,
                              updated_at: topK[i].row.updated_at,
                              access_count: topK[i].row.access_count,
                            }
                          );
                          if (cmp < 0) {
                            insertIdx = i;
                            break;
                          }
                        }
                        topK.splice(insertIdx, 0, candidate);
                      } else {
                        const cmpWorst = this._compareScoredRows(
                          {
                            id: candidate.row.id,
                            score: candidate.kwScore,
                            updated_at: candidate.row.updated_at,
                            access_count: candidate.row.access_count,
                          },
                          {
                            id: topK[maxBackfill - 1].row.id,
                            score: topK[maxBackfill - 1].kwScore,
                            updated_at: topK[maxBackfill - 1].row.updated_at,
                            access_count: topK[maxBackfill - 1].row.access_count,
                          }
                        );
                        if (cmpWorst < 0) {
                          // Found better candidate than current worst - replace worst and re-insert
                          let insertIdx = maxBackfill - 1;
                          for (let i = 0; i < topK.length; i++) {
                            const cmp = this._compareScoredRows(
                              {
                                id: candidate.row.id,
                                score: candidate.kwScore,
                                updated_at: candidate.row.updated_at,
                                access_count: candidate.row.access_count,
                              },
                              {
                                id: topK[i].row.id,
                                score: topK[i].kwScore,
                                updated_at: topK[i].row.updated_at,
                                access_count: topK[i].row.access_count,
                              }
                            );
                            if (cmp < 0) {
                              insertIdx = i;
                              break;
                            }
                          }
                          topK.splice(insertIdx, 0, candidate);
                          topK.pop(); // Remove worst element
                        }
                      }
                    }

                    for (const { row, kwScore } of topK) {
                      scored.push({
                        id: row.id,
                        entity_id: row.entity_id,
                        score: (1 - weight) * kwScore,
                        updated_at: row.updated_at,
                        access_count: row.access_count,
                      });
                    }
                  } else {
                    // Pure semantic: all omitted rows share score -2.
                    // Tie-break omitted rows deterministically before truncating.
                    const omitted: Array<{ id: string; entity_id: string; score: number; updated_at: number | null; access_count: number | null }> = [];
                    for (const row of candidateRows) {
                      if (scoredIds.has(row.id) || reservedIds.has(row.id)) continue;
                      omitted.push({ id: row.id, entity_id: row.entity_id, score: -2, updated_at: row.updated_at, access_count: row.access_count });
                    }
                    if (omitted.length > 0) {
                      this._tieBreakSort(omitted);
                      scored.push(...omitted.slice(0, maxBackfill));
                    }
                  }
                }
              } catch (rankerErr) {
                // `rankerErr instanceof Error` invokes the getPrototypeOf
                // trap on rankerErr. A hostile VectorRanker plugin could
                // return one whose trap rejects — treat as non-Error and
                // wrap in a synthetic Error so the fallback callback still
                // receives an Error instance.
                let isErrorLike = false;
                try {
                  isErrorLike = rankerErr instanceof Error;
                } catch {
                  // hostile Proxy — fall through
                }
                // `String(rankerErr)` invokes the `toString` /
                // `Symbol.toPrimitive` trap on rankerErr — a hostile Proxy
                // whose trap rejects would throw out of this catch and tear
                // down the retrieval. Delegate to the hardened
                // `safeErrorToString` helper (converges on the static
                // `[unstringifiable error]` marker on throw) to honor the
                // non-throwing contract this guard exists to provide.
                const rankerError = isErrorLike ? (rankerErr as Error) : new Error(safeErrorToString(rankerErr));
                const policy = this.options.vectorRankerFallback ?? 'js-cosine';

                this.options.onVectorRankerFallback?.({
                  error: this._sanitizeRankerError(rankerError),
                  policy,
                });

                if (policy === 'throw') {
                  rankerShouldRethrow = true;
                  throw rankerError;
                } else if (policy === 'js-cosine') {
                  // If embeddings were skipped (vectorRanker was configured), fetch them now for fallback
                  let fallbackRows = candidateRows;
                  if (fallbackRows && fallbackRows.length > 0 && !('embedding_blob' in fallbackRows[0])) {
                    const rowIds = fallbackRows.map(r => r.id);
                    const embeddingRows = await this.entryRepo.findEmbeddingsByIds(rowIds);
                    const embeddingsMap = new Map(embeddingRows.map(row => [row.id, row]));
                    fallbackRows = fallbackRows.map(r => ({
                      ...r,
                      embedding_blob: embeddingsMap.get(r.id)?.embedding_blob ?? null,
                      embedding: embeddingsMap.get(r.id)?.embedding ?? null,
                    })) as ReadCandidateRowWithEmbeddings[];
                  }
                  scored = await this.searchService.rankSemantic({
                    entityId: entityCacheKey,
                    queryVec,
                    candidateRows: fallbackRows as ReadCandidateRowWithEmbeddings[],
                    weight,
                    miniSearchScores,
                    populateCache,
                    limit: fallbackRows.length,
                    skipSort: true, // read() re-sorts after applying tier weights
                  });
                } else if (policy === 'keyword') {
                  // Fall back to keyword-only results from MiniSearch. When
                  // preFilterLimit was active, candidateRows was already
                  // narrowed to the pre-filtered IDs (§3.5); restrict this
                  // keyword call to that same set so a floor cannot resurrect
                  // a fact excluded by preFilterLimit.
                  //
                  // Active floors force full materialization here too, mirroring
                  // the JS-cosine path's `jsCosineNeedsTierSort` widening and
                  // the ordinary keyword fallback's `hasActiveFloors` widening:
                  // selectWithFloors can only reserve a starved entity's rows
                  // if they survive this keyword call's oversampling limit, and
                  // a pre-truncated top-K is exactly the starved window the
                  // floor exists to correct.
                  const hasActiveFloorsKeywordFallback = sanitizedTierFloors !== undefined &&
                    Object.values(sanitizedTierFloors).some(f => f > 0);
                  const keywordOversampledLimit = hasActiveFloorsKeywordFallback
                    ? Number.MAX_SAFE_INTEGER
                    : padLimit(Math.max(maxResults * 2, maxResults + 50));
                  const preFilteredIds = effectivePreFilterLimit !== undefined
                    ? new Set((candidateRows as ReadCandidateRowMetadata[]).map(r => r.id))
                    : undefined;
                  const keywordResults = await this.searchService.searchKeyword(trimmedQuery, scoredEntityIds, keywordOversampledLimit);
                  const topResults = preFilteredIds === undefined
                    ? keywordResults
                    : keywordResults.filter(r => preFilteredIds.has(r.id));
                  const topResultIds = new Set(topResults.map(r => r.id));
                  const candidateMap = new Map(candidateRows.filter(r => topResultIds.has(r.id)).map(row => [row.id, row]));
                  scored = topResults.map(result => {
                    const metadata = candidateMap.get(result.id);
                    const entityForScore = metadata?.entity_id
                      ?? (result as unknown as { entity_id: string }).entity_id
                      ?? '';
                    return {
                      id: result.id,
                      entity_id: entityForScore,
                      score: result.score ?? 0,
                      access_count: metadata?.access_count ?? null,
                      updated_at: metadata?.updated_at ?? null,
                    };
                  });
                } else {
                  // policy === 'empty'
                  scored = [];
                }

                if (this.options.propagateRankerFailureToRetrievalFallback) {
                  const mirrored = new Error('Vector ranker failed, falling back', {
                    cause: this._sanitizeRankerError(rankerErr),
                  });
                  pendingRankerFallbackError = mirrored;
                }
              }
            } else {
              // Use in-process JS cosine similarity
              // At this point candidateRows must have embeddings (we fetched them because vectorRanker is not configured)
              // Materialize all candidates only when tier weights will actually change ranking —
              // i.e., at least one entity has a weight other than 1. A no-op weights object
              // (all values === 1, or empty after sanitization) preserves the hot-path behavior.
              // Active floors force materialization too: selectWithFloors can only reserve a
              // starved entity's rows if they survive the ranker's own limit, and a pre-truncated
              // top-K is exactly the starved window the floor exists to correct.
              const jsCosineNeedsTierSort = (sanitizedTierWeights !== undefined &&
                Object.values(sanitizedTierWeights).some(w => w !== 1)) ||
                (sanitizedTierFloors !== undefined &&
                  Object.values(sanitizedTierFloors).some(f => f > 0));
              scored = await this.searchService.rankSemantic({
                entityId: entityCacheKey,
                queryVec,
                candidateRows: candidateRows as ReadCandidateRowWithEmbeddings[],
                weight,
                miniSearchScores,
                populateCache,
                limit: jsCosineNeedsTierSort ? candidateRows.length : maxResults,
                skipSort: jsCosineNeedsTierSort, // read() re-sorts after applying tier weights
              });
            }

            if (excludedPad > 0) scored = scored.filter((s) => !excludedIds.has(s.id));

            if (scored.length > 0) {
              // Apply tier weights before global sort and slice
              scored = scored.map(row => ({
                ...row,
                score: applyTierWeight(row.score, row.entity_id, sanitizedTierWeights),
              }));

              // Re-apply tie-break sorting after tier-weight application (applies to all paths including
              // vectorRankerFallback='keyword': applyTierWeight mutates scores so MiniSearch ordering is no longer valid)
              this._tieBreakSort(scored);

              // Phase 2: fetch full rows only for the top results
              const selectedScored = selectWithFloors(scored, sanitizedTierFloors, maxResults);
              const topIds = selectedScored.map(s => s.id);

              // Capture scores for exposure in metadata
              if (exposeMetadata && trimmedQuery) {
                scoreByFactId = new Map(selectedScored.map(s => [s.id, Number.isFinite(s.score) ? s.score : 0]));
              }

              if (topIds.length > 0) {
                const facts2 = await this._hydrateFactsByIds(topIds, entityIds);

                // Hydration can return fewer rows than ranked IDs when rows were concurrently
                // soft-deleted or filtered by deleted_at before phase 2 hydration completes.
                if (facts2.length < topIds.length) {
                  const hydrationById = new Set(facts2.map(f => f.id));
                  const missingIds = topIds.filter(id => !hydrationById.has(id));
                  const missingCount = missingIds.length;
                  const sample = missingIds.slice(0, 5);
                  const sampleSuffix = sample.length > 0
                    ? ` Missing ID sample: ${sample.join(', ')}${missingIds.length > sample.length ? ', ...' : ''}.`
                    : '';
                  const error = new Error(
                    `Phase 2 fact hydration returned ${missingCount} fewer row(s) than ranked IDs. ` +
                    `Rows may have been concurrently soft-deleted or filtered by deleted_at during hydration, ` +
                    `or vector ranker output may include IDs that do not exist in requested entities.` +
                    sampleSuffix
                  );
                  this.options.onRetrievalFallback?.(error);
                }
                facts = facts2;
              }
              // Ranker path completed — notify of any prior fallback now that hydration is done.
              // Fires outside the topIds.length>0 guard since scored.length>0 && maxResults>0
              // means topIds is always non-empty here, but the notification is harmless either way.
              if (pendingRankerFallbackError) {
                this.options.onRetrievalFallback?.(pendingRankerFallbackError);
                pendingRankerFallbackError = undefined;
              }
              usedEmbed = true;
            } else {
              // Empty scored results (ranker returned no matches)
              if (pendingRankerFallbackError) {
                this.options.onRetrievalFallback?.(pendingRankerFallbackError);
                pendingRankerFallbackError = undefined;
              }
              usedEmbed = true;
            }
          } // closes the candidateRows !== null else block
        } catch (err) {
          // `err instanceof Error` invokes the getPrototypeOf trap on err.
          // A hostile Proxy (e.g. from a VectorRanker plugin or a wrapped
          // inner-call result) whose trap rejects must not throw out of
          // this catch — it would tear down the entire retrieval operation.
          let isErrorLike = false;
          try {
            isErrorLike = err instanceof Error;
          } catch {
            // hostile Proxy — fall through
          }
          // Narrowed view: only valid when `isErrorLike` is true (guaranteed
          // by the try/catch above). Cast captures that runtime invariant
          // for the typechecker; the runtime is already proven correct.
          // `String(err)` invokes the `toString` / `Symbol.toPrimitive` trap
          // on err — delegate to the hardened `safeErrorToString` helper
          // so a hostile Proxy whose trap rejects cannot escape this catch.
          const error = isErrorLike ? (err as Error) : new Error(safeErrorToString(err));
          if (rankerShouldRethrow) {
            throw error;
          }
          // If Phase 2 failed and there's a pending ranker error, include it as cause
          if (pendingRankerFallbackError) {
            try {
              (error as any).cause = pendingRankerFallbackError;
            } catch {
              // Hostile or frozen error object — the assignment threw, so the
              // ranker diagnostic would otherwise be silently dropped. Surface
              // it as its own fallback notification instead of losing it.
              this.options.onRetrievalFallback?.(pendingRankerFallbackError);
            }
            pendingRankerFallbackError = undefined;
          }
          // Always notify of Phase 2 errors (ranker error attached as cause if present)
          this.options.onRetrievalFallback?.(error);
        }
      }

      if (!usedEmbed && scoredEntityIds.length > 0) {
        // embed absent or threw — fall back to MiniSearch with tier weight application.
        // Active floors force full materialization: selectWithFloors can only
        // reserve a starved entity's rows if they survive the keyword
        // oversampling limit, and a pre-truncated top-K is exactly the starved
        // window the floor exists to correct. Mirrors the JS-cosine path's
        // `jsCosineNeedsTierSort` widening.
        const hasActiveFloors = sanitizedTierFloors !== undefined &&
          Object.values(sanitizedTierFloors).some(f => f > 0);
        const fallbackOversampledLimit = hasActiveFloors
          ? Number.MAX_SAFE_INTEGER
          : padLimit(Math.max(maxResults * 2, maxResults + 50));
        const results = (await this.searchService
          .searchKeyword(trimmedQuery, scoredEntityIds, fallbackOversampledLimit))
          .filter((r) => !excludedIds.has(r.id));
        const candidates = results.map(r => ({
          id: r.id,
          entity_id: r.entity_id,
          score: applyTierWeight(r.score ?? 0, r.entity_id, sanitizedTierWeights),
          updated_at: null as number | null,
          access_count: null as number | null,
        }));
        this._tieBreakSort(candidates);
        const topCandidates = selectWithFloors(candidates, sanitizedTierFloors, maxResults);
        const topIds = topCandidates.map(c => c.id);
        if (topIds.length > 0) {
          facts = await this._hydrateFactsByIds(topIds, entityIds);
          if (exposeMetadata) {
            scoreByFactId = new Map(topCandidates.map(c => [c.id, Number.isFinite(c.score) ? c.score : 0]));
          }
        }
      }

      facts = applyBudget(facts);

      if (facts.length > 0) {
        const ids = facts.map(f => f.id);
        const now = Date.now();
        await this.entryRepo.trackAccess(ids, now);
      }
    } else {
      // Empty query: use global recency ordering, ignore tier weights.
      // Pass `excludeDrafts` opts only when true; the default path keeps its
      // 2-arg call signature for callers that prefer the strict form.
      facts = await this.entryRepo.findRecentByEntityIds(entityIds, maxResults, undefined, {
        ...(excludeDrafts ? { excludeDrafts: true } : {}),
        live: { mode: liveMode, t: liveAt },
      });
      facts = applyBudget(facts);
    }

    const eventsLimit = Math.min(10 * entityIds.length, 100);
    const [tasks, events] = await Promise.all([
      this.taskRepo.findAllPending(entityIds as string[], entityIds.length === 1 ? undefined : Math.min(20 * entityIds.length, 200)),
      entityIds.length === 1
        ? this.eventRepo.getRecent(entityIds[0], eventsLimit)
        : this.eventRepo.getRecentForEntities(entityIds as string[], eventsLimit),
    ]);

    // Build factScores from captured scores
    let factScores: Record<string, number> | undefined;
    if (exposeMetadata && trimmedQuery && scoreByFactId) {
      factScores = Object.fromEntries(facts.map(fact => [fact.id, scoreByFactId!.get(fact.id) ?? 0]));
    }

    const bundle: MemoryBundle = { facts, tasks, events: events.reverse(), edges: [] };
    if (options?.sources) bundle.sources = await this._readSources(entityIds, options.sources);

    if (exposeMetadata) {
      bundle.metadata = { query, entityIds };
      if (sanitizedTierWeights && Object.keys(sanitizedTierWeights).length > 0) bundle.metadata.tierWeights = sanitizedTierWeights;
      if (sanitizedTierFloors && Object.keys(sanitizedTierFloors).length > 0) bundle.metadata.tierFloors = sanitizedTierFloors;
      if (factScores && Object.keys(factScores).length > 0) bundle.factScores = factScores;
    }

    return bundle;
  }

  /**
   * The `sources` group (spec source-store section 7). One search per entity,
   * so ranking and caps never cross entities. No model call anywhere.
   * `charBudget` is per entity: windows are cut in rank order against the
   * entity's remaining budget, and once it is spent lower-ranked hits are not returned.
   */
  private async _readSources(
    entityIds: readonly string[],
    opt: NonNullable<ReadOptions['sources']>,
  ): Promise<SourcePassage[]> {
    const pos = (v: unknown, d: number): number =>
      typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.floor(v) : d;
    const maxPassages = pos(opt.maxPassages, DEFAULT_SOURCE_PASSAGES);
    const charBudget = pos(opt.charBudget, DEFAULT_SOURCE_CHAR_BUDGET);
    assertSourcesQuery(opt);
    const query = opt.query as string;
    const terms = queryTerms(query);
    const out: SourcePassage[] = [];
    for (const entityId of entityIds) {
      const hits = await this.searchService.searchPassages(query, entityId, maxPassages);
      let remaining = charBudget; // per entity: this entity's windows together never exceed charBudget
      for (const h of hits) {
        if (remaining <= 0) break;
        const w = windowPassage(h.text, terms, remaining);
        if (w.end === w.start) continue; // budget 1 on an astral boundary: nothing surrogate-safe to show
        remaining -= w.end - w.start;
        out.push({
          entityId, sourceRef: h.source_ref, sourceHash: h.source_hash, seq: h.seq,
          startOffset: h.start_offset + w.start, endOffset: h.start_offset + w.end,
          truncated: w.truncated, text: h.text.slice(w.start, w.end),
        });
      }
    }
    return out;
  }

  /**
   * Returns entity IDs that will participate in scored retrieval.
   * Excludes zero-weight entities unless includeZeroWeightEntities is true.
   */
  private _filterScoredEntities(
    entityIds: readonly string[],
    sanitizedTierWeights: Record<string, number> | undefined,
    includeZeroWeightEntities?: boolean,
  ): string[] {
    return entityIds.filter(id => {
      const w = sanitizedTierWeights?.[id] ?? 1;
      return includeZeroWeightEntities === true || w !== 0;
    });
  }

  /**
   * Stable tie-break sort: score desc → access_count desc → updated_at desc → id asc.
   */
  private _tieBreakSort<T extends { id: string; score: number; updated_at?: number | null; access_count?: number | null }>(items: T[]): void {
    items.sort((a, b) => this._compareScoredRows(a, b));
  }

  private _withoutIds<T extends { id: string }>(rows: T[], excludeIds: ReadonlySet<string>): T[] {
    return excludeIds.size === 0 ? rows : rows.filter((row) => !excludeIds.has(row.id));
  }

  /**
   * Comparator for score + deterministic tie-break fields.
   * Negative return means "a ranks ahead of b" for descending score order.
   */
  private _compareScoredRows(
    a: { id: string; score: number; updated_at?: number | null; access_count?: number | null },
    b: { id: string; score: number; updated_at?: number | null; access_count?: number | null },
  ): number {
    const scoreDiff = b.score - a.score;
    // isNaN guard: -Infinity - (-Infinity) = NaN; fall through to tie-break
    if (!Number.isNaN(scoreDiff) && scoreDiff !== 0) return scoreDiff;
    const accessCountDiff = (b.access_count ?? 0) - (a.access_count ?? 0);
    if (accessCountDiff !== 0) return accessCountDiff;
    const updatedAtDiff = (b.updated_at ?? 0) - (a.updated_at ?? 0);
    if (updatedAtDiff !== 0) return updatedAtDiff;
    return a.id.localeCompare(b.id);
  }

  /**
   * Hydrate full facts by ID. Pass scopedEntityIds to restrict to requested namespaces in SQL
   * (defense-in-depth against a rogue VectorRanker returning cross-entity IDs).
   */
  private async _hydrateFactsByIds(ids: readonly string[], scopedEntityIds?: readonly string[], tx?: SQLiteAdapter): Promise<WikiFact[]> {
    return this.entryRepo.findByIds(ids, scopedEntityIds, tx);
  }

  private _sanitizeRankerError(err: unknown): Error {
    return sanitizeRankerError(err, this.options.sanitizeRankerErrors);
  }

  /**
   * Delegate semantic ranking to the injected VectorRanker.
   * Caller should pass an oversampledLimit to preserve recall after re-ranking.
   * Returns scored results ready for hybrid blending and tie-break sorting.
   */
  private async _rankWithVectorRanker(args: {
    entityId: string;
    queryVec: Float32Array | number[];
    candidateIds: readonly string[] | undefined;
    candidateRows: ReadCandidateRowMetadata[];
    weight: number | undefined;
    miniSearchScores: Map<string, number> | undefined;
    limit: number;
  }): Promise<Array<{ id: string; entity_id: string; score: number }>> {
    const { entityId, candidateIds, candidateRows, weight, miniSearchScores, limit } = args;

    const ranker = this.options.vectorRanker;
    if (!ranker) {
      throw new Error('vectorRanker not configured');
    }

    const queryVecCopy = args.queryVec instanceof Float32Array
      ? args.queryVec.slice()
      : Array.from(args.queryVec);

    const rankerResults = await ranker.rankBySimilarity({
      entityId,
      queryVec: queryVecCopy,
      candidateIds,
      limit,
    });

    // Normalize ranker output: filter to allowed ids, drop non-finite scores, deduplicate
    // Stop collecting once limit valid results are found to protect against huge result sets
    const allowedIds = new Set(candidateRows.map(row => row.id));
    const seen = new Set<string>();
    const normalized: typeof rankerResults = [];

    for (const r of rankerResults) {
      if (normalized.length >= limit) break; // Early termination once limit reached
      if (seen.has(r.id)) continue;
      if (allowedIds && !allowedIds.has(r.id)) continue;
      if (!Number.isFinite(r.semanticScore)) continue;
      seen.add(r.id);
      normalized.push(r);
    }

    const entityIdByCandidateId = new Map(candidateRows.map(row => [row.id, row.entity_id]));

    // Convert ranker results to scored format, applying hybrid blending if weight is set
    const scored = normalized.map(r => {
      let score = r.semanticScore;
      if (weight !== undefined) {
        // Hybrid blending: floor semantic score at 0 for predictable weighted sum (no upper clamp)
        const kwScore = miniSearchScores?.get(r.id) ?? 0;
        score = weight * Math.max(0, r.semanticScore) + (1 - weight) * kwScore;
      }
      return {
        id: r.id,
        entity_id: entityIdByCandidateId.get(r.id)!, // allowedIds filter above guarantees membership
        score,
      };
    });

    // Caller handles backfill, metadata attachment, tie-break sorting, and final slice
    return scored;
  }
}
