---
type: fact
title: Extras fact
tags:
  - demo
  - extras
timestamp: 2026-11-15T08:00:00.000Z
id: f_extra
entity_id: demo
confidence: certain
source_type: user_stated
created_at: 1790812800000
status: stable
generated: { by: "reference_agent/gemini-2.5-pro", at: "2026-11-15T08:00:00.000Z" }
verified: [ { by: "human:ahormati", at: "2026-11-15T09:00:00Z" }, { by: "process:close-check", at: "2026-11-21T02:00:00Z", x-run: close-2026-11 } ]
sources: [ { resource: "https://example.com/methodology", x-checked: 2026-11-01 } ]
description: Financial reporting domain notes from the close process.
x-review-cycle: 14
---

Extras body: top-level and nested extras ride on the wire.

## Related

- [Team-verified fact](./f_team.md)
- [Follow-up task](../tasks/t_follow.md)
