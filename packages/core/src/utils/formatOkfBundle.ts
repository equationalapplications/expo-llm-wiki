import type { MemoryDump, WikiDiagnostic, WikiDiagnosticCode, WikiEdge, WikiFact, WikiSourcePointer, WikiTask, WikiEvent } from '../types';
import {
  appendEventIdComment,
  appendRelatedSection,
  buildConceptDocument,
  buildEntityIndexMd,
  buildRootIndexMd,
  buildLogMd,
  serializeActorString,
  serializeFrontmatter,
  type OkfFile,
  type OkfFrontmatter,
  type OkfFrontmatterValue,
  type OkfIndexEntry,
  type OkfIndexSection,
  type OkfLogEntry,
  type OkfSource,
  type OkfVerifiedEntry,
} from '@equationalapplications/core-okf';
import { emitDiagnostic, type DiagnosticTarget } from './diagnostics';
import { sanitizeOkfVerifiedElements } from './okfVerified';
import { createdAtValue, isUsableDate } from '../services/importEventStamps';
import { FACT_MAPPED_KEYS, TASK_MAPPED_KEYS } from './parseOkfBundle';
import { isValidRawBlockEntry } from './okfRawBlock';
import { sanitizeConceptId, sanitizeForFilename } from './sanitizeForFilename';

export type OkfFormatProfile = 'llm-wiki/1' | 'llm-wiki/2' | 'llm-wiki/3';

/**
 * #519 / owner ruling 2026-12-05 (message `1578880855412056299`): one row
 * of the `droppedVerified` return receipt — same content-free identity +
 * count contract as the `okf_verified_corrupt_dropped` diagnostic detail.
 * The receipt makes Rule-6 reporting UNCONDITIONAL (it does not depend on
 * the host passing `onDiagnostic`).
 */
export type OkfVerifiedDropReceipt =
  | { entityId: string; factId: string; count: number }
  | { entityId: string; taskId: string; count: number };

/** #522 Q3: the `droppedSources` item shape — deliberately the SAME
 *  content-free `{ entityId, factId | taskId, count }` schema as
 *  `OkfVerifiedDropReceipt` (and `droppedUsageWindow`), so callers need no
 *  third receipt-item shape. */
export type OkfSourcesDropReceipt = OkfVerifiedDropReceipt;
/** #522 Q3: the `droppedUsageWindow` item shape (`count` is always 1). */
export type OkfUsageWindowDropReceipt = OkfVerifiedDropReceipt;

export interface FormatOkfBundleOptions {
  /** Defaults to 'llm-wiki/3'. Pass 'llm-wiki/1' or 'llm-wiki/2' to force the older subsets. */
  profile?: OkfFormatProfile;
  /**
   * #519 (+ #522): receives one hydrated diagnostic per stored row the
   * export had to fix — `okf_verified_corrupt_dropped`,
   * `okf_sources_corrupt_dropped`, `okf_usage_window_corrupt_dropped`
   * (one per offending row per column) and, downstream in the same call,
   * `okf_nonfinite_row_field_omitted` (same shape as the engine's
   * `onDiagnostic` option, so a host's existing handler wires here
   * directly). Omitting it changes nothing about the exported bytes — the
   * filters are unconditional; the callback only controls reporting (the
   * return receipts fire either way).
   */
  onDiagnostic?: (diagnostic: WikiDiagnostic) => void;
}

const DEFAULT_PROFILE: OkfFormatProfile = 'llm-wiki/3';

/**
 * §B8: the per-route mapped-key constants — verbatim the sets import keeps
 * `okf_extra` free of — are also the export filter's skip list (refinement
 * 43): a key of `okf_extra` or of the raw slot that is in the constant is
 * never written, so a hand-built extra cannot smuggle an omitted mapped key
 * (`verified`, `stale_after`, …) onto the wire.
 */
const FACT_MAPPED = new Set<string>(FACT_MAPPED_KEYS);
const TASK_MAPPED = new Set<string>(TASK_MAPPED_KEYS);

/** §B8's reserved `okf_extra` slot: verbatim raw lines keyed by wire key. */
const RAW_SLOT_KEY = 'x-llm-wiki-raw';

/**
 * Format an epoch-ms timestamp as ISO 8601 with a double fallback:
 *   1. NaN / Infinity / non-finite -> epoch (0).
 *   2. Outside JS Date's representable range (e.g. 1e300) -> epoch.
 * `new Date(finite).toISOString()` throws RangeError only when the value is
 * outside the supported range; a finite but absurd number still throws. We
 * validate the constructed Date before calling toISOString so the helper
 * never aborts the bundle export.
 */
function isoOrFallback(updatedAt: number): string {
  if (!Number.isFinite(updatedAt)) return new Date(0).toISOString();
  const d = new Date(updatedAt);
  if (!Number.isFinite(d.getTime())) return new Date(0).toISOString();
  return d.toISOString();
}

function isoDateOrOmit(ms: number | null | undefined): string | undefined {
  if (ms == null || !Number.isFinite(ms)) return undefined;
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

/**
 * §B3 (llm-wiki/3 only): the freshness pair exports under the single
 * `stale_after` wire key. The stored raw text rides verbatim when set (an
 * unparseable value must survive the round trip — an absent key would read
 * as never stale, §5.5); otherwise the epoch column at the precision it
 * holds: `YYYY-MM-DD` exactly at UTC midnight (the form whose meaning v0.3
 * pins to start-of-day UTC, which is what our comparison implements), the
 * full RFC 3339 UTC date-time otherwise. `stale_after_raw` is a column
 * name, not a wire key. `llm-wiki/2` keeps `isoDateOrOmit` unchanged — a
 * v0.2 reader accepts only the date form, and an early cutoff is the safe
 * direction.
 */
function staleAfterFrontmatterV3(
  staleAfter: number | null | undefined,
  staleAfterRaw: string | null | undefined,
): { stale_after?: string } {
  if (staleAfterRaw != null && staleAfterRaw !== '') return { stale_after: staleAfterRaw };
  if (staleAfter == null || !Number.isFinite(staleAfter)) return {};
  const d = new Date(staleAfter);
  if (!Number.isFinite(d.getTime())) return {};
  const utcMidnight =
    d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  return { stale_after: utcMidnight ? d.toISOString().slice(0, 10) : d.toISOString() };
}

/** What a v0.3 row's `okf_extra` contributes to emission (§B8, refinements 39/43). */
interface OkfExtraEmission {
  /** Top-level extras: route-mapped keys and the two reserved slots excluded. */
  extras: Record<string, OkfFrontmatterValue>;
  /** The reserved `generated` slot's unknown nested keys, `by`/`at` excluded. */
  generatedNested: Record<string, OkfFrontmatterValue>;
  /** Verbatim raw-line blocks (§A7), slot entries keyed by the constant excluded. */
  rawBlocks: string[];
}

function plainObjectOrNull(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * §B8 (refinement 43): filter a row's `okf_extra` by the route's mapped-key
 * constant — the same constant import filled the column against — not by
 * the keys this row's builder happens to emit, so a hand-built extra cannot
 * shadow a mapped key on the wire. The two reserved slots never spread as
 * keys: the raw slot's entries become `rawBlocks` (§A7) unless their key is
 * in the constant, and the `generated` slot's unknown nested keys are
 * re-attached only inside a `generated` the builder emits, with `by`/`at`
 * kept column-owned (`generated_by`/`updated_at`).
 */
function okfExtraEmission(
  okfExtra: Record<string, unknown> | null | undefined,
  mapped: ReadonlySet<string>,
): OkfExtraEmission {
  const emission: OkfExtraEmission = { extras: {}, generatedNested: {}, rawBlocks: [] };
  const extra = plainObjectOrNull(okfExtra);
  if (!extra) return emission;
  // Pass 1 collects the extras and the generated slot; pass 2 emits raw
  // blocks filtered against BOTH the mapped keys and the extras keys — a raw
  // entry repeating an extras key would emit that key twice, and
  // last-key-wins would flip the value on re-import (review T3-tail #1).
  for (const [key, value] of Object.entries(extra)) {
    if (key === RAW_SLOT_KEY) continue;
    if (key === 'generated') {
      const nested = plainObjectOrNull(value);
      if (nested) {
        for (const [k, v] of Object.entries(nested)) {
          if (k === 'by' || k === 'at') continue;
          // A `__proto__` nested key would swap the container's prototype on
          // assignment (review T3-tail5 #2) — rows can carry it through the
          // host-controlled `upsert`, not only import. Skipped.
          if (k === '__proto__') continue;
          emission.generatedNested[k] = v as OkfFrontmatterValue;
        }
      }
      continue;
    }
    if (mapped.has(key)) continue;
    if (key === '__proto__') continue;
    emission.extras[key] = value as OkfFrontmatterValue;
  }
  for (const [key, value] of Object.entries(extra)) {
    if (key !== RAW_SLOT_KEY) continue;
    const slot = plainObjectOrNull(value);
    if (slot) {
      for (const [blockKey, lines] of Object.entries(slot)) {
        if (mapped.has(blockKey)) continue;
        // Own-key test (review T3-tail5 #1) — see the pass-1 note.
        if (Object.prototype.hasOwnProperty.call(emission.extras, blockKey)) {
          // A raw block duplicating an extras key is the verbatim carrier of
          // an inexact scalar (review CodeRabbit round 3 — `x-count: 0.20`
          // beside the parsed 0.2): keep it when its value parses equal,
          // drop it only on a real conflict.
          const value = emission.extras[blockKey];
          const text = typeof lines === 'string' ? lines.slice(lines.indexOf(':') + 1).trim() : '';
          const same =
            (typeof value === 'number' && text !== '' && Number(text) === value) ||
            (typeof value === 'string' && text === value.trim());
          if (same && typeof lines === 'string' && lines.length > 0) {
            emission.rawBlocks.push(lines);
          }
          continue;
        }
        // Emission re-validates stored raw blocks (§B12 invariant; review
        // T4-R3 F4): stored rows are write-once through `upsert`, whose
        // `okf_extra` the host controls — an entry no parse could have
        // produced (a mapped-key/`\n---`/anchor line) is dropped rather
        // than injected verbatim into the bundle.
        if (typeof lines === 'string' && lines.length > 0 && isValidRawBlockEntry(blockKey, lines, mapped)) {
          emission.rawBlocks.push(lines);
        }
      }
    }
    continue;
  }
  return emission;
}

/**
 * Source-pointer frontmatter map (specs/source-pointers §Export, import, and
 * OKF): emitted only when the pointer is non-null; null slots are omitted.
 * An all-null pointer therefore emits an empty map, which parses back to a
 * null pointer with no diagnostic (spec test 9).
 */
function sourcePointerFrontmatter(
  p: WikiSourcePointer | null | undefined,
): { event_id?: string; ref?: string; quote?: string; position?: { start: number; length: number } } | undefined {
  if (!p) return undefined;
  return {
    ...(p.event_id != null ? { event_id: p.event_id } : {}),
    ...(p.ref != null ? { ref: p.ref } : {}),
    ...(p.quote != null ? { quote: p.quote } : {}),
    ...(p.position != null ? { position: p.position } : {}),
  };
}

function factFrontmatterV2(f: WikiFact): OkfFrontmatter {
  return {
    type: f.okf_type || 'fact',
    title: f.title,
    tags: f.tags,
    // `timestamp` rides along deliberately even on the v0.2 path — a naive
    // consumer that only understands the v0.1 key still gets a readable date
    // without needing flow-mapping support. `generated.at` is the canonical
    // v0.2 field and always wins on import when both are present (spec §2.4).
    timestamp: isoOrFallback(f.updated_at),
    resource: f.source_ref ?? undefined,
    id: f.id,
    entity_id: f.entity_id,
    confidence: f.confidence,
    source_type: f.source_type,
    source_hash: f.source_hash,
    created_at: f.created_at,
    access_count: f.access_count,
    last_accessed_at: f.last_accessed_at,
    deleted_at: f.deleted_at,
    // OKF v0.2
    status: f.lifecycle_status ?? 'stable',
    ...(isoDateOrOmit(f.stale_after) ? { stale_after: isoDateOrOmit(f.stale_after) } : {}),
    // Omit `generated` entirely when there's no actor on record — never
    // fabricate a `generated_by` (mirrors the import side's rule in §4.8:
    // it never invents one either, so export must not manufacture one that
    // would then round-trip back in as if it had always been asserted).
    ...(f.generated_by ? { generated: { by: f.generated_by, at: isoOrFallback(f.updated_at) } } : {}),
    // Omit `verified`/`sources` when empty — an emitted `[]` is not the same
    // shape as an absent key (spec §5.3 derives `unverified` from "no
    // `verified` key", not from "empty `verified` list").
    ...(f.okf_verified && f.okf_verified.length > 0 ? { verified: f.okf_verified } : {}),
    ...(f.okf_sources && f.okf_sources.length > 0 ? { sources: f.okf_sources } : {}),
    ...(f.okf_usage_window ? { usage_window: f.okf_usage_window } : {}),
    // Temporal (spec 2026-09-29 §10.9): flat epoch-ms keys, like created_at.
    ...(f.valid_from != null ? { valid_from: f.valid_from } : {}),
    ...(f.valid_to != null ? { valid_to: f.valid_to } : {}),
    ...(f.superseded_by != null ? { superseded_by: f.superseded_by } : {}),
    ...(f.superseded_at != null ? { superseded_at: f.superseded_at } : {}),
    ...(f.prior_valid_to != null ? { prior_valid_to: f.prior_valid_to } : {}),
    // Source pointer (specs/source-pointers): map only when non-null; null slots omitted.
    ...(sourcePointerFrontmatter(f.source_pointer)
      ? { source_pointer: sourcePointerFrontmatter(f.source_pointer) }
      : {}),
    // derived_events (specs/inplace-update-provenance §5): optional list, only when non-empty.
    ...(f.derived_events && f.derived_events.length > 0 ? { derived_events: f.derived_events } : {}),
  };
}

function taskFrontmatterV2(t: WikiTask): OkfFrontmatter {
  return {
    type: t.okf_type || 'task',
    title: t.description,
    timestamp: isoOrFallback(t.updated_at), // see factFrontmatterV2 comment — deliberate back-compat duplication
    id: t.id,
    entity_id: t.entity_id,
    status: t.lifecycle_status ?? 'stable',         // OKF v0.2 lifecycle
    execution_status: t.status,                      // execution state under renamed key
    priority: t.priority,
    created_at: t.created_at,
    resolved_at: t.resolved_at,
    deleted_at: t.deleted_at,
    // OKF v0.2 — symmetric with facts (spec §2.5): stale_after applies to
    // tasks too (a hallucinated task needs a freshness signal as much as a
    // hallucinated fact does).
    ...(isoDateOrOmit(t.stale_after) ? { stale_after: isoDateOrOmit(t.stale_after) } : {}),
    ...(t.generated_by ? { generated: { by: t.generated_by, at: isoOrFallback(t.updated_at) } } : {}),
    ...(t.okf_verified && t.okf_verified.length > 0 ? { verified: t.okf_verified } : {}),
    ...(t.okf_sources && t.okf_sources.length > 0 ? { sources: t.okf_sources } : {}),
    ...(t.okf_usage_window ? { usage_window: t.okf_usage_window } : {}),
  };
}

/**
 * §B9 (refinements 17/42) — the v0.3 fact wire projection, computed where
 * the caller holds the dump instant and the id→path map:
 * - `superseded_by` emits the `/`-rooted bundle path when the successor is
 *   in the dump; otherwise the stored value goes out verbatim.
 * - `ended` = `valid_to != null && !(valid_to > dump.generatedAt)` (a
 *   non-finite dump instant projects nothing; a NaN valid_to reads as
 *   ended, matching isLiveAt). When `ended` and the stored
 *   lifecycle is not `deprecated`, the wire carries `status: deprecated`
 *   with the stored value riding `x-llm-wiki-lifecycle`; otherwise the
 *   stored status goes out and no key is written. Import restores the
 *   stored value, so the row's lifecycle never changes across a round trip.
 * Tasks have no validity columns and no projection.
 */
function wireProjectionV3(
  f: WikiFact,
  dumpGeneratedAt: number,
  idToConceptPath: Map<string, string>,
): Partial<OkfFrontmatter> {
  const stored = f.lifecycle_status ?? 'stable';
  // !(v > T) rather than v <= T: NaN valid_to reads as ENDED, matching
  // isLiveAt and the strip's NaN -> 0 fallback (review r9 m5). For finite
  // values the two forms are identical.
  const ended = Number.isFinite(dumpGeneratedAt) && f.valid_to != null && !(f.valid_to > dumpGeneratedAt);
  return {
    ...(f.superseded_by != null && idToConceptPath.has(f.superseded_by)
      ? { superseded_by: `/${idToConceptPath.get(f.superseded_by)}` }
      : {}),
    ...(ended && stored !== 'deprecated' ? { status: 'deprecated', 'x-llm-wiki-lifecycle': stored } : {}),
  };
}

/**
 * §B8 (refinements 39/43): the v0.3 builders add extras, nested extras and
 * the `stale_after` precision form on top of the v0.2 shape. Extras spread
 * after the mapped keys (the golden-v3 key order), the freshness pair
 * overrides the v0.2 date form in place, and the reserved `generated` slot
 * rides only inside a `generated` the builder emits — a row with an actor
 * never mints one from the slot alone. §B9's wire projection overrides
 * `status` in place and adds `x-llm-wiki-lifecycle` beside it.
 */
function factFrontmatterV3(
  f: WikiFact,
  emission: OkfExtraEmission,
  projection: Partial<OkfFrontmatter> = {},
): OkfFrontmatter {
  return {
    ...factFrontmatterV2(f),
    ...projection,
    ...staleAfterFrontmatterV3(f.stale_after, f.stale_after_raw),
    ...(f.generated_by
      ? { generated: { by: f.generated_by, at: isoOrFallback(f.updated_at), ...emission.generatedNested } }
      : {}),
    ...emission.extras,
  };
}

function taskFrontmatterV3(t: WikiTask, emission: OkfExtraEmission): OkfFrontmatter {
  return {
    ...taskFrontmatterV2(t),
    ...staleAfterFrontmatterV3(t.stale_after, t.stale_after_raw),
    ...(t.generated_by
      ? { generated: { by: t.generated_by, at: isoOrFallback(t.updated_at), ...emission.generatedNested } }
      : {}),
    ...emission.extras,
  };
}

function factFrontmatterV1(f: WikiFact): OkfFrontmatter {
  return {
    type: f.okf_type || 'fact',
    title: f.title,
    tags: f.tags,
    timestamp: isoOrFallback(f.updated_at),
    resource: f.source_ref ?? undefined,
    id: f.id,
    entity_id: f.entity_id,
    confidence: f.confidence,
    source_type: f.source_type,
    source_hash: f.source_hash,
    created_at: f.created_at,
    access_count: f.access_count,
    last_accessed_at: f.last_accessed_at,
    deleted_at: f.deleted_at,
    // Source pointer (specs/source-pointers): same map rule as the v2 path.
    ...(sourcePointerFrontmatter(f.source_pointer)
      ? { source_pointer: sourcePointerFrontmatter(f.source_pointer) }
      : {}),
    // derived_events (specs/inplace-update-provenance §5): optional list, only when non-empty.
    ...(f.derived_events && f.derived_events.length > 0 ? { derived_events: f.derived_events } : {}),
  };
}

function taskFrontmatterV1(t: WikiTask): OkfFrontmatter {
  return {
    type: t.okf_type || 'task',
    title: t.description,
    timestamp: isoOrFallback(t.updated_at),
    id: t.id,
    entity_id: t.entity_id,
    status: t.status,
    priority: t.priority,
    created_at: t.created_at,
    resolved_at: t.resolved_at,
    deleted_at: t.deleted_at,
  };
}

function formatLogDate(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

function conceptRelativePath(sourceFilePath: string, targetFilePath: string): string {
  const sourceDir = sourceFilePath.slice(0, sourceFilePath.lastIndexOf('/'));
  const targetDir = targetFilePath.slice(0, targetFilePath.lastIndexOf('/'));
  const targetName = targetFilePath.slice(targetFilePath.lastIndexOf('/') + 1);
  if (sourceDir === targetDir) return `./${targetName}`;
  if (sourceDir.endsWith('/facts') && targetDir.endsWith('/tasks')) return `../tasks/${targetName}`;
  if (sourceDir.endsWith('/tasks') && targetDir.endsWith('/facts')) return `../facts/${targetName}`;
  return targetFilePath.replace(/^entities\/[^/]+\//, '');
}

function buildEventLogEntries(
  events: WikiEvent[],
  factIdToFilename: Map<string, string>,
): OkfLogEntry[] {
  // specs/forget-event-exclusion §6: a forgotten event's text never reaches
  // the OKF journal (the JSON dump carries the marker for backups).
  return events.filter(e => e.forgotten_at == null).map(e => {
    const factFilename = e.related_entry_id ? factIdToFilename.get(e.related_entry_id) : undefined;
    const summary = e.summary
      .replace(/\\/g, '\\\\')
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]')
      .replace(/\r?\n/g, ' ');

    const text = factFilename
      ? `(${e.event_type}) [${summary}](./facts/${factFilename}.md)`
      : `(${e.event_type}) ${summary}`;
    // An occurred_at left as text or out of range by an older import would
    // throw in toISOString, and one outside years 0000-9999 (e.g. a
    // microsecond epoch) renders a heading parseOkfBundle cannot read back.
    // Fall back to created_at for those.
    const occurred = createdAtValue(e.occurred_at);
    // A future occurred_at (e.g. an appointment) is not used either: the
    // re-imported entry would look future-dated and be clamped, losing the
    // date. The dates this preserves are past ones (spec §8.2).
    const logTime = e.occurred_at != null && isUsableDate(occurred) && occurred >= OKF_DATE_MIN && occurred <= OKF_DATE_MAX
      && occurred <= e.created_at
      ? occurred
      : e.created_at;
    return { date: formatLogDate(logTime), text: appendEventIdComment(text, e.id) };
  });
}

/** Epoch-ms range whose ISO date is a four-digit year (0000-01-01 to 9999-12-31), the only headings parseOkfBundle reads. */
const OKF_DATE_MIN = -62167219200000;
const OKF_DATE_MAX = 253402300799999;

/**
 * #519 (owner ruling 2026-12-05, option 1 — spec
 * `specs/okf-verified-export-depth`): a stored `okf_verified` element the
 * frontmatter writer cannot serialize (nested past the §2.6 one-level
 * bound) — or that violates the OKF element contract (non-plain-object:
 * `null`, a primitive, an array; the #510 rule) — is omitted from that
 * row's exported `verified` list, and the export keeps going. One bad
 * element used to abort the WHOLE bundle export (no try/catch on this
 * path). Each offending row emits one hydrated
 * `okf_verified_corrupt_dropped` (operation `exportDump`, row id + count,
 * never the values; INTENT rule 6 — no silent drop). The serializability
 * probe runs each element through the REAL writer, so the filter cannot
 * drift from the writer's contract. Direct-JSON `importDump` calls are
 * not parser-bounded, so post-#512 stores can still hold these shapes.
 */
function exportSanitizedVerified(
  bundle: { facts: WikiFact[]; tasks: WikiTask[] },
  entityId: string,
  diagnosticTarget: DiagnosticTarget,
  droppedVerified: OkfVerifiedDropReceipt[],
): { facts: WikiFact[]; tasks: WikiTask[] } {
  const serializable = (element: OkfVerifiedEntry): boolean => {
    try {
      // The probe frontmatter is a real writer call on a minimal fact —
      // `type: 'fact'` is inert here because flow serialization of the
      // `verified` value ignores `type` (frontmatter.ts:96-139); the
      // comment keeps a future type-dependent writer rule from drifting
      // (T4 c2 minor 6 — same probe serves task rows).
      // NOTE: this catch is deliberately TOTAL (T4 c3 minor 8): any
      // writer exception — not only the depth bound — marks the element
      // unexportable and drops it with a diagnostic. The probe cannot
      // distinguish writer bugs from contract violations; err on the side
      // of keeping the export alive.
      serializeFrontmatter({
        type: 'fact',
        id: 'probe',
        title: 'probe',
        timestamp: '1970-01-01T00:00:00.000Z',
        verified: [element],
      });
      return true;
    } catch {
      return false;
    }
  };
  const sanitize = <T extends WikiFact | WikiTask>(row: T, key: 'factId' | 'taskId'): T => {
    // A dump can arrive hand-built (spec §3.1), so `okf_verified` is NOT
    // guaranteed to be an array even though the DTO types say so — a bare
    // event object or a scalar would throw `list.filter is not a function`
    // here and abort the whole export (T1.5 r2 MAJOR). Normalize through
    // the §11.2 rule-2 normalizer first: a bare object wraps to a
    // one-element list, a bare scalar is one dropped element, null /
    // undefined are absent. The serializability probe then runs on the
    // normalized plain-object entries only.
    const raw: unknown = row.okf_verified;
    if (raw === undefined || raw === null) return row;
    const normalized = sanitizeOkfVerifiedElements(raw);
    const verified = normalized.verified.filter((element) => serializable(element));
    const dropped = normalized.dropped + (normalized.verified.length - verified.length);
    if (dropped > 0) {
      // `diagnosticTarget` is built ONCE per formatOkfBundle call (see the
      // loop below): emitDiagnostic dedups its non-function-hook warning
      // per options object, so a fresh literal here would spam the warning
      // once per offending row instead of once per export (T3 minor 1).
      emitDiagnostic(
        diagnosticTarget,
        {
          code: 'okf_verified_corrupt_dropped',
          operation: 'exportDump',
          trigger: 'call',
          entityId,
          detail: key === 'factId' ? { factId: row.id, count: dropped } : { taskId: row.id, count: dropped },
        },
      );
      // 1-for-1 with the emission, and unconditional: the receipt lands
      // whether or not the host passed `onDiagnostic` (owner ruling
      // 2026-12-05, T4 c2 M1 — INTENT rule 6 without an amendment).
      droppedVerified.push(
        key === 'factId'
          ? { entityId, factId: row.id, count: dropped }
          : { entityId, taskId: row.id, count: dropped },
      );
    }
    // Clean rows pass through untouched — no copy, no diagnostic (T3 item
    // 5); only a wrapped bare object (not an array on input) or an actual
    // drop produces a new row object.
    return dropped > 0 || !Array.isArray(raw) ? { ...row, okf_verified: verified } : row;
  };
  return {
    facts: bundle.facts.map((f) => sanitize(f, 'factId')),
    tasks: bundle.tasks.map((t) => sanitize(t, 'taskId')),
  };
}

/**
 * #522 (owner rulings Q1–Q3, 2026-12-06 — spec
 * `specs/522-sibling-column-export-abort`): the #519 hazard on
 * `okf_verified`'s sibling columns. A stored `okf_sources` entry that is
 * not a plain object (`null`, a primitive, an array — they serialize fine,
 * so the probe is the PLAIN-OBJECT contract, not "the writer throws"),
 * that lacks a non-empty string `resource` (the §5.1/§11.2 rule-3 keep
 * rule), or that the frontmatter writer cannot serialize is omitted from
 * that row's exported `sources` list; a stored `okf_usage_window` that is
 * not a plain object or that carries a non-scalar field is omitted WHOLE
 * (never a half-window — a mapping where the `{ from, to }` window
 * contract wants strings would round-trip as a typed lie). A normal
 * `null`/`undefined` window stays absent with ZERO diagnostic. Each
 * offending row emits one hydrated diagnostic per column
 * (`operation: 'exportDump'`, row id + count, never the values) plus the
 * 1-for-1 unconditional receipts `droppedSources` / `droppedUsageWindow`
 * — same `{ entityId, factId | taskId, count }` item shape as
 * `droppedVerified` (Q3: callers need no third receipt-item schema; the
 * detail carries only primitives, so the `62b2eba4` copyDetail aliasing
 * lesson cannot recur). A bare valid source object wraps to a one-element
 * list (§11.2 rule 2) without a drop; a bare scalar is one dropped entry.
 * Clean rows pass through untouched — copy-on-write, no diagnostic.
 */
function exportSanitizedSiblingColumns(
  bundle: { facts: WikiFact[]; tasks: WikiTask[] },
  entityId: string,
  diagnosticTarget: DiagnosticTarget,
  droppedSources: OkfVerifiedDropReceipt[],
  droppedUsageWindow: OkfVerifiedDropReceipt[],
): { facts: WikiFact[]; tasks: WikiTask[] } {
  const isScalar = (v: unknown): boolean =>
    v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
  const Corrupt = Symbol('corrupt');
  // Probe-neutralize non-finite leaves BEFORE the serialize probe (T3 c1
  // M1): the #521 non-finite stripper owns non-finite VALUES (field-level
  // strip + okf_nonfinite_row_field_omitted, probed live on main —
  // `sources[0].usage_count` was stripped, not the entry), so a non-finite
  // leaf must not read as depth-corruption here. Depth corruption survives
  // the neutralization and still fails the probe. Depth-capped (writer
  // budget is 2 levels; deeper than 4 is corrupt by any reading) and
  // cycle-safe.
  const probeView = (value: unknown, depth = 0): unknown | typeof Corrupt => {
    if (depth > 4) return Corrupt;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const item of value) {
        const v = probeView(item, depth + 1);
        if (v === Corrupt) return Corrupt;
        out.push(v);
      }
      return out;
    }
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
      return Corrupt;
    }
    // NULL-PROTOTYPE clone (T4 c1 M1): on a prototype-carrying `{}`, the
    // assignment `out.__proto__ = x` swaps the prototype instead of creating
    // an own key, so a JSON-parsed own `__proto__` key would VANISH from the
    // view — the probe would pass while the real writer throws on the
    // original. On a null-prototype object `__proto__` is plain data.
    const out: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value)) {
      const p = probeView(v, depth + 1);
      if (p === Corrupt) return Corrupt;
      if (p !== undefined) out[k] = p;
    }
    return out;
  };
  const isValidSourceShape = (v: unknown): v is OkfSource =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null) &&
    typeof (v as { resource?: unknown }).resource === 'string' &&
    (v as { resource: string }).resource !== '';
  const sourcesProbe = (element: OkfSource): boolean => {
    const view = probeView(element);
    if (view === Corrupt) return false;
    try {
      // The probe frontmatter is a real writer call on a minimal fact —
      // same probe discipline as `exportSanitizedVerified` (the catch is
      // deliberately TOTAL: any writer exception marks the entry
      // unexportable; err on the side of keeping the export alive). The
      // view is the non-finite-neutralized clone: a non-finite leaf is the
      // #521 stripper's ownership (field-level strip + receipt downstream),
      // not depth corruption (T3 c1 M1).
      serializeFrontmatter({
        type: 'fact',
        id: 'probe',
        title: 'probe',
        timestamp: '1970-01-01T00:00:00.000Z',
        sources: [view as OkfSource],
      });
      return true;
    } catch {
      return false;
    }
  };
  // Contract check 1 applied INSIDE source entries too (T4 c1 m1 re-point:
  // the LIVE branch). A nested `usage_window` must be a plain object (or
  // absent) — a scalar/array/non-plain value would serialize as a typed lie
  // (`usage_window: 2026-01`) that the writer probe happily accepts. The
  // scalar-FIELD check is deliberately absent here: a collection under the
  // depth-1 entry mapping already fails the writer probe (depth throw), so
  // that branch would be dead code (T4 c1 m1).
  const entryWindowOk = (element: OkfSource): boolean => {
    const window = (element as { usage_window?: unknown }).usage_window;
    if (window === undefined || window === null) return true;
    if (typeof window !== 'object' || Array.isArray(window)) return false;
    const proto = Object.getPrototypeOf(window);
    return proto === Object.prototype || proto === null;
  };
  const windowProbe = (window: Record<string, unknown>): boolean => {
    // Q2 contract check FIRST: every field must be a scalar — or ABSENT:
    // the writer skips `undefined` fields (the entry filter in
    // serializeFlowMappingValue), so `{ from: '2026-01-01', to: undefined }`
    // is a writer-tolerated shape, not a corrupt one (r1 T1.5 MAJOR 1). The
    // P8 shape (`from: { deep: x }`) serializes fine at two levels — the
    // writer probe alone would pass it, and a half-typed window must not
    // ship.
    if (!Object.values(window).every((v) => v === undefined || isScalar(v))) return false;
    // The scalar check subsumes the serialize probe here: a window whose
    // fields are all scalars (on a plain object, enforced by the corrupt
    // check) cannot trip any writer throw — depth is bounded and values are
    // representable (T4 c1 m6: the redundant second writer call removed).
    return true;
  };
  const emitDrop = (
    row: WikiFact | WikiTask,
    key: 'factId' | 'taskId',
    code: WikiDiagnosticCode,
    dropped: number,
    receipts: OkfVerifiedDropReceipt[],
  ): void => {
    emitDiagnostic(
      diagnosticTarget,
      {
        code,
        operation: 'exportDump',
        trigger: 'call',
        entityId,
        detail:
          key === 'factId' ? { factId: row.id, count: dropped } : { taskId: row.id, count: dropped },
      },
    );
    // 1-for-1 with the emission, and unconditional (Rule 6 — the receipt
    // lands whether or not the host passed `onDiagnostic`).
    receipts.push(
      key === 'factId'
        ? { entityId, factId: row.id, count: dropped }
        : { entityId, taskId: row.id, count: dropped },
    );
  };
  const sanitize = <T extends WikiFact | WikiTask>(row: T, key: 'factId' | 'taskId'): T => {
    let changed = false;
    let sources: OkfSource[] | undefined;
    // --- okf_sources (per-element, Q1) ---
    // Truthiness guard (T3 c1 m1): the builders gate on truthiness, so a
    // falsy scalar ('' | 0 | false) was NEVER on the wire — absent, zero
    // diagnostic ("nothing dropped ⇒ nothing reported"). `[]` is truthy and
    // flows through with no drops.
    const rawSources: unknown = (row as unknown as { okf_sources?: unknown }).okf_sources;
    if (rawSources) {
      let list: unknown[];
      let dropped = 0;
      if (Array.isArray(rawSources)) {
        list = rawSources;
      } else if (isValidSourceShape(rawSources)) {
        list = [rawSources]; // §11.2 rule 2: bare mapping = one-item list
      } else {
        list = [];
        dropped = 1; // a bare scalar is one dropped entry
      }
      const kept = list.filter(
        (entry): entry is OkfSource =>
          isValidSourceShape(entry) && entryWindowOk(entry) && sourcesProbe(entry),
      );
      dropped += list.length - kept.length;
      if (dropped > 0) {
        emitDrop(row, key, 'okf_sources_corrupt_dropped', dropped, droppedSources);
        changed = true;
      } else if (!Array.isArray(rawSources)) {
        changed = true; // wrapped bare object
      }
      sources = kept;
    }
    // --- okf_usage_window (whole-key omit, Q2) ---
    // Same truthiness guard: falsy scalars were never emitted.
    const rawWindow: unknown = (row as unknown as { okf_usage_window?: unknown }).okf_usage_window;
    let windowOmitted = false;
    if (rawWindow) {
      const winProto = typeof rawWindow === 'object' ? Object.getPrototypeOf(rawWindow) : null;
      const corrupt =
        typeof rawWindow !== 'object' ||
        Array.isArray(rawWindow) ||
        // PLAIN object only (r2 T1.5 minor 3): a Date/Map would pass the
        // scalar check with zero own enumerable fields and ship as
        // `usage_window: {}` — drop it instead.
        (winProto !== Object.prototype && winProto !== null) ||
        !windowProbe(rawWindow as Record<string, unknown>);
      if (corrupt) {
        emitDrop(row, key, 'okf_usage_window_corrupt_dropped', 1, droppedUsageWindow);
        windowOmitted = true;
        changed = true;
      }
    }
    if (!changed) return row;
    return {
      ...row,
      ...(sources !== undefined ? { okf_sources: sources } : {}),
      ...(windowOmitted ? { okf_usage_window: undefined } : {}),
    } as T;
  };
  return {
    facts: bundle.facts.map((f) => sanitize(f, 'factId')),
    tasks: bundle.tasks.map((t) => sanitize(t, 'taskId')),
  };
}

/**
 * Format a store dump as an OKF bundle (#519, owner ruling option 1 +
 * the `droppedVerified` return receipt, 2026-12-05): a stored
 * `okf_verified` element the writer cannot serialize — or that violates
 * the OKF element contract — is omitted from its row's `verified` list
 * and the export keeps going. Reporting is UNCONDITIONAL through the
 * always-present `droppedVerified` receipt (1-for-1 with the
 * `okf_verified_corrupt_dropped` emissions, Rule 6 without an
 * amendment); hosts that also want the hydrated diagnostic stream pass
 * `options.onDiagnostic`.
 */

/**
 * #521 review r2/r3 fold (T3 M1 / T4 B1/M1/M2/M3, convergent): a non-finite
 * number in a row field — a foreign `priority: 1e999` persisted as REAL
 * (better-sqlite3 stores ±Infinity; only NaN binds as NULL) or a legacy TEXT
 * priority mapped through `Number(row.priority)` — used to abort the WHOLE
 * export: serializeValue throws and nothing on the concept path catches.
 * The #519 ruling is export-continues: strip the offending values, report
 * unconditionally through the `droppedNonFinite` receipt (Rule 6 — the
 * diagnostic stream alone is NOT unconditional, review r3 M1), and keep the
 * row.
 *
 * Depth accounting mirrors the writer's budget (review r6 T4-m2/T3 nit1;
 * corrected for the root->record exemption in r7 T4-M1 — see the block
 * comment on stripNonFiniteNumerics for the full rules).
 *
 * Fallback policy: absence must never INVERT meaning. The row's OWN
 * `deleted_at` falls back to epoch 0 (an absent tombstone re-imports as
 * live), mirroring the parser's own safe direction (present-but-unreadable
 * -> 0). The row's OWN `valid_to` is sign-aware (-Infinity/NaN -> 0,
 * +Infinity -> omitted — both non-inverting); the row's OWN `valid_from`
 * is receipted: -Infinity/NaN -> 0, +Infinity -> OKF_MAX_DATE_MS
 * (never-live for every asOf < the sentinel; AT 8.64e15 the `<=`-inclusive
 * asOf predicate reads the fact live), replacing the r8 throw
 * which contradicted the #519 export-continues ruling (review r9 M1).
 * Nested keys and fields whose absence merely downgrades (resolved_at,
 * superseded_at, timestamps, and every task-row extra) are omitted, not
 * defaulted — a nested deleted_at is foreign data, not the row's tombstone
 * (review r5 M2). The input is never mutated: COPY-ON-WRITE (review r4 M1).
 */
const NONFINITE_FALLBACK: Record<string, number> = { deleted_at: 0 };
/** r7/r10: never-live sentinel for a receipted `valid_from` fallback — the
 *  ECMAScript Date maximum (8.64e15): never-live for every asOf < 8.64e15
 *  the read APIs accept (AT the sentinel instant the `<=`-inclusive asOf
 *  predicate reads the fact live — disclosed boundary, CodeRabbit round 4),
 *  Date-safe (new Date(v) does not throw), passes optionalEpoch. */
export const OKF_MAX_DATE_MS = 8_640_000_000_000_000;
// r7 T4-M2 (RETRACTION of the r6 rejection — its citation was wrong):
// factFrontmatterV2 DOES emit `valid_to: f.valid_to` (formatOkfBundle.ts
// temporal block; v3 spreads V2), so the row column reaches the strip.
// Sign-aware fallback, absence-must-not-invert:
// - -Infinity / NaN ("ended at no time" / garbage) -> 0: still ended at
//   every T. Omitting would re-import the fact OPEN — an inversion.
// - +Infinity is semantically OPEN (valid at every T) — omit; absence is
//   the same meaning, a downgrade, not an inversion.
// The wire projection reads the raw value BEFORE the strip runs
// (wireProjectionV3 in the caller), so `status: deprecated` still projects
// from the real value and import restores the stored lifecycle.
// Own-property check ONLY (review r4 M2): a plain-object lookup for a key
// like `constructor` returns the inherited function, which would be assigned
// into the frontmatter and abort the export in serializeValue.
const hasNonFiniteFallback = (key: string): boolean =>
  Object.prototype.hasOwnProperty.call(NONFINITE_FALLBACK, key);

/**
 * COPY-ON-WRITE (review r4 M1, convergent): nested containers arrive by
 * reference from the caller's dump (okf_extra values, tags, source_pointer,
 * derived_events) — mutating them would silently edit the caller's data and
 * make a second export return an empty receipt. Every container is cloned on
 * FIRST change instead; the caller's data is never edited. (Subtrees that
 * need no change are shared, not copied.) Depth rules — the writer's own
 * budget, mirrored (r6 T4-m2/T3 nit1; root->record exemption added r7
 * T4-M1):
 *   root->array      free (serializeFrontmatter calls serializeFlowSequence
 *                    Value at depth 0)
 *   root->record     free (serializeFlowMappingValue at depth 0)
 *   record->array    +1   (serializeFlowMappingValue passes depth + 1)
 *   record->record   +1   (same)
 *   array->record    free (base shape: a mapping item rides the sequence's
 *                    depth)
 *   array->array     +1   (serializeFlowSequenceValue throws past one
 *                    nested array)
 * The deepest legal writer shape sits at depth 1 (root->record->array or
 * root->array->array), so `depth < 2` covers every writer-emittable shape
 * (and some the writer rejects — harmless over-walk) and the walk always
 * terminates.
 * Array indices in `keys` are the item's ORIGINAL position; within one array
 * they are listed in descending order (the splice walk is backwards).
 */
function stripNonFiniteNumerics(
  fm: OkfFrontmatter,
  rowKind: 'fact' | 'task',
): { fm: OkfFrontmatter; keys: string[] } {
  const keys: string[] = [];
  const walkRecord = (
    obj: Record<string, unknown>,
    prefix: string,
    depth: number,
    isRoot = false,
  ): Record<string, unknown> => {
    let out: Record<string, unknown> = obj;
    let changed = false;
    const ensure = (): void => {
      if (!changed) {
        out = { ...obj };
        changed = true;
      }
    };
    const setKey = (key: string, v: unknown): void => {
      ensure();
      out[key] = v;
    };
    for (const [key, value] of Object.entries(obj)) {
      // An empty-string key must not melt into the prefix (review r6 T4-m1).
      const shownKey = key === '' ? "''" : key;
      const path = prefix ? `${prefix}.${shownKey}` : shownKey;
      if (typeof value === 'number' && !Number.isFinite(value)) {
        ensure();
        // Root-only (review r5 M2): the tombstone rationale is the row's own
        // column; a NESTED deleted_at is foreign data — omitted, not fabricated.
        // isRoot is an explicit flag, never inferred from the prefix
        // (review r6 T4-m1).
        if (isRoot && hasNonFiniteFallback(key)) out[key] = NONFINITE_FALLBACK[key];
        else if (isRoot && rowKind === 'fact' && key === 'valid_to') {
          // Sign-aware (review r7 T4-M2): -Infinity/NaN -> 0 (still ended;
          // the wire projection's !(v > T) reads NaN as ended too, r9 m5);
          // +Infinity is semantically open -> omitted. Fact rows only — the
          // valid_to column is fact-only, so a task okf_extra key of that
          // name is foreign data and is omitted (review r8 m2).
          if (value !== Number.POSITIVE_INFINITY) out[key] = 0;
          else delete out[key];
        }
        else if (isRoot && rowKind === 'fact' && key === 'valid_from') {
          // r8 T4-M2 + r9 M1 (finite fallback over the r8 throw — the throw
          // contradicted the #519 export-continues ruling and its error
          // named no row):
          // - +Infinity means NEVER-live (isLiveAt: from > t for every T
          //   strictly below the sentinel). OKF_MAX_DATE_MS preserves that
          //   for every asOf < 8.64e15 and passes optionalEpoch on
          //   re-import; the residual (asOf AT the sentinel — the
          //   `<=`-inclusive predicate reads the fact live —, a host
          //   comparing beyond it, or rendering the expanded-year form
          //   +275760-09-13 via toISOString) is disclosed here.
          // - -Infinity / NaN downgrade to 0 (live since epoch 0 — exact
          //   for every T >= 0 under asOf too, review r9 m1).
          // Both are receipted (droppedNonFinite + diagnostic), so nothing
          // is silent.
          out[key] = value === Number.POSITIVE_INFINITY ? OKF_MAX_DATE_MS : 0;
        }
        else delete out[key];
        keys.push(path);
      } else if (depth < 2 && Array.isArray(value)) {
        // Depth rules: see the table on stripNonFiniteNumerics (r6 T4-m2/
        // T3 nit1; root->record exemption r7 T4-M1).
        const childDepth = isRoot ? depth : depth + 1;
        const nestedArr = walkArray(value, path, childDepth);
        if (nestedArr !== value) setKey(key, nestedArr);
      } else if (depth < 2 && value !== null && typeof value === 'object') {
        const nestedObj = walkRecord(value as Record<string, unknown>, path, isRoot ? depth : depth + 1);
        if (nestedObj !== value) setKey(key, nestedObj);
      }
    }
    return out;
  };
  const walkArray = (arr0: unknown[], prefix: string, depth: number): unknown[] => {
    let arr = arr0;
    let changed = false;
    const ensure = (): void => {
      if (!changed) {
        arr = [...arr];
        changed = true;
      }
    };
    for (let i = arr.length - 1; i >= 0; i--) {
      const item = arr[i];
      if (typeof item === 'number' && !Number.isFinite(item)) {
        ensure();
        arr.splice(i, 1);
        keys.push(`${prefix}[${i}]`);
      } else if (depth < 2 && item !== null && typeof item === 'object') {
        // A mapping item inside a sequence is the base shape — no budget
        // consumed; a NESTED array consumes one (writer: serializeFlow-
        // SequenceValue throws past one level of nested arrays).
        const nested = Array.isArray(item)
          ? walkArray(item, `${prefix}[${i}]`, depth + 1)
          : walkRecord(item as Record<string, unknown>, `${prefix}[${i}]`, depth);
        if (nested !== item) {
          ensure();
          arr[i] = nested;
        }
      }
    }
    return arr;
  };
  const out = walkRecord(fm as Record<string, unknown>, '', 0, true);
  return { fm: out as OkfFrontmatter, keys };
}

/** One row's non-finite numeric omissions/fallbacks (`#521` review r3). */
export interface OkfNonFiniteDropReceipt {
  entityId: string;
  /** Present when the row was a fact. */
  factId?: string;
  /** Present when the row was a task. */
  taskId?: string;
  /** Frontmatter key paths affected (dots for nested maps, `[i]` for array
   *  items — original positions, descending within one array). */
  keys: string[];
  /** `keys.length`, matching the sibling `droppedVerified` shape. */
  count: number;
}

export function formatOkfBundle(
  dump: MemoryDump,
  options?: FormatOkfBundleOptions,
): {
  files: OkfFile[];
  droppedVerified: OkfVerifiedDropReceipt[];
  droppedNonFinite: OkfNonFiniteDropReceipt[];
  droppedSources: OkfSourcesDropReceipt[];
  droppedUsageWindow: OkfUsageWindowDropReceipt[];
} {
  const profile: OkfFormatProfile = options?.profile ?? DEFAULT_PROFILE;
  const isV3 = profile === 'llm-wiki/3';
  const okfVersion = profile === 'llm-wiki/1' ? '0.1' : profile === 'llm-wiki/2' ? '0.2' : '0.3';
  const factFm = profile === 'llm-wiki/1' ? factFrontmatterV1 : factFrontmatterV2;
  const taskFm = profile === 'llm-wiki/1' ? taskFrontmatterV1 : taskFrontmatterV2;

  const files: OkfFile[] = [];
  const rootEntries: OkfIndexEntry[] = [];

  // §B7 emission: the record rides the bundle-root index on EVERY profile
  // (the MUST is not version-gated), excluding `okf_version`/`profile`,
  // which the builder re-derives and never takes from the record. A
  // top-level `dump.bundleMetadata` override wins, for callers that build
  // dumps programmatically; otherwise the entity record is emitted only
  // when the dump holds exactly one entity carrying one — a store may hold
  // entities from different bundles (INTENT rule 3), and a multi-entity
  // dump without the override emits none rather than fabricate a merge.
  const entityBundles = Object.values(dump.entities);
  const carried = entityBundles
    .map((b) => b.bundleMetadata)
    .filter((m): m is Record<string, OkfFrontmatterValue> => m !== undefined);
  const bundleMetadata =
    dump.bundleMetadata !== undefined
      ? dump.bundleMetadata
      : entityBundles.length === 1 && carried.length === 1
        ? carried[0]
        : undefined;

  // #519: the diagnostic target is built ONCE per export (hoisted above
  // the entity loop, T4 c1 m2): emitDiagnostic dedups its non-function-hook
  // warning per options object, so a per-entity literal would fire the
  // warning once per offending entity instead of once per export.
  const diagnosticTarget: DiagnosticTarget = { onDiagnostic: options?.onDiagnostic };
  const droppedVerified: OkfVerifiedDropReceipt[] = [];
  const droppedNonFinite: OkfNonFiniteDropReceipt[] = [];
  const droppedSources: OkfSourcesDropReceipt[] = [];
  const droppedUsageWindow: OkfUsageWindowDropReceipt[] = [];

  for (const [entityId, bundle] of Object.entries(dump.entities)) {
    const dir = sanitizeForFilename(entityId);
    // #519 (+ #522 sibling columns): drop contract-violating `okf_verified`
    // elements up front, per row, with diagnostics — every later use (paths,
    // index entries, frontmatter, v2 and v3 builders) sees the sanitized
    // rows; `exportSanitizedSiblingColumns` then filters `okf_sources` /
    // `okf_usage_window` the same way. The llm-wiki/1 profile omits all
    // three trust columns from the wire entirely (by design), so there is
    // nothing to drop or report there — the passes are skipped and v1
    // behaves exactly as before, diagnostics included.
    const { facts, tasks } =
      profile === 'llm-wiki/1'
        ? bundle
        : exportSanitizedSiblingColumns(
            exportSanitizedVerified(bundle, entityId, diagnosticTarget, droppedVerified),
            entityId,
            diagnosticTarget,
            droppedSources,
            droppedUsageWindow,
          );
    const factIdToFilename = new Map(
      facts.map(f => [f.id, sanitizeConceptId(f.id)] as const),
    );

    const idToConceptPath = new Map<string, string>();
    for (const f of facts) {
      idToConceptPath.set(f.id, `entities/${dir}/facts/${factIdToFilename.get(f.id)!}.md`);
    }
    for (const t of tasks) {
      idToConceptPath.set(t.id, `entities/${dir}/tasks/${sanitizeConceptId(t.id)}.md`);
    }

    const edgesBySource = new Map<string, WikiEdge[]>();
    for (const edge of bundle.edges ?? []) {
      const group = edgesBySource.get(edge.source_id) ?? [];
      group.push(edge);
      edgesBySource.set(edge.source_id, group);
    }

    function relatedLinksFor(sourcePath: string, sourceId: string) {
      return (edgesBySource.get(sourceId) ?? [])
        .map(edge => {
          const targetPath = idToConceptPath.get(edge.target_id);
          if (!targetPath) return null;
          return { edge_type: edge.edge_type, path: conceptRelativePath(sourcePath, targetPath) };
        })
        .filter((link): link is { edge_type: string; path: string } => link != null);
    }

    const factEntries: OkfIndexEntry[] = facts.map(f => ({
      path: `facts/${factIdToFilename.get(f.id)!}.md`,
      title: f.title,
    }));
    for (const f of facts) {
      const factPath = `entities/${dir}/facts/${factIdToFilename.get(f.id)!}.md`;
      const factBody = appendRelatedSection(f.body, relatedLinksFor(factPath, f.id));
      let content: string;
      // okfExtraEmission only when v3 consumes it (review r3 m4: v1/v2 must
      // not compute-and-discard it per row).
      const factEmission = isV3 ? okfExtraEmission(f.okf_extra, FACT_MAPPED) : null;
      const factFmBuilt = isV3
        ? factFrontmatterV3(f, factEmission!, wireProjectionV3(f, dump.generatedAt, idToConceptPath))
        : factFm(f);
      const factStripped = stripNonFiniteNumerics(factFmBuilt, 'fact');
      if (factStripped.keys.length > 0) {
        // #519 ruling: export-continues. Reporting is unconditional via the
        // droppedNonFinite receipt (Rule 6, review r3 M1); hosts that also
        // want the hydrated stream pass onDiagnostic.
        const receipt: OkfNonFiniteDropReceipt = { entityId, factId: f.id, keys: factStripped.keys, count: factStripped.keys.length };
        droppedNonFinite.push(receipt);
        emitDiagnostic(
          diagnosticTarget,
          {
            code: 'okf_nonfinite_row_field_omitted',
            operation: 'exportDump',
            trigger: 'call',
            entityId,
            detail: { factId: f.id, keys: receipt.keys, count: receipt.keys.length },
          },
        );
      }
      if (isV3) {
        content = buildConceptDocument(
          factStripped.fm,
          factBody,
          // §A7/§B8: the stored raw lines go out verbatim, after the builder's
          // keys; the option is omitted so an extras-free row keeps the exact
          // pre-v0.3 bytes.
          factEmission!.rawBlocks.length > 0 ? { rawBlocks: factEmission!.rawBlocks } : undefined,
        );
      } else {
        content = buildConceptDocument(factStripped.fm, factBody);
      }
      files.push({ path: factPath, content });
    }

    const taskEntries: OkfIndexEntry[] = tasks.map(t => ({
      path: `tasks/${sanitizeConceptId(t.id)}.md`,
      title: t.description,
    }));
    for (const t of tasks) {
      const taskPath = `entities/${dir}/tasks/${sanitizeConceptId(t.id)}.md`;
      const taskBody = appendRelatedSection('', relatedLinksFor(taskPath, t.id));
      let content: string;
      const taskEmission = isV3 ? okfExtraEmission(t.okf_extra, TASK_MAPPED) : null;
      const taskFmBuilt = isV3 ? taskFrontmatterV3(t, taskEmission!) : taskFm(t);
      const taskStripped = stripNonFiniteNumerics(taskFmBuilt, 'task');
      if (taskStripped.keys.length > 0) {
        const receipt: OkfNonFiniteDropReceipt = { entityId, taskId: t.id, keys: taskStripped.keys, count: taskStripped.keys.length };
        droppedNonFinite.push(receipt);
        emitDiagnostic(
          diagnosticTarget,
          {
            code: 'okf_nonfinite_row_field_omitted',
            operation: 'exportDump',
            trigger: 'call',
            entityId,
            detail: { taskId: t.id, keys: receipt.keys, count: receipt.keys.length },
          },
        );
      }
      if (isV3) {
        content = buildConceptDocument(
          taskStripped.fm,
          taskBody,
          taskEmission!.rawBlocks.length > 0 ? { rawBlocks: taskEmission!.rawBlocks } : undefined,
        );
      } else {
        content = buildConceptDocument(taskStripped.fm, taskBody);
      }
      files.push({ path: taskPath, content });
    }

    files.push({
      path: `entities/${dir}/log.md`,
      content: buildLogMd(buildEventLogEntries(bundle.events, factIdToFilename)),
    });

    const entityIndexSections: OkfIndexSection[] = [
      { heading: 'Facts', entries: factEntries },
      { heading: 'Tasks', entries: taskEntries },
    ];
    files.push({
      path: `entities/${dir}/index.md`,
      content: buildEntityIndexMd({
        summary: bundle.summary,
        sections: entityIndexSections,
      }),
    });

    rootEntries.push({ path: `entities/${dir}/index.md`, title: entityId });
  }

  files.push({
    path: 'index.md',
    content: buildRootIndexMd(
      okfVersion,
      rootEntries.length > 0 ? [{ heading: 'Entities', entries: rootEntries }] : [],
      // Omitted when no record is emitted — a metadata-free dump keeps its
      // exact current root index, byte for byte.
      { profile, ...(bundleMetadata !== undefined ? { bundleMetadata } : {}) },
    ),
  });

  return { files, droppedVerified, droppedNonFinite, droppedSources, droppedUsageWindow };
}