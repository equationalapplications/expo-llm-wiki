import type { SQLiteAdapter } from '../types';
import type { WikiDiagnosticInput } from '../utils/diagnostics';
import type { DiagnosticTarget } from '../utils/diagnostics';
import { emitDiagnostic } from '../utils/diagnostics';
import { isPlainObjectElement } from '../utils/okfVerified';
import {
  formatSourcesJson,
  formatVerifiedJson,
  latestVerified,
} from '@equationalapplications/core-okf';

export type OkfSource = {
  id?: string;
  resource: string;
  title?: string;
  author?: string;
  usage_count?: number;
  last_modified?: string;
  usage_window?: { from: string; to: string };
};
export type OkfVerifiedEntry = { by: string; at: string };

/**
 * DAO discipline (spec §8): only knowledge-content writes may bump `updated_at`.
 * Trust / provenance / lifecycle / freshness writes MUST NOT touch it. Every
 * `UPDATE` in this class is a non-content metadata write. Tests in
 * `__tests__/daoDiscipline.test.ts` and `__tests__/okfTrustWrites.test.ts`
 * snapshot the SQL via a logging adapter and assert the SET clause omits
 * `updated_at`.
 *
 * Deliberately does NOT push an outbox event, unlike `EntryRepository.upsert`
 * / `TaskRepository.upsert` (spec §8 "Outbox/transaction scope" note): outbox
 * delivery exists for *content* sync, and these writes are metadata, not
 * content, by the same reasoning that exempts them from `updated_at`. A
 * downstream sync consumer will not learn about a new verifier until the
 * next full re-export/re-import — accepted for v0.2.
 */
export class OkfTrustWritesRepository {
  constructor(
    private db: SQLiteAdapter,
    private prefix: string,
    /** #510 T4-R1 M1: INTENT §6 honest reporting — corrupt-element drops on
     * the append path emit a typed, content-free diagnostic when the caller
     * wired `onDiagnostic`. */
    private diagnostics?: DiagnosticTarget,
  ) {}

  private getExecutor(tx?: SQLiteAdapter): SQLiteAdapter {
    return tx ?? this.db;
  }

  /**
   * #510 T4-R1 M1 (INTENT §6 honest reporting): emit one content-free
   * `okf_verified_corrupt_dropped` diagnostic when this append drops
   * corrupt elements from the stored history and/or the caller's batch.
   * `count` aggregates both; `factId`/`taskId` names the row; no corrupt
   * value content ever rides the diagnostic.
   */
  private emitDroppedDiagnostic(
    idField: 'factId' | 'taskId',
    rowId: string,
    entityId: string,
    totalDropped: number,
  ): void {
    if (!this.diagnostics || totalDropped <= 0) return;
    const input: WikiDiagnosticInput = {
      code: 'okf_verified_corrupt_dropped',
      operation: 'write',
      trigger: 'call',
      entityId,
      detail: { [idField]: rowId, count: totalDropped },
    };
    emitDiagnostic(this.diagnostics, input);
  }

  /**
   * Count what this append will DROP from one row's stored history — the
   * json_group_array rewrite silently removes non-object elements, so
   * INTENT §6 requires the drop to be counted before it happens. json_valid
   * + array handling mirrors the append's own filter: invalid JSON or a
   * non-array stored value (bare mapping) drops the WHOLE stored value
   * (counted as one).
   */
  private async countStoredDropped(
    executor: SQLiteAdapter,
    table: string,
    rowId: string,
    entityId: string,
  ): Promise<number> {
    const shapeRow = await executor.getFirstAsync<{ okf_verified: string | null }>(
      `SELECT ${table}.okf_verified FROM ${table} WHERE ${table}.id = ? AND ${table}.entity_id = ?`,
      [rowId, entityId],
    );
    const raw = shapeRow?.okf_verified ?? null;
    if (raw === null) return 0; // nothing stored → nothing dropped
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return 1; // non-JSON stored value drops whole
    }
    if (!Array.isArray(parsed)) return 1; // bare mapping / scalar drops whole
    return parsed.filter((e) => !isPlainObjectElement(e)).length;
  }

  /**
   * Append one or more verification events to a fact's `okf_verified` JSON
   * array, atomically, in a single SQL statement.
   *
   * The implementation uses json_each over the existing array UNION ALL'd
   * with json_each over the new events wrapped in json_group_array — a single
   * UPDATE expression. SQLite serializes this against concurrent writers on
   * the same row, so two callers appending simultaneously cannot lose each
   * other's events (the previous implementation serialized only the supplied
   * array and overwrote, dropping any pre-existing history).
   *
   * Each element is rebuilt as `json_patch(old_entry, {by, at})`, not
   * `json_object('by', …, 'at', …)`, so stored entries keep their `x-` extras
   * across appends (spec okf-v03 §C landmine, refinement 29).
   *
   * Sets the `last_verified_*` convenience columns from the CALLER-PASSED
   * event list (review T3-tail7 #3 — the columns mirror the append batch,
   * not the post-merge history: a host that backfills an older event owns
   * the resulting value).
   *
   * Two §B8/§13.4 behaviors worth stating (review T4-R2 #4): the append is a
   * JSON merge-patch, so a stored event member patched with an absent `by` /
   * `at` loses that key (merge-patch null-deletes) rather than persisting an
   * explicit `null`; and every extra key the caller passes on an event rides
   * the stored JSON verbatim — inline extras for `verified[]` are the
   * documented §13.4 home, validated only by the §A3c wire bound at import.
   * #510 (review M2 + r3 M1; mechanism corrected T1.5 r1, filter
   * hardened T1.5 r2): the stored-history arm keeps only elements whose
   * json_each `type` column is 'object' — the column reports the
   * element's ACTUAL type, unlike `json_type(value)` which re-parses the
   * element text (a double-encoded string holding JSON read as 'object'
   * and json_patch laundered it into a fake event; probe-verified
   * 2026-12-05). The arm is also gated on `json_valid` + array-ness
   * (T4-R1 m1), so a non-array stored value (a bare mapping) or a
   * non-JSON stored value contributes nothing — true parity with the
   * stored-row readers (`parseJsonArray` / crate `parse_json_array` both
   * return `[]` for both shapes). The CALLER'S batch is filtered to
   * plain objects in TypeScript before the write — the same owner
   * predicate as the import sanitizer and the readers — so a
   * corrupt-only batch is a no-op and no corrupt element is ever
   * persisted (json_patch would rewrite a scalar 42 into `{}` and null
   * would ride into storage verbatim). Engine writers never store these
   * shapes — the import sanitizer normalizes at the boundary.
   *
   * #510 T4-R1 M1 (INTENT §6 honest reporting): every drop this append
   * performs — corrupt stored elements, a whole non-array/non-JSON stored
   * value, corrupt caller-batch elements — is counted and emitted as a
   * content-free `okf_verified_corrupt_dropped` diagnostic (when the
   * caller wired `onDiagnostic`).
   */
  async writeOkfTrust(
    entryId: string,
    entityId: string,
    verified: OkfVerifiedEntry[],
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    // Plain-object filter on the CALLER'S batch (T1.5 r2): the same owner
    // predicate as the import sanitizer and the readers (shared single
    // source, utils/okfVerified.ts — T4-R1 m4). json_patch would rewrite a
    // scalar 42 into {} (a fake machine-confirmed event) and null would
    // ride into storage verbatim; a corrupt-only batch is a no-op.
    const TABLE = `${this.prefix}entries`;
    const id = entryId;
    const idField = 'factId' as const;
    const batch = verified.filter(isPlainObjectElement);
    const batchDropped = verified.length - batch.length;
    if (batch.length === 0) {
      // #510 T4-R1 M1: even the no-op reports its drops (INTENT §6).
      const storedDropped = await this.countStoredDropped(executor, TABLE, id, entityId);
      this.emitDroppedDiagnostic(idField, id, entityId, batchDropped + storedDropped);
      return;
    }
    const latest = latestVerified(batch, Date.now());
    const newEventsJson = JSON.stringify(batch);
    // Count the stored-history drops BEFORE the rewrite consumes them.
    const storedDropped = await this.countStoredDropped(executor, TABLE, id, entityId);
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET okf_verified = COALESCE(
           (SELECT json_group_array(json_patch(s.old_entry, json_object('by', s.by_val, 'at', s.at_val)))
            FROM (
              SELECT value AS old_entry,
                     json_extract(value, '$.by') AS by_val,
                     json_extract(value, '$.at') AS at_val
              FROM json_each(CASE WHEN json_valid(${this.prefix}entries.okf_verified) AND json_type(${this.prefix}entries.okf_verified) = 'array' THEN ${this.prefix}entries.okf_verified ELSE '[]' END)
              WHERE type = 'object'
              UNION ALL
              SELECT value,
                     json_extract(value, '$.by'),
                     json_extract(value, '$.at')
              FROM json_each(?)
            ) AS s
            ORDER BY s.at_val),
           '[]'
         ),
         last_verified_by = ?,
         last_verified_at = ?
       WHERE id = ? AND entity_id = ?`,
      [newEventsJson, latest?.by ?? null, latest?.at ?? null, entryId, entityId],
    );
    this.emitDroppedDiagnostic(idField, id, entityId, batchDropped + storedDropped);
  }

  /** Replace the `sources` list (provenance). */
  async writeOkfSources(
    entryId: string,
    entityId: string,
    sources: OkfSource[],
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    const json = formatSourcesJson(sources);
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET okf_sources = ?
       WHERE id = ? AND entity_id = ?`,
      [json, entryId, entityId],
    );
  }

  /** Set the OKF v0.2 lifecycle status. */
  async setLifecycleStatus(
    entryId: string,
    entityId: string,
    status: 'draft' | 'stable' | 'deprecated',
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET lifecycle_status = ?
       WHERE id = ? AND entity_id = ?`,
      [status, entryId, entityId],
    );
  }

  /**
   * Set the absolute cutoff (epoch ms) for staleness, or NULL to clear.
   * §B3 mutual exclusivity (owner review fix 5): a valid cutoff clears
   * `stale_after_raw` — an old unparseable value must never survive a later
   * valid write and pin `isStale` true forever — and clearing NULLs both.
   * Does NOT touch `updated_at`.
   */
  async setStaleAfter(
    entryId: string,
    entityId: string,
    date: number | null,
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET stale_after = ?,
             stale_after_raw = NULL
       WHERE id = ? AND entity_id = ?`,
      [date, entryId, entityId],
    );
  }

  /** Set the producer / verifier actor string. Rare. */
  async setGeneratedBy(
    entryId: string,
    entityId: string,
    actor: string,
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}entries
         SET generated_by = ?
       WHERE id = ? AND entity_id = ?`,
      [actor, entryId, entityId],
    );
  }

  // The same five methods exist for tasks, with `tasks` instead of `entries`.
  // Tasks are symmetric per spec §2.5.

  /** Atomic append, task variant — mirrors {@link writeOkfTrust}. */
  async writeOkfTrustTask(
    taskId: string,
    entityId: string,
    verified: OkfVerifiedEntry[],
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    // Plain-object filter on the CALLER'S batch (T1.5 r2): the same owner
    // predicate as the import sanitizer and the readers (shared single
    // source, utils/okfVerified.ts — T4-R1 m4). json_patch would rewrite a
    // scalar 42 into {} (a fake machine-confirmed event) and null would
    // ride into storage verbatim; a corrupt-only batch is a no-op.
    const TABLE = `${this.prefix}tasks`;
    const id = taskId;
    const idField = 'taskId' as const;
    const batch = verified.filter(isPlainObjectElement);
    const batchDropped = verified.length - batch.length;
    if (batch.length === 0) {
      // #510 T4-R1 M1: even the no-op reports its drops (INTENT §6).
      const storedDropped = await this.countStoredDropped(executor, TABLE, id, entityId);
      this.emitDroppedDiagnostic(idField, id, entityId, batchDropped + storedDropped);
      return;
    }
    const latest = latestVerified(batch, Date.now());
    const newEventsJson = JSON.stringify(batch);
    // Count the stored-history drops BEFORE the rewrite consumes them.
    const storedDropped = await this.countStoredDropped(executor, TABLE, id, entityId);
    await executor.runAsync(
      `UPDATE ${this.prefix}tasks
         SET okf_verified = COALESCE(
           (SELECT json_group_array(json_patch(s.old_entry, json_object('by', s.by_val, 'at', s.at_val)))
            FROM (
              SELECT value AS old_entry,
                     json_extract(value, '$.by') AS by_val,
                     json_extract(value, '$.at') AS at_val
              FROM json_each(CASE WHEN json_valid(${this.prefix}tasks.okf_verified) AND json_type(${this.prefix}tasks.okf_verified) = 'array' THEN ${this.prefix}tasks.okf_verified ELSE '[]' END)
              WHERE type = 'object'
              UNION ALL
              SELECT value,
                     json_extract(value, '$.by'),
                     json_extract(value, '$.at')
              FROM json_each(?)
            ) AS s
            ORDER BY s.at_val),
           '[]'
         ),
         last_verified_by = ?,
         last_verified_at = ?
       WHERE id = ? AND entity_id = ?`,
      [newEventsJson, latest?.by ?? null, latest?.at ?? null, taskId, entityId],
    );
    this.emitDroppedDiagnostic(idField, id, entityId, batchDropped + storedDropped);
  }

  async writeOkfSourcesTask(
    taskId: string,
    entityId: string,
    sources: OkfSource[],
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    const json = formatSourcesJson(sources);
    await executor.runAsync(
      `UPDATE ${this.prefix}tasks
         SET okf_sources = ?
       WHERE id = ? AND entity_id = ?`,
      [json, taskId, entityId],
    );
  }

  async setLifecycleStatusTask(
    taskId: string,
    entityId: string,
    status: 'draft' | 'stable' | 'deprecated',
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}tasks
         SET lifecycle_status = ?
       WHERE id = ? AND entity_id = ?`,
      [status, taskId, entityId],
    );
  }

  /** Task variant of {@link setStaleAfter} — §B3 pair exclusivity included. */
  async setStaleAfterTask(
    taskId: string,
    entityId: string,
    date: number | null,
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}tasks
         SET stale_after = ?,
             stale_after_raw = NULL
       WHERE id = ? AND entity_id = ?`,
      [date, taskId, entityId],
    );
  }

  async setGeneratedByTask(
    taskId: string,
    entityId: string,
    actor: string,
    tx?: SQLiteAdapter,
  ): Promise<void> {
    const executor = this.getExecutor(tx);
    await executor.runAsync(
      `UPDATE ${this.prefix}tasks
         SET generated_by = ?
       WHERE id = ? AND entity_id = ?`,
      [actor, taskId, entityId],
    );
  }
}
