import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatOkfBundle } from '../src/utils/formatOkfBundle';
import { parseOkfBundle } from '../src/utils/parseOkfBundle';
import { WikiMemory } from '../src/WikiMemory';
import { openTestDatabase } from './helpers/sqliteAdapter';
import type { MemoryDump, WikiDiagnostic, WikiFact, WikiTask } from '../src/types';

// #522: `okf_sources` / `okf_usage_window` used to abort the WHOLE bundle
// export the way `okf_verified` did before #519 — with NO diagnostic. The
// 2026-12-06 owner ruling (spec `specs/522-sibling-column-export-abort`,
// Q1–Q4): per-element filter for sources, whole-key omit for usage_window,
// unconditional `droppedSources` / `droppedUsageWindow` receipts sharing the
// `{ entityId, factId | taskId, count }` shape, codes
// `okf_sources_corrupt_dropped` / `okf_usage_window_corrupt_dropped`.
// The probe is the PLAIN-OBJECT + round-trip contract, not "the writer
// throws" (owner contract check 1): `[null, 42, ['x']]` never trips the
// writer, but it is corrupt all the same. P8's two-level window
// (`from: { deep: x }`) serializes fine — it still gets dropped: a mapping
// where the `{ from, to }` window contract wants strings round-trips as a
// typed lie. v1 never emits either key, so the pass is skipped there and
// receipts stay empty (nothing dropped ⇒ nothing reported).

beforeEach(() => vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000));
afterEach(() => vi.restoreAllMocks());

const baseFact: WikiFact = {
  id: 'f1', entity_id: 'demo', title: 'Sibling fact', body: 'Body.',
  tags: [], confidence: 'certain', source_type: 'user_stated',
  source_hash: null, source_ref: null,
  created_at: 1_700_000_000_000, updated_at: 1_700_000_000_000,
  last_accessed_at: null, access_count: 0, deleted_at: null, okf_type: 'fact',
  lifecycle_status: 'stable', stale_after: null,
  generated_by: 'reference_agent/gemini-2.5-pro',
  okf_sources: [], okf_verified: [], okf_usage_window: null,
  last_verified_at: null, last_verified_by: null,
} as unknown as WikiFact;

const baseTask: WikiTask = {
  id: 't1', entity_id: 'demo', description: 'Sibling task', status: 'in_progress', priority: 1,
  created_at: 1_700_000_000_000, updated_at: 1_700_000_000_000,
  resolved_at: null, deleted_at: null, okf_type: 'task',
  lifecycle_status: 'stable', generated_by: 'reference_agent/gemini-2.5-pro',
} as unknown as WikiTask;

function dumpOf(facts: WikiFact[], tasks: WikiTask[]): MemoryDump {
  return {
    generatedAt: 1_700_000_000_000,
    entities: { demo: { facts, tasks, events: [], edges: [], summary: 'Demo summary.' } },
  } as MemoryDump;
}

const factFile = (files: { path: string; content: string }[]) =>
  files.find((f) => f.path.endsWith('facts/f1.md'))!.content;
const taskFile = (files: { path: string; content: string }[]) =>
  files.find((f) => f.path.endsWith('tasks/t1.md'))!.content;

describe('#522 okf_sources per-element export filter (ruling Q1)', () => {
  it('an over-nested source entry is dropped — the export keeps going, good sibling entries stay', () => {
    // Pre-fix this exact dump aborted the whole export
    // (`serializeFlowMappingValue: nesting deeper than one level`, probe P1).
    const fact = {
      ...baseFact,
      okf_sources: [
        { resource: 'r1', usage_window: { from: { deep: 'x' }, to: '2026-01-02' } },
        { resource: 'r2' },
      ],
    } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    const content = factFile(files);
    expect(content).not.toContain('r1');
    expect(content).toContain('r2'); // the valid sibling survives
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    expect(diagnostics.map((d) => d.code)).toEqual(['okf_sources_corrupt_dropped']);
    expect(diagnostics[0].operation).toBe('exportDump');
    expect(diagnostics[0].detail?.factId).toBe('f1');
    expect(diagnostics[0].detail?.count).toBe(1);
  });

  it('a TASK row emits taskId-shaped receipts + diagnostics', () => {
    const task = {
      ...baseTask,
      okf_sources: [{ resource: 'r1', meta: { a: { b: 'too deep' } } }],
    } as unknown as WikiTask;
    const { files, droppedSources } = formatOkfBundle(dumpOf([], [task]));
    expect(taskFile(files)).not.toContain('r1');
    expect(droppedSources).toEqual([{ entityId: 'demo', taskId: 't1', count: 1 }]);
  });

  it('non-plain-object elements are dropped even though the WRITER would accept them (#519 [null, 42] class — owner contract check 1)', () => {
    // Pre-fix `[null, 42, ['x']]` serialized WITHOUT throwing (scalar /
    // sequence flow values) — the probe must be the plain-object contract.
    const fact = {
      ...baseFact,
      okf_sources: [null, 42, ['x'], { resource: 'ok' }] as unknown as WikiFact['okf_sources'],
    };
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []));
    const content = factFile(files);
    expect(content).not.toContain('42');
    expect(content).toContain('ok');
    expect(droppedSources[0].count).toBe(3);
  });

  it('an entry without a non-empty string resource is dropped (§5.1/§11.2 rule 3 keep rule)', () => {
    const fact = {
      ...baseFact,
      okf_sources: [
        { title: 'no resource' },
        { resource: '' },
        { resource: 'kept' },
      ] as unknown as WikiFact['okf_sources'],
    };
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []));
    expect(factFile(files)).toContain('kept');
    expect(droppedSources[0].count).toBe(2);
  });

  it('a BARE valid object wraps to a one-element list (§11.2 rule 2) — no drop, no diagnostic', () => {
    const fact = { ...baseFact, okf_sources: { resource: 'solo' } } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(factFile(files)).toContain('solo');
    expect(droppedSources).toEqual([]);
    expect(diagnostics).toEqual([]);
  });

  it('a bare SCALAR is one dropped element (mirrors the verified normalizer)', () => {
    const fact = { ...baseFact, okf_sources: 'junk' } as unknown as WikiFact;
    const { droppedSources } = formatOkfBundle(dumpOf([fact], []));
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });

  it('receipts are 1-for-1 with diagnostics for HOOKLESS callers too (Rule 6 — unconditional)', () => {
    const fact = {
      ...baseFact,
      okf_sources: [null, { resource: 'r1' }],
    } as unknown as WikiFact;
    const { droppedSources } = formatOkfBundle(dumpOf([fact], [])); // no onDiagnostic
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });

  it('clean rows are byte-stable and the receipt arrays exist and are EMPTY (always present, never undefined)', () => {
    const fact = {
      ...baseFact,
      okf_sources: [{ resource: 'r1', usage_window: { from: '2026-01-01', to: '2026-01-02' } }],
      okf_usage_window: { from: '2026-01-01', to: '2026-01-31' },
    } as unknown as WikiFact;
    const { files, droppedSources, droppedUsageWindow } = formatOkfBundle(dumpOf([fact], []));
    const content = factFile(files);
    // Exact emitted lines, not just containment (T4 c1 m6: toContain is too
    // thin to pin byte stability).
    expect(content).toContain('sources: [ { resource: r1, usage_window: { from: 2026-01-01, to: 2026-01-02 } } ]');
    expect(content).toContain('usage_window: { from: 2026-01-01, to: 2026-01-31 }');
    expect(droppedSources).toEqual([]);
    expect(droppedUsageWindow).toEqual([]);
  });

  it('llm-wiki/2 reaches the filters too — a corrupt entry drops with a receipt on the v2 builder path', () => {
    // v2 is a distinct builder path that carries both keys (T4 c1 m6).
    const fact = {
      ...baseFact,
      okf_sources: [{ resource: 'r1', meta: { deep: { x: 'y' } } }, { resource: 'r2' }],
    } as unknown as WikiFact;
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []), {
      profile: 'llm-wiki/2',
    });
    const content = factFile(files);
    expect(content).not.toContain('r1');
    expect(content).toContain('r2');
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });

  it('copy-on-write: the caller dump is never mutated', () => {
    const bad = { resource: 'r1', usage_window: { from: { deep: 'x' }, to: '2026-01-02' } };
    const fact = { ...baseFact, okf_sources: [bad, { resource: 'r2' }] } as unknown as WikiFact;
    const dump = dumpOf([fact], []);
    formatOkfBundle(dump);
    const stored = (dump.entities.demo.facts[0] as any).okf_sources;
    expect(stored).toHaveLength(2); // caller's list untouched
    expect(stored[0].usage_window.from).toEqual({ deep: 'x' });
  });

  it('a hook mutating diagnostic detail cannot corrupt the receipt (62b2eba4 copyDetail lesson)', () => {
    const fact = {
      ...baseFact,
      okf_sources: [{ resource: 'r1', usage_window: { from: { deep: 'x' }, to: '2026-01-02' } }],
    } as unknown as WikiFact;
    const { droppedSources } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => {
        if (d.detail?.factId) (d.detail as any).factId = 'HACKED';
        if (d.detail?.count !== undefined) (d.detail as any).count = 999;
      },
    });
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });
});

describe('#522 okf_usage_window whole-key omit (ruling Q2)', () => {
  it('a THREE-level window is omitted whole — export continues, one receipt + diagnostic', () => {
    // Pre-fix this aborted the whole export (probes P2/P4/P9 — the abort
    // needs three mapping levels from the frontmatter root).
    const fact = {
      ...baseFact,
      okf_usage_window: { from: { deeper: { x: 'y' } }, to: '2026-01-02' },
    } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedUsageWindow } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(factFile(files)).not.toContain('usage_window');
    expect(droppedUsageWindow).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    expect(diagnostics.map((d) => d.code)).toEqual(['okf_usage_window_corrupt_dropped']);
    expect(diagnostics[0].operation).toBe('exportDump');
    expect(diagnostics[0].detail?.count).toBe(1);
  });

  it('a TASK window drops with a taskId receipt', () => {
    const task = {
      ...baseTask,
      okf_usage_window: { from: '2026-01-01', to: { deeper: { x: 'y' } } },
    } as unknown as WikiTask;
    const { files, droppedUsageWindow } = formatOkfBundle(dumpOf([], [task]));
    expect(taskFile(files)).not.toContain('usage_window');
    expect(droppedUsageWindow).toEqual([{ entityId: 'demo', taskId: 't1', count: 1 }]);
  });

  it('P8 revisited: a TWO-level window serializes fine but violates the window contract — dropped (owner contract check 1)', () => {
    // Pre-fix this emitted `usage_window: { from: { deep: x }, to: ... }`
    // and round-tripped — a mapping where the contract wants a string.
    const fact = {
      ...baseFact,
      okf_usage_window: { from: { deep: 'x' }, to: '2026-01-02' },
    } as unknown as WikiFact;
    const { files, droppedUsageWindow } = formatOkfBundle(dumpOf([fact], []));
    expect(factFile(files)).not.toContain('usage_window');
    expect(droppedUsageWindow).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });

  it('a non-plain-object window (array / scalar / Date) is dropped, not serialized', () => {
    const arrayWin = {
      ...baseFact,
      okf_usage_window: ['2026-01-01', '2026-01-02'],
    } as unknown as WikiFact;
    const scalarWin = {
      ...baseFact,
      okf_usage_window: '2026-01' as unknown as WikiFact['okf_usage_window'],
    };
    const dateWin = {
      ...baseFact,
      okf_usage_window: new Date(1_700_000_000_000) as unknown as WikiFact['okf_usage_window'],
    };
    const a = formatOkfBundle(dumpOf([arrayWin], []));
    expect(a.droppedUsageWindow).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    expect(factFile(a.files)).not.toContain('usage_window');
    const s = formatOkfBundle(dumpOf([scalarWin], []));
    expect(s.droppedUsageWindow).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    // A Date would pass the scalar check with zero own enumerable fields
    // and ship as `usage_window: {}` — the plain-object guard drops it (r2
    // T1.5 minor 3).
    const d = formatOkfBundle(dumpOf([dateWin], []));
    expect(d.droppedUsageWindow).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    expect(factFile(d.files)).not.toContain('usage_window');
  });

  it('null / undefined windows stay absent with ZERO diagnostic (ruling Q2)', () => {
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedUsageWindow } = formatOkfBundle(dumpOf([baseFact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(factFile(files)).not.toContain('usage_window'); // already absent pre-fix
    expect(droppedUsageWindow).toEqual([]);
    expect(diagnostics).toEqual([]);
  });

  it('scalar-valued extra fields are kept — the contract rejects non-scalar FIELDS, not scalar extras', () => {
    // The index-signature extras ride along; the filter is the
    // plain-object + scalar-field contract, not a date-format validator
    // (that is parseOkfBundle's job).
    const fact = {
      ...baseFact,
      okf_usage_window: { from: '2026-01-01', to: '2026-01-02', note: 7 },
    } as unknown as WikiFact;
    const { files, droppedUsageWindow } = formatOkfBundle(dumpOf([fact], []));
    expect(factFile(files)).toContain('usage_window');
    expect(droppedUsageWindow).toEqual([]);
  });

  it('a window with an undefined field is writer-tolerated, not corrupt — exported as-is, no receipt (r1 T1.5 MAJOR 1)', () => {
    // frontmatter.ts:144 filters `v !== undefined`, so the writer emits
    // `{ from: 2026-01-01 }` for this shape pre-#522; the filter must not
    // regress it.
    const fact = {
      ...baseFact,
      okf_usage_window: { from: '2026-01-01', to: undefined },
    } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { files, droppedUsageWindow } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(factFile(files)).toContain('usage_window');
    expect(factFile(files)).toContain('2026-01-01');
    expect(droppedUsageWindow).toEqual([]);
    expect(diagnostics).toEqual([]);
  });

  it('the parser REJECTS an over-nested sources value wholesale — no junk rides through parseOkfBundle (spec pin; corrected r3)', () => {
    const { files } = formatOkfBundle(
      dumpOf([{ ...baseFact, okf_sources: [{ resource: 'r1' }] }] as WikiFact[], []),
    );
    // The needle must exist EXACTLY as the writer emits it (r3 T1.5 MAJOR:
    // flow collections are space-padded — `sources: [ { resource: r1 } ]` —
    // and a replace against the unpadded guess matches nothing, making the
    // pin vacuous).
    const emitted = 'sources: [ { resource: r1 } ]';
    const content = files.find((f) => f.path.endsWith('facts/f1.md'))!.content;
    expect(content).toContain(emitted);
    const hostile = files.map((f) =>
      f.path.endsWith('facts/f1.md')
        ? {
            ...f,
            content: f.content.replace(
              emitted,
              'sources:\n  - resource: r1\n    usage_window:\n      from:\n        deep: x\n      to: 2026-01-02',
            ),
          }
        : f,
    );
    // The injection must have LANDED (not a no-op replace).
    expect(hostile.find((f) => f.path.endsWith('facts/f1.md'))!.content).not.toBe(content);
    const back = parseOkfBundle('demo', hostile);
    const f = back.entities.demo.facts[0] as any;
    // VERIFIED (de-vacuous r3): the parser REJECTS the over-nested sources
    // value WHOLESALE — okf_sources parses back EMPTY, so no junk can ride
    // through parseOkfBundle. (The original 526 probe P7 reading — "entry
    // kept, junk dropped" — was an artifact of a vacuous replace needle.)
    // The writer-side filter is still required: verbatim importDump
    // bypasses the parser entirely.
    expect(f.okf_sources).toEqual([]);
  });
});

describe('#522 T3 c1 folds (Opus cycle 1)', () => {
  it('M1: a non-finite field inside a source entry is the #521 stripper\'s ownership — entry kept, field stripped, nonfinite receipt', () => {
    // Pre-branch main probed live: `sources[0].usage_count` was stripped and
    // the entry survived with an okf_nonfinite_row_field_omitted receipt.
    // The depth filter must not reclassify that as corrupt_dropped.
    const fact = {
      ...baseFact,
      okf_sources: [{ resource: 'r1', usage_count: Infinity }, { resource: 'r2' }],
    } as unknown as WikiFact;
    const { files, droppedSources, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    const content = factFile(files);
    expect(content).toContain('r1'); // the entry SURVIVES
    expect(content).toContain('r2');
    expect(content).not.toContain('usage_count'); // the VALUE is the stripper's
    expect(droppedSources).toEqual([]); // not corrupt
    expect(droppedNonFinite.map((r) => r.keys)).toEqual([['sources[0].usage_count']]);
  });

  it('M1: a non-finite field inside the window keeps the window (field stripped, nonfinite receipt)', () => {
    const fact = {
      ...baseFact,
      okf_usage_window: { from: '2026-01-01', to: '2026-01-31', note: NaN },
    } as unknown as WikiFact;
    const { files, droppedUsageWindow, droppedNonFinite } = formatOkfBundle(dumpOf([fact], []));
    const content = factFile(files);
    expect(content).toContain('usage_window');
    expect(content).toContain('2026-01-31');
    expect(content).not.toContain('note');
    expect(droppedUsageWindow).toEqual([]);
    expect(droppedNonFinite.map((r) => r.keys)).toEqual([['usage_window.note']]);
  });

  it('m1: falsy scalar columns were never emitted — absent, zero diagnostic, zero receipt', () => {
    const emptyStr = { ...baseFact, okf_usage_window: '' } as unknown as WikiFact;
    const zero = { ...baseFact, okf_sources: 0 } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const a = formatOkfBundle(dumpOf([emptyStr], []), { onDiagnostic: (d) => diagnostics.push(d) });
    expect(a.droppedUsageWindow).toEqual([]);
    const b = formatOkfBundle(dumpOf([zero], []), { onDiagnostic: (d) => diagnostics.push(d) });
    expect(b.droppedSources).toEqual([]);
    expect(diagnostics).toEqual([]);
  });

  it('m3: an entry whose usage_window carries a sequence field is dropped — the window contract holds inside entries', () => {
    const fact = {
      ...baseFact,
      okf_sources: [
        { resource: 'bad', usage_window: { from: ['a'], to: 'b' } },
        { resource: 'good' },
      ],
    } as unknown as WikiFact;
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []));
    const content = factFile(files);
    expect(content).not.toContain('bad');
    expect(content).toContain('good');
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });

  it('M1 (T4): a JSON-parsed own __proto__ key inside an entry cannot brick the export — RED-first via JSON.parse', () => {
    // An object literal cannot create an own '__proto__' key; JSON.parse
    // can. probeView's clone must not let the key vanish (assignment on a
    // prototype-carrying object swaps the prototype instead), or the probe
    // passes while the real writer throws on the original.
    const entry = JSON.parse('{"resource":"r1","meta":{"__proto__":{}}}');
    const entry2 = JSON.parse('{"resource":"r2","__proto__":{"a":{"b":1}}}');
    const fact = { ...baseFact, okf_sources: [entry, entry2] } as unknown as WikiFact;
    const diagnostics: WikiDiagnostic[] = [];
    const { droppedSources } = formatOkfBundle(dumpOf([fact], []), {
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 2 }]);
    expect(diagnostics.map((d) => d.code)).toEqual(['okf_sources_corrupt_dropped']);
  });

  it('m3 re-point (T4): an entry with a SCALAR usage_window is dropped — the live branch of the entry-window contract', () => {
    // A sequence-valued window already fails the writer probe; the scalar
    // window is the shape ONLY entryWindowOk catches (it would serialize as
    // `usage_window: 2026-01` — a typed lie).
    const fact = {
      ...baseFact,
      okf_sources: [
        { resource: 'bad', usage_window: '2026-01' },
        { resource: 'good' },
      ],
    } as unknown as WikiFact;
    const { files, droppedSources } = formatOkfBundle(dumpOf([fact], []));
    const content = factFile(files);
    expect(content).not.toContain('bad');
    expect(content).toContain('good');
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
  });
});

describe('#522 round trip + profiles', () => {
  it('FULL CYCLE: a stored brick shape no longer bricks the export; the corrupt data is gone from the wire', async () => {
    // Pre-fix (probes P5/P6/P9): importDump stored the over-nested shapes
    // verbatim, then EVERY later export threw.
    const db = openTestDatabase();
    const wiki = new WikiMemory(db, { llmProvider: { generateText: async () => '{}' } });
    await wiki.setup();
    const fact = {
      ...baseFact,
      okf_sources: [{ resource: 'r1', usage_window: { from: { deep: 'x' }, to: '2026-01-02' } }],
      okf_usage_window: { from: { deeper: { x: 'y' } }, to: '2026-01-02' },
    } as unknown as WikiFact;
    await wiki.importDump(dumpOf([fact], [])); // still stores verbatim (import side is out of scope)
    const dump = await wiki.exportDump(['demo']);
    const { files, droppedSources, droppedUsageWindow } = formatOkfBundle(dump);
    expect(droppedSources).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    expect(droppedUsageWindow).toEqual([{ entityId: 'demo', factId: 'f1', count: 1 }]);
    // What ships on the wire re-imports clean.
    const back = parseOkfBundle('demo', files);
    const refact = back.entities.demo.facts[0] as any;
    expect(refact.okf_sources).toEqual([]); // the bad entry is gone
    expect(refact.okf_usage_window == null).toBe(true);
  });

  it('llm-wiki/1 emits neither key and the pass is SKIPPED — receipts stay empty (contract check 2)', () => {
    const fact = {
      ...baseFact,
      okf_sources: [{ resource: 'r1', usage_window: { from: { deep: 'x' }, to: '2026-01-02' } }],
      okf_usage_window: { from: { deeper: { x: 'y' } }, to: '2026-01-02' },
    } as unknown as WikiFact;
    const { files, droppedSources, droppedUsageWindow } = formatOkfBundle(dumpOf([fact], []), {
      profile: 'llm-wiki/1',
    });
    expect(factFile(files)).not.toContain('r1');
    expect(factFile(files)).not.toContain('usage_window');
    expect(droppedSources).toEqual([]); // nothing dropped ⇒ nothing reported
    expect(droppedUsageWindow).toEqual([]);
  });
});
