import type { OkfFrontmatter } from './types';
import { serializeFrontmatter, parseFrontmatter, type SerializeFrontmatterOptions } from './frontmatter';

export function buildConceptDocument(
  fm: OkfFrontmatter,
  body: string,
  options?: SerializeFrontmatterOptions,
): string {
  return `${serializeFrontmatter(fm, options)}\n${body}`;
}

/**
 * Reverse of {@link buildConceptDocument}: strips the single leading blank-line
 * separator. The raw lines (`raw`) and issue entries (`issues`) the §A3 parser
 * handed back are passed through beside `frontmatter` — core decides what to
 * do with each (keep the raw lines of an unmapped key, drop and report a
 * mapped one, spec §A3d/§B8).
 */
export function parseConcept(content: string): {
  frontmatter: OkfFrontmatter;
  body: string;
  raw: Record<string, string>;
  issues: ReturnType<typeof parseFrontmatter>['issues'];
} {
  const { frontmatter, rest, raw, issues } = parseFrontmatter(content);
  const body = rest.startsWith('\n') ? rest.slice(1) : rest;
  return { frontmatter, body, raw, issues };
}
