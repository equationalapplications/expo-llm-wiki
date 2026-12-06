import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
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

  it('a NESTED deleted_at is omitted, never fabricated to 0 (r5 M2)', () => {
    const fact = { ...baseFact, okf_extra: { meta: { deleted_at: Infinity } } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('deleted_at: 0');
    expect(droppedNonFinite[0].keys).toContain('meta.deleted_at');
  });

  it('strips every shape the writer can emit — deep array/mapping chains (r5 T4-M1)', () => {
    // array -> mapping -> array -> mapping -> scalar, the deepest legal shape
    const fact = { ...baseFact, okf_extra: { chain: [{ inner: [Infinity] }] } } as unknown as WikiFact;
    const { files, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toContain('Infinity');
    expect(droppedNonFinite[0].keys).toContain('chain[0].inner[0]');
  });

  it('untouched subtrees stay reference-shared (copy-on-write clean path, r4 M1)', () => {
    const extras = { keep: 'me' };
    const fact = { ...baseFact, okf_extra: { keep: extras, n: 1e999 } } as unknown as WikiFact;
    const dump = dumpOf([fact], []);
    formatOkfBundle(dump);
    expect((dump.entities.demo.facts[0] as any).okf_extra.keep).toBe(extras);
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
});
