import { BaseRepository } from './BaseRepository';
import { OutboxRepository } from './OutboxRepository';
import type { WikiTask, SQLiteAdapter } from '../types';
import { parseJsonArray, parseJsonObject } from './rowMappers';
import { isStaleAfter, deriveTrustTier } from '@equationalapplications/core-okf';

function mapRowToTask(row: any): WikiTask {
  const okf_verified = parseJsonArray<NonNullable<WikiTask['okf_verified']>[number]>(row.okf_verified, []);
  // Mirror EntryRepository.mapRowToFact — see that file for the rationale on
  // per-row Date.now() sampling vs. a shared per-call value, the §B11
  // generatedAt sourcing, and the v0.3 columns' presence-only shape.
  const now = Date.now();
  const staleAfterRaw = row.stale_after != null ? Number(row.stale_after) : null;
  const staleAfterRawText = row.stale_after_raw != null ? String(row.stale_after_raw) : null;
  const generatedAt = row.generated_by != null ? Number(row.updated_at) : null;
  const okfExtra = parseJsonObject<Record<string, unknown>>(row.okf_extra);

  return {
    id: row.id,
    entity_id: row.entity_id,
    description: row.description,
    status: row.status,
    priority: Number(row.priority),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    resolved_at: row.resolved_at != null ? Number(row.resolved_at) : null,
    deleted_at: row.deleted_at != null ? Number(row.deleted_at) : null,
    okf_type: row.okf_type ?? null,
    // OKF v0.2
    lifecycle_status: (row.lifecycle_status ?? 'stable') as WikiTask['lifecycle_status'],
    stale_after: staleAfterRaw,
    generated_by: row.generated_by ?? null,
    okf_sources: parseJsonArray<NonNullable<WikiTask['okf_sources']>[number]>(row.okf_sources, []),
    okf_verified,
    okf_usage_window: parseJsonObject<NonNullable<WikiTask['okf_usage_window']>>(row.okf_usage_window),
    last_verified_at: row.last_verified_at != null ? Number(row.last_verified_at) : null,
    last_verified_by: row.last_verified_by ?? null,
    // v0.3 columns (specs/okf-v03 §F): keys appear only when set; NULL =
    // nothing to preserve. A malformed stored okf_extra reads as absent.
    ...(staleAfterRawText != null ? { stale_after_raw: staleAfterRawText } : {}),
    ...(okfExtra ? { okf_extra: okfExtra } : {}),
    // Spec §2.7 + §5.3: hydrate so read() consumers don't re-call the
    // helpers. §B3 read rule (refinement 37): raw non-null ⇒ stale — mirror
    // of the fact side.
    isStale: staleAfterRawText != null ? true : isStaleAfter(staleAfterRaw, now),
    trustTier: deriveTrustTier(okf_verified, generatedAt),
  };
}

export class TaskRepository extends BaseRepository {
  constructor(
    db: SQLiteAdapter,
    prefix: string,
    private outbox: OutboxRepository,
  ) {
    super(db, prefix);
  }

  /**
   * Fetch a single task by ID. Returns null if not found or soft-deleted.
   */
  async findById(id: string): Promise<WikiTask | null> {
    const row = await this.db.getFirstAsync<any>(
      `SELECT * FROM ${this.prefix}tasks WHERE id = ? AND deleted_at IS NULL`,
      [id],
    );
    return row ? mapRowToTask(row) : null;
  }

  /**
   * Fetch all pending/in_progress tasks for the given entity IDs.
   * Returns empty array when entityIds is empty.
   */
  async findAllPending(entityIds: string[], limit?: number): Promise<WikiTask[]> {
    if (entityIds.length === 0) return [];
    const placeholders = entityIds.map(() => '?').join(', ');
    const sql =
      `SELECT * FROM ${this.prefix}tasks ` +
      `WHERE entity_id IN (${placeholders}) AND status IN ('pending', 'in_progress') AND deleted_at IS NULL ` +
      `ORDER BY priority DESC, created_at ASC` +
      (limit != null ? ` LIMIT ?` : '');
    const params: unknown[] = limit != null ? [...entityIds, limit] : [...entityIds];
    const rows = await this.db.getAllAsync<any>(sql, params);
    return rows.map(mapRowToTask);
  }

  async findExistingMetadataByIds(
    ids: readonly string[],
    tx?: SQLiteAdapter,
  ): Promise<Array<{ id: string; entity_id: string; updated_at: number; deleted_at: number | null }>> {
    const executor = this.getExecutor(tx);
    const rows: Array<{ id: string; entity_id: string; updated_at: number; deleted_at: number | null }> = [];
    const chunkSize = 500;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const chunkRows = await executor.getAllAsync<any>(
        `SELECT id, entity_id, updated_at, deleted_at FROM ${this.prefix}tasks WHERE id IN (${placeholders})`,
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

  /**
   * Upsert a WikiTask within the provided transaction.
   * Uses ON CONFLICT(id) DO UPDATE (not INSERT OR REPLACE).
   * Stages an outbox entry in the same transaction.
   * `tx` is REQUIRED.
   *
   * OKF metadata (lifecycle_status, sources, etc.) is intentionally excluded
   * from the SET clause so content writes preserve any existing row values.
   * See {@link EntryRepository.upsert} for the rationale — the same applies
   * symmetrically to tasks (spec §2.5). Callers that need to overwrite OKF
   * metadata should use {@link upsertForImport}.
   *
   * §C2/§C5 (specs/okf-v03): the SET gates `updated_at` and `generated_by`
   * on an `unchanged` predicate over `description`, `priority`, `status`,
   * `resolved_at` (null-safe `IS`; the `deleted_at` tombstone is outside the
   * tuple), so a byte-identical re-upsert leaves both untouched. `updatedAt`
   * is the shared write instant: a write that carries a same-pass
   * verification passes its event's `at` here so the event reads current
   * (`>=`, §A2).
   */
  async upsert(task: WikiTask, tx: SQLiteAdapter, updatedAt?: number): Promise<void> {
    const executor = this.getExecutor(tx);
    const now = Number.isFinite(updatedAt) ? updatedAt : Date.now();

    const existingRow = await executor.getFirstAsync<{
      id: string;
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
      description: string | null;
      status: string | null;
      priority: number | null;
      resolved_at: number | null;
      updated_at: number | string;
    }>(
      `SELECT id, lifecycle_status, stale_after, generated_by,
              okf_sources, okf_verified, okf_usage_window,
              stale_after_raw, okf_extra,
              last_verified_at, last_verified_by,
              description, status, priority, resolved_at, updated_at
         FROM ${this.prefix}tasks WHERE id = ?`,
      [task.id],
    );
    const operation = task.deleted_at != null ? 'DELETE' : (existingRow ? 'UPDATE' : 'INSERT');

    // JS mirror of the SQL `unchanged` predicate in the ON CONFLICT SET below
    // (§C2) — keep the two in exact sync. It decides which side of the gate
    // persisted, so the outbox payload can report the true persisted
    // `updated_at`/`generated_by` without a second query. The tuple is
    // `description`, `priority`, `status`, `resolved_at` (the exported task
    // file carries all four; §C2); the deletion tombstone `deleted_at` is
    // deliberately outside it. `resolved_at` is the tuple's nullable member,
    // so the mirror normalizes it like the SQL `IS` does (NULL IS NULL).
    // Mirror the SQL `IS` on the STORED forms (review T3-tail7 #4): numeric
    // values compare as INTEGER (SQL coerces on write), non-numeric values
    // as TEXT — `Object.is(NaN, NaN)` would call two different non-numeric
    // priorities "unchanged" where SQL sees a change.
    const storedPriority = (v: unknown): string | number | null => {
      if (v === null || v === undefined) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : String(v);
    };
    const unchanged = existingRow != null &&
      (existingRow.description ?? null) === (task.description ?? null) &&
      Object.is(storedPriority(existingRow.priority), storedPriority(task.priority)) &&
      (existingRow.status ?? null) === (task.status ?? null) &&
      (existingRow.resolved_at != null ? Number(existingRow.resolved_at) : null) === (task.resolved_at != null ? Number(task.resolved_at) : null);

    // §C2 task mirror (specs/okf-v03): the SET computes the same `unchanged`
    // predicate as the entries upsert — null-safe `IS` (never `=`) over
    // description, priority, status and resolved_at — and gates `updated_at`
    // and `generated_by` on it. A byte-identical re-upsert leaves both as
    // they were; a real transition (pending → done, resolved_at set) keeps
    // advancing `updated_at` as it does today. The deletion tombstone is
    // outside the tuple, so a deletion write still lands `deleted_at` while
    // unchanged content keeps the row's prior instant.
    await executor.runAsync(
      `INSERT INTO ${this.prefix}tasks (
        id, entity_id, description, status, priority,
        created_at, updated_at, resolved_at, deleted_at,
        lifecycle_status, stale_after, generated_by, last_verified_at, last_verified_by,
        okf_sources, okf_verified, okf_usage_window, stale_after_raw, okf_extra
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        entity_id = excluded.entity_id,
        description = excluded.description,
        status = excluded.status,
        priority = excluded.priority,
        updated_at = CASE WHEN description IS excluded.description AND priority IS excluded.priority AND status IS excluded.status AND resolved_at IS excluded.resolved_at
                          THEN updated_at ELSE excluded.updated_at END,
        resolved_at = excluded.resolved_at,
        deleted_at = excluded.deleted_at,
        generated_by = CASE WHEN description IS excluded.description AND priority IS excluded.priority AND status IS excluded.status AND resolved_at IS excluded.resolved_at
                            THEN generated_by ELSE COALESCE(generated_by, excluded.generated_by) END`,
      [
        task.id,
        task.entity_id,
        task.description,
        task.status,
        task.priority,
        task.created_at,
        now, // updated_at set by repo or import override
        task.resolved_at ?? null,
        task.deleted_at ?? null,
        // OKF v0.2 metadata — bound for INSERT only; ON CONFLICT UPDATE
        // preserves the existing row values (these columns are intentionally
        // absent from the SET clause above) — with one exception:
        // `generated_by` IS in the SET, gated by the §C2 CASE (a real
        // content change fills a NULL row actor from this bind; a stored
        // actor is never overwritten).
        task.lifecycle_status ?? 'stable',
        task.stale_after ?? null,
        task.generated_by ?? null,
        task.last_verified_at ?? null,
        task.last_verified_by ?? null,
        task.okf_sources ? JSON.stringify(task.okf_sources) : null,
        task.okf_verified ? JSON.stringify(task.okf_verified) : null,
        task.okf_usage_window ? JSON.stringify(task.okf_usage_window) : null,
        // v0.3 columns (specs/okf-v03 §B8, §C3) — same INSERT-only policy:
        // an in-place engine write preserves both; only upsertForImport
        // overwrites them.
        task.stale_after_raw ?? null,
        task.okf_extra ? JSON.stringify(task.okf_extra) : null,
      ],
    );

    // Outbox payload mirrors what is actually persisted. On UPDATE, the SET
    // clause intentionally omits OKF metadata so prior row values win, but
    // the caller-supplied `task` would still describe state we did NOT write.
    // Re-read those columns from the stored row and overlay them onto the
    // caller-supplied payload before publishing (#90 review).
    const persistedOkf = existingRow
      ? {
          lifecycle_status: (existingRow.lifecycle_status ?? 'stable') as WikiTask['lifecycle_status'],
          stale_after: existingRow.stale_after != null ? Number(existingRow.stale_after) : null,
          generated_by: existingRow.generated_by ?? null,
          okf_sources: parseJsonArray<NonNullable<WikiTask['okf_sources']>[number]>(existingRow.okf_sources, []),
          okf_verified: parseJsonArray<NonNullable<WikiTask['okf_verified']>[number]>(existingRow.okf_verified, []),
          okf_usage_window: parseJsonObject<NonNullable<WikiTask['okf_usage_window']>>(existingRow.okf_usage_window),
          // Always report the stored values, null when the column is NULL
          // (review 2026-12-04): the conditional spreads left the caller's
          // `task.stale_after_raw`/`task.okf_extra` in the payload when the
          // stored column was NULL — publishing metadata the row does not
          // contain, against the mirror rule the overlay exists for.
          stale_after_raw: existingRow.stale_after_raw,
          okf_extra: parseJsonObject<Record<string, unknown>>(existingRow.okf_extra),
          last_verified_at: existingRow.last_verified_at != null ? Number(existingRow.last_verified_at) : null,
          last_verified_by: existingRow.last_verified_by ?? null,
        }
      : null;
    // §C2: the payload reports the PERSISTED `updated_at`/`generated_by` —
    // the values the gate wrote, not the caller's. `unchanged` above is the
    // JS mirror of the SQL CASE, so these are exactly the persisted values.
    const persistedUpdatedAt = existingRow && unchanged ? Number(existingRow.updated_at) : now;
    const persistedGeneratedBy = existingRow
      ? (unchanged ? (existingRow.generated_by ?? null) : (existingRow.generated_by ?? task.generated_by ?? null))
      : (task.generated_by ?? null);
    await this.outbox.push(
      {
        entityId: task.entity_id,
        tableName: 'tasks',
        recordId: task.id,
        operation,
        payload: { ...task, ...(persistedOkf ?? {}), updated_at: persistedUpdatedAt, generated_by: persistedGeneratedBy },
      },
      tx,
    );
  }

  async upsertForImport(task: WikiTask, tx: SQLiteAdapter, updatedAt?: number): Promise<void> {
    const executor = this.getExecutor(tx);
    const now = Number.isFinite(updatedAt) ? updatedAt : Date.now();

    // Import is replace semantics, mirroring EntryRepository.upsertForImport.
    // Dump is authoritative: a re-import that cleared stale_after, generated_by,
    // or verification mirrors must overwrite, not preserve.
    await executor.runAsync(
      `INSERT INTO ${this.prefix}tasks (
        id, entity_id, description, status, priority,
        created_at, updated_at, resolved_at, deleted_at, okf_type,
        lifecycle_status, stale_after, generated_by, last_verified_at, last_verified_by,
        okf_sources, okf_verified, okf_usage_window, stale_after_raw, okf_extra
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        entity_id = excluded.entity_id,
        description = excluded.description,
        status = excluded.status,
        priority = excluded.priority,
        updated_at = excluded.updated_at,
        resolved_at = excluded.resolved_at,
        deleted_at = excluded.deleted_at,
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
        okf_extra = excluded.okf_extra`,
      [
        task.id,
        task.entity_id,
        task.description,
        task.status,
        task.priority,
        task.created_at,
        now,
        task.resolved_at ?? null,
        task.deleted_at ?? null,
        task.okf_type ?? null,
        task.lifecycle_status ?? 'stable',
        task.stale_after ?? null,
        task.generated_by ?? null,
        task.last_verified_at ?? null,
        task.last_verified_by ?? null,
        task.okf_sources ? JSON.stringify(task.okf_sources) : null,
        task.okf_verified ? JSON.stringify(task.okf_verified) : null,
        task.okf_usage_window ? JSON.stringify(task.okf_usage_window) : null,
        // v0.3 columns (specs/okf-v03 §B8): bound for INSERT and overwritten
        // on conflict — the dump is authoritative here, mirroring
        // EntryRepository.upsertForImport. The engine's in-place `upsert`
        // keeps its INSERT-only policy for both (§C3).
        task.stale_after_raw ?? null,
        task.okf_extra ? JSON.stringify(task.okf_extra) : null,
      ],
    );
  }

  /**
   * Soft-delete a task by ID. Sets deleted_at and updated_at.
   * Stages a DELETE outbox entry in the same transaction.
   * `tx` is REQUIRED.
   */
  async softDelete(id: string, entityId: string, tx: SQLiteAdapter): Promise<void> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    await executor.runAsync(
      `UPDATE ${this.prefix}tasks SET deleted_at = ?, updated_at = ? WHERE id = ? AND entity_id = ? AND deleted_at IS NULL`,
      [now, now, id, entityId],
    );
    await this.outbox.push(
      {
        entityId,
        tableName: 'tasks',
        recordId: id,
        operation: 'DELETE',
        payload: { id, entity_id: entityId, deleted_at: now },
      },
      tx,
    );
  }

  /**
   * Fetch all non-deleted tasks for an entity, ordered by priority DESC, created_at ASC.
   * Used by _getFullBundle().
   */
  async findAllByEntityId(entityId: string, tx?: SQLiteAdapter, opts?: { includeDeleted?: boolean }): Promise<WikiTask[]> {
    const executor = this.getExecutor(tx);
    const live = opts?.includeDeleted ? '' : ' AND deleted_at IS NULL';
    const rows = await executor.getAllAsync<any>(
      `SELECT * FROM ${this.prefix}tasks WHERE entity_id = ?${live} ORDER BY priority DESC, created_at ASC`,
      [entityId],
    );
    return rows.map(mapRowToTask);
  }

  /**
   * Bulk delete pruned tasks (already soft-deleted) by cutoff date.
   * Used by runPrune(). Returns number of deleted rows.
   */
  async bulkDeletePruned(
    entityId: string,
    cutoff: number,
    tx: SQLiteAdapter,
    opts?: { noCutoff?: boolean },
  ): Promise<number> {
    const executor = this.getExecutor(tx);
    // noCutoff (erase): every soft-deleted row, no timestamp predicate — a
    // nanosecond-epoch or TEXT-valued deleted_at never matches `<= cutoff`.
    const cutoffPredicate = opts?.noCutoff ? '' : ' AND deleted_at <= ?';
    const selectArgs: unknown[] = opts?.noCutoff ? [entityId] : [entityId, cutoff];
    const rowsToDelete = await executor.getAllAsync<{ id: string; deleted_at: number }>(
      `SELECT id, deleted_at FROM ${this.prefix}tasks WHERE entity_id = ? AND deleted_at IS NOT NULL${cutoffPredicate}`,
      selectArgs,
    );
    if (rowsToDelete.length === 0) return 0;

    const deleteArgs: unknown[] = opts?.noCutoff ? [entityId] : [entityId, cutoff];
    const result = await executor.runAsync(
      `DELETE FROM ${this.prefix}tasks WHERE entity_id = ? AND deleted_at IS NOT NULL${cutoffPredicate}`,
      deleteArgs,
    );

    for (const row of rowsToDelete) {
      await this.outbox.push(
        {
          entityId,
          tableName: 'tasks',
          recordId: row.id,
          operation: 'DELETE',
          payload: { id: row.id, entity_id: entityId, deleted_at: row.deleted_at },
        },
        tx,
      );
    }

    return result.changes;
  }

  /**
   * Soft-delete a task by ID within a transaction.
   * Stages a DELETE outbox entry in the same transaction.
   * `tx` is REQUIRED.
   */
  async softDeleteById(
    id: string,
    entityId: string,
    tx: SQLiteAdapter,
  ): Promise<{ changes: number }> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}tasks SET deleted_at = ?, updated_at = ? WHERE id = ? AND entity_id = ? AND deleted_at IS NULL`,
      [now, now, id, entityId],
    );
    if (result.changes > 0) {
      await this.outbox.push(
        {
          entityId,
          tableName: 'tasks',
          recordId: id,
          operation: 'DELETE',
          payload: { id, entity_id: entityId, deleted_at: now },
        },
        tx,
      );
    }
    return result;
  }

  /**
   * Bulk soft-delete all tasks for an entity.
   * Stages DELETE outbox entries for each row in the same transaction.
   * `tx` is REQUIRED.
   */
  async bulkSoftDeleteByEntityId(entityId: string, tx: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const now = Date.now();
    // Get IDs before updating for outbox staging
    const idsToDelete = await executor.getAllAsync<{ id: string }>(
      `SELECT id FROM ${this.prefix}tasks WHERE entity_id = ? AND deleted_at IS NULL`,
      [entityId],
    );
    const result = await executor.runAsync(
      `UPDATE ${this.prefix}tasks SET deleted_at = ?, updated_at = ? WHERE entity_id = ? AND deleted_at IS NULL`,
      [now, now, entityId],
    );
    // Stage outbox entries for each deleted record
    for (const row of idsToDelete) {
      await this.outbox.push({
        entityId,
        tableName: 'tasks',
        recordId: row.id,
        operation: 'DELETE',
        payload: { id: row.id, entity_id: entityId, deleted_at: now },
      }, tx);
    }
    return result.changes;
  }

  /**
   * Count live tasks for an entity. Used by forget({ dryRun, clearAll: true }).
   */
  async countLiveByEntityId(entityId: string, tx?: SQLiteAdapter): Promise<number> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${this.prefix}tasks
     WHERE entity_id = ? AND deleted_at IS NULL`,
      [entityId],
    );
    return row?.cnt ?? 0;
  }
}
