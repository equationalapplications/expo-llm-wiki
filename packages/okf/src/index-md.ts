import { parseFrontmatter, parseKey, serializeFrontmatter } from './frontmatter';
import type { FrontmatterIssue } from './frontmatter';
import type { OkfFrontmatter, OkfFrontmatterValue, OkfIndexEntry, OkfIndexSection } from './types';

function renderEntry(entry: OkfIndexEntry): string {
  const esc = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]')
      .replace(/\r?\n/g, ' ');

  const title = esc(entry.title);
  const description = entry.description ? esc(entry.description) : undefined;

  return description
    ? `* [${title}](${entry.path}) - ${description}`
    : `* [${title}](${entry.path})`;
}

function renderSections(sections: OkfIndexSection[]): string {
  const lines: string[] = [];
  for (const section of sections) {
    lines.push(`## ${section.heading}`);
    lines.push('');
    for (const entry of section.entries) {
      lines.push(renderEntry(entry));
    }
    lines.push('');
  }
  if (lines.length === 0) return '';
  return lines.join('\n').trimEnd() + '\n';
}

export function buildIndexMd(sections: OkfIndexSection[]): string {
  return renderSections(sections);
}

/**
 * Reserved raw-line slot of the root-index metadata record (§A5): maps the
 * key of a root key handed back unparsed to its verbatim lines, key line
 * included. `x-llm-wiki-*` is this producer's namespace under profile §4.1.
 */
const RAW_SLOT_KEY = 'x-llm-wiki-raw';

/** Options for {@link buildRootIndexMd} (§A5). */
export interface BuildRootIndexMdOptions {
  profile?: string;
  /**
   * Root-index metadata, emitted verbatim after `okf_version` and `profile`.
   * Both of those keys are builder-owned and never taken from this record.
   * The reserved `x-llm-wiki-raw` slot (a `Record<key, lines>`) is written
   * only when `profile` is `llm-wiki/3` — its string entries go out verbatim
   * after the metadata keys — and is stripped on `llm-wiki/1` and `/2`, so it
   * can never serialize as a literal YAML key on older profiles (owner note 1).
   */
  bundleMetadata?: Record<string, OkfFrontmatterValue>;
  /**
   * Verbatim lines handed back by a parse (§A7), written after the metadata
   * keys and before the closing `---`. Callers pass only blocks they stored
   * from a parse.
   */
  rawBlocks?: string[];
}

export function buildRootIndexMd(
  okfVersion: string,
  sections: OkfIndexSection[],
  options?: BuildRootIndexMdOptions,
): string {
  const metadata: Record<string, OkfFrontmatterValue> = {};
  // Builder-owned keys never ride a raw block (review 2026-12-04): a verbatim
  // `okf_version: 0.20` line in a caller-supplied raw block would emit beside
  // the owned `okf_version` we write below, and a re-read takes the later
  // line. Genuine raw metadata (a folded `description`, …) is untouched.
  // The grammar binds `key:` with no space too (`okf_version:"9"`) and a
  // bare `okf_version:` at end of line (review T4-R1 m6), so the key match
  // accepts both. Applied to caller `rawBlocks` as well as slot entries.
  const OWNED_RAW_KEYS = new Set(['okf_version', 'profile', RAW_SLOT_KEY]);
  // Decode the key with the parser's own normalizer (review CodeRabbit
  // round 3 — `"x\u002dcount"` decodes to `x-count`): the raw block's key
  // claim must match the parsed metadata key, or a verbatim line and its
  // structured copy both emit.
  const rawBlockKeyOf = (lines: string): string | undefined => {
    const first = lines.slice(0, lines.indexOf('\n') === -1 ? lines.length : lines.indexOf('\n'));
    const m = first.match(/^[ \t]*(?:"([^"]*)"|'([^']*)'|([^:#\s][^:]*)):/);
    if (!m) return undefined;
    return parseKey(m[1] ?? m[2] ?? m[3] ?? '');
  };
  const isOwnedRawBlock = (lines: string): boolean => {
    const key = rawBlockKeyOf(lines);
    return key !== undefined && OWNED_RAW_KEYS.has(key);
  };
  const rawBlocks: string[] = (options?.rawBlocks ?? []).filter((b) => !isOwnedRawBlock(b));
  for (const [key, value] of Object.entries(options?.bundleMetadata ?? {})) {
    // The builder owns okf_version and profile; bundleMetadata never supplies them.
    if (key === 'okf_version' || key === 'profile') continue;
    if (key === RAW_SLOT_KEY) {
      // Owner note 1: the reserved slot is never serialized as a literal key.
      // On llm-wiki/3 its string entries go out verbatim; on every other
      // profile it is stripped entirely.
      if (options?.profile === 'llm-wiki/3' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        for (const lines of Object.values(value)) {
          if (typeof lines === 'string' && lines.length > 0 && !isOwnedRawBlock(lines)) rawBlocks.push(lines);
        }
      }
      continue;
    }
    metadata[key] = value;
  }
  // A key claimed by a raw block is emitted ONCE — verbatim (review
  // CodeRabbit round 2): `x-count: 0.20` in a raw handback beside the parsed
  // `x-count: 0.2` in metadata would emit the key twice, and last-key-wins
  // would flip the value on re-import. The verbatim raw form is the carrier.
  const claimedByRaw = new Set<string>();
  for (const b of rawBlocks) {
    const k = rawBlockKeyOf(b);
    if (k !== undefined) claimedByRaw.add(k);
  }
  for (const k of claimedByRaw) delete metadata[k];
  const fm: Record<string, OkfFrontmatterValue> = {
    okf_version: okfVersion,
    ...(options?.profile ? { profile: options.profile } : {}),
    ...metadata,
  };
  // One raw block per key (review CodeRabbit round 3): a caller can pass a
  // folded `description` block in rawBlocks AND the same block inside the
  // derived slot — both copies would serialize. First claim wins; later
  // same-key blocks are dropped.
  const seenRawKeys = new Set<string>();
  const uniqueRawBlocks: string[] = [];
  for (const b of rawBlocks) {
    const k = rawBlockKeyOf(b);
    if (k !== undefined && seenRawKeys.has(k)) continue;
    if (k !== undefined) seenRawKeys.add(k);
    uniqueRawBlocks.push(b);
  }
  return `${serializeFrontmatter(fm as OkfFrontmatter, { rawBlocks: uniqueRawBlocks })}\n${renderSections(sections)}`;
}

/** Result of {@link parseRootIndexMd} (§A5, refinement 44). */
export interface ParsedRootIndexMd {
  okf_version?: string;
  profile?: string;
  /** Every frontmatter key except `okf_version`/`profile` and the
   *  parser-synthesized empty `type`. A root key handed back unparsed keeps
   *  its verbatim lines under the reserved `x-llm-wiki-raw` slot; an anchor
   *  is dropped and reported in `issues` only. */
  metadata: Record<string, OkfFrontmatterValue>;
  /** The parse's raw handback record (§A3d/§A3f), key line included. */
  raw: Record<string, string>;
  /** What the parse dropped or could not read, by key and reason slug. */
  issues: FrontmatterIssue[];
}

export function parseRootIndexMd(content: string): ParsedRootIndexMd {
  const { frontmatter, raw, issues } = parseFrontmatter(content);
  const metadata: Record<string, OkfFrontmatterValue> = {};
  // A literal wire `x-llm-wiki-raw` key is reserved (§A5, review T4-R1 m1):
  // it is dropped here — its value would be clobbered by the derived slot —
  // and reported via `issues` so the §B13 parse report can carry
  // `reserved_key` for the root index without mistaking the DERIVED slot
  // (below) for a wire key.
  let literalReservedRaw = false;
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined) continue;
    if (key === 'okf_version' || key === 'profile') continue;
    if (key === RAW_SLOT_KEY) { literalReservedRaw = true; continue; }
    if (key === 'type' && value === '') continue; // the parser's synthesized empty type (refinement 44)
    metadata[key] = value;
  }
  if (literalReservedRaw) issues.push({ key: RAW_SLOT_KEY, reason: 'reserved_key' });
  // A root key handed back unparsed follows the concept rule (§A5): its
  // verbatim lines are kept under the reserved slot for llm-wiki/3 re-emission.
  // Builder-owned keys are excluded from the slot (review 2026-12-04): a
  // fidelity handback of `okf_version: 0.20` rides the slot otherwise, and a
  // rebuild then emits the owned key twice — the later line wins on re-read.
  // The parsed values are returned as the okf_version/profile fields above,
  // so nothing is lost.
  const builderOwnedRaw = Object.fromEntries(
    Object.entries(raw).filter(
      ([key]) => key !== 'okf_version' && key !== 'profile' && key !== RAW_SLOT_KEY,
    ),
  );
  if (Object.keys(builderOwnedRaw).length > 0) {
    metadata[RAW_SLOT_KEY] = { ...builderOwnedRaw };
  }
  const okf = frontmatter.okf_version;
  // §B1 (review T4-R1 m2): prefer the verbatim source text for `okf_version`.
  // A numeric scalar is read through a float — `1.0` becomes `"1"`, which the
  // `<major>.<minor>` integer comparison rejects, so the bundle would count
  // as "no version" instead of v0.3-or-above. The §A3f raw handback carries
  // the exact source line; strip an inline comment before matching (review
  // CodeRabbit round 2 — `okf_version: 1.0 # note` is still v0.3-or-above).
  let okfVersion: string | undefined;
  if (typeof okf === 'string') okfVersion = okf;
  else {
    const rawLine = raw['okf_version'];
    let rawText = rawLine != null ? rawLine.slice(rawLine.indexOf(':') + 1).trim() : undefined;
    if (rawText != null) {
      const hash = rawText.indexOf(' #');
      if (hash !== -1) rawText = rawText.slice(0, hash).trim();
    }
    if (rawText != null && /^\d+\.\d+$/.test(rawText)) okfVersion = rawText;
    else if (typeof okf === 'number' && Number.isFinite(okf)) okfVersion = String(okf);
  }
  return {
    okf_version: okfVersion,
    profile: typeof frontmatter.profile === 'string' ? frontmatter.profile : undefined,
    metadata,
    raw,
    issues,
  };
}
