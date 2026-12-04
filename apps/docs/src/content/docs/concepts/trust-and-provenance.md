---
title: Trust & provenance
description: Confidence levels, lifecycle status, drafts, grounding, and trust tiers — how Core LLM Wiki tracks how much to believe a fact.
sidebar:
  order: 5
---

LLM output is fallible. Core LLM Wiki records **how** each fact got into memory and **how much to
trust it**, so your app can decide what to show and what to inject into prompts.

## The signals on every fact

| Field | Values | Meaning |
|---|---|---|
| `confidence` | `certain` · `inferred` · `tentative` | How sure the writer (model or user) was |
| `source_type` | `immutable_document` · `librarian_inferred` · `user_stated` · `user_confirmed` | Where the fact came from ([details](/expo-llm-wiki/concepts/how-it-works/#where-facts-come-from-source_type)) |
| `lifecycle_status` | `draft` · `stable` · `deprecated` — or any other imported `status` string, kept verbatim | Review state. Default reads return an unknown value with its raw text; `excludeDrafts` passes a fact only when the status is `stable` or `deprecated`, `lint().unknownStatus` counts the unknown ones, and `setLifecycleStatus(id, entityId, 'stable')` restores one. |
| `source_ref` / `source_hash` | document identifier and SHA-256 hash | Which document the fact was extracted from |
| `okf_verified` | list of `{ by, at }` | Who verified it. The trust tier is derived from **current** events only: an event counts when its `at` is at or after the fact's `generated.at` (the last content write), so a human verification made before a later rewrite no longer confers `human-reviewed`. Among current events, any `human:*` verifier gives `human-reviewed`; events without one give `machine-confirmed`; no current events give `unverified`. |
| `valid_from` / `valid_to` | epoch ms | When the fact was true ([temporal facts](/expo-llm-wiki/guides/temporal-facts/)) |

## Drafts

A fact with `lifecycle_status: 'draft'` hasn't been reviewed. Drafts are **visible by default**.
Hide them per call or globally with `excludeDrafts`:

```ts
await wiki.read('user-1', 'deploy process', { excludeDrafts: true });
```

Promote a draft after review with `promoteDraft()`. See
[Review drafts & grounding](/expo-llm-wiki/guides/drafts-and-grounding/).

## Grounding

When `grounding` is on, chosen writers must **quote the source text** they were shown. A
deterministic check (no LLM involved) verifies the quotes:

- All quotes found → the fact is stored `stable` with trust tier `machine-confirmed`.
- Quotes missing or not found → the fact is stored as a **draft** rather than rejected.

To keep the quoted text itself, store the source with `storeSource()` (added in 9.2.0). The
[source text store](/expo-llm-wiki/guides/source-store/) holds the verbatim document, and
`read(…, { sources })` returns passage windows with offsets, so a quote can be shown next to its
fact.

:::caution[Grounding is not a prompt-injection defense]
Grounding proves a fact quotes its source. It doesn't prove the source is honest. Injected text
in a document can be quoted like any other text. See
[Security](/expo-llm-wiki/project/security/#prompt-injection-trust-boundary).
:::

## Lint

`lint(entityId)` is a read-only health report. It counts dangling edges, manifest violations,
untyped facts, drafts, statuses outside the vocabulary (`unknownStatus`), and unverified
inferences. It never repairs anything.
