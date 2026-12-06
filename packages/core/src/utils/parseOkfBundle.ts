import type { MemoryDump, OkfParseReport, WikiFact, WikiTask, WikiEvent, WikiEdge } from '../types';
import { validateSourcePointerValue } from './sourcePointer';
import { validateDerivedEventsValue } from './derivedEvents';
import type {
  OkfFile,
  OkfFrontmatter,
  OkfFrontmatterValue,
  FrontmatterIssue,
} from '@equationalapplications/core-okf';
import {
  parseConcept,
  parseLogMd,
  parseRootIndexMd,
  parseEntityIndexMd,
  parseEventIdComment,
  createEventIdDeriver,
  splitRelatedSection,
  isAllowedOkfPath,
  extractMarkdownLinks,
  parseVerifiedFlexible,
  parseSourcesFlexible,
  parseCitationsList,
  parseOkfTimestamp,
  latestVerified,
  formatVerifiedJson,
  formatSourcesJson,
  type OkfSource,
  type OkfVerified,
  type ParsedRootIndexMd,
} from '@equationalapplications/core-okf';
import { generateId } from './ids';

export interface OkfImportOptions {
  typeMapping?: Record<string, 'fact' | 'task' | 'ignore'>;
  defaultSchema?: 'fact' | 'task' | 'ignore';
}

type Route = 'fact' | 'task' | 'ignore';

const CONFIDENCE_VALUES = new Set(['certain', 'inferred', 'tentative']);
const SOURCE_TYPES = new Set([
  'user_stated',
  'librarian_inferred',
  'user_confirmed',
  'immutable_document',
]);
const TASK_STATUSES = new Set(['pending', 'in_progress', 'done', 'abandoned']);
const LIFECYCLE_VALUES = new Set(['draft', 'stable', 'deprecated']);
const EVENT_TYPES = new Set(['observation', 'decision', 'action', 'outcome']);

/**
 * §B8 mapped-key constants (refinements 22/43): the union of the keys export
 * emits and the keys import reads, per route — not only the keys
 * `frontmatterToFact`/`frontmatterToTask` read, which would leak `id` (read
 * in `parseOkfBundle`) and `entity_id` (emitted on export, never read) into
 * `okf_extra` on every re-import of our own export. One constant, shared by
 * import and the export filter (§B8); verbatim lists from spec §B8.
 */
export const FACT_MAPPED_KEYS: readonly string[] = [
  'type', 'title', 'tags', 'timestamp', 'resource', 'id', 'entity_id',
  'confidence', 'source_type', 'source_hash', 'created_at', 'updated_at',
  'access_count', 'last_accessed_at', 'deleted_at', 'status', 'stale_after',
  'generated', 'verified', 'sources', 'usage_window', 'valid_from',
  'valid_to', 'superseded_by', 'superseded_at', 'prior_valid_to',
  'source_pointer', 'derived_events', 'x-llm-wiki-lifecycle',
];
export const TASK_MAPPED_KEYS: readonly string[] = [
  'type', 'title', 'timestamp', 'id', 'entity_id', 'status',
  'execution_status', 'priority', 'created_at', 'updated_at', 'resolved_at',
  'deleted_at', 'stale_after', 'generated', 'verified', 'sources',
  'usage_window',
];
const FACT_MAPPED = new Set<string>(FACT_MAPPED_KEYS);
const TASK_MAPPED = new Set<string>(TASK_MAPPED_KEYS);

/** §B8: the reserved slot that carries the verbatim lines (§A3d) of unparsed
 *  unmapped keys. `x-llm-wiki-*` is this producer's namespace under §4.1. */
const RAW_SLOT_KEY = 'x-llm-wiki-raw';

function basenameMd(filePath: string): string {
  const name = filePath.slice(filePath.lastIndexOf('/') + 1);
  return name.endsWith('.md') ? name.slice(0, -3) : name;
}

function isConceptFile(filePath: string): boolean {
  if (!filePath.endsWith('.md')) return false;
  if (filePath.endsWith('/index.md') || filePath === 'index.md') return false;
  if (filePath.endsWith('/log.md') || filePath === 'log.md') return false;
  return true;
}

function isStructuralPath(filePath: string): boolean {
  return (
    filePath.endsWith('/index.md') ||
    filePath === 'index.md' ||
    filePath.endsWith('/log.md') ||
    filePath === 'log.md'
  );
}

function posixDirname(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function resolveRelativePath(fromFile: string, linkPath: string): string {
  const baseDir = posixDirname(fromFile);
  const segments = [...(baseDir ? baseDir.split('/') : []), ...linkPath.split('/')];
  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      resolved.pop();
      continue;
    }
    resolved.push(seg);
  }
  return resolved.join('/');
}

/** §B2 (refinement 25) — the strict rule both link callers share on a v0.3
 *  bundle: a `/`-prefixed target strips the slash and is looked up as an
 *  exact bundle-root path; a bare target resolves from `fromFile`'s
 *  directory. Returns the bundle-root-relative target path. */
function strictTargetPath(fromFile: string, strippedPath: string): string {
  return strippedPath.startsWith('/')
    ? strippedPath.slice(1)
    : resolveRelativePath(fromFile, strippedPath);
}

/** §B9 (refinement 1): on a v0.3 bundle an in-bundle `superseded_by` path
 *  resolves back to the target's entry id through the §B2 strict rule — the
 *  same bundle-root map the edge builder reads, already complete when the
 *  row pass runs, so forward references resolve. Absent, external or
 *  unrouted values store verbatim; a ≤0.2 bundle keeps the raw id verbatim
 *  (id-form and path-form both round-trip). */
function resolveSupersededBy(
  raw: string,
  filePath: string,
  isV3Bundle: boolean,
  bundleRootPathToId: Map<string, string>,
): string {
  if (!isV3Bundle) return raw;
  return bundleRootPathToId.get(strictTargetPath(filePath, raw)) ?? raw;
}

function decodeLinkPath(path: string): string {
  if (!path.includes('%')) return path;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function addPathAliases(map: Map<string, string>, filePath: string, resolvedId: string): void {
  map.set(filePath, resolvedId);
  const withoutDot = filePath.replace(/^\.\//, '');
  if (withoutDot !== filePath) map.set(withoutDot, resolvedId);
  const entityRelative = filePath.replace(/^entities\/[^/]+\//, '');
  if (entityRelative !== filePath) {
    map.set(entityRelative, resolvedId);
    map.set(`./${entityRelative}`, resolvedId);
  }
}

function lookupResolvedId(map: Map<string, string>, path: string): string | undefined {
  const normalized = path.replace(/^\.\//, '');
  return map.get(path) ?? map.get(normalized) ?? map.get(`./${normalized}`);
}

function stripLinkSuffix(linkPath: string): string {
  const hashIdx = linkPath.indexOf('#');
  const queryIdx = linkPath.indexOf('?');
  if (hashIdx === -1 && queryIdx === -1) return linkPath;
  const cut =
    hashIdx === -1 ? queryIdx : queryIdx === -1 ? hashIdx : Math.min(hashIdx, queryIdx);
  return linkPath.slice(0, cut);
}

function resolveRoute(filePath: string, frontmatterType: string, options?: OkfImportOptions): Route {
  if (
    options?.typeMapping &&
    Object.prototype.hasOwnProperty.call(options.typeMapping, frontmatterType)
  ) {
    return options.typeMapping[frontmatterType]!;
  }
  if (filePath.includes('/facts/')) return 'fact';
  if (filePath.includes('/tasks/')) return 'task';
  return options?.defaultSchema ?? 'fact';
}

function parseFrontmatterTimestamp(value: OkfFrontmatterValue | undefined, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * §B3 import: the `stale_after` PAIR. A string the §5 parser accepts —
 * `YYYY-MM-DD` (UTC midnight) or an offset-bearing RFC 3339 date-time —
 * becomes the epoch `stale_after` with `stale_after_raw` NULL; a
 * present-but-unparseable value is stored verbatim in `stale_after_raw`
 * (epoch NULL) — never fresh on the read side. Absent ⇒ both NULL:
 * `null`, `''` and an empty list are absent (§11.2 rule 1, refinement 37).
 * A non-string scalar keeps its string form; a list or mapping its compact
 * JSON text. A `stale_after` the frontmatter parser could not read at all
 * (§A3d/§A3e — the key reached `issues`, never `frontmatter`) stores the
 * fixed text `unreadable` (§B8, refinement 37): `parserUnreadable` is the
 * code-level signal that separates this from absent, which arrives the same
 * way (`raw === undefined`) but carries no issue entry. Import replaces the
 * pair wholesale from the wire.
 * (Supersedes the date-only-only import parse, which returned null — read as
 * fresh — for calendar-invalid dates and RFC 3339 date-times alike; the
 * accepted forms still parse to a finite epoch, so the old NaN-bind crash
 * stays impossible.)
 */
function parseStaleAfterPair(
  raw: unknown,
  parserUnreadable: boolean,
): { stale_after: number | null; stale_after_raw: string | null } {
  if (parserUnreadable) {
    return { stale_after: null, stale_after_raw: 'unreadable' };
  }
  if (raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0)) {
    return { stale_after: null, stale_after_raw: null };
  }
  // Whitespace-only is absent here too (review T3-tail5 #3): the §11.2 rule-1
  // alignment the dump importer applies (T4-R1 m3) — otherwise a bundle's
  // quoted `"   "` reads stale, but the export→import round trip (which
  // treats whitespace as absent) flips the fact fresh.
  if (typeof raw === 'string' && raw.trim() === '') {
    return { stale_after: null, stale_after_raw: null };
  }
  if (typeof raw === 'string') {
    const epoch = parseOkfTimestamp(raw);
    return epoch != null
      ? { stale_after: epoch, stale_after_raw: null }
      : { stale_after: null, stale_after_raw: raw };
  }
  if (typeof raw === 'object') {
    // A list or mapping — compact JSON text (an empty list was handled above).
    return { stale_after: null, stale_after_raw: JSON.stringify(raw) };
  }
  // Another scalar (number, boolean) — its string form.
  return { stale_after: null, stale_after_raw: String(raw) };
}

/**
 * §B5 tags side (§11.2 rule 2): a scalar string tag imports as a
 * one-element list; an empty string is absent (`[]`, §11.2 rule 1). A
 * list keeps today's shape — string entries kept, the rest dropped.
 * Anything else (null, a non-string scalar, a mapping) is not a tag:
 * `[]`. Applies to every bundle version (§B intro: single-item lists
 * fix a misread no version intended).
 */
function parseTagsList(raw: unknown): string[] {
  if (typeof raw === 'string') return raw === '' ? [] : [raw];
  if (Array.isArray(raw)) return raw.filter((t): t is string => typeof t === 'string');
  return [];
}

/** Lone UTF-16 surrogates → U+FFFD, matching how deriveEventId's UTF-8 encoding hashes them. */
function replaceLoneSurrogates(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (n >= 0xdc00 && n <= 0xdfff) { out += s[i] + s[i + 1]; i++; } else out += '\uFFFD';
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      out += '\uFFFD';
    } else {
      out += s[i];
    }
  }
  return out;
}

function unescapeLogSummary(summary: string): string {
  return summary.replace(/\\\]/g, ']').replace(/\\\[/g, '[').replace(/\\\\/g, '\\');
}

// linear: label group cannot start a plain char on `\` or `[` (closes CodeQL #8); plain branch starts on \S (closes CodeQL #1)
const LOG_LINE_PATTERN = /^\(([^)]+)\)\s*(?:\[((?:\\.|[^\[\]\\])*)\]\(([^)]+)\)|(\S.*))$/;

function parseLogEntryText(text: string): {
  event_type: WikiEvent['event_type'];
  summary: string;
  linkPath?: string;
} | null {
  const match = LOG_LINE_PATTERN.exec(text.trim());
  if (!match) return null;
  const [, rawType, linkedSummary, linkPath, plainSummary] = match;
  const event_type = EVENT_TYPES.has(rawType) ? (rawType as WikiEvent['event_type']) : 'observation';
  if (linkPath) {
    return { event_type, summary: unescapeLogSummary(linkedSummary), linkPath };
  }
  // Producers escape `\`, `[` and `]` in every summary (profile §7), so the plain form is unescaped too.
  return { event_type, summary: unescapeLogSummary((plainSummary ?? '').trim()) };
}

/**
 * specs/okf-v03 §B4 storage side: stop coercing the wire `status`. A value
 * outside `draft|stable|deprecated` is stored verbatim — empty string,
 * `null` and an absent key are "absent" ⇒ `stable` (§11.2 rule 1, §5.4); a
 * non-string scalar stores its string form; a list or mapping is not a
 * status and stores as its compact JSON text (reported by the parse report,
 * wired by T18).
 */
function parseLifecycleStatus(raw: unknown): WikiFact['lifecycle_status'] {
  if (typeof raw === 'string') {
    if (LIFECYCLE_VALUES.has(raw)) return raw;
    return raw === '' ? 'stable' : raw;
  }
  if (raw === null || raw === undefined) return 'stable';
  if (typeof raw === 'object') return JSON.stringify(raw);
  return String(raw);
}

/** The §A3d/§A3e hand-backs of one concept's frontmatter parse: the verbatim
 *  lines the parser could not represent, and the issues that say why a key
 *  on the wire never reached `frontmatter`. */
interface UnparsedFrontmatter {
  raw: Record<string, string>;
  issues: FrontmatterIssue[];
}

/** §B8 (refinement 37): true when the wire carried `key` but the parser could
 *  not read it — the key has an issue entry and no `frontmatter` key (a key
 *  that reached `frontmatter` was read, even one carrying a §A3f raw line).
 *  Absent keys get neither, so they are not unreadable either. */
function isUnreadable(
  frontmatter: OkfFrontmatter,
  issues: FrontmatterIssue[],
  key: string,
): boolean {
  return (
    issues.some((i) => i.key === key) &&
    !Object.prototype.hasOwnProperty.call(frontmatter, key)
  );
}

/**
 * §B8 (refinement 14b): `okf_extra` holds every parsed top-level key the
 * route does not map to a column or family — spec-known keys with no column
 * (`description`, the §10.2 Attested Computation keys) included — plus the
 * two reserved slots:
 * - `x-llm-wiki-raw`: the verbatim lines the parser handed back for unmapped
 *   keys (§A3d hand-backs, and §A3f inexact plain scalars — §A3f keeps the
 *   parsed value AND its line, and for an unmapped key the raw line carries
 *   the value, so the line rides the slot and the rounded parsed value is
 *   suppressed; a mapped key keeps its parsed value and its line never rides
 *   the slot, per §A3f's mapped/unmapped split).
 * - `generated`: unknown nested keys of a parsed `generated` mapping, with
 *   `by`/`at` excluded (`generated_by` is a scalar column with nowhere else
 *   to carry them; a `generated` the parser read as a non-mapping is a
 *   wrong_type drop, reported by T18, and stores no slot).
 * A wire key literally named `x-llm-wiki-raw` is never stored as an extra —
 * dropped and reported (§B13, T18). Returns undefined when there is nothing
 * to store: absent stays absent, no null placeholder.
 */
function extractOkfExtra(
  mapped: ReadonlySet<string>,
  frontmatter: OkfFrontmatter,
  unparsed: UnparsedFrontmatter,
): Record<string, unknown> | undefined {
  const extras: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(frontmatter)) {
    if (mapped.has(key) || key === RAW_SLOT_KEY) continue;
    // §A3f: a key whose verbatim line the parser kept carries its value in
    // the line, not in the rounded parsed value — suppressed here, the line
    // rides the slot below. Mapped keys were already skipped above (§A3f's
    // mapped half keeps the parsed value).
    if (Object.prototype.hasOwnProperty.call(unparsed.raw, key)) continue;
    extras[key] = value;
  }
  const rawSlot: Record<string, string> = {};
  for (const [key, lines] of Object.entries(unparsed.raw)) {
    // §A3d hand-backs and §A3f inexact scalars alike: every UNMAPPED key the
    // parser kept a line for rides the slot. (A key parsed without a raw
    // line never enters this loop; a mapped key's §A3f line is excluded by
    // the mapped skip — its parsed value feeds the column.)
    if (mapped.has(key) || key === RAW_SLOT_KEY) continue;
    rawSlot[key] = lines;
  }
  if (Object.keys(rawSlot).length > 0) extras[RAW_SLOT_KEY] = rawSlot;
  const generated = (frontmatter as Record<string, unknown>).generated;
  if (generated !== null && typeof generated === 'object' && !Array.isArray(generated)) {
    const nested: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(generated as Record<string, unknown>)) {
      if (k === 'by' || k === 'at') continue;
      nested[k] = v;
    }
    if (Object.keys(nested).length > 0) extras.generated = nested;
  }
  return Object.keys(extras).length > 0 ? extras : undefined;
}

/** §B13 (refinement 40): the `skippedFiles` cap — at most this many entries
 *  listed; the rest ride `skippedFilesOmitted` as a count. */
const SKIPPED_FILES_CAP = 100;

/**
 * §B13: the droppedValues entries one concept's frontmatter produces, shared
 * by both routes (§B13's report channel, following the `dropped_pointer_values`
 * precedent: paths, keys and reason slugs — never a value). The slugs not
 * pinned verbatim by the spec/brief, chosen here and pinned by tests:
 * `reserved_key` for the reserved `x-llm-wiki-raw` wire key and `not_scalar`
 * for the §B4 non-scalar `status`.
 *
 * - An unreadable MAPPED key keeps nothing (§B8); a key dropped for an anchor
 *   or alias keeps nothing even unmapped (§A3e — never kept as raw lines).
 *   Both report with the reason the parser's `issues` carry. Every other
 *   unreadable unmapped key rides the raw slot: kept, not a drop.
 * - A non-scalar `status` (§B4): compact JSON text, or nothing at all under
 *   the v0.1 task rule — reported either way, including the empty list the
 *   object branch stringifies to `'[]'` (the T10 pin).
 * - `sources` entries ignored for a missing `resource` (§B5) and `verified`
 *   entries without `by`/`at`: one entry per concept, the count in the slug.
 *   The `verified` count is the wire's entry count minus what
 *   `parseVerifiedFlexible` kept, so the kept-shape predicate cannot drift.
 * - Wrong-typed mapped values the route drops whole (`wrong_type`): the
 *   spec's examples — `title`, `usage_window`, `generated`. A non-empty list
 *   `title` and a non-object `usage_window`/`generated` scalar drop; a
 *   `null`, `''` or empty list is absent (§11.2 rule 1), and a `usage_window`
 *   list is stored verbatim — none of those is a drop.
 * - A `generated` mapping with no `by` stores no actor (§B11): reported
 *   `generated_without_by`; a non-mapping `generated` is `wrong_type`.
 */
function reportDroppedValues(
  mapped: ReadonlySet<string>,
  filePath: string,
  frontmatter: OkfFrontmatter,
  unparsed: UnparsedFrontmatter,
  droppedValues: Array<{ path: string; key: string; reason: string }>,
): void {
  for (const issue of unparsed.issues) {
    if (issue.key === RAW_SLOT_KEY) continue; // reported as reserved below
    // Report only what was actually not kept, mirroring `isUnreadable`'s
    // belt-and-suspenders: a mapped key with no parsed value and no raw
    // lines keeps nothing; an anchor- or alias-rejected key keeps nothing
    // even unmapped (§A3e); an unmapped key whose lines ride the raw slot
    // is kept, not a drop.
    if (Object.prototype.hasOwnProperty.call(frontmatter, issue.key)) continue;
    if (issue.reason !== 'anchor_or_alias' && !mapped.has(issue.key)) continue;
    if (issue.reason === 'anchor_or_alias' && Object.prototype.hasOwnProperty.call(unparsed.raw, issue.key)) continue;
    droppedValues.push({ path: filePath, key: issue.key, reason: issue.reason });
  }
  // The reserved slot's own name on the wire — parsed or handed back raw —
  // is never stored as an extra (§B8).
  if (
    Object.prototype.hasOwnProperty.call(frontmatter, RAW_SLOT_KEY) ||
    Object.prototype.hasOwnProperty.call(unparsed.raw, RAW_SLOT_KEY)
  ) {
    droppedValues.push({ path: filePath, key: RAW_SLOT_KEY, reason: 'reserved_key' });
  }
  // §B4: a list or mapping is not a status.
  const statusRaw = (frontmatter as Record<string, unknown>).status;
  if (statusRaw !== null && statusRaw !== undefined && typeof statusRaw === 'object') {
    droppedValues.push({ path: filePath, key: 'status', reason: 'not_scalar' });
  }
  // §B5: entries ignored for a missing `resource`.
  const { ignored } = parseSourcesFlexible((frontmatter as Record<string, unknown>).sources);
  if (ignored > 0) {
    droppedValues.push({ path: filePath, key: 'sources', reason: `sources_entry_invalid:${ignored}` });
  }
  // `verified` entries without `by`/`at`: counted against the kept result.
  const rawVerified = (frontmatter as Record<string, unknown>).verified;
  const verifiedTotal = Array.isArray(rawVerified)
    ? rawVerified.length
    : rawVerified !== null && typeof rawVerified === 'object'
      ? 1
      : 0;
  const verifiedInvalid = verifiedTotal - parseVerifiedFlexible(rawVerified).length;
  if (verifiedInvalid > 0) {
    droppedValues.push({ path: filePath, key: 'verified', reason: `verified_entry_invalid:${verifiedInvalid}` });
  }
  // Wrong-typed values the route drops whole.
  const title = (frontmatter as Record<string, unknown>).title;
  if (title !== null && title !== undefined && typeof title !== 'string' && !(Array.isArray(title) && title.length === 0)) {
    droppedValues.push({ path: filePath, key: 'title', reason: 'wrong_type' });
  }
  const usageWindow = (frontmatter as Record<string, unknown>).usage_window;
  if (usageWindow !== null && usageWindow !== undefined && usageWindow !== '' && typeof usageWindow !== 'object') {
    droppedValues.push({ path: filePath, key: 'usage_window', reason: 'wrong_type' });
  }
  const generated = (frontmatter as Record<string, unknown>).generated;
  if (generated !== null && generated !== undefined && !(Array.isArray(generated) && generated.length === 0)) {
    if (typeof generated !== 'object' || Array.isArray(generated)) {
      droppedValues.push({ path: filePath, key: 'generated', reason: 'wrong_type' });
    } else if ((generated as Record<string, unknown>).by == null) {
      droppedValues.push({ path: filePath, key: 'generated', reason: 'generated_without_by' });
    }
  }
}

function frontmatterToFact(
  entityId: string,
  id: string,
  frontmatter: OkfFrontmatter,
  body: string,
  now: number,
  droppedPointerValues: Array<{ factId: string; reason: string }>,
  isV3Bundle: boolean,
  unparsed: UnparsedFrontmatter,
  filePath: string,
  droppedValues: Array<{ path: string; key: string; reason: string }>,
  bundleRootPathToId: Map<string, string>,
): WikiFact {
  // §B13: the shared droppedValues checks run on both routes; the fact route
  // adds its projection key below.
  reportDroppedValues(FACT_MAPPED, filePath, frontmatter, unparsed, droppedValues);
  // §B9: the projection key is mapped (never an extra). Its restore — wire
  // `deprecated` + a non-empty string on a v0.3 bundle — reads the stored
  // lifecycle back (§B4's rules); any other wire status wins and the key is
  // ignored (someone edited the status after export), and a value that is
  // not a non-empty string projects nothing to restore. Every case where
  // the rule does not apply — ≤0.2 bundles included — is reported.
  const hasLifecycleKey = Object.prototype.hasOwnProperty.call(frontmatter, 'x-llm-wiki-lifecycle');
  const lifecycleKeyValue = (frontmatter as Record<string, unknown>)['x-llm-wiki-lifecycle'];
  const restoreLifecycle =
    hasLifecycleKey &&
    isV3Bundle &&
    typeof lifecycleKeyValue === 'string' &&
    lifecycleKeyValue !== '' &&
    parseLifecycleStatus((frontmatter as Record<string, unknown>).status) === 'deprecated';
  if (hasLifecycleKey && !restoreLifecycle) {
    droppedValues.push({ path: filePath, key: 'x-llm-wiki-lifecycle', reason: 'not_applicable' });
  }
  const created_at = parseFrontmatterTimestamp(frontmatter.created_at, now);
  // Precedence (spec §2.4): v0.2 `generated.at` -> v0.1 `timestamp` -> legacy
  // `updated_at` -> `now` — the first usable value wins (the previous order
  // swapped `updated_at` ahead of the other two, so a present-but-finite
  // `updated_at` clobbered `generated.at`). §B11 (refinement 24):
  // `generated.at` parses through §5's `parseOkfTimestamp`, so an offset-less
  // date-time (§13.2-invalid) and other unparseable values are NOT used and
  // the fallback applies with the same result on every host (`Date.parse`
  // would read an offset-less value in the importing machine's time zone).
  // The legacy keys keep `parseFrontmatterTimestamp`; with `by` and no usable
  // `at` the actor is kept while the chain runs `timestamp` -> legacy
  // `updated_at` -> import time (refinement 18).
  const generatedAt = parseOkfTimestamp((frontmatter as any).generated?.at);
  const updated_at =
    generatedAt ??
    parseFrontmatterTimestamp(
      frontmatter.timestamp,
      parseFrontmatterTimestamp(frontmatter.updated_at, now),
    );

  const verified: OkfVerified = parseVerifiedFlexible((frontmatter as any).verified);
  const rawSources = (frontmatter as any).sources;
  // §B8 (refinement 37): a `sources` the parser could not read counts as
  // present for the Citations rule — the wire declared provenance, so the
  // §13.1 fallback must not synthesize behind its back.
  const hasSourcesKey = rawSources !== undefined || isUnreadable(frontmatter, unparsed.issues, 'sources');
  // §B5 sources side: the §A4 flexible parse. A bare mapping is the one item
  // (§11.2 rule 2); an entry that is not a mapping with a non-empty string
  // `resource` is ignored — counted `sources_entry_invalid:<n>` in the parse
  // report (§B13, wired by T18) — and never cast into okf_sources. Applies
  // to every bundle version.
  const { sources } = parseSourcesFlexible(rawSources);
  const usageWindow = (frontmatter as any).usage_window && typeof (frontmatter as any).usage_window === 'object'
    ? (frontmatter as any).usage_window as { from: string; to: string }
    : null;
  const lastV = latestVerified(verified, now);
  // §B8 (refinement 37): a `status` the parser could not read stores the
  // unknown string `unreadable` — not `stable` (§5.4); §B4's reads treat it
  // as any unknown status (excludeDrafts / lint().unknownStatus included).
  // §B9: the projection key's restore (above) takes precedence when it
  // applies — the wire `deprecated` was the export projection, the stored
  // value rides again.
  const lifecycle_status = isUnreadable(frontmatter, unparsed.issues, 'status')
    ? 'unreadable'
    : restoreLifecycle
      ? parseLifecycleStatus(lifecycleKeyValue) // §B4: a non-empty string stores verbatim
      : parseLifecycleStatus((frontmatter as any).status);
  const { stale_after, stale_after_raw } = parseStaleAfterPair(
    (frontmatter as any).stale_after,
    isUnreadable(frontmatter, unparsed.issues, 'stale_after'),
  );
  const generated_by = (frontmatter as any).generated?.by ?? null;
  // §B8: the unmapped passthrough plus the two reserved slots (undefined —
  // not null — when the concept carries nothing unmapped).
  const okf_extra = extractOkfExtra(FACT_MAPPED, frontmatter, unparsed);

  // Spec §13.1 fallback (applies to v0.1, profile-0, AND v0.2 paths): body
  // `# Citations` -> synthetic sources, one entry per URL. The fallback only
  // fires when the `sources` key is ABSENT — a bundle that explicitly declares
  // `sources: []` (an author clearing provenance) MUST NOT have body citations
  // silently synthesized back into it. `hasSourcesKey` distinguishes absent
  // from explicitly-empty; a `sources` the frontmatter parser could not read
  // also counts as present — `hasSourcesKey` ORs in the parser-issue signal
  // above (§B8, refinement 37). And it is gated to bundles declaring
  // 0.2-or-earlier or no version (refinement 50): upstream §12.1 lists the
  // fallback among the rules for earlier bundles, so a v0.3 bundle never
  // synthesizes.
  if (!hasSourcesKey && !isV3Bundle) {
    const urls = parseCitationsList(body);
    for (const url of urls) {
      sources.push({ resource: url });
    }
  }

  return {
    id,
    entity_id: entityId,
    title: typeof frontmatter.title === 'string' ? frontmatter.title : '',
    body,
    tags: parseTagsList(frontmatter.tags),
    confidence: CONFIDENCE_VALUES.has(String(frontmatter.confidence))
      ? (frontmatter.confidence as WikiFact['confidence'])
      : 'tentative',
    source_type: SOURCE_TYPES.has(String(frontmatter.source_type))
      ? (frontmatter.source_type as WikiFact['source_type'])
      : 'user_stated',
    source_hash: typeof frontmatter.source_hash === 'string' ? frontmatter.source_hash : null,
    source_ref: typeof frontmatter.resource === 'string' ? frontmatter.resource : null,
    created_at,
    updated_at,
    last_accessed_at:
      frontmatter.last_accessed_at != null
        ? parseFrontmatterTimestamp(frontmatter.last_accessed_at, now)
        : null,
    access_count: typeof frontmatter.access_count === 'number' && Number.isFinite(frontmatter.access_count)
      ? frontmatter.access_count
      : 0,
    deleted_at:
      frontmatter.deleted_at != null ? parseFrontmatterTimestamp(frontmatter.deleted_at, 0) : null,
    okf_type: frontmatter.type,
    // OKF v0.2
    lifecycle_status,
    stale_after,
    // OKF v0.3 §B3: the sibling raw slot of the pair above — verbatim wire
    // text when the value would not parse, NULL when it did (or was absent).
    stale_after_raw,
    generated_by,
    okf_sources: sources,
    okf_verified: verified,
    okf_usage_window: usageWindow,
    last_verified_at: lastV?.at ?? null,
    last_verified_by: lastV?.by ?? null,
    ...(okf_extra ? { okf_extra } : {}),
    ...optionalEpoch('valid_from', (frontmatter as any).valid_from),
    ...optionalEpoch('valid_to', (frontmatter as any).valid_to),
    ...(typeof (frontmatter as any).superseded_by === 'string'
      ? {
          superseded_by: resolveSupersededBy(
            (frontmatter as any).superseded_by as string,
            filePath,
            isV3Bundle,
            bundleRootPathToId,
          ),
        }
      : {}),
    ...optionalEpoch('superseded_at', (frontmatter as any).superseded_at),
    ...optionalEpoch('prior_valid_to', (frontmatter as any).prior_valid_to),
    // Source pointer (specs/source-pointers §Export, import, and OKF): the
    // parse path has no diagnostic channel, so it reports through the result.
    // ABSENT key → the property is omitted (not null), so the import
    // presence guard survives the parse. Malformed → the property is omitted
    // AND the drop is reported as entry id + reason slug — never the raw
    // value, which can carry quote text.
    ...(() => {
      const raw = (frontmatter as any).source_pointer;
      if (raw === undefined) return {};
      const v = validateSourcePointerValue(raw);
      if (v === undefined) {
        droppedPointerValues.push({ factId: id, reason: 'malformed' });
        return {};
      }
      return { source_pointer: v };
    })(),
    // derived_events (specs/inplace-update-provenance §5): a well-formed list
    // is restored; absent or empty omits the property (import presence rule);
    // malformed omits it AND is reported by id + slug, never the raw value.
    ...(() => {
      const raw = (frontmatter as any).derived_events;
      if (raw === undefined) return {};
      const v = validateDerivedEventsValue(raw);
      if (v === undefined) {
        droppedPointerValues.push({ factId: id, reason: 'derived_events_malformed' });
        return {};
      }
      return v ? { derived_events: v } : {};
    })(),
  };
}

/** Temporal epoch-ms frontmatter keys (spec 2026-09-29 §10.9): keep only finite,
 * non-negative numbers; anything else means "absent" and the key stays off. */
function optionalEpoch<K extends string>(key: K, v: unknown): Partial<Record<K, number>> {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? ({ [key]: Math.trunc(v) } as Record<K, number>) : {};
}

function frontmatterToTask(
  entityId: string,
  id: string,
  frontmatter: OkfFrontmatter,
  now: number,
  // Treat profile-1 explicit and version-only legacy the same: in both cases
  // `status` on the wire is the v0.1 execution state. Profile-2 (and unknown
  // profile with okf_version 0.2) uses the v0.2 rename rule.
  usesV1StatusRule: boolean,
  unparsed: UnparsedFrontmatter,
  filePath: string,
  droppedValues: Array<{ path: string; key: string; reason: string }>,
): WikiTask {
  // §B13: the shared droppedValues checks (symmetric with the fact route).
  reportDroppedValues(TASK_MAPPED, filePath, frontmatter, unparsed, droppedValues);
  const created_at = parseFrontmatterTimestamp(frontmatter.created_at, now);
  // Precedence (spec §2.4, §B11 refinements 18/24) — same chain as
  // frontmatterToFact: `generated.at` through §5's `parseOkfTimestamp`, then
  // `timestamp` -> legacy `updated_at` -> `now` on the legacy parse.
  const generatedAt = parseOkfTimestamp((frontmatter as any).generated?.at);
  const updated_at =
    generatedAt ??
    parseFrontmatterTimestamp(
      frontmatter.timestamp,
      parseFrontmatterTimestamp(frontmatter.updated_at, now),
    );

  const verified: OkfVerified = parseVerifiedFlexible((frontmatter as any).verified);
  // §B5, symmetric with the fact route: the §A4 flexible parse on the task
  // route too — a bare mapping is one source; entries without a mapping +
  // string `resource` shape are ignored (counted for the §B13 report, wired
  // by T18) and never cast into okf_sources.
  const { sources } = parseSourcesFlexible((frontmatter as any).sources);
  const usageWindow = (frontmatter as any).usage_window && typeof (frontmatter as any).usage_window === 'object'
    ? (frontmatter as any).usage_window as { from: string; to: string }
    : null;
  const lastV = latestVerified(verified, now);
  const lifecycleRaw = (frontmatter as any).status;
  const executionRaw = (frontmatter as any).execution_status;
  // Task lifecycle (specs/okf-v03 §B4, refinement 34):
  // - v0.1 rule: the wire `status` is the execution state — nothing from that
  //   key is stored as a lifecycle, so the lifecycle is `stable`.
  // - v0.2/v0.3 route: when today's fallback reads the wire `status` as the
  //   execution state (`execution_status` absent or not an execution value +
  //   an execution-valued `status`), the lifecycle is `stable` too; any other
  //   out-of-vocabulary value is stored raw (parseLifecycleStatus).
  // String-and-membership, never String() coercion (review 2026-12-04):
  // String(['done']) === 'done', so an array passed the old guard and was
  // then assigned whole — an array riding `task.status`.
  const isExecutionStatus = (v: unknown): v is WikiTask['status'] =>
    typeof v === 'string' && TASK_STATUSES.has(v);
  const executionFromWire =
    !isExecutionStatus(executionRaw) && isExecutionStatus(lifecycleRaw);
  // §B8 (refinement 37): a `status` the parser could not read stores the
  // unknown string `unreadable` — not `stable` (§5.4). Under the v0.1 rule
  // the wire `status` is never a lifecycle value at all (refinement 34), so
  // the lifecycle stays `stable` there even when the wire value is
  // unreadable.
  const lifecycle_status: WikiTask['lifecycle_status'] =
    usesV1StatusRule || executionFromWire
      ? 'stable'
      : isUnreadable(frontmatter, unparsed.issues, 'status')
        ? 'unreadable'
        : parseLifecycleStatus(lifecycleRaw);
  // stale_after is symmetric with facts (spec §2.5) — the §B3 pair parse,
  // not hardcoded to null.
  const { stale_after, stale_after_raw } = parseStaleAfterPair(
    (frontmatter as any).stale_after,
    isUnreadable(frontmatter, unparsed.issues, 'stale_after'),
  );
  // §B8: the unmapped passthrough plus the two reserved slots (undefined —
  // not null — when the concept carries nothing unmapped).
  const okf_extra = extractOkfExtra(TASK_MAPPED, frontmatter, unparsed);

  // Execution rename rule (spec §2.3, lifecycle per §B4 above):
  // - v0.1 / profile 0: wire `status` = execution -> `task.status`.
  //   Profile-1 bundles are explicit about being v0.1 (`profile: llm-wiki/1`);
  //   profile-0 (no profile key, `okf_version: 0.1`) is the version-only
  //   fallback; both MUST use the v0.1 rule.
  // - v0.2: wire `execution_status` = execution -> `task.status`; an absent
  //   or non-execution value falls back to an execution-valued wire `status`.
  let executionState: WikiTask['status'];
  if (usesV1StatusRule) {
    executionState = isExecutionStatus(lifecycleRaw)
      ? lifecycleRaw : 'pending';
  } else {
    // v0.2 (or unknown profile — best-effort per spec §6 "profile key unknown").
    executionState = isExecutionStatus(executionRaw)
      ? executionRaw
      : isExecutionStatus(lifecycleRaw)
        ? lifecycleRaw
        : 'pending';
  }

  return {
    id,
    entity_id: entityId,
    description: typeof frontmatter.title === 'string' ? frontmatter.title : '',
    status: executionState,
    priority: typeof frontmatter.priority === 'number' && Number.isFinite(frontmatter.priority)
      ? frontmatter.priority
      : 0,
    created_at,
    updated_at,
    resolved_at:
      frontmatter.resolved_at != null
        ? parseFrontmatterTimestamp(frontmatter.resolved_at, now)
        : null,
    deleted_at:
      frontmatter.deleted_at != null ? parseFrontmatterTimestamp(frontmatter.deleted_at, 0) : null,
    okf_type: frontmatter.type,
    // OKF v0.2
    lifecycle_status,
    stale_after,
    // OKF v0.3 §B3: symmetric with facts — verbatim wire text when the value
    // would not parse, NULL when it did (or was absent).
    stale_after_raw,
    generated_by: (frontmatter as any).generated?.by ?? null,
    okf_sources: sources,
    okf_verified: verified,
    okf_usage_window: usageWindow,
    last_verified_at: lastV?.at ?? null,
    last_verified_by: lastV?.by ?? null,
    ...(okf_extra ? { okf_extra } : {}),
  };
}

function findLogMdPath(files: OkfFile[]): string | undefined {
  return files.find(f => f.path.endsWith('/log.md') || f.path === 'log.md')?.path;
}

function extractEdgesFromLinks(
  filePath: string,
  resolvedId: string,
  links: Array<{ text: string; path: string }>,
  pathToResolvedId: Map<string, string>,
  bundleRootPathToId: Map<string, string>,
  entityId: string,
  now: number,
  seenEdges: Set<string>,
  edges: WikiEdge[],
  isV3Bundle: boolean,
): void {
  for (const link of links) {
    const strippedPath = stripLinkSuffix(decodeLinkPath(link.path));
    const resolvedTargetPath = resolveRelativePath(filePath, strippedPath);
    if (isStructuralPath(strippedPath) || isStructuralPath(resolvedTargetPath)) continue;
    // §B2 (refinement 14f): a v0.3 bundle resolves only the two §6 forms —
    // the `/`-rooted exact bundle-root lookup and file-directory resolution —
    // with every legacy pre-match (direct full-path/`./`/entity-relative
    // alias lookup, the §12.1 bundle-root fallback) gated off. Bundles that
    // declare 0.2-or-earlier or no version keep today's order and results
    // byte-identical.
    const targetId = isV3Bundle
      ? bundleRootPathToId.get(strictTargetPath(filePath, strippedPath))
      : (lookupResolvedId(pathToResolvedId, strippedPath) ??
        lookupResolvedId(pathToResolvedId, resolvedTargetPath));
    if (!targetId) continue;
    const edgeKey = `${resolvedId}\u0000${targetId}\u0000${link.text}`;
    if (seenEdges.has(edgeKey)) continue;
    seenEdges.add(edgeKey);
    edges.push({
      id: generateId(),
      entity_id: entityId,
      source_id: resolvedId,
      target_id: targetId,
      edge_type: link.text,
      created_at: now,
    });
  }
}

/** §B1: versions compare as `<major>.<minor>` integers; a value that is not
 *  of that form counts as no version, which is how it is read today. */
function parseOkfVersionInts(raw: unknown): { major: number; minor: number } | undefined {
  if (typeof raw !== 'string') return undefined;
  const m = /^(\d+)\.(\d+)$/.exec(raw);
  if (!m) return undefined;
  return { major: Number(m[1]), minor: Number(m[2]) };
}

function isVersion(
  v: { major: number; minor: number } | undefined,
  major: number,
  minor: number,
): boolean {
  return v !== undefined && v.major === major && v.minor === minor;
}

function versionAtLeast(
  v: { major: number; minor: number } | undefined,
  major: number,
  minor: number,
): boolean {
  return v !== undefined && (v.major > major || (v.major === major && v.minor >= minor));
}

/** How `parseOkfBundle` classifies a bundle (spec §B1). */
export interface OkfBundleLayout {
  /** Explicit `profile: llm-wiki/N` — a known profile keeps its exact current path. */
  isProfile1: boolean;
  isProfile2: boolean;
  isProfile3: boolean;
  /** Version-only v0.1 (`profile` undefined, version 0.1). */
  isLegacyV1: boolean;
  isVersionOnlyV2: boolean;
  /** Unknown profile + version 0.2 — best-effort v0.2 read (profile §6 "profile key unknown"). */
  isUnknownProfileV2: boolean;
  isVersionOnlyV3: boolean;
  /** Unknown profile + version 0.3-or-above — best-effort v0.3 read (§B1, §12). */
  isUnknownProfileV3: boolean;
  /** Any of the three 0.3 branches; a declared version above 0.3 is included,
   *  best-effort (§12). The v0.3-only gates — strict path resolution (§B2),
   *  the type-less skip (§B6) and the `x-llm-wiki-lifecycle` restore (§B9) —
   *  hang off this; the §13.1 Citations synthesis is skipped for any
   *  `isV3Bundle` bundle (`!hasSourcesKey && !isV3Bundle`), including explicit
   *  `llm-wiki/3` declaring ≤0.2; §B5's tags/sources fixes apply to every
   *  version. */
  isV3Bundle: boolean;
  /** Entity summary is a profile >= 1 feature (profile §4.8). */
  summaryEligible: boolean;
}

/** §B1 detection. Branch conditions mirror the v0.2 set for 0.3: an explicit
 *  `profile: 'llm-wiki/3'`, version-only 0.3, and unknown profile with version
 *  0.3 (best-effort). A declared version above 0.3 that this consumer does not
 *  know (e.g. `0.4`) is read as a v0.3 bundle, best-effort; a non-conforming
 *  value counts as no version. Every ≤0.2 branch keeps its exact current
 *  condition (integer comparison is equality-preserving for the canonical
 *  `0.1`/`0.2` spellings). */
export function detectOkfBundleLayout(meta: {
  okf_version?: string;
  profile?: string;
}): OkfBundleLayout {
  const profile = meta.profile;
  const version = parseOkfVersionInts(meta.okf_version);
  const isProfile1 = profile === 'llm-wiki/1';
  const isProfile2 = profile === 'llm-wiki/2';
  const isProfile3 = profile === 'llm-wiki/3';
  const isLegacyV1 = profile === undefined && isVersion(version, 0, 1);
  const isVersionOnlyV2 = profile === undefined && isVersion(version, 0, 2);
  const isUnknownProfileV2 =
    profile !== undefined && !isProfile1 && !isProfile2 && !isProfile3 && isVersion(version, 0, 2);
  const isVersionOnlyV3 = profile === undefined && versionAtLeast(version, 0, 3);
  const isUnknownProfileV3 =
    profile !== undefined &&
    !isProfile1 &&
    !isProfile2 &&
    !isProfile3 &&
    versionAtLeast(version, 0, 3);
  const isV3Bundle = isProfile3 || isVersionOnlyV3 || isUnknownProfileV3;
  const summaryEligible =
    isProfile1 ||
    isProfile2 ||
    isLegacyV1 ||
    isVersionOnlyV2 ||
    isUnknownProfileV2 ||
    isV3Bundle;
  return {
    isProfile1,
    isProfile2,
    isProfile3,
    isLegacyV1,
    isVersionOnlyV2,
    isUnknownProfileV2,
    isVersionOnlyV3,
    isUnknownProfileV3,
    isV3Bundle,
    summaryEligible,
  };
}

export function parseOkfBundle(
  entityId: string,
  files: OkfFile[],
  options?: OkfImportOptions,
): MemoryDump {
  const now = Date.now();
  const normalizeOkfPath = (p: string) => p.replace(/^\.\//, '').replace(/\\/g, '/');

  const normalizedFiles = files.map(f => ({ ...f, path: normalizeOkfPath(f.path) }));

  const allowlistedFiles = normalizedFiles.filter(f => isAllowedOkfPath(f.path));

  // §B13 (refinement 40): a file outside the allow-list imports as nothing
  // today — the whole of a foreign bundle without a word. Listed instead
  // (paths as normalized, matching what `isAllowedOkfPath` judged).
  const skippedFiles: Array<{ path: string; reason: string }> = [];
  for (const f of normalizedFiles) {
    if (!isAllowedOkfPath(f.path)) skippedFiles.push({ path: f.path, reason: 'path_not_allowed' });
  }

  const entityDirs = new Set(
    allowlistedFiles
      .map(f => /^entities\/([^/]+)\//.exec(f.path)?.[1])
      .filter((dir): dir is string => !!dir),
  );
  if (entityDirs.size > 1) {
    throw new Error(
      `parseOkfBundle: expected a single-entity bundle for "${entityId}", found entities: ${Array.from(entityDirs).join(', ')}`,
    );
  }
  const entityDir = entityDirs.values().next().value ?? entityId;
  const entityPrefix = `entities/${entityDir}/`;

  const allowedFiles = allowlistedFiles.filter(
    f => f.path === 'index.md' || f.path.startsWith(entityPrefix),
  );
  const rootIndex = allowedFiles.find(f => f.path === 'index.md');
  // T6 widened parseRootIndexMd's return (§A5); the no-index fallback reads
  // only the two optional detection keys.
  const profileMeta: Partial<ParsedRootIndexMd> = rootIndex ? parseRootIndexMd(rootIndex.content) : {};
  const okfVersion = profileMeta.okf_version;
  const profile = profileMeta.profile;
  // §B1 detection: the ≤0.2 branches keep their exact current conditions; the
  // 0.3 branches mirror the v0.2 set (explicit `llm-wiki/3`, version-only,
  // unknown-profile best-effort), and a declared version above 0.3 reads as
  // v0.3 best-effort (§12). The v0.3-only gates — strict path resolution
  // (§B2), the type-less skip (§B6) and the `x-llm-wiki-lifecycle` restore
  // (§B9) — hang off `isV3Bundle`; the §13.1 Citations synthesis is skipped
  // for any `isV3Bundle` bundle (`!hasSourcesKey && !isV3Bundle`), including
  // explicit `llm-wiki/3` declaring ≤0.2; §B5's tags/sources fixes apply to
  // every version.
  const { isProfile1, isProfile2, isLegacyV1, isV3Bundle, summaryEligible } = detectOkfBundleLayout(profileMeta);

  // §B13: the droppedValues accumulator, keyed by bundle path — covers the
  // root `index.md` too: an anchor- or alias-rejected root key is dropped
  // outright there (§A5, never kept as raw lines); every other unreadable
  // root key rides `metadata["x-llm-wiki-raw"]`, kept, not a drop.
  const droppedValues: Array<{ path: string; key: string; reason: string }> = [];
  if (rootIndex) {
    for (const issue of profileMeta.issues ?? []) {
      if (issue.reason === 'anchor_or_alias') {
        droppedValues.push({ path: rootIndex.path, key: issue.key, reason: issue.reason });
      }
    }
    // §B13: the reserved raw-slot wire key is reported on the root index too
    // — the per-concept helper checks it (reportDroppedValues). The wire test
    // is issues-and-raw, never the derived `metadata` slot (review T4-R1 m1):
    // `parseRootIndexMd` itself populates that slot from every raw handback
    // (a folded `description`, an inexact scalar), which is not a wire key.
    if (
      profileMeta.issues?.some((issue) => issue.key === RAW_SLOT_KEY && issue.reason === 'reserved_key') ||
      Object.prototype.hasOwnProperty.call(profileMeta.raw, RAW_SLOT_KEY)
    ) {
      droppedValues.push({ path: rootIndex.path, key: RAW_SLOT_KEY, reason: 'reserved_key' });
    }
  }

  // §B6 (refinement 21): in a v0.3 bundle a `.md` file under `facts/` or
  // `tasks/` whose type is absent or empty is not a concept — skipped in both
  // passes and reported (`no_type`). The parser synthesizes `type: ''` for a
  // file with no usable type (no key, an empty one, or a non-string value),
  // so the explicit test covers absent and empty alike. A bundle declaring
  // ≤0.2 or no version keeps today's behavior: the file imports with
  // `okf_type: ''`.
  const isTypeLessConcept = (filePath: string, type: unknown): boolean =>
    isV3Bundle &&
    (filePath.includes('/facts/') || filePath.includes('/tasks/')) &&
    (type === undefined || type === '');

  let entitySummary: string | undefined;
  const entityIndex = allowedFiles.find(f => f.path === `${entityPrefix}index.md`);
  if (summaryEligible && entityIndex) {
    const summary = parseEntityIndexMd(entityIndex.content).summary;
    entitySummary = summary || undefined;
  }

  const pathToResolvedId = new Map<string, string>();
  // §B2: canonical bundle-root paths only — no addPathAliases aliases — so
  // the strict `/`-rooted lookups (and the ≤0.2 log-link pre-lookup) can
  // never hit an entity-relative alias (refinement 25: `/facts/x.md` never
  // names `entities/demo/facts/x.md`).
  const bundleRootPathToId = new Map<string, string>();

  for (const file of allowedFiles) {
    if (!isConceptFile(file.path)) continue;
    const { frontmatter } = parseConcept(file.content);
    // §B6: the type-less skip runs first — the alias pass must not register
    // the file, so no link resolves to it (reported once, here).
    if (isTypeLessConcept(file.path, frontmatter.type)) {
      skippedFiles.push({ path: file.path, reason: 'no_type' });
      continue;
    }
    const route = resolveRoute(file.path, frontmatter.type ?? '', options);
    if (route === 'ignore') continue;
    const resolvedId =
      typeof frontmatter.id === 'string' && frontmatter.id ? frontmatter.id : basenameMd(file.path);
    addPathAliases(pathToResolvedId, file.path, resolvedId);
    bundleRootPathToId.set(file.path, resolvedId);
  }

  const facts: WikiFact[] = [];
  const tasks: WikiTask[] = [];
  // Source-pointer parse report (specs/source-pointers): present on the
  // returned MemoryDump only when a malformed `source_pointer` was dropped.
  const droppedPointerValues: Array<{ factId: string; reason: string }> = [];
  const edges: WikiEdge[] = [];
  let logContent: string | null = null;
  const logMdPath = findLogMdPath(allowedFiles);

  for (const file of allowedFiles) {
    if (file.path.endsWith('/log.md') || file.path === 'log.md') {
      logContent = file.content;
      continue;
    }
    if (!isConceptFile(file.path)) continue;

    // §B8: the parser's hand-backs (`raw` lines + `issues`) ride beside the
    // frontmatter into the route builders — the unreadable-key rules and the
    // reserved raw slot read from them.
    const { frontmatter, body, raw: unparsedRaw, issues } = parseConcept(file.content);
    // §B6: the row pass skips the type-less file too (already reported in
    // the alias pass above — one entry per file).
    if (isTypeLessConcept(file.path, frontmatter.type)) continue;
    const route = resolveRoute(file.path, frontmatter.type ?? '', options);
    if (route === 'ignore') continue;

    const resolvedId =
      typeof frontmatter.id === 'string' && frontmatter.id ? frontmatter.id : basenameMd(file.path);

    const { body: storedBody, relatedLinks } = splitRelatedSection(body);
    const edgeLinks = (isProfile1 || isLegacyV1)
      ? relatedLinks
      : [...relatedLinks, ...extractMarkdownLinks(storedBody)];

    // Task status rename rule (spec §2.3) — v0.1 wire uses `status` as
    // execution state; v0.2 wire uses `status` as lifecycle and adds
    // `execution_status`. The flag we pass below is true when we are NOT
    // reading this task as a v0.2-style bundle.
    const usesV1StatusRule = isProfile1 || isLegacyV1 || (profile === undefined && okfVersion === undefined);

    if (route === 'fact') {
      facts.push(
        frontmatterToFact(entityId, resolvedId, frontmatter, storedBody, now, droppedPointerValues, isV3Bundle, {
          raw: unparsedRaw,
          issues,
        }, file.path, droppedValues, bundleRootPathToId),
      );
    } else {
      tasks.push(
        frontmatterToTask(entityId, resolvedId, frontmatter, now, usesV1StatusRule, {
          raw: unparsedRaw,
          issues,
        }, file.path, droppedValues),
      );
    }

    const seenEdges = new Set<string>();
    extractEdgesFromLinks(
      file.path,
      resolvedId,
      edgeLinks,
      pathToResolvedId,
      bundleRootPathToId,
      entityId,
      now,
      seenEdges,
      edges,
      isV3Bundle,
    );
  }

  const events: WikiEvent[] = [];
  if (logContent != null) {
    // Id-less lines get a derived id after the whole log is read, so explicit ids
    // anywhere in the file are known first (spec import-followups §3.2).
    const pending: Array<{ index: number; date: string }> = [];
    const logPath = logMdPath ?? `entities/${entityId}/log.md`;
    for (const entry of parseLogMd(logContent)) {
      const { text, eventId } = parseEventIdComment(entry.text);
      const parsed = parseLogEntryText(text);
      if (!parsed) continue;
      let related_entry_id: string | null = null;
      if (parsed.linkPath) {
        const strippedLink = stripLinkSuffix(decodeLinkPath(parsed.linkPath));
        let targetPath: string;
        if (isV3Bundle) {
          // §B2 (refinement 25): the log link resolves by the same strict
          // rule as the edge builder — `/` form is the bundle root, bare is
          // log-directory-relative; `/facts/x.md` names nothing.
          targetPath = strictTargetPath(logPath, strippedLink);
        } else if (
          strippedLink.startsWith('/') &&
          bundleRootPathToId.has(strippedLink.slice(1))
        ) {
          // §B2 (refinement 41): on a bundle declaring 0.2-or-earlier or no
          // version, a `/`-prefixed log link gains the exact bundle-root
          // pre-lookup; when it misses, today's resolution runs below, so
          // `/facts/x.md` keeps resolving there.
          targetPath = strippedLink.slice(1);
        } else {
          targetPath = resolveRelativePath(logPath, strippedLink);
        }
        // The log caller's facts-only filter stays.
        if (!isStructuralPath(targetPath) && targetPath.includes('/facts/')) {
          related_entry_id = isV3Bundle
            ? (bundleRootPathToId.get(targetPath) ?? null)
            : (lookupResolvedId(pathToResolvedId, targetPath) ?? null);
        }
      }
      const created_at = new Date(`${entry.date}T00:00:00.000Z`).getTime();
      if (!Number.isFinite(created_at)) continue;

      if (eventId === undefined) pending.push({ index: events.length, date: entry.date });
      events.push({
        id: eventId ?? '',
        entity_id: entityId,
        event_type: parsed.event_type,
        summary: parsed.summary,
        related_entry_id,
        created_at,
      });
    }

    // Occurrence per (day, type, summary); a derived id already taken by an explicit
    // id or an earlier derived id moves to the next occurrence, so no line is dropped.
    const taken = new Set(events.map(e => e.id).filter(id => id !== ''));
    const nextOccurrence = new Map<string, number>();
    for (const { index, date } of pending) {
      const e = events[index];
      // Keyed by the text the hash sees: lone surrogates hash as U+FFFD, so
      // variants that differ only in them share one count (keeps this linear).
      const key = JSON.stringify([date, e.event_type, replaceLoneSurrogates(e.summary)]);
      let occurrence = nextOccurrence.get(key) ?? 0;
      // Hash the shared fields once: explicit ids can take a long line's whole
      // chain of occurrences, and re-hashing the summary per step is quadratic.
      const derive = createEventIdDeriver({ entityId, date, eventType: e.event_type, summary: e.summary });
      let id = derive(occurrence);
      while (taken.has(id)) {
        occurrence += 1;
        id = derive(occurrence);
      }
      taken.add(id);
      nextOccurrence.set(key, occurrence + 1);
      e.id = id;
    }
  }

  // §B13: the parse report rides the result only when it has entries; at
  // most SKIPPED_FILES_CAP files listed, the rest counted.
  const okfParseReport: OkfParseReport = {};
  if (skippedFiles.length > 0) {
    okfParseReport.skippedFiles = skippedFiles.slice(0, SKIPPED_FILES_CAP);
    if (skippedFiles.length > SKIPPED_FILES_CAP) {
      okfParseReport.skippedFilesOmitted = skippedFiles.length - SKIPPED_FILES_CAP;
    }
  }
  if (droppedValues.length > 0) okfParseReport.droppedValues = droppedValues;

  return {
    generatedAt: now,
    entities: {
      // §B7: the root-index metadata record (A5) rides the entity object
      // beside `summary`, so the exportDump/importDump JSON round-trip and
      // the §B7 `{prefix}meta` persistence carry it. Undefined when the
      // bundle has no root index; `{}` when it has one without extra keys.
      [entityId]: {
        facts,
        tasks,
        events,
        edges,
        summary: entitySummary,
        bundleMetadata: profileMeta.metadata,
      },
    },
    ...(droppedPointerValues.length > 0 ? { dropped_pointer_values: droppedPointerValues } : {}),
    ...(okfParseReport.skippedFiles || okfParseReport.droppedValues
      ? { okf_parse_report: okfParseReport }
      : {}),
  };
}
