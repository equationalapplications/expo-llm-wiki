---
type: fact
title: Freshness fact
timestamp: 2026-09-01T00:00:00.000Z
id: f_freshness
entity_id: demo
confidence: certain
source_type: user_stated
created_at: 1788220800000
status: stable
stale_after: 2026-09-23T18:00:00Z
generated: { by: "process:cron-nightly", at: "2026-09-01T00:00:00.000Z" }
verified: [ { by: "human:ahormati", at: "2026-09-23T12:00:00Z" } ]
---

Freshness body: the RFC 3339 `stale_after` re-exports as a date-time.
