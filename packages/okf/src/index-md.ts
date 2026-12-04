import { parseFrontmatter, serializeFrontmatter } from './frontmatter';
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
  const rawBlocks: string[] = [...(options?.rawBlocks ?? [])];
  // Builder-owned keys never ride a raw block (review 2026-12-04): a verbatim
  // `okf_version: 0.20` line in a caller-supplied raw block would emit beside
  // the owned `okf_version` we write below, and a re-read takes the later
  // line. Genuine raw metadata (a folded `description`, …) is untouched.
  const OWNED_RAW_KEYS = new Set(['okf_version', 'profile']);
  const isOwnedRawBlock = (lines: string): boolean => {
    const first = lines.slice(0, lines.indexOf('\n') === -1 ? lines.length : lines.indexOf('\n'));
    const m = first.match(/^[ \t]*(?:"([^"]*)"|'([^']*)'|([^:#\s][^:]*)):[ \t]/);
    if (!m) return false;
    const key = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    return OWNED_RAW_KEYS.has(key);
  };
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
  const fm: Record<string, OkfFrontmatterValue> = {
    okf_version: okfVersion,
    ...(options?.profile ? { profile: options.profile } : {}),
    ...metadata,
  };
  return `${serializeFrontmatter(fm as OkfFrontmatter, { rawBlocks })}\n${renderSections(sections)}`;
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
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined) continue;
    if (key === 'okf_version' || key === 'profile') continue;
    if (key === 'type' && value === '') continue; // the parser's synthesized empty type (refinement 44)
    metadata[key] = value;
  }
  // A root key handed back unparsed follows the concept rule (§A5): its
  // verbatim lines are kept under the reserved slot for llm-wiki/3 re-emission.
  // Builder-owned keys are excluded from the slot (review 2026-12-04): a
  // fidelity handback of `okf_version: 0.20` rides the slot otherwise, and a
  // rebuild then emits the owned key twice — the later line wins on re-read.
  // The parsed values are returned as the okf_version/profile fields above,
  // so nothing is lost.
  const builderOwnedRaw = Object.fromEntries(
    Object.entries(raw).filter(([key]) => key !== 'okf_version' && key !== 'profile'),
  );
  if (Object.keys(builderOwnedRaw).length > 0) {
    metadata[RAW_SLOT_KEY] = { ...builderOwnedRaw };
  }
  const okf = frontmatter.okf_version;
  return {
    okf_version:
      typeof okf === 'string' ? okf : typeof okf === 'number' && Number.isFinite(okf) ? String(okf) : undefined,
    profile: typeof frontmatter.profile === 'string' ? frontmatter.profile : undefined,
    metadata,
    raw,
    issues,
  };
}
