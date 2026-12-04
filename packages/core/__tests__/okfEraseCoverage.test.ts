/**
 * Spec okf-v03 §D (plan T25): the erasure coverage composite.
 *
 * `okf_extra` and `stale_after_raw` ride the entries/tasks rows, so the
 * forget → erase machinery covers them by construction: forget soft-deletes
 * without wiping a column, and erase()'s secure-delete prune with the
 * wrapped VACUUM takes the bytes. The §B7 bundle-metadata record does NOT
 * ride a row (refinement 11) — it is one `{prefix}meta` key, wiped beside
 * `entity_summary` on both `forget({ clearAll: true })` (T17) and a
 * `merge: false` import of a dump without metadata. Single-fact and
 * source-scoped `forget()` leave it: the record belongs to the entity, not
 * to a fact.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { OkfFile } from '@equationalapplications/core-okf';
import { WikiMemory } from '../src/WikiMemory';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import { openTestDatabase } from './helpers/sqliteAdapter';
import type { MemoryDump, SQLiteAdapter } from '../src/types';

const P = 'llm_wiki_';
const E = 'demo';
const META_KEY = `okf_bundle_metadata:${E}`;
const SUMMARY_KEY = `entity_summary:${E}`;
/** golden-v3's root-index frontmatter minus the builder-owned okf_version/profile. */
const META = {
  title: 'Demo v0.3 conformance bundle',
  description: 'Serializer-output conformance bundle for the llm-wiki/3 profile.',
};

const FIXTURES_ROOT = path.resolve(__dirname, '../../okf/fixtures');

function walkMd(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry}` : entry;
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) return walkMd(full, rel);
    return rel.endsWith('.md') ? [rel] : [];
  });
}

function loadGoldenV3(): OkfFile[] {
  const root = path.join(FIXTURES_ROOT, 'golden-v3');
  return walkMd(root).map((rel) => ({
    path: rel,
    content: fs.readFileSync(path.join(root, rel), 'utf8'),
  }));
}

async function make() {
  const db = openTestDatabase();
  const wiki = new WikiMemory(db, { llmProvider: { generateText: async () => '{}' } });
  await wiki.setup();
  return { db, wiki };
}

async function importGoldenV3(wiki: WikiMemory): Promise<void> {
  await wiki.importDump(parseOkfBundle(E, loadGoldenV3()), { merge: false });
}

const storedMeta = async (db: SQLiteAdapter, key: string): Promise<string | null> =>
  (await db.getFirstAsync<{ value: string }>(`SELECT value FROM ${P}meta WHERE key = ?`, [key]))?.value ?? null;

const okfColumnCount = async (
  db: SQLiteAdapter,
  table: 'entries' | 'tasks',
  where = '',
): Promise<number> =>
  (await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM ${P}${table} WHERE okf_extra IS NOT NULL OR stale_after_raw IS NOT NULL${where}`,
  ))!.n;

describe('OKF v0.3 erasure coverage composite (spec §D)', () => {
  it('golden-v3 clearAll forget then erase(): zero okf_extra/stale_after_raw rows, no bundle-metadata key, report verified', async () => {
    const { db, wiki } = await make();
    await importGoldenV3(wiki);

    // Preconditions: the fixture actually lands every §D surface — f_extra's
    // unmapped frontmatter, f_wip's unparseable `stale_after`, the root-index
    // record and its paired summary prose.
    expect(await okfColumnCount(db, 'entries')).toBeGreaterThan(0);
    expect(
      await db.getFirstAsync<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${P}entries WHERE id = 'f_extra' AND okf_extra IS NOT NULL`,
      ),
    ).toEqual({ n: 1 });
    expect(
      await db.getFirstAsync<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${P}entries WHERE id = 'f_wip' AND stale_after_raw = '2026-13-45'`,
      ),
    ).toEqual({ n: 1 });
    expect(await storedMeta(db, META_KEY)).toBe(JSON.stringify(META));
    expect(await storedMeta(db, SUMMARY_KEY)).not.toBeNull();

    await wiki.forget(E, { clearAll: true });

    // §D: clearAll deletes the meta keys by name; the tombstoned rows keep
    // their columns — forget wipes no column, erase() takes the bytes.
    expect(await storedMeta(db, META_KEY)).toBeNull();
    expect(await storedMeta(db, SUMMARY_KEY)).toBeNull();
    expect(await okfColumnCount(db, 'entries', ' AND deleted_at IS NOT NULL')).toBeGreaterThan(0);

    const report = await wiki.erase();
    expect(report.verified).toBe(true);
    expect(report.secureDelete).toBe(1);

    for (const table of ['entries', 'tasks'] as const) {
      expect(await okfColumnCount(db, table)).toBe(0);
    }
    expect(await storedMeta(db, META_KEY)).toBeNull();
  });

  it('importDump(merge: false) of a dump without metadata removes the key', async () => {
    const { db, wiki } = await make();
    await importGoldenV3(wiki);
    expect(await storedMeta(db, META_KEY)).toBe(JSON.stringify(META));

    const bare: MemoryDump = {
      generatedAt: Date.now(),
      entities: { [E]: { facts: [], tasks: [], events: [] } },
    };
    await wiki.importDump(bare, { merge: false });
    expect(await storedMeta(db, META_KEY)).toBeNull();
  });

  it('single-fact and source-scoped forget() leave the record', async () => {
    const { db, wiki } = await make();
    await importGoldenV3(wiki);
    // A source-scoped surface on the same entity: one probe entry plus its
    // source-ref registry row, so the forget below demonstrably deletes rows.
    await db.runAsync(
      `INSERT INTO ${P}entries (id, entity_id, title, body, source_ref, created_at, updated_at) VALUES ('probe_src', ?, 'probe', 'body', 'probe.md', 1, 1)`,
      [E],
    );
    await db.runAsync(
      `INSERT INTO ${P}source_ref_index (id, entity_id, source_hash, source_ref, created_at, deleted_at) VALUES ('sri_probe', ?, ?, 'probe.md', 1, NULL)`,
      [E, 'p'.repeat(64)],
    );

    const byFact = await wiki.forget(E, { entryId: 'f_extra' });
    expect(byFact.deleted.entries).toBe(1);
    expect(await storedMeta(db, META_KEY)).toBe(JSON.stringify(META));
    expect(await storedMeta(db, SUMMARY_KEY)).not.toBeNull();

    const bySource = await wiki.forget(E, { sourceRef: 'probe.md' });
    expect(bySource.deleted.entries).toBe(1);
    expect(await storedMeta(db, META_KEY)).toBe(JSON.stringify(META));
    expect(await storedMeta(db, SUMMARY_KEY)).not.toBeNull();
  });
});
