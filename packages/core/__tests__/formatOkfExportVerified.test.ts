/**
 * Spec okf-verified-export-depth (#519, owner ruling 2026-12-05, option 1):
 * bundle export keeps going when a stored `okf_verified` element violates
 * the frontmatter writer / OKF element contract. The element is omitted
 * from that row's exported `verified` list and one hydrated
 * `okf_verified_corrupt_dropped` diagnostic fires per offending row
 * (operation `exportDump`, row id + count, never the values). The
 * exported bundle must re-import cleanly under the strict §2.6 parser.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import { WikiMemory } from '../src/WikiMemory';
import { openTestDatabase } from './helpers/sqliteAdapter';
import type { MemoryDump, WikiDiagnostic, WikiFact, WikiTask } from '../src/types';

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

const GOOD = { by: 'human:bob', at: '2026-01-01T00:00:00.000Z' };
const OVER_NESTED = { by: 'human:ann', at: '2026-01-02T00:00:00.000Z', ctx: { x: { y: 1 } } };
const BAD = [OVER_NESTED, null, 42, [1, [2]]];

const fact = (patch: Partial<WikiFact> = {}): WikiFact =>
  ({
    id: 'f1',
    entity_id: 'demo',
    title: 'Fact one',
    body: 'Body.',
    tags: ['demo'],
    confidence: 'certain',
    source_type: 'user_stated',
    source_hash: null,
    source_ref: null,
    created_at: 1_700_000_000_000,
    updated_at: 1_700_000_000_000,
    last_accessed_at: null,
    access_count: 0,
    deleted_at: null,
    okf_type: 'fact',
    lifecycle_status: 'stable',
    stale_after: null,
    stale_after_raw: null,
    generated_by: null,
    okf_sources: [],
    okf_verified: [],
    okf_usage_window: null,
    ...patch,
  }) as WikiFact;

const task = (patch: Partial<WikiTask> = {}): WikiTask =>
  ({
    id: 't1',
    entity_id: 'demo',
    description: 'Task one',
    status: 'pending',
    priority: 1,
    created_at: 1_700_000_000_000,
    updated_at: 1_700_000_000_000,
    resolved_at: null,
    deleted_at: null,
    okf_type: 'task',
    lifecycle_status: 'stable',
    stale_after: null,
    stale_after_raw: null,
    generated_by: null,
    okf_sources: [],
    okf_verified: [],
    okf_usage_window: null,
    ...patch,
  }) as WikiTask;

const dumpOf = (facts: WikiFact[] = [], tasks: WikiTask[] = []): MemoryDump =>
  ({ generatedAt: 1_700_000_000_000, entities: { demo: { facts, tasks, events: [], edges: [] } } }) as unknown as MemoryDump;

const file = (files: { path: string; content: string }[], suffix: string) =>
  files.find((f) => f.path.endsWith(suffix))!;

const freshWiki = async () => {
  const db = openTestDatabase();
  const wiki = new WikiMemory(db, { llmProvider: { generateText: async () => '{}' } });
  await wiki.setup();
  return { db, wiki };
};

describe('#519 export keeps going on unserializable okf_verified elements', () => {
  it('does not throw when a stored element is over-nested, null, a primitive, or a nested array', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    expect(() => formatOkfBundle(dump)).not.toThrow();
  });

  it('emits one hydrated okf_verified_corrupt_dropped per offending row (fact path)', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: 'okf_verified_corrupt_dropped',
      operation: 'exportDump',
      trigger: 'call',
      entityId: 'demo',
      severity: 'warn',
      detail: { factId: 'f1', count: 4 },
    });
    expect(diagnostics[0].message).toBe(
      'Append, import or export dropped okf_verified elements that violate the element contract (non-object, or on export nested too deeply); count aggregates the drop.',
    );
  });

  it('keeps the good element and omits the bad ones from the wire (fact path)', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'facts/f1.md').content;
    expect(content).toContain('verified: [ { by: "human:bob", at: "2026-01-01T00:00:00.000Z" } ]');
    expect(content).not.toContain('verified: [ null');
    expect(content).not.toContain('human:ann');
  });

  it('omits the verified key entirely when every element is bad', () => {
    const dump = dumpOf([fact({ okf_verified: [null, 1] })]);
    const { files } = formatOkfBundle(dump);
    const content = file(files, 'facts/f1.md').content;
    expect(content).not.toContain('verified:');
  });

  it('task path parity: the filter and the diagnostic cover the task emission too', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const dump = dumpOf([], [task({ okf_verified: [GOOD, ...BAD] })]);
    formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].detail).toEqual({ taskId: 't1', count: 4 });
  });

  it('round-trips: the exported bundle parses clean and keeps only the good element', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const { files } = formatOkfBundle(dump);
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].okf_verified).toEqual([GOOD]);
    // §7.5's "clean parse, no nested_too_deep" half: the parse report must
    // not drop the exported `verified` value for depth or any other reason.
    expect(reimported.okf_parse_report?.droppedValues ?? []).toEqual([]);
  });

  it('end to end: a non-engine row in a real store exports with a diagnostic and re-imports clean', async () => {
    const { db, wiki } = await freshWiki();
    // A non-engine writer put a corrupt list straight into the column —
    // exactly the #519 hazard: the engine's write guards never saw it.
    await db.runAsync(
      `INSERT INTO llm_wiki_entries (id, entity_id, title, body, source_type, confidence, created_at, updated_at, okf_verified)
       VALUES (?, ?, ?, 'body', 'user_stated', 'certain', 100, 100, ?)`,
      ['f1', 'demo', 'Fact one', JSON.stringify([GOOD, OVER_NESTED, null])],
    );
    const dump = await wiki.exportDump(['demo']);
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].detail).toEqual({ factId: 'f1', count: 2 });

    const reimported = parseOkfBundle('demo', files);
    const { db: db2, wiki: wiki2 } = await freshWiki();
    await wiki2.importDump(reimported, { merge: false });
    const stored = await db2.getFirstAsync<{ okf_verified: string | null }>(
      `SELECT okf_verified FROM llm_wiki_entries WHERE id = 'f1'`,
    );
    expect(JSON.parse(stored!.okf_verified!)).toEqual([GOOD]);
  });

  it('the llm-wiki/2 profile filters the same way and its bundle parses clean', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const { files } = formatOkfBundle(dump, { profile: 'llm-wiki/2' });
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].okf_verified).toEqual([GOOD]);
    expect(reimported.okf_parse_report?.droppedValues ?? []).toEqual([]);
  });

  it('attributes each drop diagnostic to its own entity (multi-entity dump, T4 c1 m7)', () => {
    const dump = {
      generatedAt: 1_700_000_000_000,
      entities: {
        alpha: {
          facts: [fact({ id: 'fa', entity_id: 'alpha', okf_verified: [GOOD, null] })],
          tasks: [],
          events: [],
          edges: [],
        },
        beta: {
          facts: [fact({ id: 'fb', entity_id: 'beta', okf_verified: [null] })],
          tasks: [],
          events: [],
          edges: [],
        },
      },
    } as unknown as MemoryDump;
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    expect(diagnostics.map((d) => [d.entityId, d.detail])).toEqual([
      ['alpha', { factId: 'fa', count: 1 }],
      ['beta', { factId: 'fb', count: 1 }],
    ]);
    // Both entities still export, bad elements omitted per row.
    expect(files.filter((f) => f.path.includes('/facts/')).length).toBe(2);
  });

  it('callback-independence: onDiagnostic changes no bytes of the output', () => {
    const clean = dumpOf(
      [fact({ okf_verified: [GOOD] })],
      [task({ okf_verified: [{ by: 'human:cara', at: '2026-01-03T00:00:00.000Z' }] })],
    );
    const diagnostics: WikiDiagnostic[] = [];
    const withCb = formatOkfBundle(clean, { onDiagnostic: (d) => diagnostics.push(d) });
    const without = formatOkfBundle(clean);
    expect(diagnostics).toHaveLength(0);
    expect(withCb.files).toEqual(without.files);
    // The same independence holds on a dump with drops: the callback
    // reports, it never changes what is emitted (the option doc comment's
    // claim, T4 c2 minor 3).
    const dirty = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const dirtyWithCb = formatOkfBundle(dirty, { onDiagnostic: (d) => diagnostics.push(d) });
    const dirtyWithout = formatOkfBundle(dirty);
    expect(dirtyWithCb.files).toEqual(dirtyWithout.files);
  });

  it('omitting onDiagnostic still exports cleanly (filtering is unconditional)', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const { files } = formatOkfBundle(dump);
    expect(file(files, 'facts/f1.md').content).toContain('human:bob');
  });

  it('always returns droppedVerified: [] on a clean dump, populated on a dirty one', () => {
    const clean = formatOkfBundle(dumpOf([fact({ okf_verified: [GOOD] })]));
    expect(clean.droppedVerified).toEqual([]);
    const dirty = formatOkfBundle(dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]));
    expect(dirty.droppedVerified).toEqual([{ entityId: 'demo', factId: 'f1', count: 4 }]);
  });

  it('droppedVerified is identical with or without onDiagnostic and matches emissions 1-for-1 (owner pin 2)', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })], [task({ okf_verified: [null] })]);
    const diagnostics: WikiDiagnostic[] = [];
    const withCb = formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    const withoutCb = formatOkfBundle(dump);
    expect(withCb.droppedVerified).toEqual(withoutCb.droppedVerified);
    expect(withCb.droppedVerified).toEqual([
      { entityId: 'demo', factId: 'f1', count: 4 },
      { entityId: 'demo', taskId: 't1', count: 1 },
    ]);
    expect(diagnostics).toHaveLength(withCb.droppedVerified.length);
    expect(withCb.files).toEqual(withoutCb.files);
  });

  it('droppedVerified populates on the v2 profile and stays [] on llm-wiki/1 (owner pin 2)', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const v2 = formatOkfBundle(dump, { profile: 'llm-wiki/2' });
    expect(v2.droppedVerified).toEqual([{ entityId: 'demo', factId: 'f1', count: 4 }]);
    const v1 = formatOkfBundle(dump, { profile: 'llm-wiki/1' });
    expect(v1.droppedVerified).toEqual([]);
  });

  it('normalizes a bare-object okf_verified from a hand-built dump instead of throwing (T1.5 r2 MAJOR)', () => {
    // §11.2 rule 2: a bare event object wraps to a one-element list — on
    // main it was silently omitted (`length` is undefined on a bare
    // object); throwing on it would defeat #519's whole point.
    const dump = dumpOf([
      fact({ okf_verified: { by: 'human:bob', at: '2026-01-01T00:00:00.000Z' } } as unknown as WikiFact),
    ]);
    expect(() => formatOkfBundle(dump)).not.toThrow();
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    expect(diagnostics).toHaveLength(0);
    expect(file(files, 'facts/f1.md').content).toContain(
      'verified: [ { by: "human:bob", at: "2026-01-01T00:00:00.000Z" } ]',
    );
  });

  it('counts a bare scalar okf_verified as one drop instead of throwing', () => {
    const dump = dumpOf([fact({ okf_verified: 42 } as unknown as WikiFact)]);
    expect(() => formatOkfBundle(dump)).not.toThrow();
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dump, { onDiagnostic: (d) => diagnostics.push(d) });
    expect(diagnostics.map((d) => d.detail)).toEqual([{ factId: 'f1', count: 1 }]);
    expect(file(files, 'facts/f1.md').content).not.toContain('verified:');
  });

  it('round-trips an element whose strings carry flow-breaking characters', () => {
    // The writer quotes flow scalars containing `,`, `}`, quotes and
    // brackets; the parser must read them back (T1.5 r3 minor 1 —
    // writer/parser agreement on the round trip, not just the depth bound).
    const tricky = { by: 'human:bob, {odd}; [1]', at: '2026-01-01T00:00:00.000Z' };
    const dump = dumpOf([fact({ okf_verified: [tricky, GOOD] })]);
    const { files } = formatOkfBundle(dump);
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].okf_verified).toEqual([tricky, GOOD]);
  });

  it('a well-formed event with a depth-1 ctx survives the filter and round-trips (T3 c2 minor 2 — writer-regression guard)', () => {
    // A valid §5.3 event: ctx is one nested mapping (depth 1, inside the
    // budget). If a future writer change wrongly rejects valid events, the
    // probe starts dropping them — this test fails in CI instead of the
    // drops surfacing as okf_verified_corrupt_dropped warnings.
    const withCtx = { by: 'human:dee', at: '2026-01-04T00:00:00.000Z', ctx: { a: 1 } };
    const dump = dumpOf([fact({ okf_verified: [withCtx] })]);
    const { files } = formatOkfBundle(dump);
    const reimported = parseOkfBundle('demo', files);
    expect(reimported.entities.demo.facts[0].okf_verified).toEqual([withCtx]);
    expect(reimported.okf_parse_report?.droppedValues ?? []).toEqual([]);
  });

  it('writer/parser fidelity boundary: exotic keys and apostrophes inside a kept element (T4 c1 m1 — reproduced)', () => {
    // REPRODUCED (T4 c1 m1): the writer accepts a key holding `,` and a
    // flow value holding an apostrophe; the parser's splitFlowEntries then
    // rejects the whole `verified` value on re-import (reported through the
    // parse report, no throw). The probe proves WRITER acceptance only —
    // the round-trip fidelity of exotic shapes is the writer's general
    // domain and is filed as a follow-up issue (`sources` shares the path).
    // This test pins the current boundary so a writer fix shows up here.
    const exotic = { by: 'human:bob', at: '2026-01-01T00:00:00.000Z', note: "Bob's review", 'a,b': 1 };
    const dump = dumpOf([fact({ okf_verified: [exotic] })]);
    const { files } = formatOkfBundle(dump);
    expect(() => parseOkfBundle('demo', files)).not.toThrow();
    const reimported = parseOkfBundle('demo', files);
    // The exotic element does not survive the parser today (follow-up
    // #521): the whole `verified` value is dropped and REPORTED in the
    // parse report. Both halves pinned, so a writer fix shows up here.
    const dropped = reimported.okf_parse_report?.droppedValues ?? [];
    expect(dropped.some((entry) => entry.key === 'verified')).toBe(true);
    expect(reimported.entities.demo.facts[0].id).toBe('f1');
  });

  it('a throwing onDiagnostic handler cannot abort the export (receipt is unconditional, T4 c3 minor 7)', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const result = formatOkfBundle(dump, {
      onDiagnostic: () => {
        throw new Error('host handler bug');
      },
    });
    expect(result.files.length).toBeGreaterThan(0);
    expect(result.droppedVerified).toEqual([{ entityId: 'demo', factId: 'f1', count: 4 }]);
    // ...and the bytes are unaffected: the throw was contained, not eaten
    // into the output.
    const without = formatOkfBundle(dump);
    expect(result.files).toEqual(without.files);
  });

  it('the llm-wiki/1 profile stays untouched: no diagnostics, no verified key', () => {
    const dump = dumpOf([fact({ okf_verified: [GOOD, ...BAD] })]);
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dump, {
      profile: 'llm-wiki/1',
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(diagnostics).toHaveLength(0);
    // v0.1 carries no verification history by design — corrupt or not.
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('verified:');
  });
});
