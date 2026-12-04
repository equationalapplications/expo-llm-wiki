---
type: fact
title: Tool extras fact
tags:
  - demo
id: f_extras
entity_id: demo
confidence: inferred
source_type: librarian_inferred
created_at: 1795564800000
status: stable
generated: { by: "process:cron-nightly", at: "2026-11-25T00:00:00Z" }
x-v: 1.10
x-note: >
  Folded note line one.
  Folded note line two.
x-anchor-demo: &a reusable-value
x-deep:
  a:
    b: 1
---

Tool extras body: the inexact scalar and the folded block round-trip byte-equal as raw lines; the anchor and the over-deep block are reported and dropped.
