import { describe, it, expect } from 'vitest';
import { WikiMemory } from '../src/WikiMemory';
import { UsageMeter } from '../src/utils/usage';
import { openTestDatabase } from './helpers/sqliteAdapter';

describe('heal under a budget', () => {
  it('stamps only attempted candidates and reports budgetStop', async () => {
    const db = openTestDatabase();
    const wiki = new WikiMemory(db, { llmProvider: { generateText: async () => JSON.stringify({ downgraded: [], deleted: [], newFacts: [] }) } });
    await wiki.setup();
    // created_at must be recent enough to survive the orphan pass
    // (orphanAfterDays=30, threshold = now - 30d). The brief used `i + 1`
    // which collides with the orphan predicate and silently soft-deletes every
    // candidate before runBatched runs.
    const now = Date.now();
    for (let i = 0; i < 12; i++) {
      await db.runAsync(
        `INSERT INTO llm_wiki_entries (id, entity_id, title, body, source_type, confidence, created_at, updated_at)
         VALUES (?, 'u', ?, ?, 'librarian_inferred', 'inferred', ?, ?)`,
        [`f${i}`, `title ${i}`, 'x'.repeat(4000), now - i * 1000, now - i * 1000],
      );
    }
    const ms = wiki.__testAccess.maintenanceService;
    const result = await ms.doRunHeal('u', { meter: new UsageMeter(12_000) });
    expect(result.budgetStop).toBeDefined();
    const stamped = await db.getAllAsync<{ id: string }>(`SELECT id FROM llm_wiki_entries WHERE heal_checked_at IS NOT NULL`);
    expect(stamped.length).toBeGreaterThan(0);
    expect(stamped.length).toBeLessThan(12);
    expect(result.remaining).toBeGreaterThan(0);
  });
});

describe('§C4 heal downgrades (specs/okf-v03)', () => {
  const CAND_BODY = 'x'.repeat(4000);

  type Diag = { code: string; detail?: Record<string, unknown> };

  async function healWiki(healResponse: object): Promise<{
    db: ReturnType<typeof openTestDatabase>;
    wiki: WikiMemory;
    diagnostics: Diag[];
  }> {
    const db = openTestDatabase();
    const diagnostics: Diag[] = [];
    const wiki = new WikiMemory(db, {
      llmProvider: { generateText: async () => JSON.stringify(healResponse) },
      config: { enableOutbox: true },
      onDiagnostic: (d) => diagnostics.push(d),
    });
    await wiki.setup();
    return { db, wiki, diagnostics };
  }

  async function seedCandidate(
    db: ReturnType<typeof openTestDatabase>,
    extra: { confidence?: string; generatedBy?: string | null; humanVerified?: boolean } = {},
  ): Promise<number> {
    const now = Date.now();
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at,
         generated_by, okf_verified, last_verified_at, last_verified_by)
       VALUES ('cand', 'u', 'Candidate', ?, '[]', ?, 'librarian_inferred', ?, ?, ?, ?, ?, ?)`,
      [
        CAND_BODY,
        extra.confidence ?? 'inferred',
        now,
        now,
        extra.generatedBy ?? null,
        extra.humanVerified ? JSON.stringify([{ by: 'human:alice', at: new Date(now - 1000).toISOString() }]) : null,
        extra.humanVerified ? now - 1000 : null,
        extra.humanVerified ? 'human:alice' : null,
      ],
    );
    return now;
  }

  it('a downgrade stamps a NULL actor and de-currents a prior human verification', async () => {
    const { db, wiki } = await healWiki({ downgraded: ['cand'], deleted: [], newFacts: [] });
    const seededAt = await seedCandidate(db, { humanVerified: true });
    await wiki.__testAccess.maintenanceService.doRunHeal('u');
    const row = await db.getFirstAsync<{ confidence: string; generated_by: string | null; updated_at: number }>(
      `SELECT confidence, generated_by, updated_at FROM llm_wiki_entries WHERE id = 'cand'`,
    );
    expect(row!.confidence).toBe('tentative');
    expect(row!.generated_by).toBe('process:llm-wiki');
    expect(Number(row!.updated_at)).toBeGreaterThan(seededAt);
    // The row now carries an actor, so generatedAt = updated_at > the human
    // event's `at`: the verification is no longer current (§5.3 currency).
    expect((await wiki.__testAccess.entryRepo.findByIds(['cand']))[0]!.trustTier).toBe('unverified');
  });

  it('a second sweep on an already-tentative row writes nothing, publishes no outbox UPDATE, and still emits the receipt', async () => {
    const { db, wiki, diagnostics } = await healWiki({ downgraded: ['cand'], deleted: [], newFacts: [] });
    const seededAt = await seedCandidate(db, { confidence: 'tentative' });
    await wiki.__testAccess.maintenanceService.doRunHeal('u');
    const row = await db.getFirstAsync<{ updated_at: number; confidence: string }>(
      `SELECT updated_at, confidence FROM llm_wiki_entries WHERE id = 'cand'`,
    );
    expect(row!.confidence).toBe('tentative');
    expect(Number(row!.updated_at)).toBe(seededAt);
    const outboxUpdates = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM llm_wiki_outbox WHERE operation = 'UPDATE' AND table_name = 'entries' AND record_id = 'cand'`,
    );
    expect(outboxUpdates).toEqual([]);
    // The receipt keeps its meaning — the verdict was applied even though the
    // row write was skipped.
    const receipt = diagnostics.find((d) => d.code === 'heal_downgraded');
    expect(receipt).toBeDefined();
  });

  it('the stale sweep stamps a NULL actor and preserves a foreign actor', async () => {
    const { db, wiki } = await healWiki({ downgraded: [], deleted: [], newFacts: [] });
    const now = Date.now();
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, last_accessed_at, generated_by)
       VALUES ('stale-null', 'u', 'Stale null', ?, '[]', 'inferred', 'librarian_inferred', ?, ?, NULL, NULL)`,
      [CAND_BODY, now, now],
    );
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, tags, confidence, source_type, created_at, updated_at, last_accessed_at, generated_by)
       VALUES ('stale-foreign', 'u', 'Stale foreign', ?, '[]', 'inferred', 'librarian_inferred', ?, ?, NULL, 'reference_agent/gemini-2.5-pro')`,
      [CAND_BODY, now, now],
    );
    await db.withTransactionAsync(async (tx) => {
      // staleThreshold = now makes both rows stale (last_accessed_at <= threshold).
      await wiki.__testAccess.entryRepo.downgradeStaleInferred('u', now, tx);
    });
    const rows = await db.getAllAsync<{ id: string; confidence: string; generated_by: string | null }>(
      `SELECT id, confidence, generated_by FROM llm_wiki_entries WHERE id LIKE 'stale-%' ORDER BY id`,
    );
    expect(rows).toEqual([
      { id: 'stale-foreign', confidence: 'tentative', generated_by: 'reference_agent/gemini-2.5-pro' },
      { id: 'stale-null', confidence: 'tentative', generated_by: 'process:llm-wiki' },
    ]);
  });
});
