import type { SQLiteAdapter, WikiFact, EmbeddingMarkerKind } from '../types';
import { WikiGraphNodeOwnershipConflict } from '../types';
import { BaseRepository } from './BaseRepository';
import { OutboxRepository } from './OutboxRepository';
import { parseJsonArray, parseJsonObject } from './rowMappers';
import { reanchorRebuildFingerprint } from '../services/search/fts5Progress';
import { liveAtSql, type LiveMode } from '../utils/temporal';
import { isStaleAfter, deriveTrustTier } from '@equationalapplications/core-okf';
import { ENGINE_ACTOR } from '../utils/engineDefaults';
import { parseStoredSourcePointer, serializeSourcePointer } from '../utils/sourcePointer';
import { parseStoredDerivedEvents, serializeDerivedEvents } from '../utils/derivedEvents';

/** Subset of temporal columns that {@link EntryRepository.setTemporal} may write (spec 2026-09-29 §4.3). */
export type TemporalFields = {
  valid_from?: number | null;
  valid_to?: number | null;
  superseded_by?: string | null;
  superseded_at?: number | null;
  prior_valid_to?: number | null;
};

/** Lightweight projection used by TemporalService for supersession chain walks. */
export type TemporalRow = {
  id: string;
  entity_id: string;
  source_type: WikiFact['source_type'];
  deleted_at: number | null;
  created_at: number;
  valid_from: number | null;
  valid_to: number | null;
  superseded_by: string | null;
  prior_valid_to: number | null;
};

export type EntryRowMetadata = {
  id: string;
  entity_id: string;
  updated_at: number | null;
  access_count: number | null;
};

export type EntryRowWithEmbeddings = EntryRowMetadata & {
  embedding_blob: Uint8Array | null;
  embedding: string | null;
};

/**
 * One row of the reembed candidate scan. `findAllForReembed` does `SELECT *`,
 * so the marker columns come back at runtime; naming them here makes that
 * dependency visible to the compiler instead of hiding it behind a cast in
 * MaintenanceService.runReembed (spec §4.4).
 */
export type ReembedCandidateRow = WikiFact & {
  embedding_blob?: Uint8Array | null;
  embedding_failed_at?: number | null;
  embedding_failure_kind?: string | null;
  embedding_attempts?: number | null;
};

function mapRowToFact(row: any): WikiFact {
  const tags: string[] = (() => {
    if (Array.isArray(row.tags)) return row.tags;
    try { const p = JSON.parse(row.tags as string); if (Array.isArray(p)) return p; } catch {}
    return [];
  })();

  const okf_verified = parseJsonArray<NonNullable<WikiFact['okf_verified']>[number]>(row.okf_verified, []);
  // Hydrate per spec §2.7 + §5.3: surface isStale/trustTier so hosts don't have to
  // re-call the core-okf helpers. Sampled once per row rather than once per call
  // because `now` here means "as of this hydration" — using a stable per-call
  // value would shift staleness while we're mapping sibling rows in the same
  // read. Date.now() is cheap enough that per-row sampling is fine.
  const now = Date.now();
  const staleAfterRaw = row.stale_after != null ? Number(row.stale_after) : null;
  // §B3: the pair's raw half, read before the isStale hydration below so the
  // §B3 read rule can see it.
  const staleAfterRawText = row.stale_after_raw != null ? String(row.stale_after_raw) : null;
  const sourcePointer = parseStoredSourcePointer(row.source_pointer);
  const derivedEvents = parseStoredDerivedEvents(row.derived_events);
  // §B11 currency: with a generated_by on the row, only verifications at or
  // after the row's last rewrite are current — sourced from the row itself,
  // never Date.now(). Without one, every event counts (v0.2 sticky rule, R2).
  const generatedAt = row.generated_by != null ? Number(row.updated_at) : null;
  const okfExtra = parseJsonObject<Record<string, unknown>>(row.okf_extra);

  const mapped = {
    id: row.id,
    entity_id: row.entity_id,
    title: row.title,
    body: row.body,
    tags,
    confidence: row.confidence,
    source_type: row.source_type,
    source_hash: row.source_hash ?? null,
    source_ref: row.source_ref ?? null,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    last_accessed_at: (row.last_accessed_at === null || row.last_accessed_at === undefined)
      ? null
      : Number(row.last_accessed_at),
    deleted_at: row.deleted_at != null ? Number(row.deleted_at) : null,
    access_count: Number(row.access_count ?? 0),
    okf_type: row.okf_type ?? null,
    // OKF v0.2
    lifecycle_status: (row.lifecycle_status ?? 'stable') as WikiFact['lifecycle_status'],
    stale_after: staleAfterRaw,
    generated_by: row.generated_by ?? null,
    okf_sources: parseJsonArray<NonNullable<WikiFact['okf_sources']>[number]>(row.okf_sources, []),
    okf_verified,
    okf_usage_window: parseJsonObject<NonNullable<WikiFact['okf_usage_window']>>(row.okf_usage_window),
    last_verified_at: row.last_verified_at != null ? Number(row.last_verified_at) : null,
    last_verified_by: row.last_verified_by ?? null,
    // Spec §2.7 + §5.3: hydrate so read() consumers don't re-call the
    // helpers. §B3 read rule (refinement 37): a stored raw value means the
    // wire value never parsed, so it is stale — never fresh (§5.5) — even
    // beside an epoch column the writers would not have paired with it.
    isStale: staleAfterRawText != null ? true : isStaleAfter(staleAfterRaw, now),
    trustTier: deriveTrustTier(okf_verified, generatedAt),
    // v0.3 columns (specs/okf-v03 §F): keys appear only when set — same
    // rationale as the temporal fields below (existing deep-equality
    // assertions and host snapshots stay unchanged; NULL = nothing to
    // preserve). A malformed stored okf_extra reads as absent without
    // throwing (parseJsonObject).
    ...(staleAfterRawText != null ? { stale_after_raw: staleAfterRawText } : {}),
    ...(okfExtra ? { okf_extra: okfExtra } : {}),
    // Temporal (spec 2026-09-29 §4, §10.8): keys appear only when set so
    // existing deep-equality assertions and host snapshots are unchanged.
    ...(row.valid_from != null ? { valid_from: Number(row.valid_from) } : {}),
    ...(row.valid_to != null ? { valid_to: Number(row.valid_to) } : {}),
    ...(row.superseded_by != null ? { superseded_by: String(row.superseded_by) } : {}),
    ...(row.superseded_at != null ? { superseded_at: Number(row.superseded_at) } : {}),
    ...(row.prior_valid_to != null ? { prior_valid_to: Number(row.prior_valid_to) } : {}),
    // Source pointer (specs/source-pointers): key appears only when non-null,
    // same temporal-fields pattern. Tolerant read: a malformed stored value
    // reads as null without throwing (test 1).
    ...(sourcePointer ? { source_pointer: sourcePointer } : {}),
    // derived_events (specs/inplace-update-provenance §5): present only when
    // non-empty; a malformed stored value reads as absent without throwing.
    ...(derivedEvents ? { derived_events: derivedEvents } : {}),
  };
  return mapped as WikiFact;
}

function normalizeEmbeddingBlobValue(blob: unknown): Uint8Array | null {
  if (blob instanceof Uint8Array) return blob;
  if (blob !== null && blob !== undefined && typeof blob === 'object') {
    const obj = blob as Record<string, unknown>;
    if (obj['type'] === 'Buffer' && Array.isArray(obj['data'])) {
      return new Uint8Array(obj['data'] as number[]);
    }
    const entries = Object.keys(obj);
    if (entries.length > 0 && entries.every((k) => /^\d+$/.test(k))) {
      const len = entries.length;
      const arr = new Uint8Array(len);
      for (let i = 0; i < len; i++) arr[i] = (obj[String(i)] as number) ?? 0;
      return arr;
    }
  }
  return null;
}

/** Mapper that preserves embedding_blob for export/import round-tripping. */
function mapRowToFactWithBlobs(row: any): WikiFact {
  const base = mapRowToFact(row);
  const embeddingBlob = normalizeEmbeddingBlobValue(row.embedding_blob);
  return embeddingBlob ? { ...base, embedding_blob: embeddingBlob } : base;
}


export class EntryRepository extends BaseRepository {
  /**
   * Column list and liveness predicate shared by findMiniSearchRows and
   * findMiniSearchRowsByIds, so the full rebuild and the incremental read
   * can never drift apart (spec 2026-09-28 §4.4: both must produce
   * identical documents).
   */
  private static readonly MINI_SEARCH_COLUMNS = 'id, entity_id, title, body, tags';
  private static readonly MINI_SEARCH_LIVE_WHERE = 'WHERE deleted_at IS NULL';

  private chunkSize = 500;

  constructor(db: SQLiteAdapter, prefix: string, private outbox: OutboxRepository) {
    super(db, prefix);
  }

  /** Whether the entity has any non-deleted row (librarian gate: keyword ranking over zero facts is trivially empty). */
  async hasLiveEntry(entityId: string, tx?: SQLiteAdapter): Promise<boolean> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ one: number }>(
      `SELECT 1 AS one FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL LIMIT 1`,
      [entityId],
    );
    return row != null;
  }

  /**
   * Fetch facts by IDs, optionally scoped to entity IDs.
   * Returns facts in the order of the input IDs (first match wins).
   */
  async findByIds(
    ids: readonly string[],
    scopedEntityIds?: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    const rows: any[] = [];
    const entityClause = scopedEntityIds && scopedEntityIds.length > 0
      ? ` AND entity_id IN (${scopedEntityIds.map(() => '?').join(',')})`
      : '';
    const entityParams = scopedEntityIds ?? [];

    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const chunkRows = await executor.getAllAsync<any>(
        `SELECT * FROM ${this.prefix}entries WHERE id IN (${placeholders})${entityClause} AND deleted_at IS NULL`,
        [...chunk, ...entityParams],
      );
      rows.push(...chunkRows);
    }

    const byId = new Map(rows.map(r => [r.id, r]));
    return ids
      .map(id => byId.get(id))
      .filter((r): r is any => r !== undefined)
      .map(mapRowToFact);
  }

  /**
   * Upsert a WikiFact. Nullable fields set to null when fact value is null.
   * Returns { changes, lastInsertRowId }.
   * `tx` is REQUIRED to ensure atomic outbox staging.
   *
   * OKF metadata discipline (spec §2.5 + DAO checklist §8): content writes
   * MUST NOT silently overwrite OKF metadata that a caller didn't supply. The
   * previous CASE WHEN IS NULL guards around `lifecycle_status`, etc. were
   * dead because the bind always supplied a non-null value (notably
   * `fact.lifecycle_status ?? 'stable'`), so excluded.X was never NULL and
   * an UPDATE rewrote an existing `deprecated` row to `stable`. We now omit
   * these columns from the SET clause entirely — SQLite's ON CONFLICT UPDATE
   * leaves untouched columns at their existing row value, which is exactly
   * the preservation semantics we want for content writes. Callers that
   * intentionally want to overwrite OKF metadata should use
   * {@link upsertForImport} (always-replace semantics for that path).
   * New-row INSERTs still bind a value so the column is populated; if the
   * caller supplied nothing, the schema DEFAULT 'stable' applies when the
   * bind is bound as 'stable' explicitly here.
   *
   * Marker discipline (spec §4.1): a conflict carrying a real
   * `embedding_blob` clears the embedding failure markers, because the row now
   * HAS a valid embedding and a surviving marker would be a self-contradictory
   * diagnostic that inflates runReembed's permanentlyFailed counter. A conflict
   * with no blob leaves marker state alone, matching the "absent means don't
   * touch" semantics used for embedding_blob itself.
   *
   * Graph node ownership (spec §2.4 + §3, REQ-OWN-01 + REQ-GRAPH-01): entry
   * IDs share one database-wide namespace, so an ID stays owned by its
   * existing entity for as long as the row exists — soft deletion included.
   * The pre-write lookup already reads the existing row for OKF metadata; we
   * project `entity_id` off that same SELECT and reject the write before
   * any outbox payload construction when the stored owner differs from
   * `fact.entity_id`. Soft-deleted foreign rows keep their IDs reserved;
   * permanent reservation is NOT introduced, so a physically absent ID may
   * still be inserted under the requested entity. The ON CONFLICT UPDATE SET
   * clause carries a final `WHERE entries.entity_id = excluded.entity_id`
   * guard so the database itself refuses a cross-owner row overwrite even if
   * a future caller bypasses the pre-write check. When `runAsync` reports
   * 0 changes (a legitimate conflict-suppressed write, OR an adapter that
   * under-reports a permitted write) we re-read the stored owner; only a
   * foreign owner throws — this is local defensive behavior, not permission
   * for adapters to under-report. The thrown error is
   * `WikiGraphNodeOwnershipConflict` (no owner, node ID, or stored content
   * is disclosed). Upserts that pass both gates retain existing same-entity
   * update + resurrection semantics.
   *
   * §C2 content gate (specs/okf-v03): the ON CONFLICT SET computes one
   * `unchanged` predicate — null-safe `IS` over `title`, `body`, `tags`
   * (serialized) and `confidence` — and gates `updated_at` and `generated_by`
   * on it. A byte-identical re-upsert is a true no-op for exactly those two
   * columns (refinement 27), so a resync or replay can never falsely
   * de-current a human verification (§5.3); a real content change takes the
   * new instant and fills a NULL row actor from the caller (COALESCE — a
   * stored actor, foreign included, is never overwritten). Everything else
   * in the SET still runs and the outbox event still publishes.
   * Caller note (review T3-tail2 #2): `deleted_at` is NOT in the compared
   * set — a tombstone or resurrection over otherwise identical content
   * keeps the prior `updated_at`. Callers syncing by last-write-wins on
   * `updated_at` must consult `deleted_at` too (the plan's `hasChanged`
   * note says the same).
   * `upsertGraph` replays still advance `updated_at` (refinement 10: it
   * soft-deletes rows first; the DELETE-then-UPDATE outbox shape is kept).
   * §C5: pass `at` to share one instant between the write and a same-pass
   * verification event so the event reads current (`>=`, §A2).
   */
  async upsert(fact: WikiFact, tx: SQLiteAdapter, at?: number): Promise<{ changes: number; lastInsertRowId: number }> {
    const executor = this.getExecutor(tx);
    // §C5 shared write instant (specs/okf-v03 refinement 32): a write that
    // carries a same-pass verification reads the clock once at the write and
    // passes it as `at`, so the row's `updated_at` equals the event's `at`
    // and the `>=` currency test (§A2) reads the event current. Absent, the
    // repo binds its own clock read, as before.
    const now = typeof at === 'number' && Number.isFinite(at) ? at : Date.now();
    const tagsJson = JSON.stringify(fact.tags);
    const embeddingBlob = this.normalizeEmbeddingBlob(fact.embedding_blob);

    const existingRow = await executor.getFirstAsync<{
      id: string;
      entity_id: string;
      lifecycle_status: string;
      stale_after: number | null;
      generated_by: string | null;
      okf_sources: string | null;
      okf_verified: string | null;
      okf_usage_window: string | null;
      stale_after_raw: string | null;
      okf_extra: string | null;
      last_verified_at: number | null;
      last_verified_by: string | null;
      source_pointer: string | null;
      derived_events: string | null;
      title: string | null;
      body: string | null;
      tags: string | null;
      confidence: string | null;
      updated_at: number | string;
    }>(
      `SELECT id, entity_id, lifecycle_status, stale_after, generated_by,
              okf_sources, okf_verified, okf_usage_window,
              stale_after_raw, okf_extra,
              last_verified_at, last_verified_by, source_pointer, derived_events,
              title, body, tags, confidence, updated_at
         FROM ${this.prefix}entries WHERE id = ?`,
      [fact.id],
    );

    // Entry IDs share one global namespace, so an ID stays owned by its
    // existing entity for as long as the row exists — soft deletion included.
    // Reject here, before any write or outbox payload construction. This costs
    // one extra column on a SELECT the method already ran, not a new query.
    if (existingRow && existingRow.entity_id !== fact.entity_id) {
      throw new WikiGraphNodeOwnershipConflict();
    }

    const operation = fact.deleted_at ? 'DELETE' : (existingRow ? 'UPDATE' : 'INSERT');

    // JS mirror of the SQL `unchanged` predicate in the ON CONFLICT SET below
    // (§C2) — keep the two in exact sync. It decides which side of the gate
    // persisted, so the outbox payload can report the true persisted
    // `updated_at`/`generated_by` without a second query. The compared
    // columns are TEXT and round-trip byte-identically, so `===` matches SQL
    // `IS`; the `?? null` normalization matches IS's null-safety (a NULL
    // column must not phantom-bump). All four are NOT NULL in the live
    // schema today, so the null-safety is carried for the schema's sake.
    const unchanged = existingRow != null &&
      (existingRow.title ?? null) === (fact.title ?? null) &&
      (existingRow.body ?? null) === (fact.body ?? null) &&
      (existingRow.tags ?? null) === tagsJson &&
      (existingRow.confidence ?? null) === (fact.confidence ?? null);

    // §C2 content gate (specs/okf-v03): the SET computes one `unchanged`
    // predicate — null-safe `IS` (never `=`) over title, body, tags in its
    // serialized form, and confidence — and gates `updated_at` and
    // `generated_by` on it. A byte-identical re-upsert is a true no-op for
    // exactly those two columns (refinement 27), so a resync or replay can
    // never falsely de-current a human verification (§5.3); everything else
    // in the SET still runs and the outbox event still publishes. A real
    // content change takes the new instant and fills a NULL row actor from
    // the caller (COALESCE never overwrites a stored actor, foreign
    // included). `okf_type` and the source columns still update; the
    // compared set deliberately excludes them (refinement 9: provenance and
    // trust class, not the content a verifier read). Scope (refinement 10):
    // `upsertGraph` replays still advance `updated_at` — it soft-deletes its
    // rows first (a write that sets `updated_at` itself), so the host
    // DELETE-then-UPDATE outbox shape is unchanged, deliberately.
    const result = await executor.runAsync(
      `INSERT INTO ${this.prefix}entries (
        id, entity_id, title, body, tags, confidence, source_type,
        source_hash, source_ref, created_at, updated_at, last_accessed_at, access_count,
        deleted_at, embedding_blob, embedding, okf_type,
        lifecycle_status, stale_after, generated_by, last_verified_at, last_verified_by,
        okf_sources, okf_verified, okf_usage_window, stale_after_raw, okf_extra,
        source_pointer, derived_events
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        body = excluded.body,
        tags = excluded.tags,
        confidence = excluded.confidence,
        source_type = excluded.source_type,
        source_hash = excluded.source_hash,
        source_ref = excluded.source_ref,
        updated_at = CASE WHEN title IS excluded.title AND body IS excluded.body AND tags IS excluded.tags AND confidence IS excluded.confidence
                          THEN updated_at ELSE excluded.updated_at END,
        last_accessed_at = excluded.last_accessed_at,
        access_count = excluded.access_count,
        deleted_at = excluded.deleted_at,
        embedding_blob = CASE WHEN excluded.embedding_blob IS NULL THEN embedding_blob ELSE excluded.embedding_blob END,
        embedding = NULL,
        embedding_failed_at = CASE WHEN excluded.embedding_blob IS NOT NULL THEN NULL ELSE embedding_failed_at END,
        embedding_failure_kind = CASE WHEN excluded.embedding_blob IS NOT NULL THEN NULL ELSE embedding_failure_kind END,
        embedding_attempts = CASE WHEN excluded.embedding_blob IS NOT NULL THEN 0 ELSE embedding_attempts END,
        okf_type = excluded.okf_type,
        generated_by = CASE WHEN title IS excluded.title AND body IS excluded.body AND tags IS excluded.tags AND confidence IS excluded.confidence
                            THEN generated_by ELSE COALESCE(generated_by, excluded.generated_by) END,
        derived_events = CASE WHEN ? THEN excluded.derived_events ELSE derived_events END
      WHERE ${this.prefix}entries.entity_id = excluded.entity_id`,
      [
        fact.id,
        fact.entity_id,
        fact.title,
        fact.body,
        tagsJson,
        fact.confidence,
        fact.source_type,
        fact.source_hash,
        fact.source_ref,
        fact.created_at,
        now,
        fact.last_accessed_at === null ? null : fact.last_accessed_at,
        fact.access_count,
        fact.deleted_at ?? null,
        embeddingBlob ?? null,
        null,
        fact.okf_type ?? null,
        // OKF v0.2 metadata — bound for INSERT only; ON CONFLICT UPDATE
        // preserves the existing row values (these columns are intentionally
        // absent from the SET clause above) — with one exception:
        // `generated_by` IS in the SET, gated by the §C2 CASE (a real
        // content change fills a NULL row actor from this bind; a stored
        // actor is never overwritten).
        fact.lifecycle_status ?? 'stable',
        fact.stale_after ?? null,
        fact.generated_by ?? null,
        fact.last_verified_at ?? null,
        fact.last_verified_by ?? null,
        fact.okf_sources ? JSON.stringify(fact.okf_sources) : null,
        fact.okf_verified ? JSON.stringify(fact.okf_verified) : null,
        fact.okf_usage_window ? JSON.stringify(fact.okf_usage_window) : null,
        // v0.3 columns (specs/okf-v03 §B8, §C3) — same INSERT-only policy:
        // an in-place engine write preserves both; only upsertForImport
        // overwrites them.
        fact.stale_after_raw ?? null,
        fact.okf_extra ? JSON.stringify(fact.okf_extra) : null,
        serializeSourcePointer(fact.source_pointer),
        serializeDerivedEvents(fact.derived_events),
        // derived_events is writable on conflict (the librarian's in-place
        // UPDATE merges events into it), but only when the caller supplied the
        // key: an undefined key leaves a stored list untouched.
        fact.derived_events !== undefined ? 1 : 0,
      ],
    );

    // A suppressed conflict-update reports 0 (see the SQLiteAdapter contract).
    // A permitted write that an adapter under-reports as 0 also lands here, so
    // confirm ownership from the stored row rather than inferring it from the
    // count. A foreign owner rejects; a missing row means the adapter dropped
    // the write (impossible under real SQLite), so fail rather than publish an
    // outbox event for state that does not exist.
    if (result.changes === 0) {
      const stored = await tx.getFirstAsync<{ entity_id: string }>(
        `SELECT entity_id FROM ${this.prefix}entries WHERE id = ?`,
        [fact.id],
      );
      if (!stored) {
        throw new Error('Entry upsert reported no change and stored no row; the SQLiteAdapter did not perform the write');
      }
      if (stored.entity_id !== fact.entity_id) {
        throw new WikiGraphNodeOwnershipConflict();
      }
    }

    // Outbox payload mirrors what is actually persisted. On UPDATE, the SET
    // clause intentionally omits the OKF metadata columns — and source_pointer
    // (insert-only rule, specs/source-pointers §Writes) — so the prior row
    // values win. Re-read those columns from the stored row and overlay them
    // onto the caller-supplied payload before publishing (#90 review; the
    // stored pointer publishes instead of a fabricated null).
    const persistedOkf = existingRow
      ? {
          lifecycle_status: (existingRow.lifecycle_status ?? 'stable') as WikiFact['lifecycle_status'],
          stale_after: existingRow.stale_after != null ? Number(existingRow.stale_after) : null,
          generated_by: existingRow.generated_by ?? null,
          okf_sources: parseJsonArray<NonNullable<WikiFact['okf_sources']>[number]>(existingRow.okf_sources, []),
          okf_verified: parseJsonArray<NonNullable<WikiFact['okf_verified']>[number]>(existingRow.okf_verified, []),
          okf_usage_window: parseJsonObject<NonNullable<WikiFact['okf_usage_window']>>(existingRow.okf_usage_window),
          // Always report the stored values, null when the column is NULL
          // (review 2026-12-04) — same rule as TaskRepository's overlay: a
          // conditional spread leaves the caller's value in the payload when
          // the stored column is NULL, publishing state the row does not hold.
          stale_after_raw: existingRow.stale_after_raw,
          okf_extra: parseJsonObject<Record<string, unknown>>(existingRow.okf_extra),
          last_verified_at: existingRow.last_verified_at != null ? Number(existingRow.last_verified_at) : null,
          last_verified_by: existingRow.last_verified_by ?? null,
          source_pointer: parseStoredSourcePointer(existingRow.source_pointer),
          ...(fact.derived_events === undefined
            ? (() => {
                const stored = parseStoredDerivedEvents(existingRow.derived_events);
                return stored ? { derived_events: stored } : {};
              })()
            : {}),
        }
      : null;
    // §C2: the payload reports the PERSISTED `updated_at`/`generated_by` —
    // the values the gate wrote, not the caller's (the caller's
    // `fact.updated_at` is never bound; the repo owns the instant, and on
    // the unchanged branch the row kept its prior one). `unchanged` above is
    // the JS mirror of the SQL CASE, so these are exactly the persisted
    // values.
    const persistedUpdatedAt = existingRow && unchanged ? Number(existingRow.updated_at) : now;
    const persistedGeneratedBy = existingRow
      ? (unchanged ? (existingRow.generated_by ?? null) : (existingRow.generated_by ?? fact.generated_by ?? null))
      : (fact.generated_by ?? null);
    await this.outbox.push({
      entityId: fact.entity_id,
      tableName: 'entries',
      recordId: fact.id,
      operation,
      payload: { ...fact, ...(persistedOkf ?? {}), updated_at: persistedUpdatedAt, generated_by: persistedGeneratedBy },
    }, tx);

    return result;
  }

  /**
   * Normalize an embedding blob value to Uint8Array or null.
   */
  private normalizeEmbeddingBlob(blob: unknown): Uint8Array | null {
    return normalizeEmbeddingBlobValue(blob);
  }

  /**
   * Fetch existing rows by IDs and return id/entity_id/updated_at for import collision resolution.
   */
  async findExistingMetadataByIds(
    ids: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<Array<{ id: string; entity_id: string; updated_at: number; deleted_at: number | null }>> {
    const executor = this.getExecutor(tx);
    const rows: Array<{ id: string; entity_id: string; updated_at: number; deleted_at: number | null }> = [];
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const chunkRows = await executor.getAllAsync<any>(
        `SELECT id, entity_id, updated_at, deleted_at FROM ${this.prefix}entries WHERE id IN (${placeholders})`,
        chunk,
      );
      rows.push(...chunkRows.map((row) => ({
        id: row.id,
        entity_id: row.entity_id,
        updated_at: Number(row.updated_at),
        deleted_at: row.deleted_at == null ? null : Number(row.deleted_at),
      })));
    }
    return rows;
  }

  async findIdById(id: string, entityId: string, tx?: SQLiteAdapter): Promise<string | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries WHERE id = ? AND entity_id = ?`,
      [id, entityId],
    );
    return row?.id ?? null;
  }

  async findIdsBySource(
    entityId: string,
    sourceRef: string | null,
    sourceHash: string | null,
    tx?: SQLiteAdapter,
    includeDeleted = false,
  ): Promise<string[]> {
    const executor = this.getExecutor(tx);
    let sql = `SELECT id FROM ${this.prefix}entries WHERE entity_id = ?`;
    const args: unknown[] = [entityId];
    if (sourceRef !== null) {
      sql += ` AND source_ref = ?`;
      args.push(sourceRef);
    }
    if (sourceHash !== null) {
      sql += ` AND source_hash = ?`;
      args.push(sourceHash);
    }
    if (!includeDeleted) {
      sql += ` AND deleted_at IS NULL`;
    }
    const rows = await executor.getAllAsync<{ id: string }>(sql, args);
    return rows.map((row) => row.id);
  }

  async upsertForImport(
    fact: WikiFact,
    tx: SQLiteAdapter,
    sourcePointerPresent = false,
    derivedEventsPresent = false,
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const executor = this.getExecutor(tx);
    const tagsJson = JSON.stringify(fact.tags);
    const embeddingBlob = this.normalizeEmbeddingBlob(fact.embedding_blob);

    // Import is replace semantics: a re-imported fact whose OKF metadata
    // cleared (stale_after removed, generated_by removed, etc.) MUST overwrite
    // the prior row's value. The previous CASE WHEN IS NULL guards preserved
    // the old database values instead, so an "absent in dump" never cleared.
    // Direct `= excluded.X` ensures the dump is authoritative.
    //
    // WARNING: unlike `upsert`, this SQL re-parents a conflicting row
    // (`entity_id = excluded.entity_id`, no owner predicate). It is safe only
    // because ImportExportService skips foreign-owned IDs before calling it.
    // Do not model a new write path on this method; use `upsert`.
    // Source pointer (specs/source-pointers §Export, import, and OKF): a
    // static SET list cannot express "absent means untouched", so the import
    // path carries a per-row presence flag and the SET clause switches on it.
    // A pre-release dump (flag false) can neither null a stored pointer nor
    // emit a storm of false source_pointer_invalid reports — a deliberate
    // departure from the temporal replace semantics next to it, because a
    // pre-release dump is the exact case this rule exists for. No comments
    // inside the SQL template itself: everything in the backticks is SQL.
    const result = await executor.runAsync(
      `INSERT INTO ${this.prefix}entries (
        id, entity_id, title, body, tags, confidence, source_type,
        source_hash, source_ref, created_at, updated_at, last_accessed_at, access_count,
        deleted_at, embedding_blob, embedding, okf_type,
        lifecycle_status, stale_after, generated_by, last_verified_at, last_verified_by,
        okf_sources, okf_verified, okf_usage_window, stale_after_raw, okf_extra,
        source_pointer, derived_events
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        entity_id = excluded.entity_id,
        title = excluded.title,
        body = excluded.body,
        tags = excluded.tags,
        confidence = excluded.confidence,
        source_type = excluded.source_type,
        source_hash = excluded.source_hash,
        source_ref = excluded.source_ref,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        last_accessed_at = excluded.last_accessed_at,
        access_count = excluded.access_count,
        deleted_at = excluded.deleted_at,
        embedding_blob = excluded.embedding_blob,
        embedding = NULL,
        embedding_failed_at = CASE WHEN excluded.embedding_blob IS NOT NULL THEN NULL ELSE embedding_failed_at END,
        embedding_failure_kind = CASE WHEN excluded.embedding_blob IS NOT NULL THEN NULL ELSE embedding_failure_kind END,
        embedding_attempts = CASE WHEN excluded.embedding_blob IS NOT NULL THEN 0 ELSE embedding_attempts END,
        okf_type = excluded.okf_type,
        lifecycle_status = excluded.lifecycle_status,
        stale_after = excluded.stale_after,
        generated_by = excluded.generated_by,
        last_verified_at = excluded.last_verified_at,
        last_verified_by = excluded.last_verified_by,
        okf_sources = excluded.okf_sources,
        okf_verified = excluded.okf_verified,
        okf_usage_window = excluded.okf_usage_window,
        stale_after_raw = excluded.stale_after_raw,
        okf_extra = excluded.okf_extra,
        source_pointer = CASE WHEN ? THEN excluded.source_pointer ELSE source_pointer END,
        derived_events = CASE WHEN ? THEN excluded.derived_events ELSE derived_events END`,
      [
        fact.id,
        fact.entity_id,
        fact.title,
        fact.body,
        tagsJson,
        fact.confidence,
        fact.source_type,
        fact.source_hash,
        fact.source_ref,
        fact.created_at,
        fact.updated_at,
        fact.last_accessed_at === null ? null : fact.last_accessed_at,
        fact.access_count,
        fact.deleted_at ?? null,
        embeddingBlob ?? null,
        null,
        fact.okf_type ?? null,
        // Same NOT NULL DEFAULT note as in upsert above.
        fact.lifecycle_status ?? 'stable',
        fact.stale_after ?? null,
        fact.generated_by ?? null,
        fact.last_verified_at ?? null,
        fact.last_verified_by ?? null,
        fact.okf_sources ? JSON.stringify(fact.okf_sources) : null,
        fact.okf_verified ? JSON.stringify(fact.okf_verified) : null,
        fact.okf_usage_window ? JSON.stringify(fact.okf_usage_window) : null,
        // v0.3 columns (specs/okf-v03 §B8): bound for INSERT and overwritten
        // on conflict — the dump is authoritative here, same replace
        // semantics as the okf columns above. The engine's in-place `upsert`
        // keeps its INSERT-only policy for both (§C3).
        fact.stale_after_raw ?? null,
        fact.okf_extra ? JSON.stringify(fact.okf_extra) : null,
        serializeSourcePointer(fact.source_pointer),
        serializeDerivedEvents(fact.derived_events),
        // The presence flag binds to the SET clause's CASE, AFTER the INSERT
        // values above.
        sourcePointerPresent ? 1 : 0,
        // derived_events follows the same presence-flag pattern: a pre-v18
        // dump (no key) never nulls a stored list.
        derivedEventsPresent ? 1 : 0,
      ],
    );

    return result;
  }

  /**
   * Soft-delete a single entry by ID scoped to entityId. Sets deleted_at + updated_at.
   * `tx` is REQUIRED to ensure atomic outbox staging.
   */
  async softDelete(entryId: string, entityId: string, tx: SQLiteAdapter): Promise<{ changes: number }> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}entries SET deleted_at = ?, updated_at = ? WHERE id = ? AND entity_id = ? AND deleted_at IS NULL`,
      [now, now, entryId, entityId],
    );

    await this.outbox.push({
      entityId,
      tableName: 'entries',
      recordId: entryId,
      operation: 'DELETE',
      payload: { id: entryId, entity_id: entityId, deleted_at: now },
    }, tx);

    return result;
  }

  /**
   * Soft-delete entries by source_ref and/or source_hash within a transaction.
   * Stages a DELETE outbox entry for each row in the same transaction.
   * `tx` is REQUIRED.
   * Returns the number of rows deleted.
   */
  async softDeleteBySource(
    entityId: string,
    tx: SQLiteAdapter,
    sourceRef?: string | null,
    sourceHash?: string | null,
  ): Promise<number> {
    const executor = this.getExecutor(tx);
    const now = Date.now();

    let q = `UPDATE ${this.prefix}entries SET deleted_at = ?, updated_at = ? WHERE entity_id = ? AND deleted_at IS NULL`;
    const args: any[] = [now, now, entityId];
    if (sourceRef) {
      q += ` AND source_ref = ?`;
      args.push(sourceRef);
    }
    if (sourceHash) {
      q += ` AND source_hash = ?`;
      args.push(sourceHash);
    }

    // Build a separate SELECT query to get affected IDs before updating
    let selectQ = `SELECT id FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL`;
    const selectArgs: any[] = [entityId];
    if (sourceRef) {
      selectQ += ` AND source_ref = ?`;
      selectArgs.push(sourceRef);
    }
    if (sourceHash) {
      selectQ += ` AND source_hash = ?`;
      selectArgs.push(sourceHash);
    }

    const idsToDelete = await executor.getAllAsync<{ id: string }>(selectQ, selectArgs);

    const result = await executor.runAsync(q, args);

    for (const row of idsToDelete) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: row.id,
        operation: 'DELETE',
        payload: { id: row.id, entity_id: entityId, deleted_at: now },
      }, tx);
    }

    return result.changes;
  }

  /**
   * Shared JSON match predicate for an event id
   * (specs/forget-by-event-id §D1, widened by specs/inplace-update-provenance
   * §4): a row matches when its `source_pointer` names the event OR its
   * `derived_events` list contains it. Every JSON call sits under its own
   * `json_valid` guard: unguarded JSON functions RAISE on malformed text, and
   * three-valued logic forces evaluation of AND operands after a NULL-guarded
   * term — a two-term form is only as safe as the planner's term-splitting.
   * The `json_each` term additionally requires `json_type = 'array'` (a JSON
   * object or scalar would otherwise iterate its members). The event id binds
   * TWICE (pointer term, then derived_events term); use `eventMatchArgs`.
   * The tombstone guard (`deleted_at IS NULL`) is added per-method.
   */
  static readonly EVENT_MATCH_SQL = `((CASE WHEN json_valid(source_pointer)
    THEN json_type(source_pointer, '$.event_id') = 'text'
         AND json_extract(source_pointer, '$.event_id') = ?
    ELSE 0 END)
    OR
    (CASE WHEN json_valid(derived_events)
    THEN (CASE WHEN json_type(derived_events) = 'array'
          THEN EXISTS (SELECT 1 FROM json_each(derived_events) WHERE json_each.type = 'text' AND json_each.value = ?)
          ELSE 0 END)
    ELSE 0 END))`;

  /** Bind values for `EVENT_MATCH_SQL` after an `entity_id = ?` term: the event id twice. */
  static eventMatchArgs(entityId: string, eventId: string): [string, string, string] {
    return [entityId, eventId, eventId];
  }

  /** Old name kept as an alias (tests and external references). */
  static readonly POINTER_EVENT_MATCH_SQL = EntryRepository.EVENT_MATCH_SQL;

  /**
   * IDs of the entity's entries whose source_pointer names the event id or whose derived_events list contains it.
   * `includeDeleted = true` returns live + tombstoned rows (the forget
   * enumeration superset for index sync and the ledger backstop).
   */
  async findIdsByPointerEvent(
    entityId: string,
    eventId: string,
    tx?: SQLiteAdapter,
    includeDeleted = false,
  ): Promise<string[]> {
    const executor = this.getExecutor(tx);
    let sql = `SELECT id FROM ${this.prefix}entries WHERE entity_id = ? AND ${EntryRepository.POINTER_EVENT_MATCH_SQL}`;
    const args: unknown[] = EntryRepository.eventMatchArgs(entityId, eventId);
    if (!includeDeleted) sql += ` AND deleted_at IS NULL`;
    const rows = await executor.getAllAsync<{ id: string }>(sql, args);
    return rows.map((r) => r.id);
  }

  /** Live-row count for the event id — dry-run only (a real call is idempotent over tombstones). */
  async countLiveByPointerEvent(entityId: string, eventId: string, tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL AND ${EntryRepository.POINTER_EVENT_MATCH_SQL}`,
      EntryRepository.eventMatchArgs(entityId, eventId),
    );
    return row?.n ?? 0;
  }

  /**
   * Soft-delete the entity's entries whose source_pointer names the event id,
   * within a transaction. Stages a DELETE outbox entry for each row that
   * changed, in the same transaction (parity with softDeleteBySource — synced
   * replicas learn of the tombstones through the outbox). The `deleted_at
   * IS NULL` guard makes the call idempotent: already-tombstoned rows are
   * no-op hits and are not counted. `tx` is REQUIRED.
   * Returns the number of rows deleted.
   */
  async softDeleteByPointerEvent(entityId: string, eventId: string, tx: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const idsToDelete = await executor.getAllAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL AND ${EntryRepository.POINTER_EVENT_MATCH_SQL}`,
      EntryRepository.eventMatchArgs(entityId, eventId),
    );
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}entries SET deleted_at = ?, updated_at = ? WHERE entity_id = ? AND deleted_at IS NULL AND ${EntryRepository.POINTER_EVENT_MATCH_SQL}`,
      [now, now, ...EntryRepository.eventMatchArgs(entityId, eventId)],
    );
    for (const row of idsToDelete) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: row.id,
        operation: 'DELETE',
        payload: { id: row.id, entity_id: entityId, deleted_at: now },
      }, tx);
    }
    return result.changes;
  }

  /**
   * Fetch IDs + entity_ids of soft-deleted rows older than cutoff for a given entity.
   * Used by runPrune().
   */
  async getPrunableMetadata(
    entityId: string,
    cutoff: number,
    tx?: SQLiteAdapter,
    opts?: { noCutoff?: boolean },
  ): Promise<Array<{ id: string; entity_id: string }>> {
    const executor = this.getExecutor(tx);
    // noCutoff (erase): every soft-deleted row, no timestamp predicate — see
    // getDistinctEntityIds's softDeletedAll note.
    const cutoffPredicate = opts?.noCutoff ? '' : ' AND deleted_at <= ?';
    const args: unknown[] = opts?.noCutoff ? [entityId] : [entityId, cutoff];
    return executor.getAllAsync<{ id: string; entity_id: string }>(
      `SELECT id, entity_id FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NOT NULL${cutoffPredicate}`,
      args,
    );
  }

  /**
   * Fetch all non-deleted entries for an entity, ordered by updated_at DESC.
   * Used by _getFullBundle().
   */
  async findAllByEntityId(entityId: string, tx?: SQLiteAdapter, opts?: { includeDeleted?: boolean }): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    const live = opts?.includeDeleted ? '' : ' AND deleted_at IS NULL';
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries WHERE entity_id = ?${live} ORDER BY updated_at DESC`,
      [entityId],
    );
    return rows.map(mapRowToFact);
  }

  /**
   * Fetch live, mutable entries for an entity — everything heal is allowed to
   * downgrade or delete — oldest first, capped at `limit`, skipping anything
   * stamped inside the recheck cooldown (heal_checked_at > recheckCutoff).
   *
   * Oldest-first rather than newest-first: with a cooldown in place, newest-first
   * would keep re-selecting recently-touched facts every pass while older ones
   * wait indefinitely to even enter a batch.
   */
  async findHealCandidatesByEntityId(
    entityId: string,
    limit: number,
    recheckCutoff: number,
    tx?: SQLiteAdapter,
  ): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL AND source_type != 'immutable_document'
         AND ${liveAtSql('current')}
         AND (heal_checked_at IS NULL OR heal_checked_at <= ?)
       ORDER BY updated_at ASC LIMIT ?`,
      [entityId, now, now, recheckCutoff, limit],
    );
    return rows.map(mapRowToFact);
  }

  /**
   * Resolve search hits to document anchors. The MiniSearch index holds every
   * fact, not only immutable_document rows, so the source-type restriction has
   * to be applied here, after retrieval.
   */
  async findAnchorRowsByIds(
    entityId: string,
    ids: readonly string[],
    tx?: SQLiteAdapter,
    opts?: { withBody?: boolean },
  ): Promise<Array<{ id: string; title: string; source_ref: string | null; body?: string; lifecycle_status?: string }>> {
    if (ids.length === 0) return [];
    const executor = this.getExecutor(tx);
    // Bodies and status are read only for heal grounding (spec §6.3, rev 7);
    // the default projection is unchanged.
    const columns = opts?.withBody ? 'id, title, source_ref, body, lifecycle_status' : 'id, title, source_ref';
    const rows: Array<{ id: string; title: string; source_ref: string | null; body?: string; lifecycle_status?: string }> = [];
    // Chunked like every other multi-id read here. The current caller stays well
    // under SQLITE_MAX_VARIABLE_NUMBER, but that is a property of the caller,
    // not of this method.
    const now = Date.now();
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(', ');
      const chunkRows = await executor.getAllAsync<{ id: string; title: string; source_ref: string | null; body?: string; lifecycle_status?: string }>(
        `SELECT ${columns} FROM ${this.prefix}entries
         WHERE entity_id = ? AND deleted_at IS NULL
           AND source_type = 'immutable_document'
           AND ${liveAtSql('current')}
           AND id IN (${placeholders})`,
        [entityId, now, now, ...chunk],
      );
      rows.push(...chunkRows);
    }
    return rows;
  }

  /**
   * Fetch recent non-deleted entries for an entity (limited), ordered by updated_at DESC.
   * Used by MaintenanceService.doRunLibrarian().
   *
   * When `excludeSourceRef` is supplied, the WHERE clause filters out that
   * sourceRef BEFORE applying LIMIT. The caller in IngestionService is
   * `findRecentByEntityId(entityId, 500, tx)` — it discards same-sourceRef
   * rows after the read to build a cross-sourceRef title index. If those
   * rows are filtered out in SQL, the limit applies to usable rows only
   * and a re-ingest where the caller's sourceRef owns most recent facts
   * still leaves cross-sourceRef entries in the index.
   */
  async findRecentByEntityId(
    entityId: string,
    limit: number,
    tx?: SQLiteAdapter,
    excludeSourceRef?: string,
  ): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    // `IS NULL OR !=` keeps NULL-source_ref rows (e.g. librarian_inferred facts)
    // in the cross-sourceRef title index. The intent of `excludeSourceRef` is
    // "drop THIS sourceRef's rows"; NULL rows belong to neither the current
    // sourceRef nor the replacement set, and excluding them causes edges
    // targeting legacy/non-document facts to fail to resolve.
    const excludeClause = excludeSourceRef ? ` AND (source_ref IS NULL OR source_ref != ?)` : '';
    const args: unknown[] = excludeSourceRef ? [entityId, now, now, excludeSourceRef, limit] : [entityId, now, now, limit];
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL AND ${liveAtSql('current')}${excludeClause} ORDER BY updated_at DESC LIMIT ?`,
      args,
    );
    return rows.map(mapRowToFact);
  }

  /**
   * Fetch all non-deleted entries for an entity with embedding blobs preserved.
   * Used by ImportExportService for export/import round-tripping.
   */
  async findAllByEntityIdWithBlobs(entityId: string, tx?: SQLiteAdapter, opts?: { includeDeleted?: boolean }): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    const live = opts?.includeDeleted ? '' : ' AND deleted_at IS NULL';
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries WHERE entity_id = ?${live} ORDER BY updated_at DESC`,
      [entityId],
    );
    return rows.map(mapRowToFactWithBlobs);
  }

  /**
   * Count non-deleted entries for the given entities whose embedding_blob dimension
   * doesn't match queryVecLength. Used by read() to detect model-switch mismatches.
   */
  async countDimensionMismatched(
    entityIds: readonly string[],
    queryVecLength: number,
    tx?: SQLiteAdapter,
  ): Promise<number> {
    if (entityIds.length === 0) return 0;
    const executor = this.getExecutor(tx);
    const placeholders = entityIds.map(() => '?').join(',');
    const row = await executor.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${this.prefix}entries
       WHERE entity_id IN (${placeholders}) AND deleted_at IS NULL
         AND embedding_blob IS NOT NULL
         AND (CAST(length(embedding_blob) AS INTEGER) % 4 = 0)
         AND (CAST(length(embedding_blob) AS INTEGER) / 4) != ?`,
      [...entityIds, queryVecLength],
    );
    return row?.cnt ?? 0;
  }

  /**
   * Count non-deleted entries for entityId that are stale relative to targetDim
   * (either no blob or wrong dimension). Used by runReembed() per-entity skip logic.
   */
  async countStaleForEntity(entityId: string, targetDim: number, tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL
         AND (
           embedding_blob IS NULL
           OR (CAST(length(embedding_blob) AS INTEGER) / 4) != ?
         )`,
      [entityId, targetDim],
    );
    return row?.cnt ?? 0;
  }

  /**
   * Count non-deleted entries with stale or unconverted embeddings relative to `dim`.
   * Used by _reconcileEmbeddingDimension() to decide when to promote the pending
   * embedding_dimension value.
   */
  async countStaleEmbeddings(dim: number, tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${this.prefix}entries
       WHERE deleted_at IS NULL
         AND (
           (embedding_blob IS NOT NULL AND (CAST(length(embedding_blob) AS INTEGER) / 4) != ?)
           OR (embedding_blob IS NULL AND embedding IS NOT NULL)
         )`,
      [dim],
    );
    return row?.cnt ?? 0;
  }

  /**
   * Bulk delete pruned entries (already soft-deleted) by IDs.
   * Used by runPrune(). Returns total number of deleted rows.
   * `tx` is REQUIRED so outbox deletion events are staged atomically.
   */
  async bulkDeletePruned(
    entityId: string,
    cutoff: number,
    ids: string[],
    tx: SQLiteAdapter,
    opts: { keepUnconfirmedRemovals?: boolean; deletedIds?: string[]; noCutoff?: boolean } = {},
  ): Promise<number> {
    const executor = this.getExecutor(tx);
    // Spec durable-vector-removal §5.6.4: under a removal hook, never hard-delete
    // a fact whose vector-index removal is still owed.
    const guard = opts.keepUnconfirmedRemovals
      ? ` AND NOT EXISTS (SELECT 1 FROM ${this.prefix}vector_removals v WHERE v.fact_id = ${this.prefix}entries.id AND v.confirmed_at IS NULL)`
      : '';
    let totalChanges = 0;
    const chunkSize = 500;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      // RETURNING names exactly the rows this statement removed: not a row the
      // guard kept, and not a row that was already gone before it ran. deleted_at
      // rides along so the outbox payload stamps the row's real tombstone time —
      // never the sweep cutoff (erase sweeps with a max cutoff, and a payload
      // stamped Number.MAX_SAFE_INTEGER would be nonsense as a timestamp).
      const cutoffPredicate = opts.noCutoff ? '' : ' AND deleted_at <= ?';
      const delArgs: unknown[] = opts.noCutoff ? [entityId, ...chunk] : [entityId, cutoff, ...chunk];
      const deleted = (await executor.getAllAsync<{ id: string; deleted_at: number }>(
        `DELETE FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NOT NULL${cutoffPredicate} AND id IN (${placeholders})${guard} RETURNING id, deleted_at`,
        delArgs,
      )).map((r) => ({ id: r.id, deleted_at: typeof r.deleted_at === 'number' ? r.deleted_at : Number(r.deleted_at) }));
      totalChanges += deleted.length;
      opts.deletedIds?.push(...deleted.map((r) => r.id));
      // Stage outbox entries for permanently deleted records
      if (deleted.length > 0) {
        for (const row of deleted) {
          await this.outbox.push({
            entityId,
            tableName: 'entries',
            recordId: row.id,
            operation: 'DELETE',
            payload: { id: row.id, entity_id: entityId, deleted_at: row.deleted_at },
          }, tx);
        }
      }
    }
    // Spec #280 Change 3: an engine hard-delete never strands the FTS rebuild fingerprint.
    if (totalChanges > 0) await reanchorRebuildFingerprint(executor, this.prefix, ids);
    return totalChanges;
  }

  /**
   * Mark orphaned entries (never accessed, old) as deleted.
   * Used by MaintenanceService.doRunHeal().
   */
  async markOrphaned(
    entityId: string,
    orphanThreshold: number,
    tx: SQLiteAdapter,
  ): Promise<string[]> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const updatedRows = await executor.getAllAsync<{ id: string }>(
      `UPDATE ${this.prefix}entries
       SET deleted_at = ?, updated_at = ?
       WHERE entity_id = ? AND access_count = 0 AND created_at <= ? AND source_type != 'immutable_document' AND deleted_at IS NULL
       RETURNING id`,
      [now, now, entityId, orphanThreshold],
    );
    for (const row of updatedRows) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: row.id,
        operation: 'DELETE',
        payload: { id: row.id, entity_id: entityId, deleted_at: now },
      }, tx);
    }
    return updatedRows.map(r => r.id);
  }

  /**
   * Downgrade stale inferred entries to 'tentative'.
   * Used by MaintenanceService.doRunHeal().
   *
   * Returns the ids it downgraded so the caller can fold them into
   * {@link HealResult.downgraded} without double-counting a fact the model also
   * downgraded in the same pass.
   */
  async downgradeStaleInferred(
    entityId: string,
    staleThreshold: number,
    tx: SQLiteAdapter,
  ): Promise<string[]> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const eligibleRows = await executor.getAllAsync<{ id: string; generated_by: string | null }>(
      `SELECT id, generated_by FROM ${this.prefix}entries
       WHERE entity_id = ? AND confidence = 'inferred'
         AND (last_accessed_at <= ? OR (last_accessed_at IS NULL AND created_at <= ?))
         AND source_type != 'immutable_document' AND deleted_at IS NULL`,
      [entityId, staleThreshold, staleThreshold],
    );
    if (eligibleRows.length === 0) return [];
    // §C4 (specs/okf-v03, refinement 12): a downgrade changes content
    // (confidence is in the §C2 compared set) outside `upsert`, so it fills a
    // NULL row actor beside the `updated_at` bump — the same COALESCE rule as
    // §C1. A stored actor (explicit or imported foreign) is never overwritten.
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
       SET confidence = 'tentative', updated_at = ?, generated_by = COALESCE(generated_by, ?)
       WHERE entity_id = ? AND confidence = 'inferred' AND (last_accessed_at <= ? OR (last_accessed_at IS NULL AND created_at <= ?)) AND source_type != 'immutable_document' AND deleted_at IS NULL`,
      [now, ENGINE_ACTOR, entityId, staleThreshold, staleThreshold],
    );
    // §C4 mirror completeness (review 2026-12-04): the payload reports the
    // post-write actor — the COALESCE result (prior value or ENGINE_ACTOR),
    // matching what the UPDATE above persisted — so a host mirroring rows
    // from the outbox sees the row GAINED an actor. Without it the mirror
    // keeps reading the row by its old (absent) actor, the §5.3 back door
    // refinement 12 closed in the engine.
    for (const row of eligibleRows) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: row.id,
        operation: 'UPDATE',
        payload: { id: row.id, entity_id: entityId, confidence: 'tentative', updated_at: now, generated_by: row.generated_by ?? ENGINE_ACTOR },
      }, tx);
    }
    return eligibleRows.map(r => r.id);
  }

  /**
   * Downgrade specific entries to 'tentative' by IDs.
   * Used by MaintenanceService.doRunHeal().
   *
   * §C4 (specs/okf-v03, refinement 12): the same COALESCE stamp rule as
   * {@link downgradeStaleInferred}, and only rows whose confidence is not
   * already 'tentative' change — `RETURNING` scopes the staged outbox UPDATEs
   * to the rows actually written, so a repeated verdict against an
   * already-downgraded fact publishes nothing. The row write and its outbox
   * event are skipped; heal's `heal_downgraded` receipt still fires (the
   * model's verdict was applied — MaintenanceService owns the receipt).
   * Returns the ids that changed.
   */
  async downgradeByIds(
    ids: string[],
    entityId: string,
    tx: SQLiteAdapter,
  ): Promise<string[]> {
    if (ids.length === 0) return [];
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const placeholders = ids.map(() => '?').join(',');
    const changedRows = await executor.getAllAsync<{ id: string; generated_by: string | null }>(
      `UPDATE ${this.prefix}entries
       SET confidence = 'tentative', updated_at = ?, generated_by = COALESCE(generated_by, ?)
       WHERE id IN (${placeholders}) AND entity_id = ? AND confidence != 'tentative'
       RETURNING id, generated_by`,
      [now, ENGINE_ACTOR, ...ids, entityId],
    );
    // §C4 mirror completeness (review 2026-12-04): RETURNING gives the
    // post-UPDATE values, so the payload reports the COALESCE'd actor the
    // row actually carries now — same rule as {@link downgradeStaleInferred}.
    for (const row of changedRows) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: row.id,
        operation: 'UPDATE',
        payload: { id: row.id, entity_id: entityId, confidence: 'tentative', updated_at: now, generated_by: row.generated_by ?? ENGINE_ACTOR },
      }, tx);
    }
    return changedRows.map((r) => r.id);
  }

  /**
   * Soft-delete specific entries by IDs.
   * Used by MaintenanceService.doRunHeal().
   */
  async softDeleteByIds(
    ids: string[],
    entityId: string,
    tx: SQLiteAdapter,
  ): Promise<void> {
    if (ids.length === 0) return;
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const placeholders = ids.map(() => '?').join(',');
    // RETURNING: a row already soft-deleted keeps its deleted_at, so it gets no
    // outbox event carrying a deleted_at the row doesn't have.
    const updated = await executor.getAllAsync<{ id: string }>(
      `UPDATE ${this.prefix}entries SET deleted_at = ?, updated_at = ? WHERE id IN (${placeholders}) AND entity_id = ? AND deleted_at IS NULL RETURNING id`,
      [now, now, ...ids, entityId],
    );
    // Stage outbox entries for soft-deleted records
    for (const { id } of updated) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: id,
        operation: 'DELETE',
        payload: { id, entity_id: entityId, deleted_at: now },
      }, tx);
    }
  }

  /** Spec §4: write any subset of the five temporal columns. Absent key = untouched; null = clear. */
  async setTemporal(
    id: string,
    entityId: string,
    fields: TemporalFields,
    tx: SQLiteAdapter,
    opts?: { outbox?: boolean },
  ): Promise<number> {
    const keys = (['valid_from', 'valid_to', 'superseded_by', 'superseded_at', 'prior_valid_to'] as const).filter((k) => k in fields);
    if (keys.length === 0) return 0;
    const executor = this.getExecutor(tx);
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}entries SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ? AND entity_id = ?`,
      [...keys.map((k) => fields[k] ?? null), id, entityId],
    );
    if (result.changes > 0 && opts?.outbox !== false) {
      const payload: Record<string, unknown> = { id, entity_id: entityId };
      for (const k of keys) payload[k] = fields[k] ?? null;
      await this.outbox.push({ entityId, tableName: 'entries', recordId: id, operation: 'UPDATE', payload }, tx);
    }
    return result.changes;
  }

  async findTemporalRow(id: string, tx?: SQLiteAdapter): Promise<TemporalRow | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<any>(
      `SELECT id, entity_id, source_type, deleted_at, created_at, valid_from, valid_to, superseded_by, prior_valid_to
       FROM ${this.prefix}entries WHERE id = ?`,
      [id],
    );
    if (!row) return null;
    return {
      id: String(row.id),
      entity_id: String(row.entity_id),
      source_type: row.source_type,
      deleted_at: row.deleted_at != null ? Number(row.deleted_at) : null,
      created_at: Number(row.created_at),
      valid_from: row.valid_from != null ? Number(row.valid_from) : null,
      valid_to: row.valid_to != null ? Number(row.valid_to) : null,
      superseded_by: row.superseded_by != null ? String(row.superseded_by) : null,
      prior_valid_to: row.prior_valid_to != null ? Number(row.prior_valid_to) : null,
    };
  }

  /**
   * Ids of non-deleted facts NOT live at `t` (spec §4.2). In 'current' mode a
   * row with both validity columns NULL is always live, so the query is
   * restricted to rows that carry a validity column — served by the partial
   * entries_temporal_idx.
   */
  async findNonLiveIdsByEntityIds(
    entityIds: readonly string[],
    mode: LiveMode,
    t: number,
    tx?: SQLiteAdapter,
  ): Promise<Set<string>> {
    if (entityIds.length === 0) return new Set();
    const executor = this.getExecutor(tx);
    const placeholders = entityIds.map(() => '?').join(',');
    const temporalOnly = mode === 'current' ? ' AND (valid_from IS NOT NULL OR valid_to IS NOT NULL)' : '';
    const rows = await executor.getAllAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries
       WHERE entity_id IN (${placeholders}) AND deleted_at IS NULL${temporalOnly}
         AND NOT ${liveAtSql(mode)}`,
      [...entityIds, t, t],
    );
    return new Set(rows.map((r) => r.id));
  }

  /**
   * Depth-aware supersession walk for chain forget (spec forget-erasure §3).
   * Probes `maxDepth + 1` levels so a chain longer than the cap is detectable;
   * the returned ids are capped to `maxDepth` per direction (successors nearest first; predecessors are returned farthest-first).
   * No `deleted_at` filter: soft-deleted links still carry the chain.
   */
  async findSupersessionChainWalk(
    entityId: string,
    factId: string,
    maxDepth: number,
    tx?: SQLiteAdapter,
  ): Promise<{ ids: string[]; truncated: boolean }> {
    const { predecessors, successors } = await this.findSupersessionChainIds(entityId, factId, maxDepth + 1, tx);
    // Cap by row DEPTH, not row count: a node with more than `maxDepth` direct
    // predecessors (all depth 1) is a wide fan-in, not a chain longer than the
    // cap — counting rows would set `truncated` and drop reachable rows.
    const truncated = predecessors.some((r) => r.depth > maxDepth) || successors.some((r) => r.depth > maxDepth);
    // predecessors are ordered farthest-first (ORDER BY depth DESC), so the nearest are at the end.
    const pred = predecessors.filter((r) => r.depth <= maxDepth).map((r) => r.id);
    const succ = successors.filter((r) => r.depth <= maxDepth).map((r) => r.id);
    return { ids: Array.from(new Set([...succ, ...pred])), truncated };
  }

  async findSupersessionChainIds(
    entityId: string,
    factId: string,
    maxDepth: number,
    tx?: SQLiteAdapter,
  ): Promise<{ predecessors: Array<{ id: string; depth: number }>; successors: Array<{ id: string; depth: number }> }> {
    const executor = this.getExecutor(tx);
    const successors = await executor.getAllAsync<{ id: string; depth: number }>(
      `WITH RECURSIVE fwd(id, depth) AS (
         SELECT superseded_by, 1 FROM ${this.prefix}entries WHERE id = ? AND entity_id = ? AND superseded_by IS NOT NULL
         UNION
         SELECT e.superseded_by, fwd.depth + 1 FROM fwd
         JOIN ${this.prefix}entries e ON e.id = fwd.id AND e.entity_id = ?
         WHERE e.superseded_by IS NOT NULL AND fwd.depth < ?
       )
       SELECT id, depth FROM fwd ORDER BY depth ASC`,
      [factId, entityId, entityId, maxDepth],
    );
    const predecessors = await executor.getAllAsync<{ id: string; depth: number }>(
      `WITH RECURSIVE bwd(id, depth) AS (
         SELECT id, 1 FROM ${this.prefix}entries WHERE entity_id = ? AND superseded_by = ?
         UNION
         SELECT e.id, bwd.depth + 1 FROM bwd
         JOIN ${this.prefix}entries e ON e.entity_id = ? AND e.superseded_by = bwd.id
         WHERE bwd.depth < ?
       )
       SELECT id, depth FROM bwd ORDER BY depth DESC`,
      [entityId, factId, entityId, maxDepth],
    );
    const drop = (rows: Array<{ id: string; depth: number }>) => rows.filter((r) => r.id !== factId);
    return { predecessors: drop(predecessors), successors: drop(successors) };
  }

  async findExpiredIds(entityId: string, cutoff: number, tx?: SQLiteAdapter): Promise<string[]> {
    const executor = this.getExecutor(tx);
    const rows = await executor.getAllAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL AND valid_to IS NOT NULL AND valid_to <= ?
       ORDER BY valid_to ASC`,
      [entityId, cutoff],
    );
    return rows.map((r) => r.id);
  }

  /**
   * Bulk soft-delete all entries for an entity.
   * Stages DELETE outbox entries for each row in the same transaction.
   * `tx` is REQUIRED.
   */
  async bulkSoftDeleteByEntityId(entityId: string, tx: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    // Get IDs before updating for outbox staging
    const idsToDelete = await executor.getAllAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL`,
      [entityId],
    );
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}entries SET deleted_at = ?, updated_at = ? WHERE entity_id = ? AND deleted_at IS NULL`,
      [now, now, entityId],
    );
    // Stage outbox entries for each deleted record
    for (const row of idsToDelete) {
      await this.outbox.push({
        entityId,
        tableName: 'entries',
        recordId: row.id,
        operation: 'DELETE',
        payload: { id: row.id, entity_id: entityId, deleted_at: now },
      }, tx);
    }
    return result.changes;
  }

  async findMiniSearchRows(
    entityId?: string,
    tx?: SQLiteAdapter,
  ): Promise<Array<{ id: string; entity_id: string; title: string; body: string; tags: string }>> {
    const executor = this.getExecutor(tx);
    if (entityId !== undefined) {
      return executor.getAllAsync(
        `SELECT ${EntryRepository.MINI_SEARCH_COLUMNS} FROM ${this.prefix}entries ${EntryRepository.MINI_SEARCH_LIVE_WHERE} AND entity_id = ?`,
        [entityId],
      );
    }
    return executor.getAllAsync(
      `SELECT ${EntryRepository.MINI_SEARCH_COLUMNS} FROM ${this.prefix}entries ${EntryRepository.MINI_SEARCH_LIVE_WHERE}`,
    );
  }

  /**
   * Keyword-index rows for specific ids — the incremental counterpart of
   * {@link findMiniSearchRows}, with identical columns. Soft-deleted rows and
   * rows of other entities are omitted, so a caller can pass every id a write
   * touched and get back exactly what should be indexed. Spec 2026-09-28 §4.4.
   */
  async findMiniSearchRowsByIds(
    entityId: string,
    ids: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<Array<{ id: string; entity_id: string; title: string; body: string; tags: string }>> {
    if (ids.length === 0) return [];
    const executor = this.getExecutor(tx);
    const rows: Array<{ id: string; entity_id: string; title: string; body: string; tags: string }> = [];
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      rows.push(...(await executor.getAllAsync<{ id: string; entity_id: string; title: string; body: string; tags: string }>(
        `SELECT ${EntryRepository.MINI_SEARCH_COLUMNS} FROM ${this.prefix}entries ${EntryRepository.MINI_SEARCH_LIVE_WHERE} AND entity_id = ? AND id IN (${placeholders})`,
        [entityId, ...chunk],
      )));
    }
    return rows;
  }

  /** Returns `changes: 0` when the row is soft-deleted or gone (spec durable-vector-removal §5.7, G10). */
  async updateEmbeddingBlob(id: string, blob: Uint8Array, tx?: SQLiteAdapter): Promise<{ changes: number }> {
    const executor = this.getExecutor(tx);
    const r = await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET embedding_blob = ?,
             embedding = NULL,
             embedding_failed_at = NULL,
             embedding_failure_kind = NULL,
             embedding_attempts = 0
       WHERE id = ? AND deleted_at IS NULL`,
      [blob, id],
    );
    return { changes: r?.changes ?? 0 };
  }

  /**
   * Record a failed embedding attempt. Deliberately does NOT touch updated_at
   * (import merge is last-write-wins on it) and pushes no outbox event —
   * embedding lifecycle is local state, not replicated. Same discipline as
   * updateEmbeddingBlob. See spec §3.5.
   *
   * Only marker-eligible kinds (spec §3.3) are accepted: `no_provider` never
   * marks and `storage_error` never marks, so retry/permanent-failure policy
   * built on these rows only ever sees real embed failures.
   */
  async markEmbeddingFailure(
    id: string,
    kind: EmbeddingMarkerKind,
    now: number,
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET embedding_failed_at = ?,
             embedding_failure_kind = ?,
             embedding_attempts = embedding_attempts + 1
       WHERE id = ?`,
      [now, kind, id],
    );
  }

  /**
   * Clear marker state for every marked row. Called when the embedding
   * dimension is promoted: a new model produces different vectors, so past
   * failures — including `float32_overflow`, which is otherwise terminal —
   * no longer predict future ones (spec §2.3).
   *
   * Same discipline as markEmbeddingFailure: no `updated_at` touch and no
   * outbox event, because embedding lifecycle is local state, not replicated.
   * Returns the number of rows cleared.
   */
  async clearEmbeddingFailureMarkers(tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}entries
          SET embedding_failed_at = NULL,
              embedding_failure_kind = NULL,
              embedding_attempts = 0
        WHERE embedding_failed_at IS NOT NULL`,
    );
    return result.changes;
  }

  async hasLegacySourceTypes(tx?: SQLiteAdapter): Promise<boolean> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ one: number }>(
      `SELECT 1 AS one FROM ${this.prefix}entries WHERE source_type IN ('user_document', 'agent_inferred') LIMIT 1`,
      [],
    );
    return row != null;
  }

  async countLegacySourceTypes(tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) as count FROM ${this.prefix}entries WHERE source_type IN ('user_document', 'agent_inferred')`,
      [],
    );
    return row?.count ?? 0;
  }

  async findAllForReembed(entityId?: string, tx?: SQLiteAdapter): Promise<ReembedCandidateRow[]> {
    const executor = this.getExecutor(tx);
    if (entityId !== undefined) {
      return executor.getAllAsync(
        `SELECT * FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL`,
        [entityId],
      );
    }
    return executor.getAllAsync(
      `SELECT * FROM ${this.prefix}entries WHERE deleted_at IS NULL`,
    );
  }

  async findLatestSourceHash(entityId: string, sourceRef: string, tx?: SQLiteAdapter): Promise<string | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ source_hash: string | null }>(
      `SELECT source_hash FROM ${this.prefix}entries
       WHERE entity_id = ? AND source_ref = ? AND deleted_at IS NULL
       ORDER BY updated_at DESC, id ASC
       LIMIT 1`,
      [entityId, sourceRef],
    );
    return row?.source_hash ?? null;
  }

  /**
   * Batch version of {@link findLatestSourceHash}. Returns a Map covering every
   * requested ref, where the value is the source_hash from the row with the
   * most-recently-updated live fact for that ref, or null when no live row exists.
   *
   * The SQL uses ROW_NUMBER() OVER (PARTITION BY source_ref ORDER BY updated_at
   * DESC, id ASC) — NOT MAX(source_hash). Aggregation with MAX(source_hash) is
   * wrong because MAX computes independently across grouped rows; the hash must
   * come from the exact row that wins MAX(updated_at). The `id ASC` tie-break
   * keeps selection deterministic when two live rows share `updated_at`.
   *
   * §C2 dependency (specs/okf-v03 refinement 27): the content gate lets an
   * `upsert` change `source_hash` on a row whose `updated_at` stays put, so
   * "most recently updated" is no longer guaranteed to mean "most recently
   * content-written". No shipped caller re-hashes a row in place through
   * `upsert` today; any future caller that does must be checked against
   * this ordering.
   *
   * Source refs are de-duplicated and processed in chunks so the per-query bind
   * parameter count stays under SQLite's `SQLITE_MAX_VARIABLE_NUMBER` (default
   * 999, leaving one slot for `entity_id`).
   *
   * Empty input is a synchronous early return with zero SQL calls.
   */
  async findLatestSourceHashes(
    entityId: string,
    sourceRefs: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<Map<string, string | null>> {
    const out = new Map<string, string | null>();
    if (sourceRefs.length === 0) return out;
    // Pre-populate with null for every requested ref so callers can distinguish
    // "no live row" (null) from "row with a null source_hash" (also null in this
    // shape, but at least the key is guaranteed present).
    const dedupedRefs = Array.from(new Set(sourceRefs));
    for (const ref of dedupedRefs) {
      out.set(ref, null);
    }
    const executor = this.getExecutor(tx);
    // 1 bind parameter for entity_id; remaining slots for source_ref placeholders.
    const chunkLimit = Math.max(1, this.chunkSize - 1);
    for (let i = 0; i < dedupedRefs.length; i += chunkLimit) {
      const chunk = dedupedRefs.slice(i, i + chunkLimit);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await executor.getAllAsync<{ source_ref: string; source_hash: string | null }>(
        `WITH ranked AS (
           SELECT source_ref, source_hash,
                  ROW_NUMBER() OVER (
                    PARTITION BY source_ref
                    ORDER BY updated_at DESC, id ASC
                  ) as rn
           FROM ${this.prefix}entries
           WHERE entity_id = ? AND source_ref IN (${placeholders}) AND deleted_at IS NULL
         )
         SELECT source_ref, source_hash
         FROM ranked
         WHERE rn = 1`,
        [entityId, ...chunk],
      );
      for (const r of rows) {
        out.set(r.source_ref, r.source_hash);
      }
    }
    return out;
  }

  /**
   * Per source ref, the hash of the latest live row (same ordering as
   * {@link findLatestSourceHashes}) and whether ANY live row carries a hash.
   * Refs with no live row are absent. Chunked under the bind-variable limit.
   */
  async findSourceStates(
    entityId: string,
    sourceRefs: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<Map<string, { latestHash: string | null; anyHashed: boolean }>> {
    const out = new Map<string, { latestHash: string | null; anyHashed: boolean }>();
    const deduped = Array.from(new Set(sourceRefs));
    if (deduped.length === 0) return out;
    const executor = this.getExecutor(tx);
    const chunkLimit = Math.max(1, this.chunkSize - 1);
    for (let i = 0; i < deduped.length; i += chunkLimit) {
      const chunk = deduped.slice(i, i + chunkLimit);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await executor.getAllAsync<{ source_ref: string; source_hash: string | null; any_hashed: number }>(
        `WITH ranked AS (
           SELECT source_ref, source_hash,
                  ROW_NUMBER() OVER (PARTITION BY source_ref ORDER BY updated_at DESC, id ASC) AS rn,
                  MAX(CASE WHEN source_hash IS NOT NULL THEN 1 ELSE 0 END) OVER (PARTITION BY source_ref) AS any_hashed
           FROM ${this.prefix}entries
           WHERE entity_id = ? AND source_ref IN (${placeholders}) AND deleted_at IS NULL
         )
         SELECT source_ref, source_hash, any_hashed FROM ranked WHERE rn = 1`,
        [entityId, ...chunk],
      );
      for (const r of rows) out.set(r.source_ref, { latestHash: r.source_hash, anyHashed: Number(r.any_hashed) === 1 });
    }
    return out;
  }

  /**
   * Return the live source_refs for an entity that hold the given source_hash.
   * Used by the ingestDocument duplicate-hash guard and by hosts auditing
   * duplicate-content collisions. Sorted `COLLATE BINARY` so the canonical
   * ref (the code-unit-minimum of the set) is stable across deploys.
   */
  async findSourceRefsByHash(
    entityId: string,
    sourceHash: string,
    tx?: SQLiteAdapter,
  ): Promise<string[]> {
    const executor = this.getExecutor(tx);
    const rows = await executor.getAllAsync<{ source_ref: string }>(
      `SELECT source_ref FROM ${this.prefix}entries
       WHERE entity_id = ? AND source_hash = ? AND deleted_at IS NULL
         AND source_ref IS NOT NULL
       GROUP BY source_ref
       ORDER BY source_ref COLLATE BINARY`,
      [entityId, sourceHash],
    );
    return rows.map(r => r.source_ref);
  }

  /**
   * Per-sourceRef rollup for an entity: one row per live source_ref, with the
   * most-recently-updated live hash (NOT the lexically-max hash) and a live
   * fact count.
   *
   * The hash comes from the same row that wins ROW_NUMBER() over updated_at
   * DESC, so a ref with multiple live hashes (e.g. from import) reports the
   * latest one — matching single-doc `findLatestSourceHash` semantics.
   *
   * Sort is COLLATE BINARY: locale-dependent ordering re-mints identity on
   * every deploy, which is the bug this whole section exists to prevent.
   */
  async listSourceRefs(
    entityId: string,
    tx?: SQLiteAdapter,
  ): Promise<Array<{
    sourceRef: string;
    sourceHash: string | null;
    factCount: number;
    lastIngestedAt: number;
    /** Spec source-store §4 three-state: exact pair / stale hash / nothing stored. Always emitted (null = nothing stored). */
    stored: { charCount: number; staleHash?: true } | null;
  }>> {
    const executor = this.getExecutor(tx);
    const rows = await executor.getAllAsync<{
      source_ref: string;
      source_hash: string | null;
      fact_count: number;
      last_ingested_at: number;
      stored_hash: string | null;
      stored_chars: number | null;
    }>(
      `WITH ranked AS (
         SELECT source_ref, source_hash, updated_at,
                ROW_NUMBER() OVER (
                  PARTITION BY source_ref
                  ORDER BY updated_at DESC, id ASC
                ) AS rn,
                COUNT(*) OVER (PARTITION BY source_ref) AS fact_count
         FROM ${this.prefix}entries
         WHERE entity_id = ? AND deleted_at IS NULL AND source_ref IS NOT NULL
       )
       SELECT ranked.source_ref,
              ranked.source_hash       AS source_hash,
              ranked.fact_count        AS fact_count,
              ranked.updated_at        AS last_ingested_at,
              d.source_hash            AS stored_hash,
              d.char_count             AS stored_chars
       FROM ranked
       LEFT JOIN ${this.prefix}source_documents d
         ON d.entity_id = ? AND d.source_ref = ranked.source_ref
       WHERE ranked.rn = 1
       ORDER BY ranked.source_ref COLLATE BINARY`,
      [entityId, entityId],
    );
    return rows.map(r => ({
      sourceRef: r.source_ref,
      sourceHash: r.source_hash,
      factCount: Number(r.fact_count),
      lastIngestedAt: Number(r.last_ingested_at),
      // Spec source-store §4: keyed on the ref's own (sourceRef, sourceHash) pair.
      stored:
        r.stored_hash === null || r.stored_hash === undefined
          ? null
          : r.stored_hash === r.source_hash
            ? { charCount: Number(r.stored_chars) }
            : { charCount: Number(r.stored_chars), staleHash: true as const },
    }));
  }

  /**
   * Count live entries for an entity across all source_refs/source_hashes.
   * Used by forget({ dryRun, clearAll: true }).
   */
  async countLiveByEntityId(entityId: string, tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${this.prefix}entries
     WHERE entity_id = ? AND deleted_at IS NULL`,
      [entityId],
    );
    return row?.cnt ?? 0;
  }

  /**
   * Count live entries matching a source filter (either or both may be null).
   * Used by forget({ dryRun: true }) with sourceRef/sourceHash.
   */
  async countLiveBySource(
    entityId: string,
    sourceRef: string | null,
    sourceHash: string | null,
    tx?: SQLiteAdapter,
  ): Promise<number> {
    const executor = this.getExecutor(tx);
    let q = `SELECT COUNT(*) AS cnt FROM ${this.prefix}entries
           WHERE entity_id = ? AND deleted_at IS NULL`;
    const args: unknown[] = [entityId];
    if (sourceRef !== null) { q += ` AND source_ref = ?`; args.push(sourceRef); }
    if (sourceHash !== null) { q += ` AND source_hash = ?`; args.push(sourceHash); }
    const row = await executor.getFirstAsync<{ cnt: number }>(q, args);
    return row?.cnt ?? 0;
  }

  async findMetadataByIds(ids: readonly string[], tx?: SQLiteAdapter): Promise<EntryRowMetadata[]> {
    if (ids.length === 0) return [];
    const executor = this.getExecutor(tx);
    const rows: EntryRowMetadata[] = [];
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const chunkRows = await executor.getAllAsync<EntryRowMetadata>(
        `SELECT id, entity_id, updated_at, access_count FROM ${this.prefix}entries WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
        chunk,
      );
      rows.push(...chunkRows);
    }
    return rows;
  }

  async findWithEmbeddingsByIds(ids: readonly string[], tx?: SQLiteAdapter): Promise<EntryRowWithEmbeddings[]> {
    if (ids.length === 0) return [];
    const executor = this.getExecutor(tx);
    const rows: EntryRowWithEmbeddings[] = [];
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const chunkRows = await executor.getAllAsync<EntryRowWithEmbeddings>(
        `SELECT id, entity_id, embedding_blob, embedding, updated_at, access_count FROM ${this.prefix}entries WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
        chunk,
      );
      rows.push(...chunkRows);
    }
    return rows;
  }

  async findMetadataByEntityIds(entityIds: readonly string[], tx?: SQLiteAdapter): Promise<EntryRowMetadata[]> {
    if (entityIds.length === 0) return [];
    const executor = this.getExecutor(tx);
    const placeholders = entityIds.map(() => '?').join(',');
    return executor.getAllAsync<EntryRowMetadata>(
      `SELECT id, entity_id, updated_at, access_count FROM ${this.prefix}entries WHERE entity_id IN (${placeholders}) AND deleted_at IS NULL`,
      [...entityIds],
    );
  }

  async findWithEmbeddingsByEntityIds(entityIds: readonly string[], tx?: SQLiteAdapter): Promise<EntryRowWithEmbeddings[]> {
    if (entityIds.length === 0) return [];
    const executor = this.getExecutor(tx);
    const placeholders = entityIds.map(() => '?').join(',');
    return executor.getAllAsync<EntryRowWithEmbeddings>(
      `SELECT id, entity_id, embedding_blob, embedding, updated_at, access_count FROM ${this.prefix}entries WHERE entity_id IN (${placeholders}) AND deleted_at IS NULL`,
      [...entityIds],
    );
  }

  async findEmbeddingsByIds(
    ids: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<Array<{ id: string; embedding_blob: Uint8Array | null; embedding: string | null }>> {
    if (ids.length === 0) return [];
    const executor = this.getExecutor(tx);
    const rows: Array<{ id: string; embedding_blob: Uint8Array | null; embedding: string | null }> = [];
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const chunkRows = await executor.getAllAsync<{ id: string; embedding_blob: Uint8Array | null; embedding: string | null }>(
        `SELECT id, embedding_blob, embedding FROM ${this.prefix}entries WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
        chunk,
      );
      rows.push(...chunkRows);
    }
    return rows;
  }

  async trackAccess(ids: readonly string[], now: number, tx?: SQLiteAdapter): Promise<void> {
    if (ids.length === 0) return;
    const executor = this.getExecutor(tx);
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      await executor.runAsync(
        `UPDATE ${this.prefix}entries SET access_count = access_count + 1, last_accessed_at = ? WHERE id IN (${placeholders})`,
        [now, ...chunk],
      );
    }
  }

  getLegacyMigrationSQL(): string {
    return [
      `-- Migrate legacy source_type values (targets your WikiMemory prefix: ${this.prefix})`,
      `UPDATE ${this.prefix}entries SET source_type = 'immutable_document' WHERE source_type = 'user_document';`,
      `UPDATE ${this.prefix}entries SET source_type = 'librarian_inferred' WHERE source_type = 'agent_inferred';`,
    ].join('\n');
  }

  async findRecentByEntityIds(
    entityIds: readonly string[],
    limit: number,
    tx?: SQLiteAdapter,
    opts?: { excludeDrafts?: boolean; live?: { mode: LiveMode; t: number } },
  ): Promise<WikiFact[]> {
    if (entityIds.length === 0) return [];
    const executor = this.getExecutor(tx);
    const placeholders = entityIds.map(() => '?').join(',');
    // Spec §B4 reads: a fact passes excludeDrafts only when its lifecycle_status
    // is `stable` or `deprecated` — an unknown status is not current knowledge.
    const draftClause = opts?.excludeDrafts === true ? ` AND lifecycle_status IN ('stable','deprecated')` : '';
    const liveClause = opts?.live ? ` AND ${liveAtSql(opts.live.mode)}` : '';
    const liveArgs = opts?.live ? [opts.live.t, opts.live.t] : [];
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries WHERE entity_id IN (${placeholders}) AND deleted_at IS NULL${draftClause}${liveClause} ORDER BY updated_at DESC LIMIT ?`,
      [...entityIds, ...liveArgs, limit],
    );
    return rows.map(mapRowToFact);
  }

  /**
   * IDs of live facts that are NOT current knowledge for the given entities
   * (spec §5.1 drafts, §B4 reads): `lifecycle_status` outside
   * `('stable','deprecated')` — drafts and unknown statuses. This is the
   * exclusion set scored search subtracts; `lint().unknownStatus` counts the
   * non-draft strays and `setLifecycleStatus(id, entityId, 'stable')` clears
   * them. Callers pass ≤ 100 entity ids.
   */
  async findNotCurrentIdsByEntityIds(entityIds: readonly string[], tx?: SQLiteAdapter): Promise<Set<string>> {
    if (entityIds.length === 0) return new Set();
    const executor = this.getExecutor(tx);
    const placeholders = entityIds.map(() => '?').join(',');
    const rows = await executor.getAllAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries
       WHERE entity_id IN (${placeholders}) AND deleted_at IS NULL AND lifecycle_status NOT IN ('stable','deprecated')`,
      [...entityIds],
    );
    return new Set(rows.map((r) => r.id));
  }

  /** Live drafts for one entity, newest first, keyset-paged by (created_at, id). */
  async listDraftsByEntityId(
    entityId: string,
    limit: number,
    after: { createdAt: number; id: string } | null,
    tx?: SQLiteAdapter,
  ): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    const afterClause = after ? ` AND (created_at < ? OR (created_at = ? AND id < ?))` : '';
    const args: unknown[] = after
      ? [entityId, after.createdAt, after.createdAt, after.id, limit]
      : [entityId, limit];
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL AND lifecycle_status = 'draft'${afterClause}
       ORDER BY created_at DESC, id DESC LIMIT ?`,
      args,
    );
    return rows.map(mapRowToFact);
  }

  /** True iff `entryId` is a live draft owned by `entityId`. */
  async isLiveDraft(entryId: string, entityId: string, tx?: SQLiteAdapter): Promise<boolean> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}entries
       WHERE id = ? AND entity_id = ? AND deleted_at IS NULL AND lifecycle_status = 'draft'`,
      [entryId, entityId],
    );
    return row != null;
  }

  /**
   * Live untyped facts eligible for ontology backfill, oldest first.
   * Skips facts checked within the recheck cooldown (ontology_checked_at > recheckCutoff).
   * The queue sees CURRENT facts only (ontology-curation Task 10): rows whose
   * validity window excludes "now" are invisible to typing, matching the
   * read-time liveness definition (utils/temporal.ts).
   */
  async findUntypedByEntityId(entityId: string, limit: number, recheckCutoff: number, tx?: SQLiteAdapter): Promise<WikiFact[]> {
    const executor = this.getExecutor(tx);
    // Validity is evaluated at the current sample time, NOT at recheckCutoff:
    // a fact that became live after the cutoff must still queue, and one that
    // expired since must not (CodeRabbit #441, EntryRepository:1813).
    const now = Date.now();
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}entries
       WHERE entity_id = ? AND okf_type IS NULL AND deleted_at IS NULL
         AND (ontology_checked_at IS NULL OR ontology_checked_at <= ?)
         AND ${liveAtSql('current')}
       ORDER BY updated_at ASC LIMIT ?`,
      [entityId, recheckCutoff, now, now, limit],
    );
    return rows.map(mapRowToFact);
  }

  /** Counts live untyped facts: eligible (past cooldown) vs deferred (in cooldown). Current facts only, as {@link findUntypedByEntityId}. */
  async countUntypedByEntityId(entityId: string, recheckCutoff: number, tx?: SQLiteAdapter): Promise<{ eligible: number; deferred: number }> {
    const executor = this.getExecutor(tx);
    // Same current-time validity sampling as {@link findUntypedByEntityId}.
    const now = Date.now();
    const row = await executor.getFirstAsync<{ eligible: number | null; deferred: number | null }>(
      `SELECT
         SUM(CASE WHEN ontology_checked_at IS NULL OR ontology_checked_at <= ? THEN 1 ELSE 0 END) AS eligible,
         SUM(CASE WHEN ontology_checked_at IS NOT NULL AND ontology_checked_at > ? THEN 1 ELSE 0 END) AS deferred
       FROM ${this.prefix}entries
       WHERE entity_id = ? AND okf_type IS NULL AND deleted_at IS NULL
         AND ${liveAtSql('current')}`,
      [recheckCutoff, recheckCutoff, entityId, now, now],
    );
    return { eligible: Number(row?.eligible ?? 0), deferred: Number(row?.deferred ?? 0) };
  }

  /**
   * Sets okf_type only when currently NULL — additive by construction: a
   * concurrently-typed fact is never overwritten. Returns changes for the caller
   * to distinguish applied vs skipped.
   */
  async updateOkfType(id: string, entityId: string, okfType: string, tx: SQLiteAdapter): Promise<{ changes: number }> {
    const result = await tx.runAsync(
      `UPDATE ${this.prefix}entries SET okf_type = ?
       WHERE id = ? AND entity_id = ? AND okf_type IS NULL AND deleted_at IS NULL`,
      [okfType, id, entityId],
    );
    return { changes: result.changes };
  }

  /**
   * Stamps the backfill recheck cooldown. NEVER touches updated_at — import
   * merge resolution is last-write-wins on updated_at and a bump here would
   * make an unchanged local fact beat a genuinely newer remote edit.
   */
  async markOntologyChecked(ids: string[], entityId: string, now: number, tx: SQLiteAdapter): Promise<void> {
    if (ids.length === 0) return;
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      await tx.runAsync(
        `UPDATE ${this.prefix}entries SET ontology_checked_at = ?
         WHERE id IN (${placeholders}) AND entity_id = ? AND deleted_at IS NULL`,
        [now, ...chunk, entityId],
      );
    }
  }

  /**
   * Lightweight full-breadth title index (id, title, okf_type) over all live
   * typed facts. Used by ontology backfill edge resolution — a recent-N window
   * would miss an old fact's contemporaries. Untyped rows are excluded: they
   * can never pass the edge target-type check, and batch facts typed during
   * the run are re-added to the in-memory index by the caller.
   */
  async findTitleIndexByEntityId(entityId: string, tx?: SQLiteAdapter): Promise<Array<{ id: string; title: string; okf_type: string | null }>> {
    const executor = this.getExecutor(tx);
    const rows = await executor.getAllAsync<{ id: string; title: string; okf_type: string | null }>(
      `SELECT id, title, okf_type FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL AND okf_type IS NOT NULL`,
      [entityId],
    );
    return rows.map(r => ({ id: r.id, title: r.title, okf_type: r.okf_type ?? null }));
  }

  /**
   * Shortlist scoring rows (id, title, okf_type, body) over all live typed
   * facts. Same filters as findTitleIndexByEntityId; okf_type is never NULL
   * in results because the query excludes untyped rows.
   */
  async findShortlistRowsByEntityId(entityId: string, tx?: SQLiteAdapter): Promise<Array<{ id: string; title: string; okf_type: string; body: string }>> {
    const executor = this.getExecutor(tx);
    return executor.getAllAsync<{ id: string; title: string; okf_type: string; body: string }>(
      `SELECT id, title, okf_type, body FROM ${this.prefix}entries WHERE entity_id = ? AND deleted_at IS NULL AND okf_type IS NOT NULL`,
      [entityId],
    );
  }

  /** Counts live mutable facts: eligible (past cooldown) vs deferred (in cooldown). */
  async countHealCandidatesByEntityId(
    entityId: string,
    recheckCutoff: number,
    tx?: SQLiteAdapter,
  ): Promise<{ eligible: number; deferred: number }> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const row = await executor.getFirstAsync<{ eligible: number | null; deferred: number | null }>(
      `SELECT
         SUM(CASE WHEN heal_checked_at IS NULL OR heal_checked_at <= ? THEN 1 ELSE 0 END) AS eligible,
         SUM(CASE WHEN heal_checked_at IS NOT NULL AND heal_checked_at > ? THEN 1 ELSE 0 END) AS deferred
       FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL AND source_type != 'immutable_document'
         AND ${liveAtSql('current')}`,
      [recheckCutoff, recheckCutoff, entityId, now, now],
    );
    return { eligible: Number(row?.eligible ?? 0), deferred: Number(row?.deferred ?? 0) };
  }

  /**
   * Stamps the heal recheck cooldown. NEVER touches updated_at — import merge
   * resolution is last-write-wins on updated_at and a bump here would make an
   * unchanged local fact beat a genuinely newer remote edit.
   *
   * Soft-deleted rows are skipped: a candidate heal deleted earlier in the same
   * transaction is no longer a candidate under any future pass, so its cooldown
   * value is irrelevant. This means the stamped count can be lower than the
   * offered-candidate count.
   */
  async markHealChecked(ids: string[], entityId: string, now: number, tx: SQLiteAdapter): Promise<void> {
    if (ids.length === 0) return;
    for (let i = 0; i < ids.length; i += this.chunkSize) {
      const chunk = ids.slice(i, i + this.chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      await tx.runAsync(
        `UPDATE ${this.prefix}entries SET heal_checked_at = ?
         WHERE id IN (${placeholders}) AND entity_id = ? AND deleted_at IS NULL`,
        [now, ...chunk, entityId],
      );
    }
  }

  /**
   * Lightweight full-breadth index (id, title) over all live librarian_inferred
   * facts. This is heal's fuzzy-dedupe corpus, deliberately kept independent of
   * the bounded candidate window: seeding dedupe from a batchSize-limited read
   * would let a synthesized fact duplicating a fact outside the window pass the
   * Jaccard check, and a convergence loop would multiply those duplicates across
   * passes. Mirrors findTitleIndexByEntityId — full breadth, two columns, cheap.
   */
  async findInferredTitlesByEntityId(
    entityId: string,
    tx?: SQLiteAdapter,
  ): Promise<Array<{ id: string; title: string }>> {
    const executor = this.getExecutor(tx);
    const rows = await executor.getAllAsync<{ id: string; title: string }>(
      `SELECT id, title FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL AND source_type = 'librarian_inferred'`,
      [entityId],
    );
    return rows.map(r => ({ id: r.id, title: r.title }));
  }

  /**
   * Count of live facts for `entityId` with no stored embedding that are still
   * retryable (`embedding_attempts < maxAttempts`). Backs the deferred
   * maintenance pending report's `reembedPending` flag and the reembed job's
   * entity selection (PR-C 2026-09-29).
   */
  async countReembedPending(entityId: string, maxAttempts: number, tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${this.prefix}entries
       WHERE entity_id = ? AND deleted_at IS NULL AND embedding_blob IS NULL AND embedding IS NULL AND embedding_attempts < ?`,
      [entityId, maxAttempts],
    );
    return Number(row?.n ?? 0);
  }
}
