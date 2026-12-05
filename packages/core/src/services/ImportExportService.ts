import type { SQLiteAdapter, MemoryBundle, MemoryDump, MemoryDumpEntity, ImportDumpResult, StoredSourceDump, WikiDiagnosticCode, WikiEvent, WikiFact, WikiOptions } from '../types';
import type { EntryRepository } from '../repositories/EntryRepository';
import type { TaskRepository } from '../repositories/TaskRepository';
import type { EventRepository } from '../repositories/EventRepository';
import type { EdgeRepository } from '../repositories/EdgeRepository';
import { bundleMetadataMetaKey, entitySummaryMetaKey, type MetadataRepository } from '../repositories/MetadataRepository';
import type { SearchService } from './SearchService';
import type { JobManager } from './JobManager';
import type { EmbeddingService } from './EmbeddingService';
import type { VectorRemovalService } from './VectorRemovalService';
import { clip, normalizeSourceRef, normalizeSourceHash } from '../utils/pure';
import { FACT_MAPPED_KEYS, TASK_MAPPED_KEYS } from '../utils/parseOkfBundle';
import { upsertStoredSource } from './sourceStoreUpsert';
import { DEFAULT_MAX_CHARS_PER_SOURCE, DEFAULT_MAX_TOTAL_CHARS } from './SourceStoreService';
import { latestVerified, parseOkfTimestamp, type OkfFrontmatterValue, type OkfVerified, type OkfVerifiedEntry } from '@equationalapplications/core-okf';
import { isValidRawBlockEntry, OKF_RAW_SLOT } from '../utils/okfRawBlock';
import { emitDiagnostic } from '../utils/diagnostics';
import { validateSourcePointerValue } from '../utils/sourcePointer';
import { validateDerivedEventsValue } from '../utils/derivedEvents';
import { seedLegacyWatermark } from './legacyWatermark';
import { parseSourceWatermark, planEventStamps } from './importEventStamps';

/**
 * #510 (import-side companion to the okf read guard): an import payload's
 * `okf_verified` is cleaned through the same plain-object rule the tier
 * reader uses, so engine write paths never persist a corrupt element (null /
 * scalar / array) even when a dump carries one. A bare mapping wraps into a
 * one-element list (§11.2 rule 2 — mirrors `deriveTrustTier`'s own
 * normalization and `parseVerifiedFlexible`); anything else non-array is
 * absent. Internal to core: not part of the public okf API surface (kept
 * `fix:`-typed, patch release).
 */
function sanitizeVerifiedElements(value: unknown): { verified: OkfVerified; dropped: number } {
  // DRIFT PIN (#510 review r2 M3): this predicate MUST stay identical to the
  // private `isPlainObjectElement` in packages/okf/src/v02-helpers.ts (and to
  // the Rust `v.is_object()` filter in crates/graphrag-core/src/okf.rs). It is
  // duplicated here, not exported, to keep the lane fix:-typed (patch release).
  const isPlainObjectElement = (v: unknown): v is OkfVerifiedEntry =>
    v !== null && typeof v === 'object' && !Array.isArray(v);
  if (isPlainObjectElement(value)) return { verified: [value], dropped: 0 };
  if (!Array.isArray(value)) return { verified: [], dropped: 0 };
  const verified = value.filter(isPlainObjectElement) as OkfVerified;
  return { verified, dropped: value.length - verified.length };
}

const MAX_EMBEDDING_BLOB_BYTES = 32 * 1024; // 8192-dim float32 ceiling
const IMPORT_TITLE_MAX = 500;
const IMPORT_BODY_MAX = 8000;

// --- okf-v03 §B12 import checks -------------------------------------------------
// A JSON dump is a file anyone can write. `okf_extra`, `stale_after_raw` and
// `bundleMetadata` are validated before anything is written; a refusal stores
// NULL (or drops the offending raw-slot entry alone) and buffers a
// content-free `warn` diagnostic — ids and a reason slug, never the value.

/** Serialized-size cap for `okf_extra` and `bundleMetadata` (§B12): twice IMPORT_BODY_MAX. */
const OKF_EXTRA_MAX_CHARS = 2 * IMPORT_BODY_MAX;

const OKF_GENERATED_SLOT = 'generated';
/** Root-index keys the builder owns (§A5/§B7); a bundleMetadata raw slot may never carry them. */
const BUNDLE_METADATA_OWNED_KEYS: readonly string[] = ['okf_version', 'profile'];

/** A JSON leaf the serializer writes unchanged (§A3c): string, boolean, finite number, null. */
function isStorableScalar(value: unknown): boolean {
  return (
    typeof value === 'string'
    || typeof value === 'boolean'
    || (typeof value === 'number' && Number.isFinite(value))
    || value === null
  );
}

/**
 * §A3c bound (refinement 36): true when `value` is one serializeFrontmatter
 * can write AND a parse can read back — one nested collection level inside a
 * mapping, an array-of-mappings item riding at its own depth — exactly the
 * depth budget of serializeFlowMappingValue / parseFlowMappingE. A reference
 * cycle necessarily exceeds the bound, so the walk terminates. `undefined`
 * mapping members are skipped (JSON storage and the serializer both drop
 * them); an `undefined` array item refuses (JSON would store it as null, the
 * serializer throws).
 */
function isSerializableWithinBound(value: unknown, depth: number): boolean {
  if (isStorableScalar(value)) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isStorableScalar(item)) continue;
      if (Array.isArray(item)) {
        if (depth >= 1) return false; // a nested array consumes the budget
        if (!isSerializableWithinBound(item, depth + 1)) return false;
      } else if (typeof item === 'object') {
        // A mapping item rides at the same depth (base array-of-objects shape).
        if (!isSerializableWithinBound(item, depth)) return false;
      } else {
        return false;
      }
    }
    return true;
  }
  if (value !== null && typeof value === 'object') {
    for (const member of Object.values(value)) {
      if (member === undefined) continue;
      if (isStorableScalar(member)) continue;
      if (Array.isArray(member) || typeof member === 'object') {
        if (depth >= 1) return false;
        if (!isSerializableWithinBound(member, depth + 1)) return false;
      } else {
        return false;
      }
    }
    return true;
  }
  return false;
}

function plainObjectOrNull(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * Shared raw-slot sanitizing (§B12): drops entries no parse could have
 * produced, collecting one `raw_block_invalid` reason per dropped entry.
 * `ok: false` when the slot's shape itself is invalid — not a plain object,
 * or a value that is not a string — which refuses the whole field
 * (`not_object`).
 */
function sanitizeRawSlot(
  value: unknown,
  mappedKeys: ReadonlySet<string>,
  reasons: string[],
): { ok: boolean; slot?: Record<string, string> } {
  const slot = plainObjectOrNull(value);
  if (slot === null) {
    reasons.push('not_object');
    return { ok: false };
  }
  const clean: Record<string, string> = {};
  for (const [entryKey, entryLines] of Object.entries(slot)) {
    // A `__proto__` entry key cannot be stored on a plain object without
    // mutating its prototype (review T4-R3 F5) — no parse produces a
    // storable entry under it; drop, reported.
    if (entryKey === '__proto__') {
      reasons.push('raw_block_invalid');
      continue;
    }
    if (typeof entryLines !== 'string') {
      reasons.push('not_object');
      return { ok: false };
    }
    // Length-bound each entry BEFORE the probe parse (review T4-R2 #3): a
    // hostile dump cannot force unbounded `parseFrontmatter` work per entry.
    // (`isSerializableWithinBound` is vacuous for a bare string, T4-R3 #9.)
    // The one-reason-per-dropped-entry report contract is kept.
    if (entryLines.length > OKF_EXTRA_MAX_CHARS) {
      reasons.push('raw_block_invalid');
      continue;
    }
    if (isValidRawBlockEntry(entryKey, entryLines, mappedKeys)) clean[entryKey] = entryLines;
    else reasons.push('raw_block_invalid');
  }
  return { ok: true, slot: clean };
}

interface OkfExtraCheck {
  /** The value to store; null when absent, refused, or empty after sanitizing. */
  value: Record<string, unknown> | null;
  /** One content-free reason slug per failed check (entry-level drops: one per entry). */
  reasons: string[];
}

/**
 * §B12: `okf_extra` must be a plain JSON object whose reserved slots are
 * plain objects too (the raw slot's values strings) — anything else is NULL
 * (`not_object`); every value must sit within the §A3c bound
 * (`not_serializable`); the serialized form is capped at OKF_EXTRA_MAX_CHARS
 * (`too_large`). Absent (`undefined`) stores NULL with no diagnostic, as
 * does an object left empty by the sanitizing — nothing to preserve (§B8's
 * convention).
 */
function validateOkfExtra(raw: unknown, mappedKeys: readonly string[]): OkfExtraCheck {
  if (raw === undefined) return { value: null, reasons: [] };
  const input = plainObjectOrNull(raw);
  if (input === null) return { value: null, reasons: ['not_object'] };
  const mapped = new Set(mappedKeys);
  const out: Record<string, unknown> = {};
  const reasons: string[] = [];
  for (const [key, value] of Object.entries(input)) {
    if (key === OKF_RAW_SLOT) {
      const slot = sanitizeRawSlot(value, mapped, reasons);
      if (!slot.ok) return { value: null, reasons };
      if (slot.slot && Object.keys(slot.slot).length > 0) out[OKF_RAW_SLOT] = slot.slot;
      continue;
    }
    if (key === OKF_GENERATED_SLOT) {
      // Valid plain object: kept — the reserved slot is the designed home of
      // `generated`'s nested extras (unknown keys re-attach inside a builder-
      // emitted `generated`, §B8 refinement 43), so it is never dropped, not
      // even though `generated` itself is a mapped key. An own `__proto__`
      // nested key refuses the whole extra (fail-closed, T3-tail5 #2): the
      // emission side skips it, but a stored prototype-swapping value is
      // still a shape this profile does not store.
      const plain = plainObjectOrNull(value);
      if (plain === null || Object.prototype.hasOwnProperty.call(plain, '__proto__')) {
        reasons.push('not_object');
        return { value: null, reasons };
      }
      out[key] = value;
      continue;
    }
    // Any other mapped key rides its column, never the extra — storing it
    // would put a shadow value on hydration that disagrees with the real
    // field, and the export filter (refinement 43) would drop it from the
    // wire anyway (review 2026-12-04).
    if (mapped.has(key)) continue;
    // A `__proto__` extra would mutate the container's prototype on
    // assignment and never survive `Object.keys` round-trips (T4-R3 F5);
    // dropped, reported.
    if (key === '__proto__') {
      reasons.push('raw_block_invalid');
      continue;
    }
    out[key] = value;
  }
  if (Object.keys(out).length === 0) return { value: null, reasons };
  // A raw entry duplicating an extras key would emit that key twice —
  // last-key-wins flips the value on re-import (review T3-tail #1). A parse
  // never produces the shape (a key is read as an extra OR kept raw), so the
  // raw copy is the redundant one: dropped, reported.
  const slotRecord = out[OKF_RAW_SLOT] as Record<string, string> | undefined;
  if (slotRecord) {
    for (const rk of Object.keys(slotRecord)) {
      // Own-key test (review T3-tail5 #1): `rk in out` also sees inherited
      // properties (`constructor`, `toString`, …) and would drop legitimate
      // raw entries carrying those wire keys.
      if (rk !== OKF_RAW_SLOT && Object.prototype.hasOwnProperty.call(out, rk)) {
        delete slotRecord[rk];
        reasons.push('raw_block_invalid');
      }
    }
    if (Object.keys(slotRecord).length === 0) delete out[OKF_RAW_SLOT];
  }
  // Each extra value rides the wire as a top-level frontmatter value of its
  // own (§B8), so each is bound-checked at the serializer's depth 0 — not
  // the object as one mapping, which would charge its members a level.
  if (!Object.values(out).every((value) => isSerializableWithinBound(value, 0))) {
    return { value: null, reasons: [...reasons, 'not_serializable'] };
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(out) ?? '';
  } catch {
    return { value: null, reasons: [...reasons, 'not_serializable'] };
  }
  if (serialized.length > OKF_EXTRA_MAX_CHARS) return { value: null, reasons: [...reasons, 'too_large'] };
  return { value: out, reasons };
}

interface BundleMetadataCheck {
  /** The sanitized record, or undefined when absent or treated as absent. */
  value: Record<string, unknown> | undefined;
  /** One content-free reason slug per failed check (entry-level drops: one per entry). */
  reasons: string[];
}

/**
 * §B12 (+ owner note 2): `bundleMetadata` takes the same plain-object, §A3c
 * and size checks as `okf_extra`, reporting `okf_bundle_metadata_invalid`;
 * an invalid record is treated as absent (so a `merge: false` import deletes
 * the stored key, §D). Its `x-llm-wiki-raw` slot gets the same per-entry
 * check as `okf_extra`'s, with the builder-owned root-index keys
 * (`okf_version`/`profile`) excluded from the slot: the builder re-derives
 * them and never takes them from the record, so an entry keyed with either
 * is dropped (`raw_block_invalid`) and an untrusted dump cannot inject them
 * into the emitted root `index.md`.
 */
function validateBundleMetadata(raw: unknown): BundleMetadataCheck {
  if (raw === undefined) return { value: undefined, reasons: [] };
  const input = plainObjectOrNull(raw);
  if (input === null) return { value: undefined, reasons: ['not_object'] };
  const owned = new Set(BUNDLE_METADATA_OWNED_KEYS);
  const out: Record<string, unknown> = {};
  const reasons: string[] = [];
  for (const [key, value] of Object.entries(input)) {
    // Builder-owned keys never persist from a dump (review T4-R2 #7): the
    // builder re-derives them at emission (buildRootIndexMd) and on parse
    // (parseRootIndexMd), so a stored copy could only resurrect beside the
    // owned key. Same for a `__proto__` key (T4-R3 F5) — assignment would
    // mutate the container's prototype, and JSON.stringify would silently
    // drop it anyway.
    if (owned.has(key) || key === '__proto__') continue;
    if (key === OKF_RAW_SLOT) {
      const slot = sanitizeRawSlot(value, owned, reasons);
      if (!slot.ok) return { value: undefined, reasons };
      if (slot.slot && Object.keys(slot.slot).length > 0) out[OKF_RAW_SLOT] = slot.slot;
      continue;
    }
    out[key] = value;
  }
  // Same duplicate-key guard as `validateOkfExtra` (review T3-tail #1): a
  // raw entry that repeats a top-level metadata key would emit the key
  // twice; the raw copy is dropped, reported.
  const metaSlot = out[OKF_RAW_SLOT] as Record<string, string> | undefined;
  if (metaSlot) {
    for (const rk of Object.keys(metaSlot)) {
      if (rk !== OKF_RAW_SLOT && Object.prototype.hasOwnProperty.call(out, rk)) {
        delete metaSlot[rk];
        reasons.push('raw_block_invalid');
      }
    }
    if (Object.keys(metaSlot).length === 0) delete out[OKF_RAW_SLOT];
  }
  if (!Object.values(out).every((value) => isSerializableWithinBound(value, 0))) {
    return { value: undefined, reasons: [...reasons, 'not_serializable'] };
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(out) ?? '';
  } catch {
    return { value: undefined, reasons: [...reasons, 'not_serializable'] };
  }
  if (serialized.length > OKF_EXTRA_MAX_CHARS) return { value: undefined, reasons: [...reasons, 'too_large'] };
  return { value: out, reasons };
}

/**
 * §B3/§B12 (refinement 49): the wire `stale_after_raw` is kept even when it
 * is not a string — a scalar stores its string form, a list or mapping its
 * compact JSON text — because dropping it would read as fresh. A finite
 * `stale_after` wins the pair's mutual exclusion and stores no raw value.
 * Everything clips to IMPORT_TITLE_MAX with a plain slice: the column holds
 * the verbatim wire value, so no trimming.
 */
function sanitizeStaleAfterRaw(raw: unknown, staleAfter: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  // Empty/whitespace-only is absent (§11.2 rule 1, review T4-R1 m3): storing
  // it pinned `isStale` true on read while the exporter skipped `''`, so
  // staleness flipped across a round trip.
  if (typeof raw === 'string' && raw.trim() === '') return null;
  if (typeof staleAfter === 'number' && Number.isFinite(staleAfter)) return null;
  let text: string;
  if (typeof raw === 'string') {
    text = raw;
  } else if (typeof raw === 'number' || typeof raw === 'boolean' || typeof raw === 'bigint') {
    text = String(raw);
  } else {
    try {
      const json = JSON.stringify(raw);
      text = json === undefined ? String(raw) : json;
    } catch {
      text = String(raw);
    }
  }
  let out = text;
  if (text.length > IMPORT_TITLE_MAX) {
    // Shave trailing characters until the clipped form no longer parses —
    // a clip boundary can turn the tail into a parseable cutoff, which the
    // promotion rule flips to fresh on the next import (review CodeRabbit
    // round 2 — `2099-01-01` + spaces + `garbage` clips to a parseable
    // prefix; bounded, a timestamp needs at least ten characters). The shave
    // runs ONLY on a cut (review T3-tail7 #1): an in-bounds verbatim value
    // must never be garbled by it.
    out = text.slice(0, IMPORT_TITLE_MAX);
    while (out.length > 0 && parseOkfTimestamp(out) !== null) out = out.slice(0, -1);
  }
  return out;
}

/**
 * §B3 (review T3-tail #2): resolve the wire `stale_after`/`stale_after_raw`
 * pair into the two columns. A finite wire cutoff wins the pair's mutual
 * exclusion (valid cutoff ⇒ raw NULL). A raw STRING that parses as an OKF
 * timestamp IS a cutoff — storing it raw pinned `isStale` true on read while
 * the verbatim text re-imports into the epoch column, the same staleness
 * flip §11.2 rule 1 closed for empty values — so it promotes to the epoch
 * column. A wire string cutoff promotes identically (it forwarded as-is
 * before, landing text in an epoch column). Everything else keeps the
 * verbatim clip path (dropping it would read as fresh), with the
 * empty-is-absent rule from §11.2.
 */
function sanitizeStaleAfterPair(
  raw: unknown,
  staleAfter: unknown,
): { stale_after: number | null; stale_after_raw: string | null } {
  if (typeof staleAfter === 'number' && Number.isFinite(staleAfter)) {
    return { stale_after: staleAfter, stale_after_raw: null };
  }
  if (typeof staleAfter === 'string') {
    const parsed = parseOkfTimestamp(staleAfter);
    if (parsed !== null) return { stale_after: parsed, stale_after_raw: null };
    // Unparseable non-empty cutoff: kept verbatim and never fresh (§B3/
    // §5.5) — falling through to the absent path here dropped it entirely,
    // reading fresh (review T3-tail2 #1, regression of ad0835b8). The raw
    // value is sanitized FIRST (review CodeRabbit round 2): a whitespace-only
    // raw must not erase the invalid cutoff via `??` (the sanitizer reads it
    // as absent) — fall back to the cutoff text when the raw sanitizes away.
    const rawText = sanitizeStaleAfterRaw(raw, undefined);
    if (rawText !== null) return { stale_after: null, stale_after_raw: rawText };
    return { stale_after: null, stale_after_raw: sanitizeStaleAfterRaw(staleAfter, undefined) };
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = parseOkfTimestamp(raw);
    if (parsed !== null) return { stale_after: parsed, stale_after_raw: null };
  }
  // An explicit empty list is absent (§13.2, review CodeRabbit round 2 —
  // route parity with the bundle parser; storing `[]` pinned stale). The raw
  // promotion above runs FIRST: an empty wire cutoff must not block a valid
  // raw timestamp from promoting (review CodeRabbit round 3).
  if (Array.isArray(staleAfter) && staleAfter.length === 0) {
    return { stale_after: null, stale_after_raw: sanitizeStaleAfterRaw(raw, staleAfter) };
  }
  if (staleAfter !== undefined && staleAfter !== null) {
    // A boolean/object/array wire cutoff (review T3-tail5 #4): its string or
    // compact-JSON form rides the raw column — never fresh, matching the
    // bundle parser, which keeps such values. The doc rule "dropping it
    // would read as fresh" applies to every non-absent wire shape.
    const fallback = sanitizeStaleAfterRaw(staleAfter, undefined);
    if (fallback !== null) return { stale_after: null, stale_after_raw: fallback };
  }
  return { stale_after: null, stale_after_raw: sanitizeStaleAfterRaw(raw, staleAfter) };
}

/**
 * §B4: an empty string or null status is absent, which is `stable`; a
 * non-string scalar stores its string form; a list or mapping is not a
 * status and stores its compact JSON text — outside the vocabulary either
 * way, so never accidentally `stable`. Clipped to IMPORT_TITLE_MAX like the
 * stale_after_raw column beside it (review T4-R2 #2): a hostile dump must
 * not store an unbounded verbatim status.
 */
function sanitizeLifecycleStatus(raw: unknown): string {
  const clipToBound = (s: string) => (s.length > IMPORT_TITLE_MAX ? s.slice(0, IMPORT_TITLE_MAX) : s);
  // Whitespace-only is empty (§B4 alignment, review T3-tail6 #1) — stored
  // verbatim it became an unknown status that silently dropped the fact from
  // search and walks; the stale columns beside it already trim.
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return 'stable';
  if (typeof raw === 'string') return clipToBound(raw);
  if (typeof raw === 'number' || typeof raw === 'boolean' || typeof raw === 'bigint') return clipToBound(String(raw));
  try {
    const json = JSON.stringify(raw);
    if (json !== undefined) return clipToBound(json);
  } catch {
    // fall through to String()
  }
  return clipToBound(String(raw));
}

export class ImportExportService {
  constructor(
    private db: SQLiteAdapter,
    private entryRepo: EntryRepository,
    private taskRepo: TaskRepository,
    private eventRepo: EventRepository,
    private edgeRepo: EdgeRepository,
    private metadataRepo: MetadataRepository,
    private searchService: SearchService,
    private jobManager: JobManager,
    private embeddingService: EmbeddingService,
    private options: Pick<WikiOptions, 'onDiagnostic' | 'forceDeleteIgnoreRankerHook' | 'config'> = {},
    private vectorRemoval?: VectorRemovalService,
    /** Table prefix for the source store; undefined (unit-test mocks) means no store access. */
    private prefix?: string,
  ) {}

  async exportDump(entityIds?: string[], opts?: { includeForgotten?: boolean }): Promise<MemoryDump> {
    const includeForgotten = opts?.includeForgotten === true;
    let ids: string[];
    if (entityIds && entityIds.length > 0) {
      ids = Array.from(new Set(entityIds));
    } else {
      ids = await this.metadataRepo.getDistinctEntityIds();
      // Spec §8: entities that exist only in the source store (no facts) must
      // still be discovered, or a full backup silently drops their sources.
      const prefix = this.storePrefix();
      if (prefix !== undefined && (await this.storePresent(prefix))) {
        const rows = await this.db.getAllAsync<{ entity_id: string }>(
          `SELECT DISTINCT entity_id FROM ${prefix}source_documents`);
        ids = Array.from(new Set([...ids, ...rows.map((r) => r.entity_id)])).sort();
      }
    }

    const entities: Record<string, MemoryDumpEntity> = {};
    const BATCH = 3;
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      const batchResults = await Promise.all(
        batch.map(
          async (id): Promise<[string, MemoryDumpEntity]> => {
            const bundle = await this.getFullBundle(id, { includeBlobs: true, includeForgotten });
            const storedSources = await this.exportStoredSources(id);
            return [id, storedSources.length > 0 ? { ...bundle, storedSources } : bundle];
          },
        ),
      );
      for (const [id, bundle] of batchResults) {
        entities[id] = bundle;
      }
    }

    return { generatedAt: Date.now(), entities };
  }

  async importDump(
    dump: MemoryDump,
    opts?: { merge?: boolean },
  ): Promise<ImportDumpResult> {
    const merge = opts?.merge ?? false;
    const skippedSources: ImportDumpResult['skippedSources'] = [];
    const entityIds = Object.keys(dump.entities);

    this.jobManager.acquireImportLocks(entityIds);
    try {
      await this.assertNoLegacySourceTypes();
      for (const [entityId, bundle] of Object.entries(dump.entities)) {
        skippedSources.push(...(await this.doImportEntity(entityId, bundle, merge)));
      }
    } finally {
      this.jobManager.releaseImportLocks(entityIds);
    }
    return { skippedSources };
  }

  private storePrefix(): string | undefined {
    return typeof this.prefix === 'string' ? this.prefix : undefined;
  }

  // `source_ref_index` needs no check: the v9 migration (add_source_ref_index) creates it, and the
  // store tables come from v17, which only runs after v9 — so it exists whenever they do.
  private async storePresent(prefix: string, tx?: SQLiteAdapter): Promise<boolean> {
    return (await this.metadataRepo.tableExists(`${prefix}source_documents`, tx))
      && (await this.metadataRepo.tableExists(`${prefix}source_passages`, tx));
  }

  /** Spec source-store §8: stored sources for one exported entity; [] when none. */
  private async exportStoredSources(entityId: string): Promise<StoredSourceDump[]> {
    const prefix = this.storePrefix();
    if (prefix === undefined || !(await this.storePresent(prefix))) return [];
    const docs = await this.db.getAllAsync<{
      id: string; source_ref: string; source_hash: string; text: string; text_hash: string; char_count: number; created_at: number;
    }>(
      `SELECT id, source_ref, source_hash, text, text_hash, char_count, created_at FROM ${prefix}source_documents
       WHERE entity_id = ? ORDER BY source_ref COLLATE BINARY`,
      [entityId],
    );
    const out: StoredSourceDump[] = [];
    for (const d of docs) {
      const ps = await this.db.getAllAsync<{ seq: number; start_offset: number; end_offset: number }>(
        `SELECT seq, start_offset, end_offset FROM ${prefix}source_passages
         WHERE entity_id = ? AND document_id = ? ORDER BY seq`,
        [entityId, d.id],
      );
      out.push({
        sourceRef: d.source_ref,
        sourceHash: d.source_hash,
        text: d.text,
        textHash: d.text_hash,
        charCount: Number(d.char_count),
        storedAt: Number(d.created_at),
        passages: ps.map((p) => ({ seq: Number(p.seq), startOffset: Number(p.start_offset), endOffset: Number(p.end_offset) })),
      });
    }
    return out;
  }

  /**
   * Spec source-store §8/§9 import step, inside the import transaction. One
   * source at a time; a refusal skips that source only. Uses the
   * same upsert helper as SourceStoreService.storeSource, inside this transaction. A ref already stored is replaced: the dump is the
   * truth for that ref (so no hash_mismatch refusal on import).
   */
  private async importStoredSources(
    tx: SQLiteAdapter,
    entityId: string,
    sources: StoredSourceDump[] | undefined,
    merge: boolean,
    skipped: ImportDumpResult['skippedSources'],
    deferredDiagnostics: Parameters<typeof emitDiagnostic>[1][],
  ): Promise<void> {
    const prefix = this.storePrefix();
    if (prefix === undefined) return;
    if (merge && !sources?.length) return;
    if (!(await this.storePresent(prefix, tx))) return; // never-set-up store: nothing to wipe or write
    const docs = `${prefix}source_documents`;
    const passages = `${prefix}source_passages`;

    if (!merge) {
      await tx.runAsync(`DELETE FROM ${passages} WHERE entity_id = ?`, [entityId]);
      await tx.runAsync(`DELETE FROM ${docs} WHERE entity_id = ?`, [entityId]);
    }

    const cfg = this.options.config?.sourceStore;
    const lim = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : d);
    const limits = {
      maxCharsPerSource: lim(cfg?.maxCharsPerSource, DEFAULT_MAX_CHARS_PER_SOURCE),
      maxTotalChars: lim(cfg?.maxTotalChars, DEFAULT_MAX_TOTAL_CHARS),
    };

    for (const src of sources ?? []) {
      const sourceRef = normalizeSourceRef(src?.sourceRef);
      const sourceHash = normalizeSourceHash(src?.sourceHash);
      if (!sourceRef || !sourceHash || typeof src.text !== 'string') {
        throw new Error(`importDump: invalid stored source for entity "${entityId}" (sourceRef, sourceHash and text are required)`);
      }
      // text_hash is re-computed and passages re-cut; the dump's values are ignored (spec §8).
      await upsertStoredSource(
        tx, prefix, entityId,
        { sourceRef, sourceHash, text: src.text, storedAt: src.storedAt },
        limits,
        (code) => {
          skipped.push({ sourceRef, code });
          deferredDiagnostics.push({ code, operation: 'importDump', trigger: 'call', entityId, detail: { sourceRef } });
        },
      );
    }
  }

  async getFullBundle(
    entityId: string,
    opts?: { maxEvents?: number; includeBlobs?: boolean; includeForgotten?: boolean },
  ): Promise<MemoryBundle> {
    const incl = opts?.includeForgotten ? { includeDeleted: true } : undefined;
    // Read first: the watermark must not be newer than the events exported with it.
    const wm = await this.metadataRepo.getLibrarianWatermark(entityId, this.db);
    const [factsRaw, tasks, events, edges, summaryValue, bundleMetadataValue] = await Promise.all([
      opts?.includeBlobs
        ? this.entryRepo.findAllByEntityIdWithBlobs(entityId, undefined, incl)
        : this.entryRepo.findAllByEntityId(entityId, undefined, incl),
      this.taskRepo.findAllByEntityId(entityId, undefined, incl),
      this.eventRepo.getByEntityId(entityId, opts?.maxEvents, incl),
      this.edgeRepo.getByEntityId(entityId),
      this.metadataRepo.getMeta(entitySummaryMetaKey(entityId)),
      // §B7: the stored bundle-metadata record rides the entity object back
      // out, beside the summary.
      this.metadataRepo.getMeta(bundleMetadataMetaKey(entityId)),
    ]);

    const facts = factsRaw.map((f) => {
      const {
        embedding: _embedding,
        embedding_blob,
        ...rest
      } = f as WikiFact & { embedding?: unknown; embedding_blob?: Uint8Array };
      const safeBlobCopy =
        opts?.includeBlobs && embedding_blob
          ? (() => {
              const c = new ArrayBuffer(embedding_blob.byteLength);
              new Uint8Array(c).set(embedding_blob);
              return new Uint8Array(c);
            })()
          : undefined;

      const factBase = safeBlobCopy
        ? { ...rest, embedding_blob: safeBlobCopy }
        : rest;
      return {
        ...factBase,
        tags:
          typeof factBase.tags === 'string'
            ? JSON.parse(factBase.tags)
            : factBase.tags,
      };
    });

    // A corrupt stored record degrades to absent — mirroring the import side's
    // invalid-record rule and `okf_extra`'s tolerant read — so one corrupt
    // meta row cannot abort the whole export. Never silent: reported by
    // diagnostic (review 2026-12-04). The shape is checked too (T4-R3 F8): a
    // stored array or scalar is not a metadata record.
    let bundleMetadata: Record<string, OkfFrontmatterValue> | undefined;
    if (bundleMetadataValue != null) {
      try {
        const parsed: unknown = JSON.parse(bundleMetadataValue);
        bundleMetadata =
          parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, OkfFrontmatterValue>)
            : undefined;
        if (bundleMetadata === undefined) {
          emitDiagnostic(this.options, {
            code: 'okf_bundle_metadata_invalid',
            operation: 'exportDump',
            trigger: 'call',
            entityId,
            detail: {},
          });
        }
      } catch {
        bundleMetadata = undefined;
        emitDiagnostic(this.options, {
          code: 'okf_bundle_metadata_invalid',
          operation: 'exportDump',
          trigger: 'call',
          entityId,
          detail: {},
        });
      }
    }

    return {
      facts,
      tasks,
      events,
      edges,
      ...(summaryValue != null ? { summary: summaryValue } : {}),
      ...(bundleMetadata != null ? { bundleMetadata } : {}),
      ...(wm ? { librarian_watermark: wm } : {}),
    };
  }

  /** Single-entity import transaction + post-processing; package-internal hook for tests. */
  async doImportEntity(
    entityId: string,
    bundle: MemoryDumpEntity,
    merge: boolean,
  ): Promise<ImportDumpResult['skippedSources']> {
    const skippedSources: ImportDumpResult['skippedSources'] = [];
    const refusalDiagnostics: Parameters<typeof emitDiagnostic>[1][] = [];

    // bundleMetadata (§B7/§B12, owner note 2): validated before anything is
    // written. An invalid record is treated as absent — with `merge: false`
    // the stored key is then deleted (§D). The §B7 persistence inside the
    // transaction below consumes `carriedBundleMetadata`, the VALIDATED
    // record — never a re-read of `bundle.bundleMetadata`, which a frozen or
    // sealed host bundle keeps at its original, possibly hostile value when
    // the in-place write-back below throws. Each refused check and each
    // dropped raw-slot entry buffers a content-free diagnostic. A record
    // left empty by the sanitizing (`{}`) is carried deliberately: the
    // meta-table row's existence is the "the bundle carried a record"
    // signal, and an empty record emits no frontmatter keys.
    let carriedBundleMetadata: Record<string, unknown> | undefined;
    const rawBundleMetadata = (bundle as { bundleMetadata?: unknown }).bundleMetadata;
    if (rawBundleMetadata !== undefined) {
      const meta = validateBundleMetadata(rawBundleMetadata);
      for (const reason of meta.reasons) {
        refusalDiagnostics.push({
          code: 'okf_bundle_metadata_invalid',
          operation: 'importDump',
          trigger: 'call',
          entityId,
          detail: { reason },
        });
      }
      carriedBundleMetadata = meta.value;
      // The caller's bundle object is left untouched (review CodeRabbit
      // round 2): persistence consumes `carriedBundleMetadata`, so writing
      // the sanitized record back only risked leaving a half-sanitized value
      // on frozen input with no diagnostic when the import later failed.
    }

    const upsertedFactIds = new Set<string>();
    // Ids whose FINAL accepted row is live — the embed loop's eligibility set.
    // `upsertedFactIds` alone is not enough: a dump can carry [tombstone, live]
    // for one id, and the rejected live row must not have its text sent to
    // llmProvider.embed just because an earlier row for the id was accepted.
    const liveEmbedFactIds = new Set<string>();
    const upsertedDeletedFactIds = new Set<string>();
    const factsWithPreservedBlob = new Map<string, Uint8Array>();
    const preservedBlobDims = new Set<number>();
    const softDeletedFactIds: string[] = [];
    const softDeletedTaskIds: string[] = [];
    const clippedTextByFactId = new Map<string, { title: string; body: string; tags: string[] }>();
    let clampedEvents = 0;
    let tombstoneSkipped = 0;
    const restamped = { behind_watermark: 0, invalid: 0 };

    await this.db.withTransactionAsync(async (tx) => {
      if (!merge) {
        const deletedLiveFactIds = await this.entryRepo.findIdsBySource(
          entityId,
          null,
          null,
          tx,
          false,
        );
        for (const fid of deletedLiveFactIds) softDeletedFactIds.push(fid);
        await this.entryRepo.bulkSoftDeleteByEntityId(entityId, tx);
        for (const t of await this.taskRepo.findAllByEntityId(entityId, tx)) softDeletedTaskIds.push(t.id);
        await this.taskRepo.bulkSoftDeleteByEntityId(entityId, tx);
        await this.edgeRepo.bulkDeleteByEntityId(entityId, tx);
        await this.metadataRepo.deleteCheckpoint(entityId, tx);
      }

      if (bundle.summary !== undefined) {
        await this.metadataRepo.setMeta(entitySummaryMetaKey(entityId), bundle.summary, tx);
      } else if (!merge) {
        await this.metadataRepo.deleteMeta(entitySummaryMetaKey(entityId), tx);
      }

      // Bundle metadata (§B7/§D): the summary's exact rule — set when the
      // dump carries a (validated) record, delete when it does not and the
      // import is a replace, keep otherwise. setMeta's upsert makes a
      // re-import overwrite: the latest bundle wins.
      if (carriedBundleMetadata !== undefined) {
        await this.metadataRepo.setMeta(
          bundleMetadataMetaKey(entityId),
          JSON.stringify(carriedBundleMetadata),
          tx,
        );
      } else if (!merge) {
        await this.metadataRepo.deleteMeta(bundleMetadataMetaKey(entityId), tx);
      }

      const wipedByThisImport = new Set(softDeletedFactIds);
      const wipedTasksByThisImport = new Set(softDeletedTaskIds);
      const factIds = bundle.facts.map((fact) => fact.id);
      const existingFactsById = new Map<
        string,
        { id: string; entity_id: string; updated_at: number; deleted_at?: number | null }
      >();
      const existingFacts = await this.entryRepo.findExistingMetadataByIds(
        factIds,
        tx,
      );
      for (const existingFact of existingFacts) {
        existingFactsById.set(existingFact.id, existingFact);
      }

      for (const fact of bundle.facts) {
        const sourceType = this._normalizeImportedSourceType(
          String(fact.source_type),
          {
            entityId,
            factId: fact.id,
          },
        );

        const safeUpdatedAt = Number.isFinite(fact.updated_at)
          ? fact.updated_at
          : 0;
        const existing = existingFactsById.get(fact.id);

        const rawBlobRaw = (fact as WikiFact & { embedding_blob?: unknown })
          .embedding_blob;
        let rawBlob: Uint8Array | null = null;

        if (rawBlobRaw instanceof Uint8Array) {
          if (rawBlobRaw.byteLength <= MAX_EMBEDDING_BLOB_BYTES) {
            rawBlob = rawBlobRaw;
          }
        } else if (
          rawBlobRaw !== null &&
          rawBlobRaw !== undefined &&
          typeof rawBlobRaw === 'object'
        ) {
          const obj = rawBlobRaw as Record<string, unknown>;
          if (obj['type'] === 'Buffer' && Array.isArray(obj['data'])) {
            const data = obj['data'] as number[];
            if (data.length <= MAX_EMBEDDING_BLOB_BYTES) {
              rawBlob = new Uint8Array(data);
            }
          } else if (!Array.isArray(rawBlobRaw)) {
            const entries = Object.keys(obj);
            if (entries.length > 0 && entries.every((k) => /^\d+$/.test(k))) {
              const len = entries.length;
              if (len <= MAX_EMBEDDING_BLOB_BYTES) {
                rawBlob = new Uint8Array(len);
                for (let i = 0; i < len; i++) {
                  rawBlob[i] = (obj[String(i)] as number) ?? 0;
                }
              }
            }
          }
        }

        if (rawBlob !== null && rawBlob.byteLength > MAX_EMBEDDING_BLOB_BYTES) {
          rawBlob = null; // Oversized blob — drop and let the fact re-embed normally.
        }

        let blobData: Uint8Array | null = null;
        if (
          rawBlob !== null &&
          rawBlob.byteLength > 0 &&
          rawBlob.byteLength % 4 === 0
        ) {
          const copy = new ArrayBuffer(rawBlob.byteLength);
          const alignedBlob = new Uint8Array(copy);
          alignedBlob.set(rawBlob);
          const floats = new Float32Array(copy, 0, rawBlob.byteLength / 4);

          let allFinite = true;
          for (let i = 0; i < floats.length; i++) {
            if (!isFinite(floats[i])) {
              allFinite = false;
              break;
            }
          }
          if (allFinite) {
            blobData = alignedBlob;
          }
        }

        if (existing) {
          if (existing.entity_id !== entityId) {
            this._warnCrossEntityCollision(
              'entry',
              fact.id,
              existing.entity_id,
              entityId,
            );
            continue;
          }
          // Spec §8 tombstone-wins: forget beats re-ingest. A local tombstone is
          // never resurrected by a live dump row, and a dump tombstone applies
          // even when the merge recency check would otherwise skip the row.
          // (Rows the replace-import wipe above just tombstoned are not forgets.)
          // Comparisons are `== null`/`!= null`, never truthiness: a crafted
          // `deleted_at: 0` is a tombstone, not a live row.
          if (
            existing.deleted_at != null &&
            fact.deleted_at == null &&
            !wipedByThisImport.has(fact.id)
          ) {
            tombstoneSkipped++;
            continue;
          }
          if (merge && safeUpdatedAt <= existing.updated_at && fact.deleted_at == null) continue;
        }

        const safeTitle = clip(String(fact.title ?? ''), IMPORT_TITLE_MAX);
        const safeBody = clip(String(fact.body ?? ''), IMPORT_BODY_MAX);
        // Tags are part of the embedded text, so the ACCEPTED row's tags are
        // captured here — a later rejected row's tags must never ride along.
        const safeTags = Array.isArray(fact.tags) ? fact.tags : [];
        clippedTextByFactId.set(fact.id, { title: safeTitle, body: safeBody, tags: safeTags });

        // Normalize source_ref using the same rules as ingestDocument and the
        // startup migration. Persisting the raw value would let a later re-ingest
        // collide on shape mismatch (raw DB ref vs. normalized incoming ref) and
        // would skip soft-deletion on the default-path overwrite.
        // A non-null source_ref that normalizes to null (e.g. all-special-chars
        // or whitespace-only) is rejected to mirror ingestDocument — silently
        // coercing it to NULL would create a legacy row that many APIs
        // intentionally exclude.
        let normalizedSourceRef: string | null = null;
        if (fact.source_ref !== null && fact.source_ref !== undefined) {
          normalizedSourceRef = normalizeSourceRef(fact.source_ref);
          if (normalizedSourceRef === null) {
            throw new Error(
              `importDump: invalid source_ref ${JSON.stringify(fact.source_ref)} ` +
              `for entity "${entityId}" fact "${fact.id}" ` +
              `(must normalize to a non-empty string; see ingestDocument's sourceRef validation)`,
            );
          }
        }

        // Source pointer import rule (specs/source-pointers §Export, import,
        // and OKF): presence is per-row. Absent key (a pre-release dump) →
        // null pointer, no diagnostic, stored pointer untouched (the SET
        // CASE in upsertForImport). Present key → validated with the exact
        // predicate; malformed imports as null and emits
        // `source_pointer_invalid` (fact id only, never fact text). Import
        // never rejects the fact over malformed optional provenance.
        // Presence is by JSON semantics, not the `in` operator: an explicit
        // `source_pointer: undefined` on an in-process dump counts as absent.
        // Treating it as present would emit a false `source_pointer_invalid`
        // and let the SET CASE wipe the stored pointer.
        const hasSourcePointerKey =
          (fact as unknown as Record<string, unknown>)['source_pointer'] !== undefined;
        const rawPointerValue = hasSourcePointerKey
          ? (fact as unknown as Record<string, unknown>)['source_pointer']
          : undefined;
        const pointerValidated = hasSourcePointerKey
          ? validateSourcePointerValue(rawPointerValue)
          : null;
        if (pointerValidated === undefined) {
          // Buffered: emitted only after the import transaction commits.
          refusalDiagnostics.push({
            code: 'source_pointer_invalid',
            operation: 'importDump',
            trigger: 'call',
            entityId,
            detail: { factId: fact.id },
          });
        }
        const sourcePointer = pointerValidated === undefined ? null : pointerValidated;

        // derived_events (specs/inplace-update-provenance §5): same presence
        // rule as source_pointer. Absent key (a pre-v18 dump) leaves a stored
        // list untouched with no diagnostic; a present malformed value imports
        // as null and emits `derived_events_invalid` (fact id only).
        const rawDerived = (fact as unknown as Record<string, unknown>)['derived_events'];
        const hasDerivedEventsKey = rawDerived !== undefined;
        const derivedValidated = hasDerivedEventsKey ? validateDerivedEventsValue(rawDerived) : null;
        if (derivedValidated === undefined) {
          // Buffered: emitted only after the import transaction commits.
          refusalDiagnostics.push({
            code: 'derived_events_invalid',
            operation: 'importDump',
            trigger: 'call',
            entityId,
            detail: { factId: fact.id },
          });
        }
        const derivedEvents = derivedValidated ?? null;

        // okf_extra (§B12): checked against the fact route's mapped-key
        // constant before the write. A refusal stores NULL — or drops the
        // offending x-llm-wiki-raw entry alone — and buffers a content-free
        // diagnostic (fact id + reason slug, never the value).
        const factExtra = validateOkfExtra(fact.okf_extra, FACT_MAPPED_KEYS);
        for (const reason of factExtra.reasons) {
          refusalDiagnostics.push({
            code: 'okf_extra_invalid',
            operation: 'importDump',
            trigger: 'call',
            entityId,
            detail: { factId: fact.id, reason },
          });
        }
        // stale_after_raw (§B3/§B12): clipped to IMPORT_TITLE_MAX, kept in
        // string/compact-JSON form even when the wire value is not a string
        // (dropping it would read as fresh), and dropped entirely when a
        // finite stale_after rides the same row (§B3 mutual exclusion).
        const stalePair = sanitizeStaleAfterPair(fact.stale_after_raw, fact.stale_after);
        // Sanitized once; the object literal and its derived mirrors share it
        // (T1.5 r1: the two-call form could drift apart on a future edit).
        // A non-empty drop emits a diagnostic — corrupt trust events must not
        // vanish without a trace (T1.5 r3).
        const sanitizedFact = sanitizeVerifiedElements(fact.okf_verified);
        const sanitizedVerified = sanitizedFact.verified;
        if (sanitizedFact.dropped > 0) {
          refusalDiagnostics.push({
            code: 'okf_verified_corrupt_dropped',
            operation: 'importDump',
            trigger: 'call',
            entityId,
            detail: { factId: fact.id, dropped: sanitizedFact.dropped },
          });
        }

        const factObj: WikiFact = {
          id: fact.id,
          entity_id: entityId,
          title: safeTitle,
          body: safeBody,
          tags: Array.isArray(fact.tags) ? fact.tags : [],
          confidence: fact.confidence,
          source_type: sourceType,
          source_hash: fact.source_hash,
          source_ref: normalizedSourceRef,
          created_at: fact.created_at,
          updated_at: safeUpdatedAt,
          last_accessed_at: fact.last_accessed_at,
          access_count: fact.access_count,
          deleted_at: fact.deleted_at,
          embedding_blob: blobData ?? undefined,
          okf_type: fact.okf_type ?? null,
          source_pointer: sourcePointer,
          ...(derivedEvents ? { derived_events: derivedEvents } : {}),
          // OKF v0.2 — lifecycle follows §B4 (empty or null is `stable`; a
          // non-string scalar stores its string form, a list or mapping its
          // compact JSON text). The other v0.2 fields are forwarded as-is;
          // parseOkfBundle / the caller is responsible for populating those
          // per spec.
          lifecycle_status: sanitizeLifecycleStatus(fact.lifecycle_status),
          stale_after: stalePair.stale_after,
          generated_by: fact.generated_by ?? null,
          okf_sources: fact.okf_sources ?? [],
          // #510: sanitize through the plain-object rule so an engine write
          // path never persists a corrupt element the dump may carry.
          // Computed once and reused by the derived mirrors below (T1.5 r1).
          okf_verified: sanitizedVerified,
          okf_usage_window: fact.okf_usage_window ?? null,
          // OKF v0.3 (§B12) — forwarded through the checks above.
          okf_extra: factExtra.value,
          stale_after_raw: stalePair.stale_after_raw,
          // last_verified_at/_by are DERIVED mirrors of `okf_verified` per spec
          // §5.3. Recomputing here (instead of trusting the payload field) closes
          // the invariant that a raw importDump cannot carry a
          // last_verified_by that contradicts its own okf_verified list.
          ...(() => {
            const latest = latestVerified(sanitizedVerified, Date.now());
            return { last_verified_at: latest?.at ?? null, last_verified_by: latest?.by ?? null };
          })(),
        };

        await this.entryRepo.upsertForImport(factObj, tx, hasSourcePointerKey, hasDerivedEventsKey);

        // Temporal columns (spec §4.4): import is replace semantics, so an
        // absent key clears. Outbox off — upsertForImport already staged the row.
        await this.entryRepo.setTemporal(fact.id, entityId, {
          valid_from: fact.valid_from ?? null,
          valid_to: fact.valid_to ?? null,
          superseded_by: fact.superseded_by ?? null,
          superseded_at: fact.superseded_at ?? null,
          // prior_valid_to (spec D5): replace semantics like the four siblings;
          // null whenever the row is not superseded (the column's invariant).
          prior_valid_to: fact.superseded_by == null ? null : (fact.prior_valid_to ?? null),
        }, tx, { outbox: false });

        if (blobData != null) {
          factsWithPreservedBlob.set(fact.id, blobData);
          if (fact.deleted_at == null) preservedBlobDims.add(blobData.byteLength / 4);
        }

        existingFactsById.set(fact.id, {
          id: fact.id,
          entity_id: entityId,
          updated_at: safeUpdatedAt,
          deleted_at: fact.deleted_at ?? null,
        });
        // Consume the replace-wipe exemption on the first accepted row for this
        // id: after an explicit dump row is stored, later rows for the same id
        // face the tombstone guard like any other row — a dump carrying
        // [tombstone, live] for a wiped id must not resurrect via the exemption.
        wipedByThisImport.delete(fact.id);
        upsertedFactIds.add(fact.id);
        if (fact.deleted_at != null) {
          upsertedDeletedFactIds.add(fact.id);
          liveEmbedFactIds.delete(fact.id);
        } else {
          liveEmbedFactIds.add(fact.id);
        }
      }

      const taskIds = bundle.tasks.map((task) => task.id);
      const existingTasksById = new Map<
        string,
        { id: string; entity_id: string; updated_at: number; deleted_at?: number | null }
      >();
      const existingTasks = await this.taskRepo.findExistingMetadataByIds(
        taskIds,
        tx,
      );

      for (const existingTask of existingTasks) {
        existingTasksById.set(existingTask.id, existingTask);
      }

      for (const task of bundle.tasks) {
        const safeUpdatedAt = Number.isFinite(task.updated_at)
          ? task.updated_at
          : 0;
        const existing = existingTasksById.get(task.id);

        if (existing) {
          if (existing.entity_id !== entityId) {
            this._warnCrossEntityCollision(
              'task',
              task.id,
              existing.entity_id,
              entityId,
            );
            continue;
          }
          // Spec §8 tombstone-wins for tasks: mirrors the fact branch above.
          // A local tombstone is never resurrected by a live dump task, and a
          // dump tombstone applies even when the merge recency check would
          // otherwise skip the row. (Rows the replace-import wipe above just
          // tombstoned are not forgets.)
          if (
            existing.deleted_at != null &&
            task.deleted_at == null &&
            !wipedTasksByThisImport.has(task.id)
          ) {
            tombstoneSkipped++;
            continue;
          }
          if (merge && safeUpdatedAt <= existing.updated_at && task.deleted_at == null) continue;
        }

        // okf_extra / stale_after_raw (§B12) — the fact branch's checks
        // against the task route's constant; see there for the rules.
        const taskExtra = validateOkfExtra(task.okf_extra, TASK_MAPPED_KEYS);
        for (const reason of taskExtra.reasons) {
          refusalDiagnostics.push({
            code: 'okf_extra_invalid',
            operation: 'importDump',
            trigger: 'call',
            entityId,
            detail: { taskId: task.id, reason },
          });
        }
        const taskStalePair = sanitizeStaleAfterPair(task.stale_after_raw, task.stale_after);
        // Sanitized once; shared by the literal and its derived mirrors (see
        // the fact branch). Drops emit the same diagnostic.
        const sanitizedTask = sanitizeVerifiedElements(task.okf_verified);
        const sanitizedTaskVerified = sanitizedTask.verified;
        if (sanitizedTask.dropped > 0) {
          refusalDiagnostics.push({
            code: 'okf_verified_corrupt_dropped',
            operation: 'importDump',
            trigger: 'call',
            entityId,
            detail: { taskId: task.id, dropped: sanitizedTask.dropped },
          });
        }

        await this.taskRepo.upsertForImport(
          {
            id: task.id,
            entity_id: entityId,
            description: task.description,
            status: task.status,
            priority: task.priority,
            created_at: task.created_at,
            updated_at: safeUpdatedAt,
            resolved_at: task.resolved_at,
            deleted_at: task.deleted_at,
            okf_type: task.okf_type ?? null,
            // OKF v0.2 — lifecycle follows §B4, as on the fact branch.
            lifecycle_status: sanitizeLifecycleStatus(task.lifecycle_status),
            stale_after: taskStalePair.stale_after,
            generated_by: task.generated_by ?? null,
            okf_sources: task.okf_sources ?? [],
            // #510: same sanitize as the fact branch — never persist a
            // corrupt element from a dump.
            okf_verified: sanitizedTaskVerified,
            okf_usage_window: task.okf_usage_window ?? null,
            // OKF v0.3 (§B12) — forwarded through the checks above.
            okf_extra: taskExtra.value,
            stale_after_raw: taskStalePair.stale_after_raw,
            // Derived mirrors — see fact branch above; same invariant.
            ...(() => {
              const latest = latestVerified(sanitizedTaskVerified, Date.now());
              return { last_verified_at: latest?.at ?? null, last_verified_by: latest?.by ?? null };
            })(),
          },
          tx,
          safeUpdatedAt,
        );

        existingTasksById.set(task.id, {
          id: task.id,
          entity_id: entityId,
          updated_at: safeUpdatedAt,
          deleted_at: task.deleted_at ?? null,
        });
        // Consume the replace-wipe exemption after an accepted row (mirrors the
        // fact branch above): an explicit dump tombstone must not be revocable
        // by its own later live row through the exemption.
        wipedTasksByThisImport.delete(task.id);
      }

      // created_at means "when stored". Three kinds of value break that: a
      // future date (a fast device clock, a crafted bundle) would sort every
      // later write behind the ops watermark; a date behind the librarian
      // watermark (merge only, unless the source already consolidated it)
      // would never be read; an unusable date cannot be ordered at all.
      // Re-stamp those just after now (or after a watermark already in the
      // future), in (created_at, id) order so they keep their order without
      // ties (spec import-clamp-created-at §1, #362; spec
      // import-past-dated-events §1, §7).
      const now = Date.now();
      // Resolve legacy history to a watermark on the log as it stood before
      // this import: inserted events would shift the offset the seed reads,
      // and a clamped event could become the anchor itself and be skipped.
      // Only when the bundle brings events: a facts-only import leaves the
      // log untouched, so it leaves the librarian state as it was.
      const wm = bundle.events.length > 0
        ? await seedLegacyWatermark(this.metadataRepo, this.eventRepo, entityId, tx)
        : await this.metadataRepo.getLibrarianWatermark(entityId, tx);
      const floor = wm && Number.isFinite(wm.at) && wm.at > now ? wm.at : now;
      const planned = planEventStamps(bundle.events, { now, floor, merge, localWm: wm, sourceWm: parseSourceWatermark(bundle.librarian_watermark) });
      for (const event of bundle.events) {
        const stamp = planned.get(event)!;
        const inserted = await this.eventRepo.addIgnoreDuplicate(
          {
            id: event.id,
            entity_id: entityId,
            event_type: event.event_type,
            summary: event.summary,
            related_entry_id: event.related_entry_id ?? null,
            created_at: stamp.createdAt,
            occurred_at: stamp.occurredAt,
            forgotten_at: event.forgotten_at ?? null,
          },
          tx,
        );
        // Tombstone-wins (rule 13, specs/forget-event-exclusion §6): a dump's
        // forgotten event marks a live local row. A live dump event never
        // clears a local marker (INSERT OR IGNORE leaves the row as is).
        if (!inserted && event.forgotten_at != null) {
          await this.eventRepo.markForgotten(entityId, event.id, event.forgotten_at, tx);
        }
        if (!inserted || stamp.reason === null) continue;
        if (stamp.reason === 'future') clampedEvents++;
        else restamped[stamp.reason]++;
      }

      for (const edge of bundle.edges ?? []) {
        await this.edgeRepo.addIgnoreDuplicate(
          {
            id: edge.id,
            entity_id: entityId,
            source_id: edge.source_id,
            target_id: edge.target_id,
            edge_type: edge.edge_type,
            created_at: edge.created_at,
          },
          tx,
        );
      }

      await this.importStoredSources(tx, entityId, bundle.storedSources, merge, skippedSources, refusalDiagnostics);
    });
    // Committed: only now may the host hear about refusals (a failed commit emits nothing).
    for (const d of refusalDiagnostics) emitDiagnostic(this.options, d);

    if (tombstoneSkipped > 0) {
      emitDiagnostic(this.options, {
        code: 'import_tombstone_skipped', operation: 'importDump', trigger: 'call', entityId,
        detail: { count: tombstoneSkipped },
      });
    }
    if (clampedEvents > 0) {
      emitDiagnostic(this.options, {
        code: 'event_created_at_clamped', operation: 'importDump', trigger: 'call', entityId,
        detail: { count: clampedEvents },
      });
    }
    for (const reason of ['behind_watermark', 'invalid'] as const) {
      if (restamped[reason] > 0) {
        emitDiagnostic(this.options, {
          code: 'event_created_at_restamped', operation: 'importDump', trigger: 'call', entityId,
          detail: { count: restamped[reason], reason },
        });
      }
    }

    // Index only what this call wrote (#232): a whole-entity rebuild here made
    // chunked imports quadratic. merge=false replaces the entity, so it passes
    // every touched id (upserted + soft-deleted): a ledger strategy drains them
    // to completion under any foreign backlog (spec #280 7(m′)), while MiniSearch
    // ignores the ids and rebuilds the entity in one scan, which beats feeding
    // those same ids back through chunked id-parameterized reads.
    if (merge) {
      await this.searchService.syncEntries(entityId, [...upsertedFactIds]);
    } else {
      await this.searchService.sync(entityId, { ids: [...new Set([...upsertedFactIds, ...softDeletedFactIds])] });
    }

    // One embed per UNIQUE live id, built from the ACCEPTED row's clipped
    // text and tags. Iterating bundle.facts instead would embed once per dump
    // row — a duplicate call for the same id, and a rejected row's tags could
    // ride along on the accepted row's text.
    for (const id of liveEmbedFactIds) {
      if (!factsWithPreservedBlob.has(id)) {
        const clipped = clippedTextByFactId.get(id);
        const embedded = await this.embeddingService.embedFact({
          id,
          entity_id: entityId,
          title: clipped?.title ?? '',
          body: clipped?.body ?? '',
          tags: clipped?.tags ?? [],
        }, { operation: 'importDump', trigger: 'call' });
        // Under forceDeleteIgnoreRankerHook the index is decommissioned: no removal calls.
        if (!embedded && this.options.forceDeleteIgnoreRankerHook !== true) {
          try {
            await this.embeddingService.notifyEmbeddingPersisted(entityId, id, null);
          } catch (hookErr) {
            console.warn(
              `[WikiMemory] onEmbeddingPersisted hook failed for unembedded fact ${id}:`,
              hookErr,
            );
            this.embeddingService.reportHookFailed(
              { operation: 'importDump', trigger: 'call' },
              entityId,
              id,
            );
          }
        }
      }
    }

    for (const fact of bundle.facts) {
      const blobData = factsWithPreservedBlob.get(fact.id);
      if (blobData && fact.deleted_at == null && liveEmbedFactIds.has(fact.id)) {
        try {
          const float32Vector = new Float32Array(
            blobData.buffer,
            blobData.byteOffset,
            blobData.byteLength / 4,
          );
          await this.embeddingService.notifyEmbeddingPersisted(
            entityId,
            fact.id,
            float32Vector,
          );
        } catch (hookErr) {
          console.warn(
            `[WikiMemory] onEmbeddingPersisted hook failed for preserved-blob fact ${fact.id}:`,
            hookErr,
          );
          this.embeddingService.reportHookFailed(
            { operation: 'importDump', trigger: 'call' },
            entityId,
            fact.id,
          );
        }
        // Same post-check as storeFactVector: a delete during the call ends with null (G10).
        if (this.embeddingService.hasVectorHook()) {
          await this.embeddingService.settleAfterVectorCall(entityId, fact.id, 'importDump', 'call');
        }
      }
    }

    const removedIds = softDeletedFactIds.filter(
      (id) => !upsertedFactIds.has(id) || upsertedDeletedFactIds.has(id),
    );
    if (this.vectorRemoval) {
      // Merge-mode tombstones (G8) are soft deletes of live facts too; the
      // ledger holds them, so deliver those ids with the replace-mode ones.
      await this.vectorRemoval.deliverRemovals(
        entityId,
        Array.from(new Set([...removedIds, ...upsertedDeletedFactIds])),
        'importDump',
        'call',
        removedIds,
      );
    } else if (this.options.forceDeleteIgnoreRankerHook !== true) {
      for (const factId of removedIds) {
        try {
          await this.embeddingService.notifyEmbeddingPersisted(entityId, factId, null);
        } catch (hookErr) {
          console.warn(
            `[WikiMemory] onEmbeddingPersisted(vector=null) hook failed for soft-deleted fact ${factId}:`,
            hookErr,
          );
          this.embeddingService.reportHookFailed(
            { operation: 'importDump', trigger: 'call' },
            entityId,
            factId,
          );
        }
      }
    }

    try {
      const canonicalDimValue = await this.metadataRepo.getMeta(
        'embedding_dimension',
      );
      const canonicalDim = canonicalDimValue
        ? parseInt(canonicalDimValue, 10)
        : null;

      if (preservedBlobDims.size === 1) {
        const preservedDim = [...preservedBlobDims][0];
        if (canonicalDim === null || canonicalDim === preservedDim) {
          await this.embeddingService.storeEmbeddingDimension(preservedDim);
          const staleMismatchValue = await this.metadataRepo.getMeta(
            'embedding_dimension_mismatch',
          );
          if (
            staleMismatchValue &&
            parseInt(staleMismatchValue, 10) !== preservedDim
          ) {
            await this.metadataRepo.setMeta(
              'embedding_dimension_mismatch',
              String(preservedDim),
              this.db,
            );
          }
          // Dimension promotion clears embedding failure markers for EVERY
          // entity, but this import holds only entity-scoped locks — so it can
          // erase classifications a concurrent runReembed(otherEntity) just
          // made. Defer instead of widening the lock: the mismatch key is
          // sticky, so a later import or a productive sweep tail (one that
          // embeds > 0 rows — MaintenanceService runs the tail reconciliation
          // only `if (embedded > 0)`) completes the promotion.
          // Spec 2026-09-05-reembed-lock-scope-design.md §3.2.
          if (this.jobManager.isAnyReembedActive()) {
            console.info(
              '[WikiMemory] importDump: embedding-dimension promotion deferred; a reembed sweep is in flight',
            );
          } else {
            await this.embeddingService.reconcileEmbeddingDimension();
          }
        } else {
          await this.metadataRepo.setMeta(
            'embedding_dimension_mismatch',
            String(canonicalDim),
            this.db,
          );
        }
      } else if (preservedBlobDims.size > 1) {
        if (canonicalDim === null) {
          const sortedPreservedBlobDims = [...preservedBlobDims].sort(
            (a, b) => a - b,
          );
          await this.embeddingService.storeEmbeddingDimension(
            sortedPreservedBlobDims[0],
          );
          await this.metadataRepo.setMeta(
            'embedding_dimension_mismatch',
            String(sortedPreservedBlobDims[0]),
            this.db,
          );
        } else {
          await this.metadataRepo.setMeta(
            'embedding_dimension_mismatch',
            String(canonicalDim),
            this.db,
          );
        }
      }
    } finally {
      this.searchService.evictCache(entityId);
    }
    return skippedSources;
  }

  private _warnCrossEntityCollision(
    type: 'entry' | 'task',
    id: string,
    existingEntityId: string,
    targetEntityId: string,
  ): void {
    console.warn(
      `[WikiMemory] importDump: ${type} id ${JSON.stringify(id)} already belongs to entity ` +
        `${JSON.stringify(existingEntityId)}; skipping for entity ${JSON.stringify(targetEntityId)}`,
    );
  }

  private _normalizeImportedSourceType(
    raw: string,
    ctx?: { entityId: string; factId: string },
  ): WikiFact['source_type'] {
    if (raw === 'user_document') return 'immutable_document';
    if (raw === 'agent_inferred') return 'librarian_inferred';

    const allowed: WikiFact['source_type'][] = [
      'user_stated',
      'librarian_inferred',
      'user_confirmed',
      'immutable_document',
    ];
    if ((allowed as string[]).includes(raw))
      return raw as WikiFact['source_type'];

    const where =
      ctx !== undefined
        ? ` for entity "${ctx.entityId}" fact "${ctx.factId}"`
        : '';
    throw new Error(
      `importDump: invalid source_type "${raw}"${where} (expected one of: ${allowed.join(', ')}, or legacy aliases user_document / agent_inferred)`,
    );
  }

  public async assertNoLegacySourceTypes(): Promise<void> {
    if (!(await this.entryRepo.hasLegacySourceTypes())) return;

    const count = await this.entryRepo.countLegacySourceTypes();
    throw new Error(
      `Database contains ${count} entries with legacy source_type values ('user_document' or 'agent_inferred'). ` +
        `These enum values were renamed in this release. Running without migration would allow legacy 'user_document' facts to bypass ` +
        `immutability guards, causing data corruption.\n\n${this.entryRepo.getLegacyMigrationSQL()}\n\n` +
        `After running the migration SQL, restart your application.`,
    );
  }
}
