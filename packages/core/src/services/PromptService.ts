import {
  INGEST_SYSTEM_PROMPT,
  LIBRARIAN_SYSTEM_PROMPT,
  HEAL_SYSTEM_PROMPT,
  ONTOLOGY_BACKFILL_SYSTEM_PROMPT,
  OPS_EXTRACT_SYSTEM_PROMPT,
  OPS_RESOLVE_SYSTEM_PROMPT,
  groundingEvidenceBlock,
  guidanceSection,
  GUIDANCE_MAX_CHARS,
} from '../prompts';

/** Why a pass or call will not carry guidance (specs/librarian-guidance). */
export interface GuidanceDiagnostic {
  code: 'guidance_too_long' | 'guidance_resolver_failed';
  detail?: {
    guidanceLength?: number;
    guidanceSource?: 'per_entity' | 'default';
    reason?: 'threw' | 'non_string';
  };
}
import type { DegradedRecord, PromptOverrides, OntologyPromptContext, WikiInstructions } from '../types';

/** Backfill builders accept the backfill context only: a write context (branded) is rejected. */
type BackfillOntologyContext = OntologyPromptContext & { site?: never };
import {
  HEAL_ANCHORS_PER_CANDIDATE,
  HEAL_ANCHOR_BODY_CHARS,
  HEAL_MAX_ANCHORS,
  HEAL_MAX_FACT_BODY_CHARS_L3,
} from '../utils/healConstants';
import { safeSlice } from '../utils/pure';
import {
  buildGroundingCorpus,
  type GroundingWriter,
  type ResolvedGrounding,
} from '../utils/grounding';
import type { LabeledEvent } from './librarian/ops/text';

export class PromptService {
  constructor(
    private globalOverrides?: PromptOverrides,
    private grounding: ResolvedGrounding | null = null,
  ) {}

  /**
   * Specs/librarian-guidance: resolve the effective guidance for one pass
   * or call — default `config.prompts.guidance`, per-entity
   * `config.librarian.guidanceForEntity` winning when it returns a
   * non-empty (trimmed) string. Synchronous: a resolver that throws,
   * returns a thenable (its rejection is swallowed with a no-op handler;
   * a throwing `then` counts too), or returns any non-string value is
   * treated as "no value" and reported in `diagnostic`. Over-cap text
   * (UTF-16 units, verbatim) is not sent and reported in `diagnostic`.
   * Emits nothing itself; the caller emits, immediately at resolution.
   */
  static resolveGuidance(
    config: import('../types').WikiConfig | undefined,
    entityId: string,
  ): { guidance?: string; diagnostic?: GuidanceDiagnostic } {
    let source: 'per_entity' | 'default' | null = null;
    let effective: string | undefined;
    let resolverDiagnostic: GuidanceDiagnostic | undefined;

    const defaultValue = config?.prompts?.guidance;
    const resolver = config?.librarian?.guidanceForEntity;
    let entityValue: unknown;
    if (resolver) {
      try {
        entityValue = resolver(entityId);
        if (entityValue === undefined) {
          // Stated fallback: no per-entity value this call.
        } else if (typeof entityValue === 'string') {
          if (entityValue.trim() !== '') {
            source = 'per_entity';
            effective = entityValue;
          }
        } else {
          // Thenable rejection must never surface as an unhandled
          // rejection; a `then` that throws is handled by the wrapper.
          try {
            (entityValue as { then?: (onOk: () => void, onErr: () => void) => unknown })
              ?.then?.(() => undefined, () => undefined);
          } catch { /* treated like any other non-string below */ }
          resolverDiagnostic = {
            code: 'guidance_resolver_failed',
            detail: { reason: 'non_string' },
          };
        }
      } catch {
        resolverDiagnostic = { code: 'guidance_resolver_failed', detail: { reason: 'threw' } };
      }
    }

    if (source === null && defaultValue !== undefined && defaultValue.trim() !== '') {
      source = 'default';
      effective = defaultValue;
    }
    if (source === null || effective === undefined) {
      return resolverDiagnostic ? { diagnostic: resolverDiagnostic } : {};
    }

    // Cap measures the value as sent: verbatim, untrimmed.
    if (effective.length > GUIDANCE_MAX_CHARS) {
      return {
        diagnostic: {
          code: 'guidance_too_long',
          detail: { guidanceLength: effective.length, guidanceSource: source },
        },
      };
    }
    return resolverDiagnostic ? { guidance: effective, diagnostic: resolverDiagnostic } : { guidance: effective };
  }

  /** The resolved grounding config when `writer` is in `grounding.writers`; otherwise null (spec §6.2). */
  groundingFor(writer: GroundingWriter): ResolvedGrounding | null {
    return this.grounding?.writers.has(writer) ? this.grounding : null;
  }

  /** Appended after any override and after ontology context, so it is always last. */
  private appendGrounding(systemPrompt: string, writer: GroundingWriter): string {
    const cfg = this.groundingFor(writer);
    return cfg ? `${systemPrompt}\n\n${groundingEvidenceBlock(writer, cfg)}` : systemPrompt;
  }

  /**
   * Specs/librarian-guidance: append the marked guidance section (with the
   * general leave-out rule) to the ALREADY-HYDRATED system prompt — after
   * ontology, immediately before grounding. The guidance text is never
   * run through hydration, so `{{…}}` inside it cannot change a builder's
   * template branch or be expanded with data. No-op on empty input.
   */
  private appendGuidance(systemPrompt: string, guidance?: string): string {
    if (!guidance) return systemPrompt;
    return `${systemPrompt}\n\n${guidanceSection(guidance)}`;
  }

  private hydrate(template: string, variables: Record<string, unknown>): string {
    return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key) => {
      const value = variables[key];
      if (value === undefined) return _match;
      return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    });
  }

  private hasOntologyPlaceholders(template: string): boolean {
    return /\{\{\s*ontology(?:Manifest|ModeInstructions)\s*\}\}/.test(template);
  }

  /** Removes ontology placeholders until none remain, so a nested form cannot reassemble one (closes CodeQL #11). */
  private stripOntologyPlaceholders(template: string): string {
    let out = template;
    let prev: string;
    do {
      prev = out;
      out = out.replace(/\{\{\s*ontology(?:Manifest|ModeInstructions)\s*\}\}/g, '');
    } while (out !== prev);
    return out;
  }

  /** Write-site variant (ingest, librarian, ops extract). Body identical to the backfill variant by design (specs/type-on-write §5). */
  private buildWriteSystemPrompt(
    template: string,
    variables: Record<string, unknown>,
    ontologyContext: OntologyPromptContext | null | undefined,
  ): string {
    const hasOntologyPlaceholders = this.hasOntologyPlaceholders(template);
    // Strip before hydration so variable values (document text) are never edited.
    const effective = hasOntologyPlaceholders && ontologyContext == null
      ? this.stripOntologyPlaceholders(template)
      : template;

    const shouldHydrate = Object.keys(variables).some((key) =>
      new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`).test(effective),
    ) || (ontologyContext != null && hasOntologyPlaceholders);

    // Only the two prompt fields hydrate; the brand is never a template variable.
    const hydrated = shouldHydrate
      ? this.hydrate(effective, {
        ...variables,
        ...(ontologyContext
          ? { ontologyManifest: ontologyContext.ontologyManifest, ontologyModeInstructions: ontologyContext.ontologyModeInstructions }
          : {}),
      })
      : effective;

    return hasOntologyPlaceholders ? hydrated : this.appendWriteOntology(hydrated, ontologyContext);
  }

  private appendWriteOntology(systemPrompt: string, ctx: OntologyPromptContext | null | undefined): string {
    if (!ctx) return systemPrompt;
    return `${systemPrompt}\n\n${ctx.ontologyModeInstructions}`;
  }

  /** Backfill-site variant. Body identical to the write variant by design (specs/type-on-write §5). */
  private buildBackfillSystemPrompt(
    template: string,
    variables: Record<string, unknown>,
    ontologyContext: BackfillOntologyContext | null | undefined,
  ): string {
    const hasOntologyPlaceholders = this.hasOntologyPlaceholders(template);
    // Strip before hydration so variable values (document text) are never edited.
    const effective = hasOntologyPlaceholders && ontologyContext == null
      ? this.stripOntologyPlaceholders(template)
      : template;

    const shouldHydrate = Object.keys(variables).some((key) =>
      new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`).test(effective),
    ) || (ontologyContext != null && hasOntologyPlaceholders);

    const hydrated = shouldHydrate
      ? this.hydrate(effective, { ...variables, ...(ontologyContext ?? {}) })
      : effective;

    return hasOntologyPlaceholders ? hydrated : this.appendBackfillOntology(hydrated, ontologyContext);
  }

  private appendBackfillOntology(systemPrompt: string, ctx: BackfillOntologyContext | null | undefined): string {
    if (!ctx) return systemPrompt;
    return `${systemPrompt}\n\n${ctx.ontologyModeInstructions}`;
  }

  buildIngestPrompt(
    documentChunk: string,
    runtimeOverride?: string,
    ontologyContext?: OntologyPromptContext | null,
    guidance?: string,
  ): { systemPrompt: string; userPrompt: string } {
    const template = runtimeOverride ?? this.globalOverrides?.ingestSystemPrompt ?? INGEST_SYSTEM_PROMPT;
    const hasDocumentChunk = /\{\{\s*documentChunk\s*\}\}/.test(template);
    if (hasDocumentChunk || this.hasOntologyPlaceholders(template)) {
      return {
        systemPrompt: this.appendGrounding(this.appendGuidance(this.buildWriteSystemPrompt(template, { documentChunk }, ontologyContext), guidance), 'ingest'),
        userPrompt: hasDocumentChunk ? 'Please extract the facts.' : `Document Chunk:\n${documentChunk}`,
      };
    }
    return {
      systemPrompt: this.appendGrounding(this.appendGuidance(this.appendWriteOntology(template, ontologyContext), guidance), 'ingest'),
      userPrompt: `Document Chunk:\n${documentChunk}`,
    };
  }

  buildLibrarianPrompt(
    events: unknown[],
    currentFacts: unknown[],
    runtimeOverride?: string,
    ontologyContext?: OntologyPromptContext | null,
    guidance?: string,
  ): { systemPrompt: string; userPrompt: string; groundingCorpus?: string[] } {
    const template = runtimeOverride ?? LIBRARIAN_SYSTEM_PROMPT;
    const hasEvents = /\{\{\s*events\s*\}\}/.test(template);
    const hasCurrentFacts = /\{\{\s*currentFacts\s*\}\}/.test(template);
    // grounding: spec §6.3, event summaries only — the "Current Facts" shown
    // beside them are excluded so a new inference cannot be grounded by an
    // earlier one. A template that places {{currentFacts}} without {{events}}
    // never shows the events, so they are not in the corpus either.
    const eventsShown = hasEvents || !hasCurrentFacts;
    const corpusField = this.groundingFor('librarian')
      ? { groundingCorpus: buildGroundingCorpus(eventsShown ? events.map(summaryOf) : []) }
      : {};
    if (hasEvents || hasCurrentFacts || this.hasOntologyPlaceholders(template)) {
      return {
        systemPrompt: this.appendGrounding(this.appendGuidance(this.buildWriteSystemPrompt(template, { events, currentFacts }, ontologyContext), guidance), 'librarian'),
        userPrompt: (hasEvents || hasCurrentFacts)
          ? 'Please synthesize the context.'
          : `Events:\n${JSON.stringify(events, null, 2)}\n\nCurrent Facts:\n${JSON.stringify(currentFacts, null, 2)}`,
        ...corpusField,
      };
    }
    return {
      systemPrompt: this.appendGrounding(this.appendGuidance(this.appendWriteOntology(template, ontologyContext), guidance), 'librarian'),
      userPrompt: `Events:\n${JSON.stringify(events, null, 2)}\n\nCurrent Facts:\n${JSON.stringify(currentFacts, null, 2)}`,
      ...corpusField,
    };
  }

  /**
   * Heal-prompt level interpretation for the `attemptLevel` ladder.
   *
   * Caller contract: `documentAnchors` may be a slice sized for `batch.length`
   * or a larger set (e.g. a cache hit from `_selectHealAnchors`). This function
   * applies the prompt-side anchor cap `min(HEAL_MAX_ANCHORS=50, batch.length
   * * HEAL_ANCHORS_PER_CANDIDATE=4)` so the rendered prompt is bounded
   * regardless of caller input. `HEAL_MAX_ANCHORS` and
   * `HEAL_ANCHORS_PER_CANDIDATE` live here too — keeping the formula
   * co-located with its application avoids a "MaintenanceService policy"
   * import cycle (`PromptService` is constructed before `MaintenanceService`
   * exists) and makes the cap testable without a `MaintenanceService`
   * instance. Task 3 exports the same two constants from `MaintenanceService`
   * for caller-side overfetch sizing; the values must match.
   *
   * Level semantics:
   * - L0: allTasks + recentEvents + full candidate bodies; anchors re-capped
   * - L1: drop allTasks; recentEvents present; candidate bodies full
   * - L2: drop allTasks and recentEvents; candidate bodies full
   * - L3: drop allTasks and recentEvents; truncate each candidate body to
   *   `bodyTruncationChars` and emit a `degraded` record per truncated fact
   */
  buildHealPrompt(
    healCandidates: unknown[],
    documentAnchors: unknown[],
    allTasks: unknown[],
    recentEvents: unknown[],
    runtimeOverride: string | undefined,
    attemptLevel: 0 | 1 | 2 | 3,
    bodyTruncationChars: number = HEAL_MAX_FACT_BODY_CHARS_L3,
  ): { prompts: { systemPrompt: string; userPrompt: string }; degraded: DegradedRecord[]; groundingCorpus?: string[] } {
    // L0: all context. L1: drop allTasks. L2: also drop recentEvents.
    const effectiveTasks = attemptLevel >= 1 ? [] : allTasks;
    const effectiveEvents = attemptLevel >= 2 ? [] : recentEvents;

    // L0 anchor cap: min(HEAL_MAX_ANCHORS, batch.length * HEAL_ANCHORS_PER_CANDIDATE).
    // The caller is responsible for sizing the documentAnchors slice; we re-cap
    // here in case the caller passed a superset (e.g. from _selectHealAnchors
    // cache). Constants live in utils/healConstants so PromptService and
    // MaintenanceService cannot drift apart (spec: "values must match").
    const maxAnchors = Math.max(1, Math.min(HEAL_MAX_ANCHORS, healCandidates.length * HEAL_ANCHORS_PER_CANDIDATE));
    const effectiveAnchors = documentAnchors.slice(0, maxAnchors);

    const template = runtimeOverride ?? this.globalOverrides?.healSystemPrompt ?? HEAL_SYSTEM_PROMPT;
    const hasRecentEvents = /\{\{\s*recentEvents\s*\}\}/.test(template);
    const hasDocumentAnchors = /\{\{\s*documentAnchors\s*\}\}/.test(template);
    const usesPlaceholders =
      /\{\{\s*healCandidates\s*\}\}/.test(template) ||
      hasDocumentAnchors ||
      /\{\{\s*allTasks\s*\}\}/.test(template) ||
      hasRecentEvents;

    // grounding: only when heal is a grounding writer do anchors show a
    // clipped body, and the corpus is built from exactly what this prompt
    // shows (spec §6.3, rev 7). A placeholder template shows a source only
    // when it places that source's placeholder. lifecycle_status decides
    // corpus membership but is never shown to the model: an anchor whose
    // status is present and neither `stable` nor `deprecated` is left out
    // (spec §B4 reads); a status absent from the row (the anchor read
    // without the column) is treated as today.
    const healGrounding = this.groundingFor('heal');
    const promptAnchors = healGrounding ? effectiveAnchors.map(toGroundingAnchor) : effectiveAnchors;
    const eventsShown = !usesPlaceholders || hasRecentEvents;
    const anchorsShown = !usesPlaceholders || hasDocumentAnchors;
    const groundingCorpus = healGrounding
      ? buildGroundingCorpus([
          ...(eventsShown ? effectiveEvents.map(summaryOf) : []),
          ...(anchorsShown
            ? effectiveAnchors
                .map((a, i) => ({ status: (a as { lifecycle_status?: unknown } | null)?.lifecycle_status, shown: promptAnchors[i] }))
                .filter((x) => x.status === undefined || x.status === 'stable' || x.status === 'deprecated')
                .map((x) => (x.shown as { body?: unknown } | null)?.body)
            : []),
        ])
      : null;

    // L3: truncate each candidate's body independently. A fact whose body
    // is already <= bodyTruncationChars passes through unchanged; the
    // caller sees that fact is absent from `degraded` and can treat the
    // result as if no truncation had occurred.
    const { shapedCandidates, degraded } = applyBodyTruncation(
      healCandidates,
      attemptLevel,
      bodyTruncationChars,
    );
    const corpusField = groundingCorpus !== null ? { groundingCorpus } : {}; // grounding

    if (usesPlaceholders) {
      return {
        prompts: {
          systemPrompt: this.appendGrounding(this.hydrate(template, {
            healCandidates: shapedCandidates,
            documentAnchors: promptAnchors,
            allTasks: effectiveTasks,
            recentEvents: effectiveEvents,
          }), 'heal'),
          userPrompt: 'Please heal the memory graph.',
        },
        degraded,
        ...corpusField,
      };
    }
    return {
      prompts: {
        systemPrompt: this.appendGrounding(template, 'heal'),
        userPrompt: `Heal Candidates:\n${JSON.stringify(shapedCandidates, null, 2)}\nDocument Anchors (DO NOT MODIFY OR DELETE):\n${JSON.stringify(promptAnchors, null, 2)}\nAll Tasks:\n${JSON.stringify(effectiveTasks, null, 2)}\nRecent Events:\n${JSON.stringify(effectiveEvents, null, 2)}\nThe following document anchors are provided for contradiction detection only. Do not include them in \`downgraded\`, \`deleted\`, or \`newFacts\`.`,
      },
      degraded,
      ...corpusField,
    };
  }

  buildOntologyBackfillPrompt(
    facts: unknown[],
    runtimeOverride?: string,
    ontologyContext?: BackfillOntologyContext | null,
    candidateSections?: string,
  ): { systemPrompt: string; userPrompt: string } {
    const template = runtimeOverride ?? this.globalOverrides?.ontologyBackfillSystemPrompt ?? ONTOLOGY_BACKFILL_SYSTEM_PROMPT;
    const hasFacts = /\{\{\s*facts\s*\}\}/.test(template);
    // NOTE (#381, review M5): the {{facts}}/ontology-placeholder branch below
    // returns BEFORE the per-fact candidate sections are appended — a host that
    // overrides the backfill prompt with a placeholder template silently gets
    // no candidates. Documented here rather than silently diverging; the
    // catalog became user-prompt candidate sections in
    // specs/backfill-shortlist-wiring/spec.md.
    if (hasFacts || this.hasOntologyPlaceholders(template)) {
      return {
        systemPrompt: this.buildBackfillSystemPrompt(template, { facts }, ontologyContext),
        userPrompt: hasFacts ? 'Please classify the facts.' : `Facts:\n${JSON.stringify(facts, null, 2)}`,
      };
    }
    // #381 history: the title catalog used to splice into the system prompt
    // between the base prompt and the ontology appendix (E1's seed-only
    // variant measured 28/28 — diagnosis evidence the gap was the blocker;
    // the shipped block was unbenchmarked, results/statement-kinds-e1-*).
    // specs/backfill-shortlist-wiring/spec.md moved it: per-fact candidate
    // sections now ride in the user prompt after the Facts JSON.
    const factsBlock = `Facts:\n${JSON.stringify(facts, null, 2)}`;
    return {
      systemPrompt: this.appendBackfillOntology(template, ontologyContext),
      userPrompt: candidateSections !== undefined ? `${factsBlock}\n\n${candidateSections}` : factsBlock,
    };
  }

  /** Ops extract (spec §5.2): events only — no existing facts. */
  buildOpsExtractPrompt(
    events: LabeledEvent[],
    ontologyContext?: OntologyPromptContext | null,
    guidance?: string,
  ): { systemPrompt: string; userPrompt: string; groundingCorpus?: string[] } {
    const lines = events.map((l) => `${l.label} [${new Date(l.at).toISOString()}] (${l.event.event_type}) ${l.event.summary}`);
    const grounding = this.groundingFor('librarian');
    return {
      systemPrompt: this.appendGrounding(this.appendGuidance(this.appendWriteOntology(OPS_EXTRACT_SYSTEM_PROMPT, ontologyContext), guidance), 'librarian'),
      userPrompt: `Events:\n${lines.join('\n')}`,
      // Corpus entries are one-per-batch-event in batch order (summaries are
      // TEXT NOT NULL, so the filter inside buildGroundingCorpus drops
      // nothing): extract.ts stores a candidate's `sourcePartIndex` as the
      // batch index and buildSourcePointer reads the quote back by it.
      ...(grounding ? { groundingCorpus: buildGroundingCorpus(events.map((l) => l.event.summary)) } : {}),
    };
  }

  /** Ops resolve (spec §5.4): only each item's own neighbours. */
  buildOpsResolvePrompt(
    items: Array<{ item: number; candidate: { title: string; body: string }; existing: Array<{ ref: string; title: string; body: string }> }>,
  ): { systemPrompt: string; userPrompt: string } {
    return { systemPrompt: OPS_RESOLVE_SYSTEM_PROMPT, userPrompt: `Items:\n${JSON.stringify({ items })}` };
  }

  /**
   * The system prompt each writer would send, without hydrating data (spec
   * §8.3). `buildSystemPrompt` with no variables hydrates only ontology
   * placeholders and leaves data placeholders verbatim; heal never receives
   * ontology context, matching `buildHealPrompt`.
   */
  buildInstructionTemplates(
    writeContext: OntologyPromptContext | null,
    librarianStrategy: 'legacy' | 'ops',
    guidance?: string,
    /**
     * The backfill context (specs/type-on-write §5). Omitted: derived from
     * `writeContext`, which preserves the single-context behavior of this
     * method before the split. `WikiMemory.getInstructions` passes it
     * explicitly because an engaged entity's write context is `null` while
     * its backfill prompt still carries the manifest.
     */
    backfillContext?: BackfillOntologyContext | null,
    /**
     * The ingest write context. Omitted: `writeContext`. `getInstructions`
     * passes the context that follows `systemOne.typeOnIngest`: `null` when
     * ingest-time typing is engaged, the un-engaged context otherwise
     * (specs/ingest-time-typing §5).
     */
    ingestContext?: OntologyPromptContext | null,
  ): WikiInstructions {
    const o = this.globalOverrides;
    const backfill: BackfillOntologyContext | null = backfillContext !== undefined
      ? backfillContext
      : writeContext
        ? { ontologyManifest: writeContext.ontologyManifest, ontologyModeInstructions: writeContext.ontologyModeInstructions }
        : null;
    return {
      ingest: this.appendGrounding(this.appendGuidance(this.buildWriteSystemPrompt(o?.ingestSystemPrompt ?? INGEST_SYSTEM_PROMPT, {}, ingestContext !== undefined ? ingestContext : writeContext), guidance), 'ingest'),
      librarian: librarianStrategy === 'ops'
        ? this.appendGrounding(this.appendGuidance(this.appendWriteOntology(OPS_EXTRACT_SYSTEM_PROMPT, writeContext), guidance), 'librarian')
        : this.appendGrounding(this.appendGuidance(this.buildWriteSystemPrompt(LIBRARIAN_SYSTEM_PROMPT, {}, writeContext), guidance), 'librarian'),
      heal: this.appendGrounding(o?.healSystemPrompt ?? HEAL_SYSTEM_PROMPT, 'heal'),
      ontologyBackfill: this.buildBackfillSystemPrompt(o?.ontologyBackfillSystemPrompt ?? ONTOLOGY_BACKFILL_SYSTEM_PROMPT, {}, backfill),
    };
  }
}

/**
 * Truncate candidate bodies at L3 only. Each fact is sliced independently;
 * a fact whose body is at or below the cap passes through unchanged. The
 * trailing marker is what the post-reconcile log line references — an
 * operator scanning the log sees the truncation magnitude without
 * re-querying the fact.
 *
 * A candidate that needs truncation but lacks a string id passes through
 * untruncated: the upstream contract (`WikiFact.id` is a `TEXT PRIMARY KEY`)
 * guarantees string ids in practice, and truncating without an id would
 * emit a body the model can verdict under but with no DegradedRecord for
 * `MaintenanceService.doRunHeal` to reconcile — violating the
 * degraded ⊥ skipped invariant on id.
 */
function applyBodyTruncation(
  candidates: unknown[],
  attemptLevel: 0 | 1 | 2 | 3,
  bodyTruncationChars: number,
): { shapedCandidates: unknown[]; degraded: DegradedRecord[] } {
  if (attemptLevel < 3) {
    return { shapedCandidates: candidates, degraded: [] };
  }
  const shapedCandidates: unknown[] = [];
  const degraded: DegradedRecord[] = [];
  for (const c of candidates) {
    if (typeof c !== 'object' || c === null) {
      shapedCandidates.push(c);
      continue;
    }
    const fact = c as { id?: unknown; body?: unknown };
    const body = typeof fact.body === 'string' ? fact.body : '';
    if (body.length <= bodyTruncationChars) {
      shapedCandidates.push(c);
      continue;
    }
    // A candidate that needs L3 truncation must carry a string id so
    // doRunHeal can reconcile the truncation back to the source row
    // (`HealResult.degraded` is keyed by id, and degraded ⊥ skipped on id).
    // Without one the candidate passes through untruncated — the invariant
    // "every truncated candidate has a DegradedRecord" holds, and the
    // upstream contract (WikiFact.id is a TEXT PRIMARY KEY) means this
    // branch is defensive against future schema drift, not a happy path.
    if (typeof fact.id !== 'string') {
      shapedCandidates.push(c);
      continue;
    }
    const originalBodyChars = body.length;
    // `safeSlice` (utils/pure) keeps the boundary inside a UTF-16 surrogate
    // pair intact — a bare `String.prototype.slice` can land mid-codepoint and
    // emit a lone high surrogate that JSON.stringify turns into U+FFFD. The
    // same hazard is handled for `formatSkipError` log lines in
    // MaintenanceService. Bodies can be emoji-heavy. The returned prefix may
    // be one or two chars shorter than `bodyTruncationChars` when the cut
    // backs off the surrogate boundary, so `truncatedBodyChars` reads from
    // `prefix.length` rather than the requested limit.
    const prefix = safeSlice(body, 0, bodyTruncationChars);
    const truncatedBodyChars = prefix.length;
    const truncated = `${prefix}…[truncated at ${truncatedBodyChars} chars, original was ${originalBodyChars}]`;
    shapedCandidates.push({ ...fact, body: truncated });
    degraded.push({ id: fact.id, originalBodyChars, truncatedBodyChars });
  }
  return { shapedCandidates, degraded };
}

/** An event's `summary` — the only event field that enters a grounding corpus (spec §6.3). */
function summaryOf(event: unknown): unknown {
  return (event as { summary?: unknown } | null)?.summary;
}

/** Prompt shape of a heal anchor when heal is a grounding writer: body clipped, lifecycle_status hidden. */
function toGroundingAnchor(anchor: unknown): unknown {
  if (typeof anchor !== 'object' || anchor === null) return anchor;
  const a = anchor as { id?: unknown; title?: unknown; source_ref?: unknown; body?: unknown };
  return {
    id: a.id,
    title: a.title,
    source_ref: a.source_ref,
    body: typeof a.body === 'string' ? safeSlice(a.body, 0, HEAL_ANCHOR_BODY_CHARS) : '',
  };
}
