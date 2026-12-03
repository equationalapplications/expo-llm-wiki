# OKF profile conformance fixtures

Canonical bundles for [docs/okf-profile.md](../../../docs/okf-profile.md).

- `golden-v1/` — llm-wiki/1: summary prose, `## Related`, event id comments
- `golden-v2/` — llm-wiki/2: `generated`, `verified` (multiple + bare-mapping), `sources` with per-entry `usage_window`, `usage_window` sibling, `status` (lifecycle), `stale_after` (one past-stale fact), footnote body, `Attested Computation` concept as generic fact, task with `status`/`execution_status` rename
- `legacy-profile-0/` — no profile key; exercises tuple-dedup and Related-strip fallbacks
- `golden-v3/` — llm-wiki/3: serializer output — extras (top-level + nested), bundle metadata on the root index, `/`-rooted and relative links, unknown `status`, unparseable + RFC 3339 `stale_after`, a deprecated concept with a `/`-rooted `superseded_by` path, a `team:` verifier, and an ended supersession and an `expire()` archive projected as `status: deprecated` + `x-llm-wiki-lifecycle`
- `edited-v3/` — llm-wiki/3 as another tool would leave it: upstream Appendix A frontmatter on a `facts/` file, an `FP&A reporting handbook` source title, scalar `tags`, a `1.10` extra, a folded two-line scalar, §5.4/§5.5 commented lines, full-line comments, block-form `generated`/`verified`/`sources`, a `description: >` block scalar, a block nested past the bound, an anchor, a type-less file

`SHA256SUMS` checksums both v0.3 trees; the drift guard is the `fixture drift guard` block in [`__tests__/sha256.test.ts`](../__tests__/sha256.test.ts). (`golden-v2` carries its own in-fixture `SHA256SUMS`, guarded by the core conformance suite; the three pre-v0.3 trees have no manifest and must not be moved.) Non-TypeScript implementations should vendor checksummed copies. Do not edit without updating conformance tests and regenerating SHA256SUMS.
