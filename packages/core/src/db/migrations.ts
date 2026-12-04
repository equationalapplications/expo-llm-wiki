import type { SQLiteAdapter } from '../types';
import { createResurrectTrigger, createTemporalIndexesIfColumnsExist } from './schema';
import { fts5PendingIndexesDdl } from '../services/search/fts5Sql';

export interface Migration {
  version: number;
  description: string;
  run: (db: SQLiteAdapter, prefix: string) => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'Rebuild FTS5 with porter unicode61 tokenizer (superseded by v2)',
    run: async (_db, _prefix) => {
      // This migration is superseded by v2 which drops FTS5 entirely.
      // It is kept as a no-op so upgrade paths from v0 do not require FTS5 support.
    },
  },
  {
    version: 2,
    description: 'Remove FTS5; add embedding column for semantic retrieval',
    run: async (db, prefix) => {
      // Drop FTS5 artifacts in a transaction.
      await db.withTransactionAsync(async (tx) => {
        await tx.execAsync(`
          DROP TRIGGER IF EXISTS ${prefix}entries_ai;
          DROP TRIGGER IF EXISTS ${prefix}entries_ad;
          DROP TRIGGER IF EXISTS ${prefix}entries_au;
          DROP TABLE IF EXISTS ${prefix}entries_fts;
        `);
      });
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // SQLite (and expo-sqlite) do not permit schema alterations inside
      // a BEGIN...COMMIT block.
      const cols = await db.getAllAsync<{ name: string }>(
        `PRAGMA table_info(${prefix}entries)`
      );
      if (!cols.some(c => c.name === 'embedding')) {
        await db.execAsync(`ALTER TABLE ${prefix}entries ADD COLUMN embedding TEXT`);
      }
    },
  },
  {
    version: 3,
    description: 'Add embedding_blob BLOB column for Float32Array vector storage',
    run: async (db, prefix) => {
      const cols = await db.getAllAsync<{ name: string }>(
        `PRAGMA table_info(${prefix}entries)`
      );
      if (!cols.some(c => c.name === 'embedding_blob')) {
        await db.execAsync(
          `ALTER TABLE ${prefix}entries ADD COLUMN embedding_blob BLOB`
        );
      }
      // The resurrect trigger was built without this column; rebuild it with it.
      await createResurrectTrigger(db, prefix);
    },
  },
  {
    version: 4,
    description: 'Create outbox table for change data capture',
    run: async (db, prefix) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS ${prefix}outbox (
          id TEXT PRIMARY KEY,
          entity_id TEXT NOT NULL,
          table_name TEXT NOT NULL,
          record_id TEXT NOT NULL,
          operation TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ${prefix}outbox_entity_id_created_at
          ON ${prefix}outbox (entity_id, created_at);
      `);
    },
  },
  {
    version: 5,
    description: 'Add okf_type to entries/tasks for OKF type fidelity; create edges table for OKF graph import',
    run: async (db, prefix) => {
      for (const table of ['entries', 'tasks'] as const) {
        const cols = await db.getAllAsync<{ name: string }>(
          `PRAGMA table_info(${prefix}${table})`
        );
        if (!cols.some(c => c.name === 'okf_type')) {
          await db.execAsync(`ALTER TABLE ${prefix}${table} ADD COLUMN okf_type TEXT`);
        }
      }
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS ${prefix}edges (
          id TEXT PRIMARY KEY,
          entity_id TEXT NOT NULL,
          source_id TEXT NOT NULL,
          target_id TEXT NOT NULL,
          edge_type TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(entity_id, source_id, target_id, edge_type)
        );
        CREATE INDEX IF NOT EXISTS ${prefix}edges_entity_idx ON ${prefix}edges (entity_id);
      `);
    },
  },
  {
    version: 6,
    description: 'Add entity_manifests table for per-entity ontology state',
    run: async (db, prefix) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS ${prefix}entity_manifests (
          entity_id TEXT PRIMARY KEY,
          mode TEXT NOT NULL DEFAULT 'off',
          manifest_json TEXT NOT NULL DEFAULT '{"node_types":[],"edge_types":[]}',
          updated_at INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 7,
    description: 'Add ontology_checked_at to entries for ontology backfill recheck cooldown',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // SQLite (and expo-sqlite) do not permit schema alterations inside
      // a BEGIN...COMMIT block. Same pattern as v2/v3/v5.
      const cols = await db.getAllAsync<{ name: string }>(
        `PRAGMA table_info(${prefix}entries)`
      );
      if (!cols.some(c => c.name === 'ontology_checked_at')) {
        await db.execAsync(
          `ALTER TABLE ${prefix}entries ADD COLUMN ontology_checked_at INTEGER`
        );
      }
    },
  },
  {
    version: 8,
    description: 'Add heal_checked_at to entries for heal recheck cooldown',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // SQLite (and expo-sqlite) do not permit schema alterations inside
      // a BEGIN...COMMIT block. Same pattern as v2/v3/v5/v7.
      const cols = await db.getAllAsync<{ name: string }>(
        `PRAGMA table_info(${prefix}entries)`
      );
      if (!cols.some(c => c.name === 'heal_checked_at')) {
        await db.execAsync(
          `ALTER TABLE ${prefix}entries ADD COLUMN heal_checked_at INTEGER`
        );
      }
    },
  },
  {
    version: 9,
    description: 'add_source_ref_index',
    run: async (db, prefix) => {
      // Defense-in-depth safety net for the #79 TOCTOU race fix. The original
      // design put a UNIQUE index on `entries(entity_id, source_hash)`, but
      // that conflates per-fact and per-sourceRef granularity: a single
      // `ingestDocument` writes N facts that all share
      // (entity_id, source_ref, source_hash), and the 2nd–Nth inserts hit
      // SQLITE_CONSTRAINT_UNIQUE inside the normal multi-fact path. The
      // correct invariant is "at most one sourceRef per (entity, hash)", so
      // the constraint lives on a dedicated per-(entity, hash) table that
      // records the canonical sourceRef for each hash. See
      // docs/superpowers/specs/2026-08-07-dependabot-concurrency-release-hygiene-design.md §B1.
      //
      // Abort path: if any (entity_id, source_hash) already has live rows
      // under multiple distinct source_refs, a previous race beat the new
      // app-level guard. The migration aborts with an actionable error
      // rather than auto-resolving — auto-resolving would either destroy
      // facts or pick a wrong canonical, both worse than failing safe. The
      // thrown error escapes setup() BEFORE this migration's CREATE TABLE and
      // backfill run, so the backfill never runs and schema_version is never
      // advanced. (Under migrations 'allow', setupDatabase's every-open DDL
      // has already created source_ref_index, empty; forget() handles the
      // table being absent on a pre-v9 open too — #316.)
      const duplicates = await db.getAllAsync<{ entity_id: string; source_hash: string; n_refs: number }>(
        `SELECT entity_id, source_hash, COUNT(DISTINCT source_ref) AS n_refs
         FROM ${prefix}entries
         WHERE deleted_at IS NULL AND source_hash IS NOT NULL
         GROUP BY entity_id, source_hash
         HAVING COUNT(DISTINCT source_ref) > 1`
      );
      if (duplicates.length > 0) {
        const sample = duplicates
          .slice(0, 5)
          .map(d => `(entity_id=${d.entity_id}, source_hash=${d.source_hash.slice(0, 12)}…, n_refs=${d.n_refs})`)
          .join(', ');
        throw new Error(
          `Migration v9 (add_source_ref_index) failed: existing live rows have multiple sourceRefs sharing a hash. ` +
          `Found ${duplicates.length} duplicate (entity_id, source_hash) groups. ` +
          `First ${Math.min(5, duplicates.length)}: ${sample}. ` +
          `Resolve each group by calling forget(entityId, { sourceRef: <loser>, sourceHash: <group's full source_hash> }) for every losing sourceRef in that group (works on pre-v9 databases; list full hashes with the query in the docs' errors reference), then re-run setup().`
        );
      }
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS ${prefix}source_ref_index (
          id TEXT PRIMARY KEY,
          entity_id TEXT NOT NULL,
          source_hash TEXT NOT NULL,
          source_ref TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          deleted_at INTEGER
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ${prefix}idx_source_ref_hash
          ON ${prefix}source_ref_index (entity_id, source_hash)
          WHERE deleted_at IS NULL;`
      );
      // Backfill: for each (entity_id, source_hash) group with live entries,
      // pick the sourceRef of the entry that wins
      // `ROW_NUMBER() OVER (PARTITION BY entity_id, source_hash ORDER BY updated_at ASC, id ASC) = 1`.
      // The tie-breaker `id ASC` matches `findLatestSourceHash` ordering so
      // the canonical row is deterministic. INSERT OR IGNORE with a
      // deterministic ID (`sri_<entity_id>:<source_hash>`) makes the backfill
      // idempotent — re-running v9 is a no-op.
      await db.execAsync(
        `INSERT OR IGNORE INTO ${prefix}source_ref_index (id, entity_id, source_hash, source_ref, created_at, deleted_at)
         SELECT
           'sri:' || entity_id || ':' || source_hash,
           entity_id,
           source_hash,
           source_ref,
           updated_at,
           NULL
         FROM (
           SELECT
             entity_id, source_hash, source_ref, updated_at,
             ROW_NUMBER() OVER (
               PARTITION BY entity_id, source_hash
               ORDER BY updated_at ASC, id ASC
             ) AS rn
           FROM ${prefix}entries
           WHERE deleted_at IS NULL
             AND source_hash IS NOT NULL
             AND source_ref IS NOT NULL
         ) ranked
         WHERE rn = 1;`
      );
    },
  },
  {
    version: 10,
    description: 'OKF v0.2: add lifecycle_status, stale_after, generated_by, last_verified_*, okf_sources, okf_verified, okf_usage_window to entries and tasks',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction — same constraint
      // as v2/v3/v5/v7/v8. We do all eight columns per table, then indexes, inside
      // a single execAsync batch where possible. SQLite ALTER on the same table from
      // separate statements is fine; we just can't wrap it in BEGIN...COMMIT.
      for (const table of ['entries', 'tasks'] as const) {
        const cols = await db.getAllAsync<{ name: string }>(
          `PRAGMA table_info(${prefix}${table})`
        );
        const existing = new Set(cols.map((c) => c.name));
        const adds: Array<[string, string]> = [
          ['lifecycle_status', `ALTER TABLE ${prefix}${table} ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'stable'`],
          ['stale_after', `ALTER TABLE ${prefix}${table} ADD COLUMN stale_after INTEGER`],
          ['generated_by', `ALTER TABLE ${prefix}${table} ADD COLUMN generated_by TEXT`],
          ['last_verified_at', `ALTER TABLE ${prefix}${table} ADD COLUMN last_verified_at INTEGER`],
          ['last_verified_by', `ALTER TABLE ${prefix}${table} ADD COLUMN last_verified_by TEXT`],
          ['okf_sources', `ALTER TABLE ${prefix}${table} ADD COLUMN okf_sources TEXT`],
          ['okf_verified', `ALTER TABLE ${prefix}${table} ADD COLUMN okf_verified TEXT`],
          ['okf_usage_window', `ALTER TABLE ${prefix}${table} ADD COLUMN okf_usage_window TEXT`],
        ];
        for (const [name, sql] of adds) {
          if (!existing.has(name)) await db.execAsync(sql);
        }
      }
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS ${prefix}entries_lifecycle_status_idx ON ${prefix}entries(lifecycle_status);
        CREATE INDEX IF NOT EXISTS ${prefix}entries_stale_after_idx ON ${prefix}entries(stale_after);
        CREATE INDEX IF NOT EXISTS ${prefix}entries_last_verified_at_idx ON ${prefix}entries(last_verified_at);
        CREATE INDEX IF NOT EXISTS ${prefix}tasks_lifecycle_status_idx ON ${prefix}tasks(lifecycle_status);
        CREATE INDEX IF NOT EXISTS ${prefix}tasks_stale_after_idx ON ${prefix}tasks(stale_after);
        CREATE INDEX IF NOT EXISTS ${prefix}tasks_last_verified_at_idx ON ${prefix}tasks(last_verified_at);
      `);
    },
  },
  {
    version: 11,
    description: 'Add embedding_failed_at, embedding_failure_kind, embedding_attempts to entries for embed retry state',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // SQLite (and expo-sqlite) do not permit schema alterations inside
      // a BEGIN...COMMIT block. Same pattern as v2/v3/v5/v7/v8/v10.
      // Only the entries table gets these columns — tasks are never embedded.
      const cols = await db.getAllAsync<{ name: string }>(
        `PRAGMA table_info(${prefix}entries)`
      );
      const existing = new Set(cols.map((c) => c.name));
      const adds: Array<[string, string]> = [
        ['embedding_failed_at', `ALTER TABLE ${prefix}entries ADD COLUMN embedding_failed_at INTEGER`],
        ['embedding_failure_kind', `ALTER TABLE ${prefix}entries ADD COLUMN embedding_failure_kind TEXT`],
        ['embedding_attempts', `ALTER TABLE ${prefix}entries ADD COLUMN embedding_attempts INTEGER NOT NULL DEFAULT 0`],
      ];
      for (const [name, sql] of adds) {
        if (!existing.has(name)) await db.execAsync(sql);
      }
      // The resurrect trigger was built without these columns; rebuild it with them.
      await createResurrectTrigger(db, prefix);
    },
  },
  {
    version: 12,
    description: 'Replace edges_entity_idx with composite edges(entity_id, id) for keyset paging',
    run: async (db, prefix) => {
      // lint() pages edges with `entity_id = ? AND id > ? ORDER BY id LIMIT ?`.
      // With only (entity_id) indexed, every page read and sorted the entity's
      // whole edge set. The composite index makes each page a bounded range
      // scan, and its leading column serves every other `entity_id = ?` edges
      // query, so the single-column index is redundant. Create before drop so
      // edges is never without an entity_id index. Both statements are
      // idempotent.
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS ${prefix}edges_entity_id_idx ON ${prefix}edges(entity_id, id);
        DROP INDEX IF EXISTS ${prefix}edges_entity_idx;
      `);
    },
  },
  {
    version: 13,
    description: 'Temporal facts: valid_from/valid_to/superseded_by/superseded_at on entries, occurred_at on events, librarian watermark on checkpoints',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // same constraint as v2/v3/v5/v7/v8/v10/v11. No backfill: NULL valid_from
      // means "since created_at" and is read through COALESCE (spec §4.1).
      const adds: Array<[string, string, string]> = [
        ['entries', 'valid_from', 'INTEGER'],
        ['entries', 'valid_to', 'INTEGER'],
        ['entries', 'superseded_by', 'TEXT'],
        ['entries', 'superseded_at', 'INTEGER'],
        ['events', 'occurred_at', 'INTEGER'],
        ['checkpoints', 'librarian_watermark_at', 'INTEGER'],
        ['checkpoints', 'librarian_watermark_id', 'TEXT'],
      ];
      const existingByTable = new Map<string, Set<string>>();
      for (const [table, column, type] of adds) {
        let existing = existingByTable.get(table);
        if (!existing) {
          const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${prefix}${table})`);
          existing = new Set(cols.map((c) => c.name));
          existingByTable.set(table, existing);
        }
        if (!existing.has(column)) {
          await db.execAsync(`ALTER TABLE ${prefix}${table} ADD COLUMN ${column} ${type}`);
          existing.add(column);
        }
      }
      await createTemporalIndexesIfColumnsExist(db, prefix);
    },
  },
  {
    version: 14,
    description: 'Partial index for the every-open legacy source_type probe',
    run: async (db, prefix) => {
      // ONLY the index. The source_ref normalize is a separate stamp-checked,
      // watermark-resumable step after the migrations loop (sourceRefNormalize.ts).
      await createLegacySourceTypeIndex(db, prefix);
    },
  },
  {
    version: 15,
    description: 'fts_pending(id) and fts_pending(entity_id) indexes for the ids-first and entity-targeted drains',
    run: async (db, prefix) => {
      // Only where the ledger exists. A MiniSearch or detached store has none;
      // Fts5IndexStrategy.init creates these with the table when it (re)attaches.
      const row = await db.getFirstAsync<{ n: number }>(
        `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`, [`${prefix}fts_pending`]);
      if (row?.n) await db.execAsync(fts5PendingIndexesDdl(prefix));
    },
  },
  {
    version: 16,
    description: 'Source pointers on librarian facts: nullable source_pointer TEXT on entries',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // same constraint as v2/v3/v5/v7/v8/v10/v11/v13. Idempotent PRAGMA guard
      // (v13 pattern). No backfill: facts stored before this release have no
      // producer for a pointer; null is the honest value (spec §Non-goals).
      const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${prefix}entries)`);
      const existing = new Set(cols.map((c) => c.name));
      if (!existing.has('source_pointer')) {
        await db.execAsync(`ALTER TABLE ${prefix}entries ADD COLUMN source_pointer TEXT`);
      }
    },
  },
  {
    version: 17,
    description: 'add_source_store',
    run: async (db, prefix) => {
      // Spec §3. Pure DDL; the every-open DDL has already created both tables,
      // empty. Abort (before any write) only on a table carrying rows or a
      // column set that differs from §3 — a corrupt or half-applied attempt.
      const expected: Record<string, string[]> = {
        source_documents: ['id', 'entity_id', 'source_ref', 'source_hash', 'text', 'text_hash', 'char_count', 'created_at'],
        source_passages: ['id', 'entity_id', 'document_id', 'seq', 'start_offset', 'end_offset'],
      };
      for (const [table, want] of Object.entries(expected)) {
        const full = `${prefix}${table}`;
        const cols = (await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${full})`)).map((c) => c.name);
        if (cols.length === 0) continue; // absent: created below
        const same = cols.length === want.length && want.every((c) => cols.includes(c));
        if (!same) {
          throw new Error(
            `Migration v17 (add_source_store) failed: table ${full} exists with columns [${cols.join(', ')}], ` +
            `expected [${want.join(', ')}]. Drop the stray table (it predates the source store) and re-run setup().`
          );
        }
        const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${full}`);
        if (row && row.n > 0) {
          throw new Error(
            `Migration v17 (add_source_store) failed: table ${full} already holds ${row.n} row(s), ` +
            `but no source text exists before v17. Back up and drop the table, then re-run setup().`
          );
        }
      }
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS ${prefix}source_documents (
          id TEXT PRIMARY KEY,
          entity_id TEXT NOT NULL,
          source_ref TEXT NOT NULL,
          source_hash TEXT NOT NULL,
          text TEXT NOT NULL,
          text_hash TEXT NOT NULL,
          char_count INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ${prefix}idx_source_documents_ref
          ON ${prefix}source_documents (entity_id, source_ref);
        CREATE UNIQUE INDEX IF NOT EXISTS ${prefix}idx_source_documents_hash
          ON ${prefix}source_documents (entity_id, source_hash);
        CREATE TABLE IF NOT EXISTS ${prefix}source_passages (
          id TEXT PRIMARY KEY,
          entity_id TEXT NOT NULL,
          document_id TEXT NOT NULL,
          seq INTEGER NOT NULL,
          start_offset INTEGER NOT NULL,
          end_offset INTEGER NOT NULL
        );`
      );
      // Backfill: intentionally a no-op — no source text exists on any
      // database today, so re-running v17 is trivially idempotent.
    },
  },
  {
    version: 18,
    description: 'Partial index on entries(entity_id, deleted_at) for prune and tombstone probes; nullable prior_valid_to column recording the scheduled end a supersede overwrote; nullable derived_events column listing the events an in-place librarian merge drew on',
    run: async (db, prefix) => {
      // Shared v18 (owner ruling 2026-11-23): #443, #451 and #450 land in ONE
      // schema version. This body only calls named, idempotent helpers, so a
      // later PR appends one helper call here. Do not inline DDL. The three PRs
      // land in ONE push to main (stacked; only the top PR merges). If a release
      // ever ships v18 before they land, the rest go in v19 instead.
      await createEntriesDeletedIndex(db, prefix);
      await addPriorValidToColumn(db, prefix);
      await addDerivedEventsColumn(db, prefix);
    },
  },
  {
    version: 19,
    description: 'Nullable events.forgotten_at column and partial index marking events the host forgot with forget({ eventId }) (specs/forget-event-exclusion)',
    run: async (db, prefix) => {
      await addEventsForgottenAtColumn(db, prefix);
      await createEventsForgottenIndex(db, prefix);
    },
  },
  {
    version: 20,
    description: 'OKF v0.3: nullable stale_after_raw (unparseable wire stale_after, verbatim) and okf_extra (unmapped frontmatter keys, JSON) on entries and tasks (specs/okf-v03 §F)',
    run: async (db, prefix) => {
      // ALTER TABLE ADD COLUMN must run outside any explicit transaction —
      // same constraint as v2/v3/v5/v7/v8/v10/v11/v13/v16. Idempotent PRAGMA
      // guard (v10 pattern), both tables. No indexes: verbatim/JSON columns
      // with no filter queries (spec §F). No backfill: NULL = nothing to
      // preserve — facts stored before this release carry no raw leftover and
      // no unmapped keys.
      for (const table of ['entries', 'tasks'] as const) {
        const cols = await db.getAllAsync<{ name: string }>(
          `PRAGMA table_info(${prefix}${table})`
        );
        const existing = new Set(cols.map((c) => c.name));
        const adds: Array<[string, string]> = [
          ['stale_after_raw', `ALTER TABLE ${prefix}${table} ADD COLUMN stale_after_raw TEXT`],
          ['okf_extra', `ALTER TABLE ${prefix}${table} ADD COLUMN okf_extra TEXT`],
        ];
        for (const [name, sql] of adds) {
          if (!existing.has(name)) await db.execAsync(sql);
        }
      }
    },
  },
];

/**
 * v19 (specs/forget-event-exclusion §1): nullable forgotten_at INTEGER on
 * events (epoch ms; NULL = live). ALTER TABLE ADD COLUMN must run outside any
 * explicit transaction. Idempotent PRAGMA guard (v16/v18 pattern). No
 * backfill: no event is forgotten before this release.
 */
export async function addEventsForgottenAtColumn(db: SQLiteAdapter, prefix: string): Promise<void> {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${prefix}events)`);
  if (!cols.some((c) => c.name === 'forgotten_at')) {
    await db.execAsync(`ALTER TABLE ${prefix}events ADD COLUMN forgotten_at INTEGER`);
  }
}

/**
 * Partial index serving the forgotten-event prune and erase probes. Created
 * only by v19 and the fresh-store path (createEntriesDeletedIndex pattern), so
 * a `migrations: 'refuse'` open defers its build. Idempotent.
 */
export async function createEventsForgottenIndex(db: SQLiteAdapter, prefix: string): Promise<void> {
  await db.execAsync(
    `CREATE INDEX IF NOT EXISTS ${prefix}events_forgotten_idx ON ${prefix}events(entity_id, forgotten_at) ` +
      `WHERE forgotten_at IS NOT NULL`,
  );
}

/**
 * v18 DDL (supersede-future-valid-to D1): nullable `prior_valid_to INTEGER` on
 * entries. Idempotent via a PRAGMA table_info guard (v13/v16 pattern); must run
 * outside any explicit transaction (ALTER TABLE ADD COLUMN). No backfill:
 * nothing to backfill from. Exported so the v18 body stays a one-line call.
 */
export async function addPriorValidToColumn(db: SQLiteAdapter, prefix: string): Promise<void> {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${prefix}entries)`);
  if (!cols.some((c) => c.name === 'prior_valid_to')) {
    await db.execAsync(`ALTER TABLE ${prefix}entries ADD COLUMN prior_valid_to INTEGER`);
  }
}

/**
 * Partial index serving every `deleted_at IS NOT NULL` prune/tombstone probe
 * (specs/prune-deleted-at-index). Created only by v18 and the fresh-store path,
 * never by setupDatabase's every-open DDL, so the migration gate can defer its
 * build out of a caller's `migrations: 'refuse'` open. Idempotent.
 */
export async function createEntriesDeletedIndex(db: SQLiteAdapter, prefix: string): Promise<void> {
  await db.execAsync(
    `CREATE INDEX IF NOT EXISTS ${prefix}entries_deleted_idx ON ${prefix}entries(entity_id, deleted_at) ` +
      `WHERE deleted_at IS NOT NULL`,
  );
}

/**
 * v18 (specs/inplace-update-provenance §1): nullable derived_events TEXT on
 * entries. ALTER TABLE ADD COLUMN must run outside any explicit transaction.
 * Idempotent PRAGMA guard (v16 pattern). No backfill: null is the honest
 * value for facts updated before this release.
 */
export async function addDerivedEventsColumn(db: SQLiteAdapter, prefix: string): Promise<void> {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${prefix}entries)`);
  if (!cols.some((c) => c.name === 'derived_events')) {
    await db.execAsync(`ALTER TABLE ${prefix}entries ADD COLUMN derived_events TEXT`);
  }
}

/**
 * Partial index covering the legacy source_type probe. Created only by v14 and
 * the fresh-store path — never by setupDatabase's every-open DDL, so the
 * migration gate can defer its (unchunkable) build out of a caller's lease.
 */
export async function createLegacySourceTypeIndex(db: SQLiteAdapter, prefix: string): Promise<void> {
  await db.execAsync(
    `CREATE INDEX IF NOT EXISTS ${prefix}entries_legacy_source_type_idx ON ${prefix}entries(source_type) ` +
      `WHERE source_type IN ('user_document', 'agent_inferred')`,
  );
}

// Verify MIGRATIONS are in strictly ascending version order at module load time.
// This prevents skipped or repeated migrations caused by out-of-order entries.
for (let i = 1; i < MIGRATIONS.length; i++) {
  if (MIGRATIONS[i].version <= MIGRATIONS[i - 1].version) {
    throw new Error(
      `migrations.ts: MIGRATIONS must be in strictly ascending version order. ` +
      `Found version ${MIGRATIONS[i].version} after ${MIGRATIONS[i - 1].version} at index ${i}.`
    );
  }
}

// Derived from the last (highest) migration version so it never drifts out of sync.
export const CURRENT_SCHEMA_VERSION =
  MIGRATIONS.length > 0 ? MIGRATIONS[MIGRATIONS.length - 1].version : 0;
