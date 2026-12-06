import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatOkfBundle, OKF_MAX_DATE_MS } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import { isLiveAt } from '../src/utils/temporal';
import type { MemoryDump, WikiDiagnostic, WikiFact, WikiTask } from '../src/types';

// Review r2/r3 fold (T3 M1 / T4 B1 — convergent, controller-verified): a
// non-finite numeric row field used to abort the WHOLE export
// (serializeValue throws, nothing on the concept path catches). The #519
// ruling is export-continue: omit the offending field + report
// UNCONDITIONALLY (receipt), keep the row. The values ARE reachable from
// stored data — better-sqlite3 binds ±Infinity as REAL (only NaN -> NULL,
// probed live 2026-12-06), and a legacy TEXT priority maps to NaN through
// `Number(row.priority)`.
//
// r3 additions: droppedNonFinite receipt (Rule 6 — hookless callers get the
// signal), deleted_at fallback (a stripped tombstone would re-import LIVE),
// nested coverage (this PR's throw made nested non-finite values abort the
// export where main emitted a lossy literal), and v1/v2 profile parity.

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

const baseFact: WikiFact = {
  id: 'f1', entity_id: 'demo', title: 'Nonfinite fact', body: 'Body.',
  tags: [], confidence: 'certain', source_type: 'user_stated',
  source_hash: null, source_ref: null,
  created_at: 1_700_000_000_000, updated_at: 1_700_000_000_000,
  last_accessed_at: null, access_count: 0, deleted_at: null, okf_type: 'fact',
  lifecycle_status: 'stable', stale_after: null,
  generated_by: 'reference_agent/gemini-2.5-pro',
  okf_sources: [], okf_verified: [], okf_usage_window: null,
  last_verified_at: null, last_verified_by: null,
};

const baseTask: WikiTask = {
  id: 't1', entity_id: 'demo', description: 'Nonfinite task', status: 'in_progress', priority: 1,
  created_at: 1_700_000_000_000, updated_at: 1_700_000_000_000,
  resolved_at: null, deleted_at: null, okf_type: 'task',
  lifecycle_status: 'stable', generated_by: 'reference_agent/gemini-2.5-pro',
};

function dumpOf(facts: WikiFact[], tasks: WikiTask[]): MemoryDump {
  return {
    generatedAt: 1_700_000_000_000,
    entities: { demo: { facts, tasks, events: [], edges: [], summary: 'Demo summary.' } },
  } as MemoryDump;
}

describe('non-finite numeric row fields export-continue (#521 review r2/r3)', () => {
  it('a task with priority: Infinity exports WITHOUT the key + receipt + diagnostic', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: Infinity }]), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    const task = files.find((f) => f.path.endsWith('tasks/t1.md'))!;
    expect(task.content).not.toContain('priority:');
    // Rule 6: the receipt is unconditional, the diagnostic names the keys.
    expect(droppedNonFinite).toEqual([{ entityId: 'demo', taskId: 't1', keys: ['priority'], count: 1 }]);
    expect(diagnostics.length).toBe(1);
    expect(diagnostics[0].code).toBe('okf_nonfinite_row_field_omitted');
    expect(diagnostics[0].detail).toEqual({ taskId: 't1', keys: ['priority'], count: 1 });
    const back = parseOkfBundle('demo', files);
    expect(back.entities.demo.tasks[0].id).toBe('t1');
  });

  it('an onDiagnostic hook mutating detail.keys cannot corrupt the droppedNonFinite receipt (CodeRabbit r3 m1)', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { droppedNonFinite } = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: Infinity }]), {
      onDiagnostic: (d) => {
        diagnostics.push(d);
        // A hostile hook mutating the diagnostic detail must not reach the
        // returned receipt — emitDiagnostic clones detail (copyDetail).
        if (d.detail?.keys) d.detail.keys.push('HACKED');
      },
    });
    expect(diagnostics.length).toBe(1);
    expect(diagnostics[0].detail?.keys).toContain('HACKED'); // the hook saw its own copy
    expect(droppedNonFinite[0].keys).toEqual(['priority']);
    expect(droppedNonFinite[0].count).toBe(1);
  });

  it('a bare formatOkfBundle call (no hooks) still gets the droppedNonFinite receipt (r3 M1)', () => {
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: -Infinity }]));
    expect(files.find((f) => f.path.endsWith('tasks/t1.md'))!.content).not.toContain('priority:');
    expect(droppedNonFinite).toEqual([{ entityId: 'demo', taskId: 't1', keys: ['priority'], count: 1 }]);
  });

  it('a fact with access_count: NaN exports WITHOUT the key + receipt', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([{ ...baseFact, access_count: NaN }], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('access_count:');
    expect(droppedNonFinite).toEqual([{ entityId: 'demo', factId: 'f1', keys: ['access_count'], count: 1 }]);
    expect(diagnostics[0].detail.factId).toBe('f1');
  });

  it('a non-finite deleted_at falls back to epoch 0 — a tombstone stays a tombstone (r3 M3)', () => {
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([], [{ ...baseTask, deleted_at: Infinity }]));
    const task = files.find((f) => f.path.endsWith('tasks/t1.md'))!;
    expect(task.content).toContain('deleted_at: 0');
    expect(droppedNonFinite[0].keys).toEqual(['deleted_at']);
    // Re-import: the row must still read as deleted.
    const back = parseOkfBundle('demo', files);
    expect(back.entities.demo.tasks[0].deleted_at).toBe(0);
  });

  it('nested non-finite values (v3 okf_extra) are stripped too — the export keeps going (r3 M2)', () => {
    const fact = { ...baseFact, okf_extra: { n: 1e999 } } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    const factFile = files.find((f) => f.path.endsWith('facts/f1.md'))!;
    expect(factFile.content).not.toContain('1e999');
    expect(droppedNonFinite[0].keys).toContain('n');
    expect(diagnostics[0].detail.count).toBe(1);
  });

  it('v1/v2 profiles strip as well (r3 m6: the restructured branches are exercised)', () => {
    for (const profile of ['llm-wiki/1', 'llm-wiki/2'] as const) {
      const { files, droppedNonFinite } = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: NaN }]), {
        profile,
      });
      expect(files.find((f) => f.path.endsWith('tasks/t1.md'))!.content).not.toContain('priority:');
      expect(droppedNonFinite).toEqual([{ entityId: 'demo', taskId: 't1', keys: ['priority'], count: 1 }]);
    }
  });

  it('clean rows stay byte-stable — no receipt, no diagnostic', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([baseFact], [baseTask]), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(diagnostics).toEqual([]);
    expect(droppedNonFinite).toEqual([]);
    expect(files.find((f) => f.path.endsWith('tasks/t1.md'))!.content).toContain('priority: 1');
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).toContain('access_count: 0');
  });

  it('the strip is COPY-ON-WRITE — the caller dump is never mutated, receipt reproducible (r4 M1)', () => {
    const task: WikiTask = { ...baseTask, okf_extra: { meta: { n: 1e999 }, tags: [1, NaN, 3] } } as unknown as WikiTask;
    const dump = dumpOf([], [task]);
    const before = structuredClone(dump);
    const first = formatOkfBundle(dump);
    expect(first.droppedNonFinite[0].keys).toEqual(['meta.n', 'tags[1]']);
    expect(dump).toEqual(before);
    // A second export of the SAME dump reproduces the receipt (r4 M1: the
    // r3 in-place walk made it empty).
    const second = formatOkfBundle(dump);
    expect(second.droppedNonFinite).toEqual(first.droppedNonFinite);
  });

  it('an okf_extra key named like an Object prototype member cannot abort the export (r4 M2)', () => {
    const fact = { ...baseFact, okf_extra: { constructor: Infinity } } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('constructor:');
    expect(droppedNonFinite[0].keys).toEqual(['constructor']);
    expect(diagnostics[0].detail.count).toBe(1);
  });

  it('strips the root-MAPPING-led deep shape: mapping -> array -> mapping -> scalar (r7 T4-M1)', () => {
    // RED pre-fix: the root->record hop charged depth, so list's items sat
    // at walker depth 2 and were never entered — the writer threw.
    const fact = { ...baseFact, okf_extra: { meta: { list: [{ x: Infinity }] } } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('Infinity');
    expect(droppedNonFinite[0].keys).toContain('meta.list[0].x');
  });

  it('the row COLUMN valid_to is sign-aware: -Infinity/NaN -> 0 (still ended), +Infinity -> omitted (r7 T4-M2)', () => {
    // RED pre-fix: -Infinity aborted the export (writer throw); +Infinity was
    // emitted lossily. factFrontmatterV2 emits `valid_to: f.valid_to` —
    // the r6 rejection citation was wrong.
    const ended = dumpOf([{ ...baseFact, valid_to: -Infinity }], []);
    const { files: f1, droppedNonFinite: r1 } = formatOkfBundle(ended);
    const fact1 = f1.find((f) => f.path.endsWith('facts/f1.md'))!;
    expect(fact1.content).toContain('valid_to: 0');
    expect(r1[0].keys).toEqual(['valid_to']);
    const { files: f2, droppedNonFinite: r2 } = formatOkfBundle(dumpOf([{ ...baseFact, valid_to: NaN }], []));
    expect(f2.find((f) => f.path.endsWith('facts/f1.md'))!.content).toContain('valid_to: 0');
    expect(r2[0].keys).toEqual(['valid_to']);
    // +Infinity is semantically OPEN — omit (downgrade, not inversion)
    const open = dumpOf([{ ...baseFact, valid_to: Infinity }], []);
    const { files: f3, droppedNonFinite: r3 } = formatOkfBundle(open);
    expect(f3.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('valid_to:');
    expect(r3[0].keys).toEqual(['valid_to']);
    // ...and the ended fact still parses back as a row (not resurrected)
    const back = parseOkfBundle('demo', f1);
    expect(back.entities.demo.facts[0].id).toBe('f1');
    expect(back.entities.demo.facts[0].valid_to).toBe(0);

    // NaN valid_to: the wire projection reads it as ENDED (r9 m5, r10 m2) —
    // status: deprecated with the stored lifecycle rides the first export.
    const nanFact = { ...baseFact, valid_to: NaN } as WikiFact;
    const nanDiags: WikiDiagnostic[] = [];
    const nanOut = formatOkfBundle(dumpOf([nanFact], []), { onDiagnostic: (d) => nanDiags.push(d) });
    const nanFile = nanOut.files.find((f) => f.path.endsWith('facts/f1.md'))!;
    expect(nanFile.content).toContain('status: deprecated');
    expect(nanFile.content).toContain('x-llm-wiki-lifecycle: stable');
    expect(nanFile.content).toContain('valid_to: 0');
    // The NaN fallback is receipted like every other (r11 minor 5)
    expect(nanDiags.some((d) => d.code === 'okf_nonfinite_row_field_omitted' && d.detail.keys?.includes('valid_to'))).toBe(true);
    // A TASK okf_extra key named valid_from is foreign data — omitted (r11 minor 6)
    const task = { ...baseTask, okf_extra: { valid_from: NaN } } as unknown as WikiTask;
    const { files: taskFiles, droppedNonFinite: taskReceipt } = formatOkfBundle(dumpOf([], [task]));
    expect(taskFiles.find((f) => f.path.endsWith('tasks/t1.md'))!.content).not.toContain('valid_from:');
    expect(taskReceipt[0].keys).toEqual(['valid_from']);
  });

  it('valid_from is receipted: +Infinity -> OKF_MAX_DATE_MS (never-live for asOf < the sentinel), -Infinity/NaN -> 0 (r8 T4-M2, r9 M1)', async () => {
    // The r8 throw contradicted the #519 export-continues ruling (one bad
    // row aborted every entity and discarded the receipts); r9 replaces it
    // with receipted finite fallbacks:
    // - +Infinity means NEVER-live (isLiveAt: from > t for every T strictly
    //   below the sentinel); OKF_MAX_DATE_MS preserves that for every
    //   asOf < 8.64e15 (residual: asOf AT the sentinel — the `<=`-inclusive
    //   predicate reads the fact live —, and a host comparing beyond
    //   2^53-1) and passes optionalEpoch on import.
    // - -Infinity/NaN downgrade to 0 — exact for every T >= 0 under asOf
    //   too (valid_from ?? created_at).
    const { files: f1, droppedNonFinite: r1 } = formatOkfBundle(dumpOf([{ ...baseFact, valid_from: Infinity }], []));
    expect(f1.find((f) => f.path.endsWith('facts/f1.md'))!.content).toContain('valid_from: 8640000000000000');
    expect(r1[0].keys).toEqual(['valid_from']);
    const { files: f2, droppedNonFinite: r2 } = formatOkfBundle(dumpOf([{ ...baseFact, valid_from: -Infinity }], []));
    expect(f2.find((f) => f.path.endsWith('facts/f1.md'))!.content).toContain('valid_from: 0');
    expect(r2[0].keys).toEqual(['valid_from']);
    const { files: f3, droppedNonFinite: r3 } = formatOkfBundle(dumpOf([{ ...baseFact, valid_from: NaN }], []));
    expect(f3.find((f) => f.path.endsWith('facts/f1.md'))!.content).toContain('valid_from: 0');
    // Parse-back pins the never-live property: MAX_DATE_MS valid_from keeps
    // the fact NOT live at every representable instant (r10 m3).
    const back = parseOkfBundle('demo', f1);
    expect(back.entities.demo.facts[0].valid_from).toBe(OKF_MAX_DATE_MS);
    expect(isLiveAt(back.entities.demo.facts[0] as any, 'current', Date.now())).toBe(false);
    expect(isLiveAt(back.entities.demo.facts[0] as any, 'asOf', Date.now())).toBe(false);
  });

  it('an empty-string root key keeps its own receipt path (r6 T4-m1 / r8 m4)', () => {
    const fact = { ...baseFact, okf_extra: { '': { deleted_at: Infinity } } } as unknown as WikiFact;
    const { droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    // NOT reported as the bare tombstone path — the fabricated-0 hazard is gone.
    expect(droppedNonFinite[0].keys).toEqual(["''.deleted_at"]);
  });

  it('a TASK okf_extra key named valid_to is foreign data — omitted, never fabricated to 0 (r8 m2 gate, r9 m4)', () => {
    const task = { ...baseTask, okf_extra: { valid_to: -Infinity } } as unknown as WikiTask;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([], [task]));
    expect(files.find((f) => f.path.endsWith('tasks/t1.md'))!.content).not.toContain('valid_to: 0');
    expect(droppedNonFinite[0].keys).toEqual(['valid_to']);
  });

  it('a NESTED deleted_at is omitted, never fabricated to 0 (r5 M2)', () => {
    const fact = { ...baseFact, okf_extra: { meta: { deleted_at: Infinity } } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('deleted_at: 0');
    expect(droppedNonFinite[0].keys).toContain('meta.deleted_at');
  });

  it('strips every shape the writer can emit — deep array/mapping chains (r5 T4-M1, r6 m5)', () => {
    // array -> mapping -> array -> mapping -> scalar: the deepest legal
    // writer shape (serializeFlowSequenceValue throws on a second nested
    // array, so nothing deeper is reachable).
    const fact = { ...baseFact, okf_extra: { chain: [{ inner: [{ x: Infinity }] }] } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    const factFile = files.find((f) => f.path.endsWith('facts/f1.md'))!;
    expect(factFile.content).not.toContain('Infinity');
    expect(droppedNonFinite[0].keys).toContain('chain[0].inner[0].x');
    // ...and the stripped output still parses back cleanly
    const back = parseOkfBundle('demo', files);
    expect(back.entities.demo.facts[0].id).toBe('f1');
  });

  it('a budget-consuming nested array ([[Infinity]]) is stripped too (r6 m5)', () => {
    const fact = { ...baseFact, okf_extra: { pairs: [[Infinity]] } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('Infinity');
    expect(droppedNonFinite[0].keys).toContain('pairs[0][0]');
  });

  it('an okf_extra key named valid_to is filtered as mapped — the strip never sees it (r8 M1: r6 title retracted)', () => {
    // The ROW COLUMN valid_to IS emitted (factFrontmatterV2) and handled by
    // the sign-aware fallback / throw above. What this test pins is the
    // unrelated okf_extra carrier: okfExtraEmission filters mapped keys, so
    // it never reaches the strip — probed live 2026-12-06 (no valid_to in
    // the exported file, empty receipt).
    const fact = { ...baseFact, okf_extra: { valid_to: -Infinity } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    const content = files.find((f) => f.path.endsWith('facts/f1.md'))!.content;
    expect(droppedNonFinite).toEqual([]);
    expect(content).not.toContain('valid_to');
    expect(content).not.toContain('Infinity');
  });

  it('copy-on-write: a CLEANED nested container leaves the caller dump untouched (r4 M1, r6 m4)', () => {
    // The r3 in-place walk failed exactly here: meta is the caller's object
    // and n is non-finite — the assertion below can only pass copy-on-write.
    const fact = { ...baseFact, okf_extra: { meta: { n: Infinity } } } as unknown as WikiFact;
    const dump = dumpOf([fact], []);
    const first = formatOkfBundle(dump);
    expect(first.droppedNonFinite[0].keys).toEqual(['meta.n']);
    // The caller's data is untouched: the value survives, the cleaned parent
    // was cloned.
    expect((dump.entities.demo.facts[0] as any).okf_extra.meta.n).toBe(Infinity);
    // The caller's untouched sibling subtree is not the point of this pin
    // (a deep clone would pass it too) — the cleaned-container assertions
    // above carry the copy-on-write guarantee.
    const second = formatOkfBundle(dump);
    expect(second.droppedNonFinite).toEqual(first.droppedNonFinite);
  });

  it('parseOkfBundle clamps foreign non-finite numerics on mapped fields (T3 M1 fix at import)', () => {
    const files = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: 1 }])).files;
    const hostile = files.map((f) =>
      f.path.endsWith('tasks/t1.md')
        ? { ...f, content: f.content.replace('priority: 1', 'priority: 1e999') }
        : f,
    );
    const back = parseOkfBundle('demo', hostile);
    expect(back.entities.demo.tasks[0].priority).toBe(0);
    expect(Number.isFinite(back.entities.demo.tasks[0].priority)).toBe(true);
  });

  it('a hand-built dump with non-finite bundleMetadata hits the loud writer throw — by design (#527)', () => {
    // Reachability (526 closeout ground truths): root bundleMetadata cannot
    // originate from SQLite — it persists via JSON.stringify (Infinity ->
    // null) and importDump gates it through validateBundleMetadata (§B12);
    // exportDump builds only from the DB. Only a host hand-building a
    // MemoryDump and calling formatOkfBundle directly reaches this throw.
    // The #527 ruling KEEPS the fail-loud for that caller-bug case (row-level
    // fields stay keep-going + receipt because foreign/legacy DB rows must
    // never brick a vault backup — Rule 13 — which #519/#522 cover).
    const dump = {
      ...dumpOf([baseFact], []),
      bundleMetadata: { score: Infinity },
    } as MemoryDump;
    expect(() => formatOkfBundle(dump)).toThrow(
      /serializeFrontmatter: non-finite number cannot be represented/,
    );
  });
});
