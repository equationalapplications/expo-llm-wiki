import { BaseRepository } from './BaseRepository';
import type { SQLiteAdapter, OntologyManifest, OntologyMode, OntologyUpdates } from '../types';
import { emptyManifest, mergeOntologyUpdates, validateManifest } from '../utils/ontology';

/** Meta-table key for an entity's OKF summary prose (profile v1 round-trip). */
export function entitySummaryMetaKey(entityId: string): string {
  return `entity_summary:${entityId}`;
}

/**
 * Meta-table key for an entity's OKF bundle-metadata record (§B7): the
 * root-index frontmatter round-trip, persisted beside
 * `entity_summary:${entityId}` and wiped with it (§D).
 */
export function bundleMetadataMetaKey(entityId: string): string {
  return `okf_bundle_metadata:${entityId}`;
}

/**
 * The op-based librarian's high-water mark on the `events` table. Stored
 * alongside `memory_checkpoint` / `heal_checkpoint` so an entity's
 * maintenance state stays in one row. See spec 2026-09-29 §4.1.
 */
export type LibrarianWatermark = { at: number; id: string };

/**
 * Explicit "nothing read yet" watermark. `at` is the smallest safe integer,
 * so every reader (`AFTER_SQL`) treats it exactly like no watermark for any
 * `created_at` a JavaScript Date can hold (±8.64e15 ms), including the zero
 * or negative values an import or OKF bundle with pre-1970 dates can carry.
 * Import does not range-check `created_at`; a value below
 * `Number.MIN_SAFE_INTEGER` would sort before the marker. Written when an auto trigger starts
 * ops on an entity with no legacy history, so the pass cannot misread the
 * trigger's already-advanced `memory_checkpoint` (spec ops-auto-first-batch §1).
 */
export const START_OF_LOG_WATERMARK: LibrarianWatermark = Object.freeze({ at: Number.MIN_SAFE_INTEGER, id: '' }) as LibrarianWatermark;

/** A `wal_checkpoint(TRUNCATE)` that did not fully drain the WAL (erase step 5/8). */
export class CheckpointIncompleteError extends Error {
  readonly code = 'erase_checkpoint_incomplete';
}

export class MetadataRepository extends BaseRepository {
  // CHECKPOINTS TABLE METHODS

  async getCheckpoint(entityId: string, tx: SQLiteAdapter): Promise<{ memory?: number; heal?: number }> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{
      memory_checkpoint: number | null;
      heal_checkpoint: number | null;
    }>(
      `SELECT memory_checkpoint, heal_checkpoint FROM ${this.prefix}checkpoints WHERE entity_id = ?`,
      [entityId],
    );
    if (!row) return {};
    return {
      memory: row.memory_checkpoint ?? undefined,
      heal: row.heal_checkpoint ?? undefined,
    };
  }

  async updateCheckpoint(
    entityId: string,
    updates: { memory?: number; heal?: number },
    tx: SQLiteAdapter,
  ): Promise<void> {
    const fields: string[] = [];
    const values: number[] = [];

    if (updates.memory !== undefined) {
      fields.push('memory_checkpoint = ?');
      values.push(updates.memory);
    }
    if (updates.heal !== undefined) {
      fields.push('heal_checkpoint = ?');
      values.push(updates.heal);
    }
    if (fields.length === 0) return;

    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `INSERT INTO ${this.prefix}checkpoints (entity_id, memory_checkpoint, heal_checkpoint)
       VALUES (?, ?, ?)
       ON CONFLICT(entity_id) DO UPDATE SET ${fields.join(', ')}`,
      [entityId, updates.memory ?? 0, updates.heal ?? 0, ...values],
    );
  }

  async deleteCheckpoint(entityId: string, tx: SQLiteAdapter): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `DELETE FROM ${this.prefix}checkpoints WHERE entity_id = ?`,
      [entityId],
    );
  }

  /**
   * Read the op-based librarian's high-water mark. Returns `null` when the
   * entity has never had its watermark set.
   */
  async getLibrarianWatermark(entityId: string, tx: SQLiteAdapter): Promise<LibrarianWatermark | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{
      librarian_watermark_at: number | null;
      librarian_watermark_id: string | null;
    }>(
      `SELECT librarian_watermark_at, librarian_watermark_id FROM ${this.prefix}checkpoints WHERE entity_id = ?`,
      [entityId],
    );
    if (!row || row.librarian_watermark_at == null || row.librarian_watermark_id == null) {
      return null;
    }
    return { at: row.librarian_watermark_at, id: row.librarian_watermark_id };
  }

  /**
   * Write the op-based librarian's high-water mark. Uses `ON CONFLICT`
   * `DO UPDATE` so existing `memory_checkpoint` / `heal_checkpoint` rows
   * are preserved verbatim.
   */
  async setLibrarianWatermark(entityId: string, wm: LibrarianWatermark, tx: SQLiteAdapter): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `INSERT INTO ${this.prefix}checkpoints (entity_id, memory_checkpoint, heal_checkpoint, librarian_watermark_at, librarian_watermark_id)
       VALUES (?, 0, 0, ?, ?)
       ON CONFLICT(entity_id) DO UPDATE SET
         librarian_watermark_at = excluded.librarian_watermark_at,
         librarian_watermark_id = excluded.librarian_watermark_id`,
      [entityId, wm.at, wm.id],
    );
  }

  // META TABLE METHODS

  async getMeta(key: string, tx?: SQLiteAdapter): Promise<string | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ value: string }>(
      `SELECT value FROM ${this.prefix}meta WHERE key = ?`,
      [key],
    );
    return row ? row.value : null;
  }

  async setMeta(key: string, value: string, tx: SQLiteAdapter): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `INSERT INTO ${this.prefix}meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  }

  async deleteMeta(key: string, tx?: SQLiteAdapter): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `DELETE FROM ${this.prefix}meta WHERE key = ?`,
      [key],
    );
  }

  async clearDimensionMismatch(tx: SQLiteAdapter): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `DELETE FROM ${this.prefix}meta WHERE key = 'embedding_dimension_mismatch'`,
    );
  }

  async tableExists(tableName: string, tx?: SQLiteAdapter): Promise<boolean> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
      [tableName],
    );
    return row != null;
  }

  async getTableDdl(tableName: string, tx?: SQLiteAdapter): Promise<string | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{ sql: string | null }>(
      `SELECT sql FROM sqlite_master WHERE type='table' AND name=?`,
      [tableName],
    );
    return row?.sql ?? null;
  }

  /**
   * `PRAGMA wal_checkpoint(TRUNCATE)`, verified: `busy !== 0` or
   * `log !== checkpointed` means frames survive in the WAL, so a deleted
   * row's bytes may still be on disk. Non-WAL reports (0,-1,-1) = complete.
   */
  async checkpointTruncateVerified(): Promise<void> {
    const row = await this.db.getFirstAsync<{ busy: number; log: number; checkpointed: number }>(
      `PRAGMA wal_checkpoint(TRUNCATE)`,
    );
    // SQLite always returns a row; an adapter that returns none has nothing to verify.
    if (row && (row.busy !== 0 || row.log !== row.checkpointed)) {
      throw new CheckpointIncompleteError(
        `wal_checkpoint(TRUNCATE) incomplete (busy=${row?.busy}, log=${row?.log}, checkpointed=${row?.checkpointed})`,
      );
    }
  }

  async vacuum(): Promise<void> {
    await this.checkpointTruncateVerified();
    await this.db.execAsync(`VACUUM`);
    await this.checkpointTruncateVerified();
  }

  /**
   * True when `table` has `column`. A never-set-up or not-yet-migrated store
   * (the #316 recovery path) lacks columns later migrations add; callers that
   * must run there probe first.
   */
  async columnExists(table: string, column: string, tx?: SQLiteAdapter): Promise<boolean> {
    const cols = await this.getExecutor(tx).getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    return cols.some((c) => c.name === column);
  }

  /**
   * Returns the set of distinct `entity_id` values across entries/tasks/events.
   *
   * Deliberately widened from a prior `WHERE deleted_at IS NULL` form: the
   * returned set intentionally includes entities whose only rows are
   * soft-deleted, so the host's maintenance sweep can visit such
   * "decommissioned-scope" namespaces and reap the soft-deleted rows. Sorting
   * is `entity_id COLLATE BINARY` for stable, locale-independent ordering.
   *
   * With `opts.softDeletedAtOrBefore` the walk is narrowed to entities holding
   * at least one soft-deleted entry, task or forgotten event with `deleted_at` at or before
   * that cutoff (erase's hard-delete walk, forget-erasure spec §2). Without
   * the option the host-facing semantics above are unchanged.
   */
  async getDistinctEntityIds(tx?: SQLiteAdapter, opts?: { softDeletedAtOrBefore?: number; softDeletedAll?: boolean }): Promise<string[]> {
    const executor = this.getExecutor(tx);
    // Events carry tombstones only from schema v19; an unmigrated store has none.
    const eventTombstones = (opts?.softDeletedAll || opts?.softDeletedAtOrBefore !== undefined)
      && await this.columnExists(`${this.prefix}events`, 'forgotten_at', tx);
    if (opts?.softDeletedAll) {
      // Erase's walk: EVERY soft-deleted row, no timestamp predicate at all. A
      // numeric cutoff (even MAX_SAFE_INTEGER) is still a cutoff — a tombstone
      // above it (nanosecond-epoch exports) or a TEXT-valued one (SQLite ranks
      // TEXT above INTEGER, so `<= number` never matches) would escape.
      const rows = await executor.getAllAsync<{ entity_id: string }>(
        `SELECT DISTINCT entity_id FROM (
           SELECT entity_id FROM ${this.prefix}entries WHERE deleted_at IS NOT NULL
           UNION
           SELECT entity_id FROM ${this.prefix}tasks WHERE deleted_at IS NOT NULL
           ${eventTombstones ? `UNION
           SELECT entity_id FROM ${this.prefix}events WHERE forgotten_at IS NOT NULL` : ''}
         ) ORDER BY entity_id COLLATE BINARY`,
      );
      return rows.map(r => r.entity_id);
    }
    if (opts?.softDeletedAtOrBefore !== undefined) {
      const cutoff = opts.softDeletedAtOrBefore;
      const rows = await executor.getAllAsync<{ entity_id: string }>(
        `SELECT DISTINCT entity_id FROM (
           SELECT entity_id FROM ${this.prefix}entries WHERE deleted_at IS NOT NULL AND deleted_at <= ?
           UNION
           SELECT entity_id FROM ${this.prefix}tasks WHERE deleted_at IS NOT NULL AND deleted_at <= ?
           ${eventTombstones ? `UNION
           SELECT entity_id FROM ${this.prefix}events WHERE forgotten_at IS NOT NULL AND forgotten_at <= ?` : ''}
         ) ORDER BY entity_id COLLATE BINARY`,
        eventTombstones ? [cutoff, cutoff, cutoff] : [cutoff, cutoff],
      );
      return rows.map(r => r.entity_id);
    }
    const rows = await executor.getAllAsync<{ entity_id: string }>(
      `SELECT DISTINCT entity_id FROM (
         SELECT entity_id FROM ${this.prefix}entries
         UNION
         SELECT entity_id FROM ${this.prefix}tasks
         UNION
         SELECT entity_id FROM ${this.prefix}events
       ) ORDER BY entity_id COLLATE BINARY`,
    );
    return rows.map(r => r.entity_id);
  }

  async getManifest(entityId: string, tx?: SQLiteAdapter): Promise<{
    mode: OntologyMode;
    manifest: OntologyManifest;
  } | null> {
    const executor = this.getExecutor(tx);
    const row = await executor.getFirstAsync<{
      mode: string;
      manifest_json: string;
    }>(`SELECT mode, manifest_json FROM ${this.prefix}entity_manifests WHERE entity_id = ?`, [entityId]);
    if (!row) return null;
    if (row.mode !== 'off' && row.mode !== 'strict' && row.mode !== 'emergent') {
      throw new Error(`Invalid ontology mode for entity ${entityId}: ${JSON.stringify(row.mode)}`);
    }
    let manifest: OntologyManifest;
    try {
      manifest = JSON.parse(row.manifest_json) as OntologyManifest;
    } catch (error) {
      throw new Error(`Invalid manifest_json for entity ${entityId}: ${(error as Error).message}`);
    }
    validateManifest(manifest);
    return {
      mode: row.mode,
      manifest,
    };
  }

  /**
   * Write an entity's manifest.
   *
   * `opts.ifAbsent` selects the conflict behaviour:
   * - omitted / `false` — upsert. An existing row is replaced.
   * - `true` — create-if-absent. An existing row is left exactly as it is.
   *
   * Returns whether this call actually wrote a row. Under `ifAbsent` a `false`
   * result means another writer got there first; the check and the write are one
   * statement, so there is no window between them.
   */
  async setManifest(
    entityId: string,
    data: { mode: OntologyMode; manifest: OntologyManifest },
    tx: SQLiteAdapter,
    opts?: { ifAbsent?: boolean },
  ): Promise<boolean> {
    validateManifest(data.manifest);
    const executor = this.getExecutor(tx);
    const conflictClause = opts?.ifAbsent
      ? 'ON CONFLICT(entity_id) DO NOTHING'
      : `ON CONFLICT(entity_id) DO UPDATE SET
           mode = excluded.mode, manifest_json = excluded.manifest_json, updated_at = excluded.updated_at`;
    const result = await executor.runAsync(
      `INSERT INTO ${this.prefix}entity_manifests (entity_id, mode, manifest_json, updated_at)
       VALUES (?, ?, ?, ?)
       ${conflictClause}`,
      [entityId, data.mode, JSON.stringify(data.manifest), Date.now()],
    );
    return result.changes > 0;
  }

  async mergeManifestUpdates(
    entityId: string,
    updates: OntologyUpdates,
    tx: SQLiteAdapter,
  ): Promise<{ manifest: OntologyManifest; rejected: string[] }> {
    const current = (await this.getManifest(entityId, tx)) ?? {
      mode: 'emergent' as OntologyMode,
      manifest: emptyManifest(),
    };
    const { manifest: merged, rejected } = mergeOntologyUpdates(current.manifest, updates);
    await this.setManifest(entityId, { mode: current.mode, manifest: merged }, tx);
    return { manifest: merged, rejected };
  }
}
