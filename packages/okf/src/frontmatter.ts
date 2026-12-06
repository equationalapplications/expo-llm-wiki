import type { OkfFrontmatter, OkfFrontmatterScalar, OkfFrontmatterValue } from './types';

const RESERVED_LITERALS = new Set(['true', 'false', 'yes', 'no', 'on', 'off', 'null', '~', '']);

function looksLikeNumber(value: string): boolean {
  // linear: `\d+(?:\.\d*)?` accepts the same language as `\d+\.?\d*` with one
  // parse per digit run (same fix as parseScalarValue, CodeQL #7 — the §A3f
  // exactness check reaches this from the parse path, where a 100k-digit run
  // must not go quadratic).
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value);
}

function isIso8601Timestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}|[+-]\d{4}|[+-]\d{2})$/.test(value);
}

function needsQuoting(value: string): boolean {
  if (value !== value.trim()) return true;
  if (/[\n\r\t]/.test(value)) return true;
  // #521: control characters (remaining C0, DEL, the full C1 range, NEL,
  // U+2028/2029, U+FFFE/FFFF) must not ride raw in a scalar — strict YAML
  // consumers treat NEL as a line break and the rest as non-printable.
  // Quoting routes them through quoteString's \xNN / \N / \L / \P / \uXXXX
  // escapes, all decoded by the parser.
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u0080-\u009F\u2028\u2029\uFFFE\uFFFF]/.test(value)) return true;
  if (isIso8601Timestamp(value)) return false;
  // #521 (review T3-r1 M1 / T4-r1 M1): a value the parser's node-start scan
  // would reject as an anchor/alias (`Notes - *draft*`, `Sales, &Marketing`)
  // must be quoted — quoting shields it from the scan, exactly as for
  // comment `#`. Mid-scalar `&`/`*` without a node boundary stays data.
  if (hasNodeStartAnchorOrAlias(value)) return true;

  // Quote strings that YAML could otherwise parse as collections/indicators.
  if (/^[-?:]\s/.test(value)) return true;
  if (/^[\[\]{}&,*%!|>'"@`]/.test(value)) return true;

  if (value.includes(':') || value.includes('#')) return true;
  if (RESERVED_LITERALS.has(value.toLowerCase())) return true;
  if (looksLikeNumber(value)) return true;
  return false;
}

function quoteString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    // YAML line-break characters beyond \n: escaped in the same forms the
    // parser decodes (CT #231 interop with the Rust write path).
    .replace(/\u0085/g, '\\N')
    .replace(/\u2028/g, '\\L')
    .replace(/\u2029/g, '\\P')
    // Full C1 range (minus the line-break family above) + U+FFFE/FFFF:
    // \uXXXX 4-hex, the form the parser decodes from the Rust write path.
    .replace(/[\u0080-\u009F\uFFFE\uFFFF]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
    // Remaining C0 controls + DEL: \xNN, decoded by the parser.
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
  return `"${escaped}"`;
}

export function serializeScalarString(value: string): string {
  return needsQuoting(value) ? quoteString(value) : value;
}

export function serializeActorString(value: string): string {
  // Actor strings in OKF v0.2 §7 contain `/` (agent/version), `:` (human:/process:),
  // or both — any of these would otherwise parse ambiguously as YAML scalars.
  if (/[/:]/.test(value)) return quoteString(value);
  return value;
}

function serializeKey(key: string): string {
  // needsQuoting() intentionally exempts ISO 8601 timestamps for *values*.
  // For keys, quote timestamp-like scalars to avoid YAML timestamp coercion in some parsers.
  if (/\s/.test(key) || needsQuoting(key) || isIso8601Timestamp(key)) {
    return quoteString(key);
  }
  return key;
}

function serializeValue(value: unknown, keyHint?: string): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') {
    // #521: a non-finite number would serialize as a bare `NaN`/`Infinity`
    // literal, which the parser reads back as a STRING — a silent type
    // change. Fail explicitly instead (issue #521 round-trip contract).
    if (!Number.isFinite(value)) {
      const where = keyHint ? ` (key "${keyHint}")` : '';
      throw new Error(`serializeFrontmatter: non-finite number cannot be represented${where} (value: ${String(value)})`);
    }
    return String(value);
  }
  if (typeof value === 'string') return serializeScalarString(value);
  if (Array.isArray(value)) return serializeFlowSequenceValue(value, 0, keyHint);
  if (typeof value === 'object') return serializeFlowMappingValue(value as Record<string, OkfFrontmatterValue>);
  throw new Error(`Unsupported frontmatter value type: ${typeof value}`);
}

/**
 * Quote a flow-mapping/-sequence scalar string more strictly than a top-level
 * scalar. Flow syntax additionally treats `,`, `{`, `}`, `[`, `]` as
 * structural (so a `title` like `"Foo, Bar"` MUST be quoted even though
 * `needsQuoting` alone wouldn't require it for a top-level, non-flow value),
 * and `/`/`:` are quoted too — this is what makes it safe to use uniformly
 * for actor strings (`reference_agent/gemini-2.5-pro`, `human:ahormati`) as
 * well as ordinary string values inside the same flow mapping. This
 * subsumes what a narrower "only quote actor-shaped values" helper would
 * need to do, so every string inside a flow mapping/sequence goes through
 * this one function rather than two different quoting rules depending on
 * which key it's under.
 */
function needsFlowQuoting(value: string): boolean {
  return needsQuoting(value) || /[,{}[\]/:'"\\]/.test(value);
}

function serializeFlowScalarString(value: string): string {
  return needsFlowQuoting(value) ? quoteString(value) : value;
}

/**
 * Quote a flow-MAPPING KEY. Keys ride the same span scan as values inside
 * `splitFlowEntries`, so a key holding `, { } [ ]` breaks entry splitting and
 * a key holding `'`, `"`, or `\` mid-token breaks the quote-span scan — each
 * must be quoted (issue #521). On top of that, the same rules as the
 * top-level `serializeKey` apply (whitespace, `needsQuoting`, ISO timestamp).
 * `/` is deliberately NOT in the flow-key set: an unquoted `/` in a key is
 * inert to both the entry splitter and the span scan, and quoting it would
 * change bytes for existing hazard-free keys (byte-stability contract).
 */
function serializeFlowKey(key: string): string {
  if (/[,{}[\]:'"\\]/.test(key) || /\s/.test(key) || needsQuoting(key) || isIso8601Timestamp(key)) {
    return quoteString(key);
  }
  return key;
}

/** Emit a plain object as an inline flow mapping `{ k: v, k: v }`. At most one
 *  level of nested flow collection (mapping or sequence) as a value, per
 *  spec §2.6 — matches what the parser accepts. */
function serializeFlowMappingValue(obj: Record<string, OkfFrontmatterValue>, depth = 0): string {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return '{}';
  const parts = entries.map(([k, v]) => {
    let rendered: string;
    if (typeof v === 'string') rendered = serializeFlowScalarString(v);
    else if (v === null || typeof v === 'boolean' || typeof v === 'number') rendered = serializeValue(v, k);
    else if (Array.isArray(v)) {
      if (depth >= 1) throw new Error(`serializeFlowMappingValue: nesting deeper than one level is not supported (key "${k}")`);
      rendered = serializeFlowSequenceValue(v, depth + 1, k);
    } else if (typeof v === 'object') {
      if (depth >= 1) throw new Error(`serializeFlowMappingValue: nesting deeper than one level is not supported (key "${k}")`);
      rendered = serializeFlowMappingValue(v as Record<string, OkfFrontmatterValue>, depth + 1);
    } else {
      throw new Error(`serializeFlowMappingValue: unsupported value type for key "${k}"`);
    }
    return `${serializeFlowKey(k)}: ${rendered}`;
  });
  return `{ ${parts.join(', ')} }`;
}

/** Emit an array as an inline flow sequence `[ a, b, c ]`. Object items
 *  serialize as nested inline flow mappings (the base "array of objects"
 *  shape — see the design note above Step 5.1 — does not consume the
 *  one-level nesting budget). A nested ARRAY does consume the budget: the
 *  `parameters` field in v0.2 §10 is a sequence of values, not a sequence
 *  of mappings, and recursing with the same depth would let a hostile
 *  `[[[[...]]]]` exhaust the JS stack. */
function serializeFlowSequenceValue(arr: unknown[], depth = 0, keyHint?: string): string {
  if (arr.length === 0) return '[]';
  const parts = arr.map((item) => {
    if (typeof item === 'string') return serializeFlowScalarString(item);
    // A bare non-finite number item has no key of its own — the hint names
    // the key the sequence sits under (review r2 m1/m3).
    if (item === null || typeof item === 'boolean' || typeof item === 'number') return serializeValue(item, keyHint);
    if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
      // Sequence item that is itself a mapping: same depth (base shape, not nesting).
      return serializeFlowMappingValue(item as Record<string, OkfFrontmatterValue>, depth);
    }
    if (Array.isArray(item)) {
      if (depth >= 1) throw new Error(`serializeFlowSequenceValue: nested array deeper than one level is not supported`);
      return serializeFlowSequenceValue(item, depth + 1, keyHint);
    }
    throw new Error('serializeFlowSequenceValue: unsupported item type');
  });
  return `[ ${parts.join(', ')} ]`;
}

/** Options for {@link serializeFrontmatter} (§A7). */
export interface SerializeFrontmatterOptions {
  /**
   * Verbatim lines §A3(d) handed back for one key each, written after the
   * serialized keys and before the closing `---`, unchanged. The serializer
   * does not parse or validate them; callers pass only blocks they stored
   * from a parse. Without the option the output is byte-identical to the
   * pre-v0.3 serializer's.
   */
  rawBlocks?: string[];
}

export function serializeFrontmatter(fm: OkfFrontmatter, options?: SerializeFrontmatterOptions): string {
  const lines: string[] = ['---'];
  for (const [key, value] of Object.entries(fm)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${serializeKey(key)}: []`);
      } else if ((value as unknown[]).some((item) => item !== null && typeof item === 'object')) {
        // Array of objects (sources, verified-list, parameters, ...): a
        // single-line flow sequence, never a block-list of flow-mapping
        // items — the §A3 parser reads that form now, but the serializer
        // still emits the one-line flow form (T26 note; the old
        // "cannot round-trip" sentence is obsolete).
        lines.push(`${serializeKey(key)}: ${serializeFlowSequenceValue(value as unknown[], 0, key)}`);
      } else {
        // Plain scalar array: existing v0.1 block-sequence form, unchanged.
        lines.push(`${serializeKey(key)}:`);
        for (const item of value as unknown[]) {
          lines.push(`  - ${typeof item === 'string' ? serializeScalarString(item) : serializeValue(item, key)}`);
        }
      }
    } else if (value !== null && typeof value === 'object') {
      lines.push(`${serializeKey(key)}: ${serializeFlowMappingValue(value as Record<string, OkfFrontmatterValue>)}`);
    } else {
      lines.push(`${serializeKey(key)}: ${serializeValue(value, key)}`);
    }
  }
  // §A7: raw blocks go out verbatim (lines.join preserves their newlines),
  // after the serialized keys and before the closing delimiter.
  for (const block of options?.rawBlocks ?? []) {
    lines.push(block);
  }
  lines.push('---');
  return lines.join('\n') + '\n';
}

function unescapeFrontmatterString(escaped: string): string {
  let result = '';
  for (let i = 0; i < escaped.length; i++) {
    const ch = escaped[i];
    if (ch === '\\' && i + 1 < escaped.length) {
      const next = escaped[i + 1];
      if (next === 'n') { result += '\n'; i++; continue; }
      if (next === 'r') { result += '\r'; i++; continue; }
      if (next === 't') { result += '\t'; i++; continue; }
      if (next === '"') { result += '"'; i++; continue; }
      if (next === '\\') { result += '\\'; i++; continue; }
      // CT #231: decode the escape forms the Rust write path
      // (curated-thoughts okf::quote_for_note) emits beyond the classics.
      // YAML 1.1 double-quoted line-break escapes:
      if (next === 'N') { result += '\u0085'; i++; continue; }
      if (next === 'L') { result += '\u2028'; i++; continue; }
      if (next === 'P') { result += '\u2029'; i++; continue; }
      // \xNN — C0 controls + DEL as written by the Rust writer (2 hex digits).
      if (next === 'x') {
        const hex = escaped.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          i += 3;
          continue;
        }
      }
      // \uXXXX — remaining C1 and U+FFFE/U+FFFF (4 hex digits, lowercase from
      // the writer; uppercase accepted too).
      if (next === 'u') {
        const hex = escaped.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          i += 5;
          continue;
        }
      }
    }
    result += ch;
  }
  return result;
}

function unescapeSingleQuotedString(escaped: string): string {
  return escaped.replace(/''/g, "'");
}

function parseQuotedScalar(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 2) return null;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return unescapeFrontmatterString(trimmed.slice(1, -1));
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return unescapeSingleQuotedString(trimmed.slice(1, -1));
  }
  return null;
}

export function parseKey(raw: string): string {
  return parseQuotedScalar(raw) ?? raw.trim();
}

function parseScalarValue(raw: string): OkfFrontmatterScalar {
  const quoted = parseQuotedScalar(raw);
  if (quoted !== null) return quoted;
  const trimmed = raw.trim();
  if (trimmed === 'null') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  // linear: `\d+(?:\.\d*)?` accepts the same language as `\d+\.?\d*` with one parse per digit run (closes CodeQL #7)
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function matchFrontmatterKeyValue(
  line: string,
): { key: string; value: string; hasValue: boolean } | null {
  const keyMatch = /^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^:]+)/.exec(line);
  if (!keyMatch) return null;
  const key = keyMatch[0];
  if (line[key.length] !== ':') return null;
  const tail = line.slice(key.length + 1);
  return { key, value: tail.trimStart(), hasValue: tail.trim().length > 0 };
}

/**
 * Match a BLOCK mapping line (`k: v` at one indentation, §A3c). Like
 * {@link matchFrontmatterKeyValue} — quoted keys with colons still split —
 * but the separator must be a colon followed by a space or the end of the
 * line (refinement 48), so `http://x/y` is not a mapping line. Top-level key
 * matching is unchanged; only block content uses this rule.
 */
function matchBlockKeyValue(
  line: string,
): { key: string; value: string; hasValue: boolean } | null {
  const kv = matchFrontmatterKeyValue(line);
  if (!kv) return null;
  const tail = line.slice(kv.key.length + 1);
  if (tail.length > 0 && tail[0] !== ' ' && tail[0] !== '\t') return null;
  return kv;
}

/** Width of a line's leading whitespace (§A3c's "one indentation"). */
function indentWidth(line: string): number {
  let n = 0;
  while (n < line.length && (line[n] === ' ' || line[n] === '\t')) n++;
  return n;
}

/**
 * §A3e node-start predicate for quote spans (review T4-R3 F1) — the
 * stripInlineComment rule: a quote opens an exempt span at the start of the
 * text, or after `{`, `[`, `,`, `:` or `-` with at most one space. A quote
 * anywhere else is data (a mid-word apostrophe in a plain scalar), so a scan
 * that honored it would let a later `&`/`*` escape detection.
 */
function quoteOpensAtNodeStart(text: string, i: number): boolean {
  if (i === 0) return true;
  // Scan the WHOLE whitespace run back to the boundary character (review
  // CodeRabbit round 2): a quoted scalar after two spaces inside a flow
  // collection is still a node start — `[  "alpha # beta"]` — and capping
  // the run at one space let mid-value `#` strips mangle such values.
  let j = i - 1;
  while (j >= 0 && (text[j] === ' ' || text[j] === '\t')) j--;
  if (j < 0) return true;
  const c = text[j];
  if (c === '{' || c === '[' || c === ',' || c === ':') return true;
  // A dash opens a node only at a node boundary itself (review CodeRabbit
  // round 3 — `x-  "y # note`: the dash sits inside a plain scalar, so the
  // quote after it is mid-scalar data and must not shield the comment).
  if (c === '-') {
    if (j === 0) return true;
    const d = text[j - 1];
    return d === ' ' || d === '\t' || d === '{' || d === '[' || d === ',' || d === ':';
  }
  return false;
}

/**
 * True if `text` contains `&` or `*` at the start of a node — after the start
 * of the text, or after `{`, `[`, `,`, `:`, or a `- ` dash that is itself at a
 * node boundary, with any amount of whitespace between — outside quotes. That
 * is where YAML anchors/aliases actually live; the same characters
 * mid-scalar (`FP&A`, `R&D notes`, `a*b`, `user@*`, `a-*b`) are data (spec
 * §A3e, refinement 35). Quoted spans are excluded from the scan so an
 * ordinary value like a URL query string (`"https://x/a?p=1&q=2"`) is never
 * misdetected as an anchor. A dash glued to preceding text (`a-*b`) is not a
 * node boundary, so `*b` there is plain data too (T3-review carry-over).
 */
function hasNodeStartAnchorOrAlias(text: string): boolean {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      // YAML single quotes have no backslash escape (review T4-R1 m4) — a
      // backslash is data there, mirroring stripInlineComment/quoteCloses.
      if (quote === '"' && ch === '\\' && i + 1 < text.length) { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      // §A3e (review T4-R3 F1): a quote opens a comment-exempt span only at a
      // node start (the stripInlineComment predicate — text start, or after
      // `{`/`[`/`,`/`:`/`-` with at most one space). A mid-word apostrophe
      // (`it's`) is data: opening a span there swallowed the rest of the line
      // and hid a later anchor/alias from this scan.
      if (quoteOpensAtNodeStart(text, i)) quote = ch;
      continue;
    }
    if (ch !== '&' && ch !== '*') continue;
    // Scan back over the whitespace run to the nearest non-space character
    // (any amount of whitespace separates a node start from its opener).
    let j = i - 1;
    while (j >= 0 && (text[j] === ' ' || text[j] === '\t')) j--;
    if (j < 0) return true;
    const c = text[j];
    if (c === '{' || c === '[' || c === ',' || c === ':') return true;
    if (c === '-') {
      // A dash opens a node only at the start of the text or after a node
      // boundary itself; inside a scalar (`a-*b`, `a- *b`) it is data.
      if (j === 0) return true;
      const d = text[j - 1];
      if (d === ' ' || d === '\t' || d === '{' || d === '[' || d === ',' || d === ':') return true;
    }
  }
  return false;
}

/** A line whose first non-blank character is `#` (§A3a). */
function isFullLineComment(line: string): boolean {
  return /^[ \t]*#/.test(line);
}

/**
 * Remove a trailing `# comment` from a raw key tail (everything after the
 * `key:` separator), per §A3a: a `#` that follows whitespace and sits outside
 * quotes starts a comment running to end of line; a `#` with no whitespace
 * before it (`https://x/y#frag`, `a#b`, `key:#tag`) and a `#` inside quotes
 * are data. A quote opens a comment-exempt region only at a node start — the
 * start of the scalar itself, or (inside a flow collection, where each quoted
 * string is a scalar of its own) after `{`, `[`, `,` or `:`/`-` with at most
 * one space, the §A3e node-start positions. A quote appearing mid-scalar
 * (`R&D "notes" #2`) does not shield a following comment. An unterminated
 * quote keeps the whole tail (no comment strip is possible). Returns the
 * value text with the comment and surrounding whitespace removed; an empty
 * string means the key has no inline value.
 */
function stripInlineComment(tail: string): string {
  let start = 0;
  while (start < tail.length && (tail[start] === ' ' || tail[start] === '\t')) start++;
  if (start >= tail.length) return '';
  let quote: '"' | "'" | null = null;
  for (let i = start; i < tail.length; i++) {
    const ch = tail[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < tail.length) { i++; continue; }
      if (ch === quote) {
        if (quote === "'" && tail[i + 1] === "'") { i++; continue; }
        quote = null;
      }
      continue;
    }
    if (ch === '#' && i > 0 && (tail[i - 1] === ' ' || tail[i - 1] === '\t')) {
      return tail.slice(0, i).trim();
    }
    if (ch === '"' || ch === "'") {
      // Node start across any whitespace run (review CodeRabbit round 2 —
      // `[  "alpha # beta"]`): scan back over the whole run, not one space.
      let k = i - 1;
      while (k >= start && (tail[k] === ' ' || tail[k] === '\t')) k--;
      const nodeStart = i === start
        || k < start
        || (tail[k] === '{' || tail[k] === '[' || tail[k] === ',' || tail[k] === ':' || tail[k] === '-');
      if (nodeStart) quote = ch;
    }
  }
  return tail.trim();
}

/**
 * True when the quote opening `text` is closed on the same line — §A3b's
 * "quoted string left open" check. Double-quoted strings honor backslash
 * escapes; single-quoted honor the doubled-quote escape.
 */
function quoteCloses(text: string): boolean {
  const q = text[0];
  for (let i = 1; i < text.length; i++) {
    if (q === '"' && text[i] === '\\') { i++; continue; }
    if (text[i] === q) {
      if (q === "'" && text[i + 1] === "'") { i++; continue; }
      return true;
    }
  }
  return false;
}

/**
 * True when a flow collection's quotes or brackets do not balance within
 * `text` — i.e. it was left open at end of line (§A3d's multi-line flow).
 */
function flowIsOpen(text: string): boolean {
  let quote: '"' | "'" | null = null;
  let brace = 0;
  let bracket = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      // Single quotes: no backslash escape (review T4-R1 m4).
      if (quote === '"' && ch === '\\' && i + 1 < text.length) { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    // §A3e node-start predicate (review T4-R3 F1) — same rule as the anchor
    // scan; a mid-scalar apostrophe must not swallow the tail.
    if ((ch === '"' || ch === "'") && quoteOpensAtNodeStart(text, i)) { quote = ch; continue; }
    if (ch === '{') brace++;
    else if (ch === '}') brace--;
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket--;
  }
  return brace !== 0 || bracket !== 0 || quote !== null;
}

/**
 * The lines following a key line that belong to it (§A3d's capture): every
 * following line that is blank or starts with whitespace, plus — when
 * `includeColumn0Items` (a block-opening key) — `- ` item lines at column 0
 * (a block list's items may sit at the key's own indentation, §A3c). Stops at
 * the first other line that starts in column 0 or at the closing `---`;
 * trailing blank lines are excluded.
 */
function captureRawLines(
  lines: string[],
  start: number,
  closingIndex: number,
  includeColumn0Items: boolean,
): { captured: string[]; next: number } {
  const captured: string[] = [];
  let j = start;
  while (j < closingIndex) {
    const l = lines[j];
    // §A3a (review 2026-12-04): a standalone full-line comment is transparent
    // to a block-opening key's capture — block items may sit at column 0, so
    // a comment BETWEEN items must not end the collection (the parse path
    // filters full-line comments before block parsing; a raw handback keeps
    // them verbatim). The next top-level key still ends the capture.
    if (l.trim() === '' || /^[ \t]/.test(l) || (includeColumn0Items && (/^-\s/.test(l) || isFullLineComment(l)))) {
      captured.push(l);
      j++;
      continue;
    }
    break;
  }
  while (captured.length > 0 && captured[captured.length - 1].trim() === '') captured.pop();
  return { captured, next: j };
}

/**
 * Split a comma-separated list of inner flow entries, respecting quoted strings
 * and nested `{...}` / `[...]` spans (so a nested flow collection's internal
 * commas don't split the outer entry list). Returns null on unbalanced
 * quotes/brackets.
 */
function splitFlowEntries(inner: string): string[] | null {
  const entries: string[] = [];
  let buf = '';
  let i = 0;
  let quote: '"' | "'" | null = null;
  let depthBrace = 0;
  let depthBracket = 0;
  while (i < inner.length) {
    const ch = inner[i];
    if (quote) {
      buf += ch;
      // Single quotes: no backslash escape (review T4-R1 m4).
      if (quote === '"' && ch === '\\' && i + 1 < inner.length) { buf += inner[i + 1]; i += 2; continue; }
      if (ch === quote) quote = null;
      i++; continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; i++; continue; }
    if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace--;
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket--;
    if (ch === ',' && depthBrace === 0 && depthBracket === 0) {
      entries.push(buf.trim()); buf = ''; i++; continue;
    }
    buf += ch;
    i++;
  }
  if (buf.trim().length > 0) entries.push(buf.trim());
  if (depthBrace !== 0 || depthBracket !== 0 || quote !== null) return null;
  return entries;
}

/**
 * Result of the E-variant flow parsers: either a parsed value, or a rejection
 * with the reason the §A3d issue entry carries — `anchor_or_alias` when a
 * node-start `&`/`*` was rejected, `malformed` for a flow syntax error, and
 * `too_deep` for a collection nested past the one-level bound. Callers map
 * the reason onto the §A3d slug: at the top level `too_deep` reports as
 * `malformed` (the value is one flow collection the parser refuses); inside
 * a block (§A3c) it reports as `nested_too_deep` — the block's denoted value
 * is then deeper than anything `serializeFrontmatter` can write (refinement
 * 36).
 */
type FlowParseResult =
  | { ok: true; value: OkfFrontmatterValue }
  | { ok: false; reason: 'anchor_or_alias' | 'malformed' | 'too_deep' };

/** Map a flow-parser rejection onto the §A3d slug a block issue carries. */
function blockIssueReason(reason: 'anchor_or_alias' | 'malformed' | 'too_deep'): BlockIssueReason {
  return reason === 'too_deep' ? 'nested_too_deep' : reason;
}

/**
 * `depth` counts levels of **mapping-value nesting** only: it increments when a
 * flow MAPPING's key has a value that is itself a flow collection, and is
 * rejected once it would exceed 1 (spec §2.6's "at most one level of nesting").
 * It does NOT increment when a flow SEQUENCE's item is itself a mapping or
 * sequence — `sources: [ {...}, {...} ]` (a flat array of objects) is the base
 * shape v0.2 uses everywhere and is not "nesting" in the spec's sense. This is
 * what lets `sources: [ { usage_window: { from, to } } ]` parse (sequence item
 * is a mapping at depth 0; that mapping's `usage_window` value is a mapping at
 * depth 1 — one level, allowed) while `{ a: { b: { c: 1 } } }` is rejected
 * (`a`'s value nests at depth 1; `b`'s value would need depth 2 — rejected).
 */
function parseFlowMappingE(text: string, depth = 0): FlowParseResult {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return { ok: false, reason: 'malformed' };
  // Anchor / alias hard ban, node-start only, quoted spans excluded from the scan.
  if (hasNodeStartAnchorOrAlias(trimmed)) return { ok: false, reason: 'anchor_or_alias' };
  const inner = trimmed.slice(1, -1).trim();
  if (inner.length === 0) return { ok: true, value: {} };
  const entries = splitFlowEntries(inner);
  if (!entries) return { ok: false, reason: 'malformed' };
  const out: Record<string, OkfFrontmatterValue> = {};
  for (const entry of entries) {
    const kv = matchFrontmatterKeyValue(entry);
    if (!kv || !kv.hasValue) return { ok: false, reason: 'malformed' };
    const v = kv.value.trim();
    if (v.startsWith('{') || v.startsWith('[')) {
      // This IS a mapping-value nesting step: consumes one level of budget.
      if (depth >= 1) return { ok: false, reason: 'too_deep' }; // would be a 2nd level of mapping-value nesting — reject
      const nested = v.startsWith('{') ? parseFlowMappingE(v, depth + 1) : parseFlowSequenceE(v, depth + 1);
      if (!nested.ok) return nested;
      // `__proto__` (T4-R3 F5): a mapping-value assignment under it mutates
      // the container's prototype — skipped; the key is never representable.
      const fk = parseKey(kv.key);
      if (fk !== '__proto__') out[fk] = nested.value;
      continue;
    }
    out[parseKey(kv.key)] = parseScalarValue(v);
  }
  return { ok: true, value: out };
}

function parseFlowSequenceE(text: string, depth = 0): FlowParseResult {
  const trimmed = text.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return { ok: false, reason: 'malformed' };
  if (hasNodeStartAnchorOrAlias(trimmed)) return { ok: false, reason: 'anchor_or_alias' };
  const inner = trimmed.slice(1, -1).trim();
  if (inner.length === 0) return { ok: true, value: [] };
  const entries = splitFlowEntries(inner);
  if (!entries) return { ok: false, reason: 'malformed' };
  const out: OkfFrontmatterValue[] = [];
  for (const entry of entries) {
    const v = entry.trim();
    if (v.startsWith('{')) {
      // Sequence item is a mapping: same depth (base array-of-objects shape).
      const nested = parseFlowMappingE(v, depth);
      if (!nested.ok) return nested;
      out.push(nested.value);
      continue;
    }
    if (v.startsWith('[')) {
      // Nested array consumes one level of depth budget.
      if (depth >= 1) return { ok: false, reason: 'too_deep' };
      const nested = parseFlowSequenceE(v, depth + 1);
      if (!nested.ok) return nested;
      out.push(nested.value);
      continue;
    }
    out.push(parseScalarValue(v));
  }
  return { ok: true, value: out };
}

export function parseFlowMapping(text: string, depth = 0): Record<string, OkfFrontmatterValue> | null {
  const res = parseFlowMappingE(text, depth);
  return res.ok ? res.value as Record<string, OkfFrontmatterValue> : null;
}

export function parseFlowSequence(text: string, depth = 0): OkfFrontmatterValue[] | null {
  const res = parseFlowSequenceE(text, depth);
  return res.ok ? res.value as OkfFrontmatterValue[] : null;
}

/**
 * Result of parsing a captured block (§A3c). `ok` carries the value the
 * block denotes; a rejection carries the §A3d slug for the whole
 * block-opening key — `anchor_or_alias` means the key goes to `issues` ONLY
 * (never to `raw`), every other reason hands the key's lines back unparsed.
 */
type BlockIssueReason = 'nested_too_deep' | 'block_scalar' | 'multiline_scalar' | 'malformed' | 'anchor_or_alias';

type BlockParseResult =
  | { ok: true; value: OkfFrontmatterValue }
  | { ok: false; reason: BlockIssueReason };

/** Result of storing one entry: an entry has no single value of its own. */
type BlockEntryResult = { ok: true } | { ok: false; reason: BlockIssueReason };

/**
 * Parse the non-blank, non-comment lines of a block that a top-level key with
 * no inline value opened (§A3c): a block mapping (indented `k: v` at one
 * indentation), a block list (`- ` items: scalars, single-line flow
 * collections, or `- k: v` with aligned continuations), or — first line a
 * `|`/`>` indicator — a block scalar, which is unrepresentable. Anything
 * else (mixed forms, misaligned lines, a second indentation level) is not
 * guessed at and comes back as `nested_too_deep`.
 */
function parseBlockLines(blockLines: string[]): BlockParseResult {
  if (/^[|>][-+0-9]*$/.test(blockLines[0].trim())) {
    return { ok: false, reason: 'block_scalar' };
  }
  return /^-\s/.test(blockLines[0].trimStart())
    ? parseBlockList(blockLines)
    : parseBlockMapping(blockLines);
}

/**
 * Store one `k: v` entry of a block mapping or block-list item mapping. The
 * value is a scalar, an empty list (key with no value, §11.2 rule 1), or a
 * single-line flow collection parsed at depth 1 — the block's denoted value
 * already sits at the serializer's depth 0, so a line-level flow collection
 * has the one remaining nesting level (refinement 36: a block line
 * `x: { a: { b: 1 } }` is therefore past the bound).
 */
function setBlockMappingEntry(
  out: Record<string, OkfFrontmatterValue>,
  kv: { key: string; value: string; hasValue: boolean },
  content: string,
): BlockEntryResult {
  const key = parseKey(kv.key);
  const valueText = stripInlineComment(content.slice(kv.key.length + 1));
  if (valueText.length === 0) {
    out[key] = [];
    return { ok: true };
  }
  if (/^[|>][-+0-9]*$/.test(valueText)) return { ok: false, reason: 'block_scalar' };
  if ((valueText[0] === '"' || valueText[0] === "'") && !quoteCloses(valueText)) {
    return { ok: false, reason: 'multiline_scalar' };
  }
  if (hasNodeStartAnchorOrAlias(valueText)) return { ok: false, reason: 'anchor_or_alias' };
  if (valueText.startsWith('{') || valueText.startsWith('[')) {
    const flow = valueText.startsWith('{')
      ? parseFlowMappingE(valueText, 1)
      : parseFlowSequenceE(valueText, 1);
    if (!flow.ok) return { ok: false, reason: blockIssueReason(flow.reason) };
    // `__proto__` (T4-R3 F5): skipped — a mapping under it would mutate the
    // container's prototype. Nothing downstream reads it back as a key.
    if (key !== '__proto__') out[key] = flow.value;
    return { ok: true };
  }
  out[key] = parseScalarValue(valueText);
  return { ok: true };
}

/** A block mapping: every line an indented `k: v` at one indentation. */
function parseBlockMapping(blockLines: string[]): BlockParseResult {
  const indent = indentWidth(blockLines[0]);
  const out: Record<string, OkfFrontmatterValue> = {};
  for (const line of blockLines) {
    const content = line.trimStart();
    if (indentWidth(line) !== indent || /^-\s/.test(content)) {
      return { ok: false, reason: 'nested_too_deep' };
    }
    // A line whose unquoted key would start with a flow indicator is not a
    // `k: v` mapping line of the §A3c grammar (a flow node cannot be a key
    // here); leaving it to the key matcher would split at its first colon.
    if (content[0] === '{' || content[0] === '[') return { ok: false, reason: 'nested_too_deep' };
    if (hasNodeStartAnchorOrAlias(content)) return { ok: false, reason: 'anchor_or_alias' };
    const kv = matchBlockKeyValue(content);
    if (!kv) return { ok: false, reason: 'nested_too_deep' };
    const stored = setBlockMappingEntry(out, kv, content);
    if (!stored.ok) return stored;
  }
  return { ok: true, value: out };
}

/**
 * A block list: `- ` items at one indentation, each a scalar (today's form),
 * a single-line flow collection, or the start of a mapping whose remaining
 * `k: v` lines sit aligned with the item's first key (§A3c, v0.3 §5.2's
 * form). Flow-collection items parse at depth 0 — as a sequence's items they
 * sit AT the denoted array's one nesting level, not below it.
 */
function parseBlockList(blockLines: string[]): BlockParseResult {
  const dashIndent = indentWidth(blockLines[0]);
  const out: OkfFrontmatterValue[] = [];
  let idx = 0;
  while (idx < blockLines.length) {
    const line = blockLines[idx];
    const content = line.trimStart();
    if (indentWidth(line) !== dashIndent || !/^-\s/.test(content)) {
      return { ok: false, reason: 'nested_too_deep' };
    }
    const afterDash = line.slice(dashIndent + 1);
    const itemWs = afterDash.length - afterDash.trimStart().length;
    // The prepended space keeps a leading `#` counting as "following
    // whitespace" for the §A3a comment rule, as in the v0.2 scalar path. An
    // empty item text (`- ` — what the serializer writes for an empty-string
    // list item) stays a scalar, as today.
    const itemText = stripInlineComment(` ${afterDash.trimStart()}`).trim();
    if (hasNodeStartAnchorOrAlias(itemText)) return { ok: false, reason: 'anchor_or_alias' };
    // §A3b symmetry (review T4-R1 m8): an unterminated quoted item is a
    // multiline scalar — refused like a mapping value, never read as a
    // plain string.
    if ((itemText[0] === '"' || itemText[0] === "'") && !quoteCloses(itemText)) {
      return { ok: false, reason: 'multiline_scalar' };
    }
    if (itemText.startsWith('{') || itemText.startsWith('[')) {
      // A single-line flow collection is the item itself (§A3c), not a
      // mapping whose key happens to start with `{`.
      // Array-valued items parse at the serializer's depth (review
      // 2026-12-04): block-list items are emitted one level deep, so a
      // nested array in an item exceeds the bound and the block is handed
      // back raw — parsing it at depth 0 would accept a value the
      // serializer then throws on. Mapping-valued items keep depth 0, as
      // the serializer emits them.
      const flow = itemText.startsWith('{')
        ? parseFlowMappingE(itemText, 0)
        : parseFlowSequenceE(itemText, 1);
      if (!flow.ok) return { ok: false, reason: blockIssueReason(flow.reason) };
      out.push(flow.value);
      idx++;
      continue;
    }
    const kv = matchBlockKeyValue(itemText);
    if (!kv) {
      out.push(parseScalarValue(itemText));
      idx++;
      continue;
    }
    // A mapping item: `- k: v` followed by `k: v` lines aligned with the
    // first key — i.e. at dashIndent + 1 + itemWs.
    const item: Record<string, OkfFrontmatterValue> = {};
    const contIndent = dashIndent + 1 + itemWs;
    const started = setBlockMappingEntry(item, kv, itemText);
    if (!started.ok) return started;
    idx++;
    while (idx < blockLines.length) {
      const cont = blockLines[idx];
      const ci = indentWidth(cont);
      if (ci === dashIndent && /^-\s/.test(cont.trimStart())) break; // next item
      if (ci !== contIndent) return { ok: false, reason: 'nested_too_deep' };
      const cc = cont.trimStart();
      if (/^-\s/.test(cc)) return { ok: false, reason: 'nested_too_deep' };
      if (cc[0] === '{' || cc[0] === '[') return { ok: false, reason: 'nested_too_deep' };
      if (hasNodeStartAnchorOrAlias(cc)) return { ok: false, reason: 'anchor_or_alias' };
      const ckv = matchBlockKeyValue(cc);
      if (!ckv) return { ok: false, reason: 'nested_too_deep' };
      const stored = setBlockMappingEntry(item, ckv, cc);
      if (!stored.ok) return stored;
      idx++;
    }
    out.push(item);
  }
  return { ok: true, value: out };
}

/**
 * A key the parser could not represent, reported by key and reason slug —
 * never by content (spec §A3d). The reason is one of: `nested_too_deep`
 * (block structure beyond the representable level), `block_scalar` (a value
 * introduced by `|` or `>`), `multiline_scalar` (an inline scalar continued
 * on indented lines), `malformed` (a flow collection left open or rejected
 * for depth or syntax), or `anchor_or_alias` (a `&`/`*` at a node start).
 */
export interface FrontmatterIssue {
  key: string;
  reason: string;
}

/**
 * Parses the subset of YAML frontmatter that {@link serializeFrontmatter} produces:
 * scalar string/number/boolean/null values, quoted strings, block string-lists,
 * and one bounded level of block structure (§A3c): a top-level key with no inline
 * value opens a block mapping (indented `k: v` at one indentation) or a block
 * list (`- ` items that are scalars, single-line flow collections, or `- k: v`
 * with aligned continuations). NOT a general YAML parser. The grammar is the
 * §A3 subset: full-line comments are skipped; a `#` after whitespace outside
 * quotes starts a comment (a URL fragment and a `#` inside quotes are data); a
 * line starting with whitespace is never a top-level key; inside a block a key
 * is separated from its value by a colon + space or the end of the line;
 * anchors/aliases (`&`/`*` at a node start) are rejected.
 *
 * Lines whose value the parser cannot represent are handed back unparsed in
 * `raw` (the key's lines verbatim, key line included, trailing blanks excluded)
 * with an entry in `issues`, and the key is absent from `frontmatter` — no key
 * is ever stored as `null`. An anchor/alias key goes to `issues` only, never to
 * `raw` (we must not become an emitter of anchors). An inexact top-level plain
 * scalar (`1.10`, `1234567890123456789`, `True`, `~` — its serialized form
 * differs from its source text) is parsed as today AND its line is placed in
 * `raw` with no issue (§A3f; the check is a top-level one by rule). Block
 * content the grammar cannot represent — a block scalar, a second indentation
 * level, a block line whose flow value nests past the serializer's bound, a
 * multi-line flow — comes back in `raw` with the §A3d reason slug
 * (`block_scalar`, `nested_too_deep`, `malformed`, `multiline_scalar`).
 * Unrecognized lines that match no key at all are still skipped rather than
 * throwing, so a foreign bundle never crashes the import.
 */
export function parseFrontmatter(content: string): {
  frontmatter: OkfFrontmatter;
  rest: string;
  raw: Record<string, string>;
  issues: FrontmatterIssue[];
} {
  const lines = content.split(/\r?\n/);
  const fallback = {
    frontmatter: { type: '' } as OkfFrontmatter,
    rest: content,
    raw: {} as Record<string, string>,
    issues: [] as FrontmatterIssue[],
  };

  if (lines[0]?.trim() !== '---') return fallback;

  let closingIndex = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      closingIndex = i;
      break;
    }
  }
  if (closingIndex === -1) return fallback;

  const frontmatter: Record<string, OkfFrontmatterValue> = {};
  const raw: Record<string, string> = {};
  const issues: FrontmatterIssue[] = [];
  // §A3e (review T4-R1 M1): a value rejected for an anchor or alias is never
  // kept as raw lines — re-emitting them would make us an emitter of anchors.
  // The scan covers every captured line's node start (a key line's value
  // tail, or a bare node line), so an anchor sitting on a nested or
  // continuation line — past a structural reject the per-line checks never
  // reached — routes the key to `issues` only. Block scalars are excepted
  // (their content is literal text, spec §A3e). Returns false when the
  // handback was refused for an anchor.
  const capturedLinesHaveAnchorOrAlias = (allLines: string[]): boolean => {
    for (const l of allLines) {
      if (l.trim() === '' || isFullLineComment(l)) continue;
      // Key-tail extraction without a backtracking regex (CodeQL
      // js/polynomial-redos, review T3-tail6): the line text is attacker-
      // controlled bundle content, and the previous pattern's
      // leading-whitespace + alternation form backtracked quadratically on
      // repeated tabs. Walk the whitespace, then the quoted-or-bare key run,
      // then require the colon — same language, linear time.
      let i = 0;
      while (i < l.length && (l[i] === ' ' || l[i] === '\t')) i++;
      let colon = -1;
      if (l[i] === '"' || l[i] === "'") {
        // Escape-aware close (review CodeRabbit round 3): a double-quoted key
        // may contain `\"` — the first raw quote is not the closer, and
        // stopping there misreads the value tail as an alias-bearing key.
        let close = -1;
        for (let s = i + 1; s < l.length; s++) {
          if (l[i] === '"' && l[s] === '\\') { s++; continue; }
          if (l[s] === l[i]) { close = s; break; }
        }
        if (close !== -1 && l[close + 1] === ':') {
          colon = close + 1;
          // A key-node anchor (`&x key: v`) rides the KEY, not the tail — the
          // value-only scan missed it (review CodeRabbit round 2).
          if (hasNodeStartAnchorOrAlias(l.slice(i, close))) return true;
        }
      } else {
        let j = i;
        while (j < l.length && l[j] !== ':' && l[j] !== '#') j++;
        if (j < l.length && l[j] === ':' && j > i) {
          colon = j;
          if (hasNodeStartAnchorOrAlias(l.slice(i, j))) return true;
        }
      }
      const tail = colon !== -1 ? l.slice(colon + 1) : l.trimStart();
      if (hasNodeStartAnchorOrAlias(tail)) return true;
    }
    return false;
  };
  const handBack = (key: string, line: string, captured: string[], opts?: { allowAnchors?: boolean }): boolean => {
    if (!opts?.allowAnchors && capturedLinesHaveAnchorOrAlias([line, ...captured])) {
      issues.push({ key, reason: 'anchor_or_alias' });
      return false;
    }
    raw[key] = [line, ...captured].join('\n');
    return true;
  };

  let i = 1;
  while (i < closingIndex) {
    const line = lines[i];
    // §A3a: a line whose first non-blank character is `#` is skipped; blank
    // lines carry no key. §A3b: a line starting with whitespace is never a
    // top-level key — before any key it is ignored (after a key it was
    // already consumed by that key's capture).
    if (line.trim() === '' || isFullLineComment(line) || /^[ \t]/.test(line)) {
      i++;
      continue;
    }

    // §A3e: `&`/`*` at the key node's start. The whole line is rejected to
    // issues only — never kept as raw lines, never mapped.
    if (line[0] === '&' || line[0] === '*') {
      const guess = matchFrontmatterKeyValue(line);
      issues.push({ key: guess ? parseKey(guess.key) : line.trim(), reason: 'anchor_or_alias' });
      i++;
      continue;
    }

    const kv = matchFrontmatterKeyValue(line);
    if (!kv) {
      i++;
      continue;
    }
    const key = parseKey(kv.key);
    const valueText = stripInlineComment(line.slice(kv.key.length + 1));

    if (valueText.length === 0) {
      // A key with no inline value opens a block (§A3c): a block mapping, a
      // block list (scalars, single-line flow collections, or `- k: v` with
      // aligned continuations), or — first line a `|`/`>` indicator — a
      // block scalar. Anything the one-level grammar cannot represent is
      // handed back unparsed (§A3d); an anchor anywhere in the block sends
      // the key to issues only, never to raw (§A3e).
      const region = captureRawLines(lines, i + 1, closingIndex, true);
      const blockLines = region.captured.filter((l) => l.trim() !== '' && !isFullLineComment(l));
      if (blockLines.length === 0) {
        // No inline value and no block: an empty list, as today.
        frontmatter[key] = [];
      } else {
        const block = parseBlockLines(blockLines);
        if (block.ok) {
          // `__proto__` (T4-R3 F5): a block under that key would mutate the
          // container's prototype — skipped, never representable.
          if (key !== '__proto__') frontmatter[key] = block.value;
        } else if (block.reason === 'anchor_or_alias') {
          issues.push({ key, reason: 'anchor_or_alias' });
        } else {
          // handBack refuses the handback when the captured lines carry an
          // anchor (§A3e), pushing `anchor_or_alias` itself.
          if (handBack(key, line, region.captured)) issues.push({ key, reason: block.reason });
        }
      }
      i = region.next;
      continue;
    }

    // §A3e: an anchor/alias at the value node's start is rejected to issues
    // only — never raw, never mapped.
    if (hasNodeStartAnchorOrAlias(valueText)) {
      issues.push({ key, reason: 'anchor_or_alias' });
      i++;
      continue;
    }

    // §A3d: a value that starts with a block-scalar indicator (`|` or `>`,
    // indicators included) is a block scalar — its indented lines are literal
    // text the parser does not read.
    if (/^[|>][-+0-9]*$/.test(valueText)) {
      const region = captureRawLines(lines, i + 1, closingIndex, false);
      // Block scalar: content is literal text — the §A3e exception applies.
      handBack(key, line, region.captured, { allowAnchors: true });
      issues.push({ key, reason: 'block_scalar' });
      i = region.next;
      continue;
    }

    // Lines after the key line that belong to it (§A3d capture; column-0
    // lines stop it). A non-blank, non-comment one is a continuation of the
    // inline value (§A3b) and makes the key unrepresentable.
    const region = captureRawLines(lines, i + 1, closingIndex, false);
    const hasContinuation = region.captured.some((l) => l.trim() !== '' && !isFullLineComment(l));

    // OKF v0.2 flow collections: { k: v, k: v } and [ a, b, c ], at most one
    // level of nesting (spec §2.6). Rejections come back with the reason the
    // issue entry carries (§A3d).
    if (valueText.startsWith('{') || valueText.startsWith('[')) {
      const flow = valueText.startsWith('{')
        ? parseFlowMappingE(valueText)
        : parseFlowSequenceE(valueText);
      if (flow.ok) {
        if (hasContinuation) {
          if (handBack(key, line, region.captured)) issues.push({ key, reason: 'multiline_scalar' });
        } else {
          // `__proto__` (T4-R3 F5): skipped, as at the block site above.
          if (key !== '__proto__') frontmatter[key] = flow.value;
        }
        i = region.next;
        continue;
      }
      if (flow.reason === 'anchor_or_alias') {
        issues.push({ key, reason: 'anchor_or_alias' });
        i++;
        continue;
      }
      // Malformed. A flow collection left open with its continuation in
      // column 0 has no capturable lines: the key is dropped and listed in
      // issues only.
      if (flowIsOpen(valueText) && region.captured.length === 0) {
        issues.push({ key, reason: 'malformed' });
        i++;
        continue;
      }
      if (handBack(key, line, region.captured)) issues.push({ key, reason: 'malformed' });
      i = region.next;
      continue;
    }

    // §A3b: a quoted string left open continues on the indented lines below.
    const quoteOpen = (valueText[0] === '"' || valueText[0] === "'") && !quoteCloses(valueText);
    const value = parseScalarValue(valueText);
    if (quoteOpen || hasContinuation) {
      if (handBack(key, line, region.captured)) issues.push({ key, reason: 'multiline_scalar' });
      i = region.next;
      continue;
    }
    frontmatter[key] = value;
    // §A3f: an inexact plain scalar keeps its parsed value AND its line —
    // re-serializing it would differ from the source text — with no issue.
    // A non-finite number (e.g. a foreign `n: 1e999`) is exactness-checked
    // WITHOUT calling serializeValue — throwing there would abort the whole
    // import and break the "a foreign bundle never crashes the parse"
    // contract (review T4-r1 B1). Inexact → raw handback, like any other
    // lossy scalar.
    const valueIsNonFinite = typeof value === 'number' && !Number.isFinite(value);
    if (valueText[0] !== '"' && valueText[0] !== "'" && (valueIsNonFinite || serializeValue(value) !== valueText)) {
      raw[key] = line;
    }
    i = region.next;
  }

  if (typeof frontmatter['type'] !== 'string') {
    frontmatter['type'] = '';
  }

  const restLines = lines.slice(closingIndex + 1);
  const rest = restLines.length > 0 ? restLines.join('\n') : '';

  return { frontmatter: frontmatter as OkfFrontmatter, rest, raw, issues };
}
