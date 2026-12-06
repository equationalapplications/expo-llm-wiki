import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import type { MemoryDump, WikiDiagnostic, WikiFact, WikiTask } from '../src/types';

// Review r2 fold (T3 M1 / T4 B1 — convergent, controller-verified): a
// non-finite numeric row field used to abort the WHOLE export
// (serializeValue throws, nothing on the concept path catches). The #519
// ruling is export-continues: omit the offending field + diagnostic, keep
// the row. And the values ARE reachable from stored data — better-sqlite3
// binds ±Infinity as REAL (only NaN -> NULL), and a legacy TEXT priority
// maps to NaN through `Number(row.priority)`.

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

describe('non-finite numeric row fields export-continue (#521 review r2)', () => {
  it('a task with priority: Infinity exports WITHOUT the priority key + one diagnostic (RED pre-fix: whole export threw)', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: Infinity }]), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    const task = files.find((f) => f.path.endsWith('tasks/t1.md'))!;
    expect(task.content).not.toContain('priority:');
    expect(diagnostics.some((d) => d.code === 'okf_nonfinite_row_field_omitted')).toBe(true);
    const diag = diagnostics.find((d) => d.code === 'okf_nonfinite_row_field_omitted')!;
    expect(diag.detail.taskId).toBe('t1');
    expect(diag.detail.count).toBe(1);
    // ...and the row still round-trips as a task (export-continues, #519)
    const back = parseOkfBundle('demo', files);
    expect(back.entities.demo.tasks[0].id).toBe('t1');
  });

  it('a fact with access_count: NaN exports WITHOUT the key + diagnostic', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dumpOf([{ ...baseFact, access_count: NaN }], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    const fact = files.find((f) => f.path.endsWith('facts/f1.md'))!;
    expect(fact.content).not.toContain('access_count:');
    expect(diagnostics.some((d) => d.code === 'okf_nonfinite_row_field_omitted' && d.detail.factId === 'f1')).toBe(true);
  });

  it('clean rows stay byte-identical — no diagnostic, no omission', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files } = formatOkfBundle(dumpOf([baseFact], [baseTask]), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(diagnostics).toEqual([]);
    expect(files.find((f) => f.path.endsWith('tasks/t1.md'))!.content).toContain('priority: 1');
    expect(files.find((f) => f.path.endsWith('facts/f1.md'))!.content).toContain('access_count: 0');
  });

  it('parseOkfBundle clamps foreign non-finite numerics on mapped fields (T3 M1 fix at import)', () => {
    const files = formatOkfBundle(dumpOf([], [{ ...baseTask, priority: 1 }])).files;
    // Foreign bundle hand-edited to a non-finite literal:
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
