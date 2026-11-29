# Content-hash grounding: re-ingest churn kills hash-first anchors (issue #486)

**Status:** Draft — pending owner approval (2026-11-28). `plan.md` and
`LEDGER.md` follow the spec gate per the house lifecycle
(`specs/README.md`); they are intentionally absent from this draft.
**Date:** 2026-11-28
**Intent check:** The recommended shape below is Curated-Thoughts-side only
(see Proposed change), so it touches no engine schema. If the owner instead
adopts the engine-side stable-identity piece (open question Q2), that shape
adds a column to `source_passages` — a migration INTENT rule 2 explicitly
permits (`INTENT.md`: rule 2 allows migrations that add columns; it
governs schema/migrations only, and needs a migration version plus
`migrations: 'refuse'` handling) — while API additivity rests on
semver, not rule 2. Both candidate shapes keep every public engine export
additive (`packages/core/src/index.ts:18-19` — the `chunkText` /
chunking-defaults exports — `WikiMemory.ts:789,
1183-1206`). INTENT's "How changes are made" step 1 requires **one PR per
cycle, no spec-only merges** (`INTENT.md`; `specs/README.md`: "There are
no spec-only merges"), so a CT-side-only fix cannot merge here as this
spec alone — the merge vehicle is owner question Q3, and its options are
structured around that rule. CT is a separate repository with its own
release process; the CT implementation belongs to CT's cycle.

## Problem

Every sweep over the CT production brain re-arms a mass soft-delete
projection. The issue reports 249 of 1,427 live entries at risk; 43 distinct
dead content hashes. A spot check shows the pattern: text quoted from
chunk_id 28029 (hash `98cc2f2b…`) still exists verbatim as chunk 44843 —
but under a different hash, with line boundaries shifted from 10–29 to
1–28. The content survived; the anchor died anyway.

The anchor dies because the anchor key is a content hash that is bound to
chunk *position*, and every re-ingest/re-chunk shifts positions. Neither
side of the seam owns a chunk identity that survives a re-chunk.

## Root cause

Three facts compose:

1. **The engine has no chunk-level content hash.** `source_documents`
   carries doc-level `source_hash` and `text_hash` only
   (`packages/core/src/db/schema.ts:71-80`, `:75` and `:77`); `text_hash`
   is recomputed, never trusted (`sourceStoreUpsert.ts:47`). There is no
   per-passage or per-chunk hash anywhere in the engine (identifier-level
   grep confirms zero `content_hash`/`contentHash` hits). Passage identity
   is a fresh random TEXT id per write (`schema.ts:82-89`).
2. **A changed store copy destroys engine passage identity wholesale.**
   When a changed `storeSource`/`importDump` copy arrives for an
   existing `source_ref` — when
   `opts.idempotentSamePair` is set, a same-`source_hash` write with a
   differing `text_hash` is refused (`sourceStoreUpsert.ts:61-62`) and a
   fully matching pair returns idempotently without writing
   (`sourceStoreUpsert.ts:61-68`); without the flag even an identical
   same-hash copy falls through — so any existing-row write that is not
   short-circuited hard-DELETEs all of the document's passages and the
   document row (`sourceStoreUpsert.ts:89-93`), then inserts a fresh
   `sdoc_` row and re-cuts passages with fresh random `spas_` ids
   (`sourceStoreUpsert.ts:95-109`). Nothing engine-side is stable
   across a changed store copy. (INTENT's glossary reserves "ingest"
   for `ingestDocument()`, which never touches the store — the
   destroy path's callers are `SourceStoreService.ts:87` and
   `ImportExportService.ts:182`.)
3. **CT's chunk hash is position-bound and its rowids renumber.** CT
   computes `compute_chunk_hash(text, doc_path, position)` — SHA-256 over
   text ‖ path ‖ position-le_u64, first 16 bytes hex — at pipeline ingest
   (`CT src-tauri/src/db/chunk_hash.rs:18-29`; call site
   `CT src-tauri/src/pipeline/mod.rs:986`). The function's own doc comment
   warns the hash breaks silently if ordering/positions shift. On a
   content change CT wipes the document's chunks
   (`CT src-tauri/src/db/queries.rs:50-52`) and re-inserts with
   AUTOINCREMENT rowids, so both the rowid and the position term change
   whenever an edit moves a boundary — even when the quoted text survives
   byte-for-byte.

**Why the recommended fix is CT-side despite engine-side facts 1–2:**
facts 1–2 describe where identity churns on the engine side; they are
context for the deferred engine-side stable-identity piece (Q2), not the
critical path. The anchor key that dies is minted CT-side (fact 3), so
the fix lands where the key is minted.

The grounding contract that consumes these hashes is CT-side:
`evidence_has_live_chunk` (`CT src-tauri/src/db/commit.rs:694`) is
hash-first — it looks up `chunks.content_hash` and falls back to the
`chunk_id` rowid only when no usable hash is present — and
`source_ref_is_still_grounded` (`commit.rs:780`) drives the heal path,
whose re-anchor pass rewrites `chunk_id`/`content_hash`/lines
(`CT src-tauri/src/db/evidence_reanchor.rs:296-366`) and whose consumers
produce the mass soft-delete (`CT src-tauri/src/db/heal.rs:50,97,142`).
Provenance trail: `f19a690d`, `a1f5fae9`, `9649f558`, with hardening in
`5582f2c7`. The older handoff cite "CT commit 43c29da5 grounding contract"
is wrong (that commit is a backup-atomicity merge) and is not used here.

## Evidence

From issue #486, CT production brain (audit run 2026-11-24, filed 2026-11-28):

- 249 of 1,427 live entries carry anchors that a sweep would soft-delete.
- 43 distinct dead content hashes are implicated.
- Spot check: chunk_id 28029, hash `98cc2f2b…` — the quoted text still
  exists as chunk 44843 under a different hash; boundaries moved from
  lines 10–29 to 1–28. Containment holds; equality of the anchor key
  does not.

From the worktree traces (pins above): the failure needs only (a) an edit
anywhere before a chunk boundary, (b) CT's position-bound hash, and (c) a
hash-first liveness check with no containment fallback. All three are
present and pinned. Both cutters are deterministic given their inputs
(engine `cutPassages`, `passageCutter.ts:7,28-51`; CT hash given
`(text, path, position)`, `chunk_hash.rs:18-29`), so the churn is not
non-determinism — it is instability across content edits.

**Pin provenance:** engine cites taken at `expo-llm-wiki` `1d383061`
(`origin/main`, 2026-11-28). CT cites were taken from the
`curated-thoughts` checkout at `c0959527` (`main`, 2026-11-28):
controller re-verified against that checkout `commit.rs:694`/`:780` and
the `:707-711` probe, `chunk_hash.rs:18-29` (the recon's `:21-33` was
drift — `pub fn` is at `:18`), `queries.rs:50-52`, `schema.rs:42-47`,
`:160-166`, `:393-401`, `:561`, `heal.rs:50,97,142` consumers,
`synthesis.rs:911-921`, and the `evidence_reanchor.rs:296-366` /
`synthesis.rs:363-437` regions (plus, in the second Opus pass:
`match_quote_prefix` `:854-894`, `normalize_for_match` `:733-746`, the
`documents` metadata-only schema `:10-21`, `chunker/prose.rs:77-115`,
`commit.rs:844`, `evidence_reanchor.rs:300-311`); the remaining CT pins
come from the read-only recon pass. The 249/1,427 and 43-hash figures
are from issue #486's CT production audit (2026-11-24).

## Responsibility boundary

**Engine (expo-llm-wiki) owns today:**

- The source store: `source_documents` (full text + `source_hash` +
  `text_hash`) and `source_passages` (UTF-16 offset spans only;
  `schema.ts:71-80`, `:82-89`).
- Doc-level content addressing (`sha256Hex(text)` → `text_hash`,
  `sourceStoreUpsert.ts:47`) and the hash-first `source_ref_index`
  registry at doc granularity (`schema.ts:56-66`; registry index
  `:64-66`).
- Ingest-time chunking for LLM extraction, which is ephemeral and never
  persisted (`IngestionService.ts:184`; `chunkText` at `pure.ts:722`).
- Engine grounding is quote-substring only: `checkGrounding`
  (`utils/grounding.ts:68-86`) returns a normalized substring verdict; no
  chunk id or hash participates.
- On a changed `storeSource`/`importDump` copy: destroy-and-regenerate
  of all passage identity (`sourceStoreUpsert.ts:89-109`).

**CT (curated-thoughts) owns today:**

- Its own `chunks` table (AUTOINCREMENT rowids, `CT schema.rs:42-47`)
  over the exported wiki markdown, chunk hashing
  (`chunk_hash.rs:18-29`, computed at `pipeline/mod.rs:986`), the
  evidence mint (`librarian/synthesis.rs:363-437`), and the entire
  grounding/heal/re-anchor contract (`commit.rs:694`, `commit.rs:780`,
  `evidence_reanchor.rs:296-366`, `heal.rs:50,97,142`).
- **CT expects nothing hash-level from the engine.** CT chunks the
  exported markdown itself. The seam's only coupling is that engine
  re-ingest changes the exported text, which re-triggers CT chunking.
- **CT already owns a quote-rescue matcher — but only in the re-anchor
  pass, not in the heal decision.** `evidence_reanchor.rs` resolves a
  dead evidence item by its minted quote via `match_quote_prefix`
  (`:854-894`): normalized matching (`normalize_for_match`,
  `:733-746` — alphanumeric-only, whitespace runs collapse to one
  space), word-boundary padded, tier 1 = full quote in exactly one
  chunk, tier 2 = ≥60-char normalized prefix + suffix narrowing; a
  single match drift-checks and rewrites `chunk_id`/`content_hash`/lines
  (`:364-367`), while ambiguous or hash-drifted matches go to the
  adjudication queue, not silent rescue. The heal path, by contrast,
  reaches its verdict through `source_ref_is_still_grounded`
  (`commit.rs:780`) → `evidence_has_live_chunk` (`commit.rs:844`) —
  hash-first, quote-blind, unscoped. CT also does **not** store full
  document text (`documents` is metadata-only — path/hash/tier/status,
  `schema.rs:10-21`), so any containment test runs over chunk texts,
  whose prose chunker sentence-partitions and trims
  (`chunker/prose.rs:77-115`; no overlap).

**What changes under the recommended shape:** nothing in the engine. CT
gains the content-containment fallback before declaring a chunk dead,
plus a doc-scoped hash probe, inside the functions it already owns.
Under the optional engine-side piece *(conditional on Q2)*, the engine
additionally mints stable per-passage content hashes, and CT's contract
note would record accepting them — still nothing hash-level *required*
from the engine for the core fix.

## Fix shapes evaluated

**(a) Content-hash normalization independent of boundary shifts — CT-side,
optional/deferred.**
Hash the chunk text without the position/path terms (or match on a
text-only secondary key) so a whole-chunk move with byte-identical text
keeps the hash. Limitation that demotes it: the evidenced spot check is
NOT this case — the chunk's text itself changed (lines 10–29 became
1–28), so a text-only hash of the new chunk ≠ a hash of the old one;
(a) rescues only pure position moves, and nothing in the issue's
evidence counts how many of the 43 dead hashes are pure moves. Storage
constraint: CT's `idx_chunks_doc_hash` is **UNIQUE** `(doc_id,
content_hash) WHERE content_hash != ''` (`CT schema.rs:160-166`), so
storing a normalized text-only hash in the existing column fails ingest
on any document with two identical chunks (repeated boilerplate);
storing it alongside means a new column + index — a CT schema change.
Lookup constraint: today the liveness lookups are **not** doc-scoped —
`evidence_has_live_chunk` probes `SELECT 1 FROM chunks WHERE
content_hash = ?1` (`commit.rs:707-711`) over the global
`idx_chunks_content_hash(content_hash)` index (`schema.rs:561`); the
`path` term inside the hash is the only thing keeping that probe
per-document today. Dropping `path` without adding a doc join to both
lookup sites (`commit.rs:707-711`, `evidence_reanchor.rs`'s EXISTS
probe) would let identical boilerplate in a *different* document
resurrect dead evidence. Both constraints must be resolved before (a)
is adoptable; it is not on the recommended critical path.

**(b) Content-containment fallback before declaring dead — CT-side, the
recommended fix.**
On a hash miss, resolve the item by its minted quote using the
quote-matching machinery CT **already owns** — `match_quote_prefix` +
`normalize_for_match` (`evidence_reanchor.rs:854-894`, `:733-746`) —
instead of inventing a second matcher. The quote source is the mint
itself: evidence items store `quote: chunk.text.clone()`
(`synthesis.rs:911-921`) in `librarian_evidence.evidence_json`
(`schema.rs:393-401`), so the quoted text survives the chunk wipe and is
exactly what containment tests. Matching is normalized, which is what
makes containment sound despite CT's text-hostile chunker: the prose
chunker sentence-partitions and trims (`chunker/prose.rs:77-115`, no
overlap) and CT stores no full document text (`documents` is
metadata-only, `schema.rs:10-21`), so containment runs over the live
chunks' normalized texts joined with single spaces — trim/separator
seams collapse under `normalize_for_match` instead of breaking a
byte-exact compare. Concretely: `evidence_has_live_chunk`
(`commit.rs:694`, called from `source_ref_is_still_grounded` at
`commit.rs:844`) gains, after its hash probe misses, the same
quote-resolution the re-anchor pass already performs, and the heal
verdict declines to soft-delete when the quote resolves. No engine
change, no CT schema change. Re-anchor target policy (both match
shapes): a tier-1 full-quote match re-anchors to that containing chunk
with its own line span, exactly as the re-anchor pass does today
(`:364-367`); a tier-2 straddled match (quote's ≥60-char normalized
prefix in chunk N, suffix in the adjacent chunk N+1) re-anchors to
chunk N — the prefix-anchoring chunk — with its own line span; the
item is marked as a straddle rescue in the report so adjudication can
audit it. Ambiguous and drift-checked-out matches keep today's
behavior: adjudication hold, never silent rescue. Scope honesty: the
minted quote is the whole old chunk text, so this fixes the
spot-check case class — quote intact, chunk identity churned — but
NOT entries whose old chunk text was itself edited; how many of the
249 fall in each class is unknown until the dry-run count in the test
plan runs, and Q1's fix claim should rest on that number. Companion
fix it requires: the hash probes it sits behind must become doc-scoped
(join the evidence row to its document and add `doc_id` to
`commit.rs:707-711` and the re-anchor EXISTS probe at
`evidence_reanchor.rs:300-311`) so a foreign document's identical
chunk cannot rescue anything. Same-document-repeats policy
*(recommended default, confirmable at Q5)*: a quote that survives
verbatim anywhere in the same document counts as live — heal
re-anchors to the surviving copy instead of soft-deleting. An entry
whose cited chunk was removed but whose quote recurs elsewhere in the
document (repeated boilerplate, a restated sentence) is retained, with
the re-anchor pointing at the surviving copy. The tighter alternative
— scoping containment to the cited position's neighborhood — trades
bleed-stop coverage for positional strictness and is deferred with the
policy question.

**(c) Stable chunk identity across re-chunks — either side.**
Engine-side variant: derive passage ids (or per-passage text hashes) from
content instead of `generateId`, so unchanged passages keep identity
across `sourceStoreUpsert.ts:89-109`. Text is recoverable via offsets, so
a read-time hash needs no migration; a stored column would use the
rule-2-permitted additive migration path (migration version +
`migrations: 'refuse'` handling — see Intent check). CT-side variant: same normalization
as (a) applied to CT's own hash. The engine-side variant is an additive
API surface change (additive per semver, not a rule-2 obstacle — see
Intent check) and a cross-repo contract (CT would need to consume it);
it is not required to stop the bleed.

**Honest reading:** (b) — routing the heal decision through the
quote-resolution machinery CT's re-anchor pass already owns, plus the
doc-scoped hash probe — is CT-side-only and demonstrably fixes the
spot-check case class; its reach across the full 249 is measured by
the test plan's dry-run before Q1 is answered. (a) is demoted: it
rescues only pure position moves, its storage collides with the UNIQUE
index, and its cross-document safety needs lookup work that (b)
requires anyway; reconsider it only with the same dry-run's count of
pure-move hashes among the 43. (c) engine-side is additive and durable
but is a separate cross-repo project. The recommended shape is **(b)
now; (a) deferred pending the count; engine stable passage identity as
a future additive API** — the pick is the owner's *(conditional on
Q1)*.

## Proposed change (recommended shape, conditional on Q1)

CT-side only (conditional on Q1). Exact touched files, all in
`curated-thoughts`:

- `src-tauri/src/db/commit.rs` — two changes in
  `evidence_has_live_chunk` (`:694`): (1) **doc-scope the hash probe**
  (`:707-711`) — join the evidence row to its document and add the
  `doc_id` predicate, so a hash match only counts inside the citing
  document's chunks; (2) **add the quote-resolution fallback**: on hash
  miss, resolve the item with the re-anchor pass's existing
  `match_quote_prefix` machinery (promote it from
  `evidence_reanchor.rs:854-894` to a shared location so heal and
  re-anchor cannot drift apart), with shape (b)'s target policy and the
  same adjudication holds (ambiguous / drift → hold, never silent
  rescue), before returning false.
- `src-tauri/src/db/evidence_reanchor.rs` — same doc-scoping for its
  EXISTS liveness probe (`:300-311`); `match_quote_prefix` and
  `normalize_for_match` (`:854-894`, `:733-746`) are extracted for
  shared use (behavior preserved); re-anchor itself is unchanged
  behavior (`:296-366`): when quote resolution rescues an anchor it
  rewrites `chunk_id`/`content_hash`/lines to the surviving chunk as it
  does today.
- `src-tauri/src/db/heal.rs` — unchanged; it consumes the same
  `source_ref_is_still_grounded` verdict, which now declines to
  soft-delete surviving content.
- Only if the owner adds shape (a) *(conditional on Q1)*:
  `src-tauri/src/db/chunk_hash.rs` (normalized variant) and
  `src-tauri/src/pipeline/mod.rs` (`:986`) — with the storage decision
  shape (a)'s constraints force (new column + non-unique index, i.e. a
  CT schema change) made explicit there, not assumed away.

What stays additive under the recommended (b)-alone shape: no CT schema
change (the existing `content_hash` column and indexes at
`CT schema.rs:160-166`, `:561` are untouched); no engine change at all;
every engine public surface (`index.ts:18-19` `chunkText`/default
exports, `WikiMemory.ts:789,1183-1206` facade methods) untouched. If
the owner also wants the engine-side stable-identity piece in this lane
*(conditional on Q2)*, the touched files would additionally be
`packages/core/src/db/schema.ts` (a `source_passages` column — rule 2),
`packages/core/src/services/sourceStoreUpsert.ts` (`:95-109`), and
`packages/core/src/utils/passageCutter.ts`; constraints that future
piece inherits, recorded now: content-derived passage ids collide on
the `source_passages.id TEXT PRIMARY KEY` (`schema.ts:83`) when a
document contains two identical passages — ids must be salted with
entity and document, the same repeated-boilerplate hazard recorded
against CT's UNIQUE index; read-time hashing must not feed content
hashes into `WikiDiagnosticDetail` (`types.ts:1055-1072` bans content
hashes from diagnostic detail); and CT must spec accepting
engine-supplied hashes before any consumer exists. That piece is spec'd
as a separate cycle, not folded here.

## Scope ruling

Not yet ruled *(conditional on Q1, Q2, Q3)*. Prior owner rulings on this
seam: `specs/source-store/spec.md` §3/§5 (passages are offsets; changed
copy replaces text + passages) with `ingestDocument()` fenced out of
store scope — any engine-side piece must respect that fence or amend it.

## INTENT alignment

The recommended shape touches no engine schema, so INTENT rule 2 is not
implicated. API additivity holds trivially (no engine change). If the
engine-side stable-identity variant is adopted, it adds a schema column
and rule 2 governs that decision specifically — rule 2 is scoped to
schema/migrations; API additivity for any new export rests on semver.
No INTENT rule constrains CT; CT is a separate repository.

## Open questions for the owner

1. **Q1 — Which fix shape do you want adopted: (recommended) (b) alone —
   routing the heal decision through CT's existing quote-resolution
   machinery with a doc-scoped hash probe — because it demonstrably
   fixes the evidenced spot-check case and needs neither an engine
   change nor a CT schema change, with the test plan's dry-run count
   taken first so the claim's reach over the 249 is measured, not
   asserted; (a) hash
   normalization added on top, which only rescues byte-identical chunks
   that merely moved, collides with CT's UNIQUE `(doc_id, content_hash)`
   index unless CT takes a schema change, and should wait for the
   same dry-run's count of pure-position moves among the 43 dead hashes; or (c)
   engine-side stable passage identity as the primary fix, which is the
   most durable but the largest cross-repo change?**
2. **Q2 — Should the engine-side stable-identity piece (per-passage
   content hash or content-derived passage ids) be in scope for this
   lane or deferred to a follow-up cycle: (recommended) defer it, because
   the CT-side fallback stops the bleed and the engine piece adds a rule-2
   schema decision plus a new cross-repo contract that deserves its own
   spec?**
3. **Q3 — How should this cycle merge, given INTENT's "one PR per cycle,
   no spec-only merges" rule: (recommended) if Q2 defers the engine
   piece — its default — then close #486 here as CT-owned: this folder
   does not merge as a spec-only PR; instead the CT issue carries the
   fix and its spec, with this repo's boundary findings folded into
   that CT spec, and #486 closed pointing at it; (recommended only if
   Q2 brings the engine piece in-lane) merge this spec together with
   that engine implementation in one PR here, per the house lifecycle;
   or (last resort) amend INTENT to allow cross-repo contract specs,
   which is a rule change I don't recommend for one lane? If the
   CT-owned path is taken, this spec's final Status here becomes
   "**Superseded — moved to CT `<issue>`**" and the lane branch is
   abandoned rather than merged (spec-status honesty; no stale-status
   spec left on a branch).**
4. **Q4 — If the engine piece is ever adopted, should it hash passage
   text at read time from offsets (no migration) or store a
   `content_hash` column on `source_passages` (a rule-2-permitted
   additive migration): (recommended) read-time hashing first, because it needs
   no migration and the column can be added later if read-time cost ever
   matters?** *(conditional on Q2)*
5. **Q5 — Should the containment fallback treat a quote that survives
   verbatim anywhere in the same document as live, even when the
   specific passage it cited was removed: (recommended) yes for this
   cycle, because heal's purpose is removing demonstrably-stale refs
   and a verbatim-surviving quote is not demonstrably stale —
   over-retention is the safe direction and tightening to
   position-neighborhood scoping later is a bounded follow-on change
   (it must first define how the cited neighborhood is recovered after
   a boundary shift, which is nontrivial — that is why it is deferred,
   not trivial); or
   no, scope containment to the cited position's neighborhood from the
   start, at the cost of leaving some surviving-text entries on the
   soft-delete path this spec exists to close?**

## Test plan (sketch, pending Q1)

1. CT: a D-test against `evidence_has_live_chunk` (`commit.rs` test
   module) reproducing the #486 spot check — same text, shifted
   boundaries, new position-bound hash — asserting the quote resolution
   returns true and re-anchor rewrites the hash; plus a
   straddling-quote variant — the quote split across two re-cut chunks
   at a trimmed boundary (the prose chunker trims,
   `chunker/prose.rs:77-115`) — asserting the normalized tier-2
   prefix/suffix resolution still rescues it and re-anchors to the
   prefix-anchoring chunk (shape (b)'s target policy); plus a
   same-document-repeats case — the cited chunk's copy removed, the
   quote recurring elsewhere in the document — asserting the default
   policy's expectation: the resolution returns true and the re-anchor
   targets the surviving copy (if Q5 is overruled, that expectation is
   replaced by the position-neighborhood one). Each re-anchor
   assertion checks the rewritten `chunk_id`/`content_hash`/lines, not
   just a true verdict.
2. CT: a regression test that genuinely-dead content (quote absent
   after normalization from every live chunk of the document) still
   soft-deletes — the fallback must not paralyze heal; include a
   cross-document collision case: identical text living in a
   *different* document must not keep the dead anchor alive (the
   doc-scoping fix's regression guard).
3. **Dry-run measurement, before Q1 is answered:** a read-only query
   pass over the 249 doomed entries reporting (i) how many have a
   minted quote that still resolves against live chunks under
   `match_quote_prefix` (the fix's measured reach), (ii) how many of
   the 43 dead hashes are pure position moves (shape (a)'s potential),
   (iii) the remainder (edited text — not rescuable by (a) or (b)).
   These counts are what Q1's fix claim rests on.
4. Engine (only if Q2 keeps it in-lane): pin that unchanged text yields
   identical per-passage hashes across a changed store copy, that
   `ImportExportService.ts:116-133,181` import still re-derives hashes
   ignoring dump values, and that no content hash is emitted into
   `WikiDiagnosticDetail` (`types.ts:1055-1072` bans them from
   diagnostic detail).

## Rejected alternatives

- **Citing "CT commit 43c29da5 grounding contract."** Refuted by recon:
  that commit is the backup-atomicity merge (PR #361), not the origin of
  the grounding contract. The correct cites are `commit.rs:694`/`:780`
  with the `f19a690d`/`a1f5fae9`/`9649f558` trail and `5582f2c7`
  hardening.
- **Making the engine's `chunkText` offset-capable so ingest chunks could
  be persisted with hashes.** Rejected: ingest chunking is ephemeral by
  design (`IngestionService.ts:184`), the persisted identity lives in
  `cutPassages`, and owner scope rulings fence `ingestDocument()` out of
  the store.
- **Having CT accept engine-supplied hashes as anchor keys now.**
  Rejected for this cycle: it is a cross-repo contract change with no
  engine producer yet *(conditional on Q2)*; the containment fallback
  needs no contract change.

## Errata

- (none yet)
