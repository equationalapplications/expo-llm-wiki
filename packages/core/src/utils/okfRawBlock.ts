/**
 * Shared raw-block entry validation (§B12 invariant, refinement 39).
 *
 * A raw-slot entry must be what a parse would have stored. Both directions
 * of the wire enforce it (review T4-R3 F4): `importDump` on the way in, and
 * `formatOkfBundle`'s emission on the way out — stored rows are write-once
 * through `upsert`, whose `okf_extra` the host controls, so emission cannot
 * trust them unvalidated without becoming an injection surface
 * (`\n---` / mapped-key lines in a "verbatim" block).
 */
import { parseFrontmatter } from '@equationalapplications/core-okf';

export const OKF_RAW_SLOT = 'x-llm-wiki-raw';

/**
 * The key TEXT the §A3 grammar binds on a frontmatter line — the key branch
 * of matchFrontmatterKeyValue (packages/okf/src/frontmatter.ts:264-273),
 * copied verbatim: a double- or single-quoted key first, else the `[^:]+`
 * run up to the FIRST colon. Returns null when the line matches no `key:`
 * shape at all. Only the extraction is mirrored; the parseKey normalization
 * (unquote, unescape, trim) comes from the parser itself via probeParseKey.
 */
function matchRawBlockKeyText(line: string): string | null {
  const keyMatch = /^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^:]+)/.exec(line);
  if (!keyMatch || keyMatch[0].length === 0 || line[keyMatch[0].length] !== ':') return null;
  return keyMatch[0];
}

/**
 * parseKey via the real parser (`matchFrontmatterKeyValue`/`parseKey` are
 * not exported): a probe document whose only key line is
 * `<keyText>: __probe__`, read back from the frontmatter result. The parser
 * synthesizes `type: ''` only after the parse loop, so a derived key that is
 * not `type` is always the first frontmatter key; when the only key is
 * `type`, the probe value distinguishes the entry's own key from the
 * synthesis (null = the line binds no key).
 */
function probeParseKey(keyText: string): string | null {
  const parsed = parseFrontmatter(`---\n${keyText}: __probe__\n---`);
  const keys = Object.keys(parsed.frontmatter);
  if (keys[0] !== 'type') return keys[0] ?? null;
  return parsed.frontmatter['type'] === '__probe__' ? 'type' : null;
}

/**
 * §B12 (refinement 39): a raw-slot entry must be what a parse would have
 * stored — its key outside `mappedKeys` (and never the slot itself), its
 * first line `key:` with the parse's key separator (colon + space/tab or end
 * of line), every later line blank or indented, and §A3(e)'s test passed.
 *
 * The slot key must EQUAL the key the grammar derives from the first line.
 * The grammar's quoted branches run first and parseKey unquotes and trims,
 * so a colon-bearing slot key (`"title: x"` on line `title: x: y`) and a
 * quoted slot key (`'"title"'` on line `"title": spoofed`) alike re-derive a
 * DIFFERENT key — emitting the entry verbatim would inject a top-level
 * `title:` (or builder-owned `okf_version:`) line that the
 * route-constant/owner-key exclusion never saw.
 *
 * The anchor test runs the actual §A3 parser on the entry alone and asks
 * whether it rejects the key for an anchor or alias, so that half cannot
 * drift from what a parse accepts; block-scalar content stays exempt
 * (§A3e's own carve-out — the parser applies it).
 */
export function isValidRawBlockEntry(key: string, lines: string, mappedKeys: ReadonlySet<string>): boolean {
  if (mappedKeys.has(key) || key === OKF_RAW_SLOT) return false;
  // A bare `\r` inside a "single" line is a line break to every YAML 1.2
  // reader — the verbatim re-emission would expose top-level keys this check
  // never saw (review T4-R1 m6). No parse produces one; reject.
  if (lines.includes('\r')) return false;
  const allLines = lines.split(/\r?\n/);
  const first = allLines[0] ?? '';
  const keyText = matchRawBlockKeyText(first);
  if (keyText === null || probeParseKey(keyText) !== key) return false;
  const afterColon = first.slice(keyText.length + 1);
  // §A3c (review CodeRabbit round 2): a key line with no inline value opens
  // a block whose list items may sit at column 0 — its handback carries
  // `- ` lines the validator must accept. A ` # comment` opener is the same
  // thing (the parser strips it; review CodeRabbit round 3) — but a `#`
  // glued to the colon is data (`key:#tag`, §A3a), not an opener.
  const trimmedAfter = afterColon.trim();
  const blockOpening =
    trimmedAfter === '' || (/^[ \t]/.test(afterColon) && trimmedAfter.startsWith('#'));
  // The top-level grammar binds `key:` with no separator requirement
  // (matchFrontmatterKeyValue needs only the colon), so the validator must
  // not be stricter here — `x-n:1.00000000000000001` (an §A3f inexact
  // scalar) parses and hands back verbatim, and rejecting it lost exact
  // foreign-bundle text on the next export (review T3-tail3 #1). The probe
  // parse below is the authority on what a parse would have stored.
  for (const line of allLines.slice(1)) {
    const trimmed = line.trim();
    // A `---` line at any indent closes the exported frontmatter mid-block
    // (the delimiter scan compares the trimmed line), so a parse could never
    // have stored this entry. An indented `...` is SAFE — the delimiter scan
    // matches only `---` (verified against the parser), and a column-0
    // `...`/key line breaks the capture before the handback, so the
    // validator never sees one (review 2026-12-04 / CodeRabbit round 2).
    if (trimmed === '---') return false;
    // A full-line comment is transparent (review CodeRabbit round 2): the
    // capture keeps comment lines inside a handed-back block, so a parse
    // CAN store one here — never a continuation break.
    if (/^[ \t]*#/.test(line)) continue;
    if (line.trim() === '' || /^[ \t]/.test(line)) continue;
    // §A3c: a block-opening key's list items may sit at column 0 — a
    // handback of such a block carries `- ` lines (only when the key line
    // had no inline value; an inline-value key's capture breaks at them).
    if (blockOpening && /^-\s/.test(line)) continue;
    return false;
  }
  try {
    const { issues } = parseFrontmatter(`---\n${lines}\n---`);
    return !issues.some((issue) => issue.reason === 'anchor_or_alias');
  } catch {
    return false; // the parser never throws today; fail closed
  }
}
