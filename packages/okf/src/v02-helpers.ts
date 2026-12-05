import type {
  OkfVerified,
  OkfVerifiedEntry,
  OkfSource,
  OkfSourceUsageWindow,
} from './types';
import { parseOkfTimestamp } from './v03-helpers';

export type TrustTier = 'unverified' | 'machine-confirmed' | 'human-reviewed';

/**
 * #510 (owner pin 2026-12-04): a corrupt stored `okf_verified` element —
 * `null`, a scalar, an array — is ABSENT. It is dropped before tiering so it
 * can neither throw in the currency-restricted branch nor misread as a
 * verified event in the unrestricted one. Deliberately looser than
 * `parseVerifiedFlexible`'s element filter (which also demands string `by`
 * and `at`): a plain `{}` or `{ by: 123 }` still counts as an event here.
 */
function isPlainObjectElement(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * #510 (import-side companion to the read guard): an import payload's
 * `okf_verified` list is cleaned through the same plain-object rule before
 * it is persisted, so engine write paths never store a corrupt element
 * (null / scalar / array) even when the dump carries one. A non-array value
 * reads as absent — the payload contract already types this field as a list.
 */
export function sanitizeVerifiedElements(value: unknown): OkfVerified {
  if (!Array.isArray(value)) return [];
  return value.filter(isPlainObjectElement) as OkfVerified;
}

/**
 * OKF v0.3 §5.3 trust currency (spec okf-v03 §A2, ruling R2). Optional second
 * parameter `generatedAt`: epoch ms or a parseable timestamp string. When
 * provided, only events whose parsed `at >= generatedAt` are current (an
 * event whose `at` does not parse is ignored for tiering, kept as history);
 * a `generatedAt` that is present but unreadable means NO event is current.
 * When no event is current the tier is 'unverified' — it can only go down.
 * When `generatedAt` is absent, all events are current, which
 * reproduces the v0.2 sticky rule exactly (R2). §11.2 rule 2: `verified` may
 * be a bare mapping.
 */
export function deriveTrustTier(
  verified: OkfVerified | OkfVerifiedEntry | undefined,
  generatedAt?: number | string | null,
): TrustTier {
  const events: OkfVerifiedEntry[] = !verified
    ? []
    : Array.isArray(verified)
      ? verified.filter(isPlainObjectElement)
      : isPlainObjectElement(verified)
        ? [verified as OkfVerifiedEntry]
        : [];
  if (events.length === 0) return 'unverified';

  const restricted = generatedAt !== undefined && generatedAt !== null;
  const cutoff = restricted ? parseOkfTimestamp(generatedAt) : null;

  const isCurrent = (v: OkfVerifiedEntry): boolean => {
    if (!restricted) return true;
    const at = parseOkfTimestamp(v.at);
    if (at == null) return false;
    return cutoff != null && at >= cutoff;
  };

  // Owner amendment 2026-12-03: tier from CURRENT events only — when no
  // event is current (all `at`s stale or unparseable, or `generatedAt`
  // itself unreadable) the tier is 'unverified', not 'machine-confirmed'.
  const current = events.filter(isCurrent);
  if (current.length === 0) return 'unverified';

  for (const v of current) {
    if (typeof v?.by === 'string' && v.by.startsWith('human:')) {
      return 'human-reviewed';
    }
  }
  return 'machine-confirmed';
}

/**
 * OKF v0.3 §5.5: a consumer MUST NOT treat a `stale_after` value that it
 * cannot parse as fresh. `null`/`undefined`, an empty or whitespace-only
 * string are absent — not stale (§11.2 rule 1). A finite number, or a string
 * `parseOkfTimestamp` accepts, compares as `now >= cutoff`. Anything else —
 * a string that does not parse, a non-finite number — is STALE.
 */
export function isStaleAfter(staleAfter: string | number | null, now: number): boolean {
  if (staleAfter == null) return false;
  if (typeof staleAfter === 'number') {
    return Number.isFinite(staleAfter) ? now >= staleAfter : true;
  }
  if (typeof staleAfter !== 'string') return true;
  if (staleAfter.trim().length === 0) return false;
  const cutoff = parseOkfTimestamp(staleAfter);
  if (cutoff != null) return now >= cutoff;
  return true;
}

export function parseVerifiedFlexible(value: unknown): OkfVerified {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.filter(
      (v): v is OkfVerifiedEntry =>
        !!v && typeof v === 'object' && typeof (v as any).by === 'string' && typeof (v as any).at === 'string',
    );
  }
  if (typeof value === 'object' && typeof (value as any).by === 'string' && typeof (value as any).at === 'string') {
    return [value as OkfVerifiedEntry];
  }
  return [];
}

/**
 * OKF v0.3 §A4 (spec okf-v03, refinement 26): mirror of
 * `parseVerifiedFlexible`. §11.2 rule 2: `sources` may be a bare mapping —
 * one item ⇒ a list with one item. An entry is kept only when it is a
 * mapping whose REQUIRED `resource` is a non-empty string (§5.1, §11.2
 * rule 3); every other entry is ignored and counted in `ignored` so a
 * consumer can report the count (§B13 `sources_entry_invalid`). `null`,
 * `undefined` and unrecognizable shapes are absent — nothing to keep,
 * nothing to count. The kept entries are the caller's own objects,
 * unmodified (extras ride along; refinement 47).
 */
export function parseSourcesFlexible(value: unknown): { sources: OkfSource[]; ignored: number } {
  const isValidSource = (v: unknown): v is OkfSource =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    typeof (v as any).resource === 'string' &&
    (v as any).resource !== '';
  if (value == null) return { sources: [], ignored: 0 };
  if (Array.isArray(value)) {
    const sources: OkfSource[] = [];
    let ignored = 0;
    for (const entry of value) {
      if (isValidSource(entry)) sources.push(entry);
      else ignored += 1;
    }
    return { sources, ignored };
  }
  // A bare mapping is the one item of §11.2 rule 2: the same per-entry
  // rule decides keep vs ignore-and-count. Anything else (a scalar) is
  // not an entry — absent, like parseVerifiedFlexible.
  if (isValidSource(value)) return { sources: [value], ignored: 0 };
  if (typeof value === 'object') return { sources: [], ignored: 1 };
  return { sources: [], ignored: 0 };
}

export function formatVerifiedJson(entries: OkfVerified): string {
  // Sort by Date.parse() instant so different ISO 8601 offsets don't re-order
  // (lexical sort put `2026-01-01T00:00:00-08:00` before `2026-01-01T05:00:00Z`,
  // even though the latter is later in real time). Falls back to a deterministic
  // lexical tiebreak only when one or both values fail to parse.
  // #510: corrupt elements (null / scalar / array) are absent — dropped, not read.
  const sorted = entries.filter(isPlainObjectElement).sort((a, b) => {
    // §5 timestamps parse through parseOkfTimestamp: an offset-less date-time
    // is invalid (§13.2) and must not sort by the importing machine's zone.
    const ta = parseOkfTimestamp(a.at);
    const tb = parseOkfTimestamp(b.at);
    const fa = ta != null;
    const fb = tb != null;
    if (fa && fb) return ta - tb;
    if (fa && !fb) return -1;
    if (!fa && fb) return 1;
    return a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
  });
  return JSON.stringify(sorted);
}

export function formatSourcesJson(sources: OkfSource[], sharedWindow?: OkfSourceUsageWindow | null): string {
  const folded = sources.map((s) =>
    s.usage_window ? s : sharedWindow ? { ...s, usage_window: sharedWindow } : s,
  );
  return JSON.stringify(folded);
}

export function latestVerified(
  entries: OkfVerified | undefined,
  _now: number,
): { by: string; at: number } | null {
  if (!entries || entries.length === 0) return null;
  let best: OkfVerifiedEntry | null = null;
  let bestAt = -Infinity;
  for (const e of entries) {
    if (!isPlainObjectElement(e)) continue; // #510: corrupt element is absent
    const ts = parseOkfTimestamp(e.at);
    if (ts != null && ts > bestAt) {
      best = e;
      bestAt = ts;
    }
  }
  if (!best) return null;
  return { by: best.by, at: bestAt };
}

const URL_LINE = /^\s*-\s+(https?:\/\/\S+)\s*$/;

export function parseCitationsList(body: string): string[] {
  // Find a '# Citations' (case-insensitive) heading; collect URL list lines
  // until the next heading or EOF. Headings inside fenced code blocks
  // (``` and ~~~) are ignored so a Markdown example containing
  // `# Citations` and URL bullets is not imported as real provenance.
  //
  // Fence tracking retains the full opening fence length: a 4-backtick
  // opener is only closed by a 4+ backtick line of the same character
  // followed by whitespace (CommonMark §4.5). Tracking only the marker
  // char let ``` close ```` blocks, which then exposed the next line as
  // a URL bullet and imported it as synthetic provenance (see #90 review).
  const lines = body.split(/\r?\n/);
  let inFence = false;
  let fenceMarker = '';
  let fenceLength = 0;
  let startIdx = -1;
  const isFenceClose = (marker: string, fullMatch: string, line: string): boolean => {
    if (marker[0] !== fenceMarker) return false;
    if (marker.length < fenceLength) return false;
    return /^\s*$/.test(line.slice(fullMatch.length));
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*(```+|~~~+)/.exec(line);
    if (fence) {
      const marker = fence[1]!;
      if (!inFence) {
        inFence = true;
        fenceMarker = marker[0]!;
        fenceLength = marker.length;
      } else if (isFenceClose(marker, fence[0], line)) {
        inFence = false;
        fenceMarker = '';
        fenceLength = 0;
      }
      continue;
    }
    if (!inFence && /^\s*#{1,2}\s*citations\s*$/i.test(line)) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return [];
  const out: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    // Closing fence or a new heading exits the citations section.
    const fence = /^\s*(```+|~~~+)/.exec(line);
    if (fence) {
      const marker = fence[1]!;
      if (!inFence) {
        inFence = true;
        fenceMarker = marker[0]!;
        fenceLength = marker.length;
        continue;
      }
      if (isFenceClose(marker, fence[0], line)) {
        inFence = false;
        fenceMarker = '';
        fenceLength = 0;
      }
      continue;
    }
    if (!inFence && /^\s*#{1,2}\s+/.test(line)) break; // next heading
    // Skip URL line matching inside open fences — body's narrative code
    // examples must not contaminate provenance.
    if (inFence) continue;
    const m = URL_LINE.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}