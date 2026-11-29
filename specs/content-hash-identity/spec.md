# Content-hash grounding: re-ingest churn kills hash-first anchors (issue #486)

**Status:** Draft — pending owner approval (2026-11-28). `plan.md` and
`LEDGER.md` follow the spec gate per the house lifecycle
(`specs/README.md`); they are intentionally absent from this draft.
**Date:** 2026-11-28
**Intent check:** The recommended shape below is Curated-Thoughts-side only
(see Proposed change), so it touches no engine schema. If the owner instead
adopts the engine-side stable-identity piece (open question Q2), that shape
adds a column to `source_passages` and touches INTENT rule 2 (schema and
migrations), which governs schema/migrations only — API additivity rests on
semver, not rule 2. Both candidate shapes keep every public engine export
additive (`packages/core/src/index.ts:18-19` — the `chunkText` /
chunking-defaults exports — `WikiMemory.ts:789,
1183-1206`). CT is a separate repository with its own release process; an
engine-repo spec can only record the cross-repo contract note, not the CT
implementation (open question Q3).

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
2. **A changed re-ingest destroys engine passage identity wholesale.** When
   a changed copy arrives for an existing `source_ref` — when
   `opts.idempotentSamePair` is set, a same-`source_hash` write with a
   differing `text_hash` is refused (`sourceStoreUpsert.ts:61-62`) and a
   fully matching pair returns idempotently without writing
   (`sourceStoreUpsert.ts:61-68`); without the flag even an identical
   same-hash copy falls through — so any existing-row write that is not
   short-circuited hard-DELETEs all of the document's passages and the
   document row (`sourceStoreUpsert.ts:89-93`), then inserts a fresh
   `sdoc_` row and re-cuts passages with fresh random `spas_` ids
   (`sourceStoreUpsert.ts:95-109`). Nothing engine-side is stable
   across a changed re-ingest.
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

From issue #486, CT production brain (2026-11-28):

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
(`origin/main`, 2026-11-28); CT cites verified by the controller
against the `curated-thoughts` checkout at `c0959527` (`main`,
2026-11-28); the 249/1,427 and 43-hash figures are from issue #486's
CT production audit (2026-11-24).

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
- On a changed re-ingest: destroy-and-regenerate of all passage identity
  (`sourceStoreUpsert.ts:89-109`).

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

**What changes under the recommended shape:** nothing in the engine. CT
gains two liveness behaviors (hash normalization independent of boundary
shifts, and a content-containment fallback before declaring a chunk dead)
inside the functions it already owns. Under the optional engine-side
piece *(conditional on Q2)*, the engine additionally mints stable
per-passage content hashes, and CT's contract note would record accepting
them — still nothing hash-level *required* from the engine for the core
fix.

## Fix shapes evaluated

**(a) Content-hash normalization independent of boundary shifts — CT-side.**
Hash the chunk text without the position/path terms (or match on a
text-only secondary key) so a boundary shift with identical text keeps the
hash. Lives entirely in CT (`chunk_hash.rs`, `pipeline/mod.rs`,
`commit.rs:694`, `evidence_reanchor.rs`). No engine change. Limitation:
any edit inside a chunk still changes the text hash. Collision note: the
text-only key stays doc-scoped at lookup — CT's liveness index is already
`(doc_id, content_hash)` (`CT src-tauri/src/db/schema.rs:561`,
`:160-166`) — so identical boilerplate in a *different* document cannot
resurrect dead evidence; a same-document duplicate-text collision is
benign for liveness (the hashed text genuinely survives in that
document). Rationale for the dropped terms: `position` is the
boundary-shift instigator; `path` is replaced by doc-scoped lookup
rather than by hash input.

**(b) Content-containment fallback before declaring dead — CT-side.**
When the hash-first lookup misses, test whether the evidence quote is
still contained in the same document's live text (the #486 spot check
is exactly this case); re-anchor instead of soft-deleting. Lives entirely
in CT (`commit.rs:694`, `evidence_reanchor.rs:296-366`). No engine
change. This is the piece that directly fixes the observed 249-entry
projection, because it tolerates shifted boundaries and surviving text.
Straddle note: a boundary shift can split a previously single-chunk
quote across two new chunks, so containment against single chunks
misses it — the same single-part limit the engine's own `checkGrounding`
has (`grounding.ts:78`). The fallback must therefore test containment
against the concatenation of adjacent live chunks of the same document
(equivalently, the document's live text), never against single chunks.
Same-document-repeats policy *(recommended default, confirmable at
Q5)*: a quote that survives verbatim anywhere in the same document
counts as live — heal re-anchors to the surviving copy instead of
soft-deleting. Consequence: an entry whose cited passage was removed
but whose quote recurs elsewhere in the document (repeated
boilerplate, a restated sentence) is retained, with the re-anchor
pointing at the surviving copy. The tighter alternative — scoping
containment to the cited position's neighborhood — trades bleed-stop
coverage for positional strictness and is deferred with the policy
question.

**(c) Stable chunk identity across re-chunks — either side.**
Engine-side variant: derive passage ids (or per-passage text hashes) from
content instead of `generateId`, so unchanged passages keep identity
across `sourceStoreUpsert.ts:89-109`. Text is recoverable via offsets, so
a read-time hash needs no migration; a stored column would (rule 2
implication flagged in Intent check). CT-side variant: same normalization
as (a) applied to CT's own hash. The engine-side variant is a real API
surface change and a cross-repo contract (CT would need to consume it);
it is not required to stop the bleed.

**Honest reading:** (a) and (b) are CT-side-only and sufficient for the
failure mode in evidence. (c) engine-side is additive and durable but is
a separate cross-repo project. A blend — CT (a)+(b) now, engine stable
passage identity as a future additive API — is the recommended shape; the
pick is the owner's *(conditional on Q1)*.

## Proposed change (recommended shape, conditional on Q1)

CT-side only. Exact touched files, all in `curated-thoughts`:

- `src-tauri/src/db/chunk_hash.rs` — add a text-only normalized hash
  variant (shape (a)); keep `compute_chunk_hash` for compatibility with
  stored hashes. The normalized variant stays doc-scoped at lookup
  (shape (a)'s collision note).
- `src-tauri/src/pipeline/mod.rs` — compute the normalized variant
  alongside the position-bound hash at ingest (`:986`).
- `src-tauri/src/db/commit.rs` — `evidence_has_live_chunk` (`:694`)
  gains a containment fallback (shape (b)): on hash miss, check the
  evidence quote against the live text of the same document —
  adjacent-chunk concatenation included, so a quote split across two
  re-cut chunks still matches (shape (b)'s straddle note) — before
  returning false.
- `src-tauri/src/db/evidence_reanchor.rs` — re-anchor (`:296-366`)
  rewrites to the normalized hash when containment rescues an anchor.
- `src-tauri/src/db/heal.rs` — unchanged; it consumes the same
  `source_ref_is_still_grounded` verdict, which now declines to
  soft-delete surviving content.

What stays additive: no CT schema change beyond what exists (the
`content_hash` column and indexes at `CT schema.rs:160-166`, `:561` are
already shipped); no engine change at all; every engine public surface
(`index.ts:18-19` `chunkText`/default exports, `WikiMemory.ts:789,1183-1206`
facade methods) untouched. If the owner
also wants the engine-side stable-identity piece in this lane
*(conditional on Q2)*, the touched files would additionally be
`packages/core/src/db/schema.ts` (a `source_passages` column — rule 2),
`packages/core/src/services/sourceStoreUpsert.ts` (`:94-106`), and
`packages/core/src/utils/passageCutter.ts`; that piece is spec'd as a
separate cycle, not folded here.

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

1. **Q1 — Which fix shape do you want adopted: (recommended) the CT-side
   blend of hash normalization plus containment fallback, because it is
   sufficient for the observed 249-entry failure with zero engine
   change; (a) normalization alone, which misses edited-but-surviving
   text; (b) containment alone, which leaves position-bound hashes
   brittle; or (c) engine-side stable passage identity as the primary
   fix, which is the most durable but the largest cross-repo change?**
2. **Q2 — Should the engine-side stable-identity piece (per-passage
   content hash or content-derived passage ids) be in scope for this
   lane or deferred to a follow-up cycle: (recommended) defer it, because
   the CT-side blend stops the bleed and the engine piece adds a rule-2
   schema decision plus a new cross-repo contract that deserves its own
   spec?**
3. **Q3 — Should the CT-side change be recorded in this engine-repo spec
   as a cross-repo contract note (this spec documents the contract; CT
   implements and specs it separately) or treated as fully out of scope
   here: (recommended) record the contract note here, because the seam
   responsibility boundary is the part only this repo's spec can state
   authoritatively while the implementation belongs to CT's cycle?**
4. **Q4 — If the engine piece is ever adopted, should it hash passage
   text at read time from offsets (no migration) or store a
   `content_hash` column on `source_passages` (a rule-2 schema
   migration): (recommended) read-time hashing first, because it needs
   no migration and the column can be added later if read-time cost ever
   matters?** *(conditional on Q2)*
5. **Q5 — Should the containment fallback treat a quote that survives
   verbatim anywhere in the same document as live, even when the
   specific passage it cited was removed: (recommended) yes for this
   cycle, because heal's purpose is removing demonstrably-stale refs
   and a verbatim-surviving quote is not demonstrably stale —
   over-retention is the safe direction and tightening to
   position-neighborhood scoping later is a one-line policy change; or
   no, scope containment to the cited position's neighborhood from the
   start, at the cost of leaving some surviving-text entries on the
   soft-delete path this spec exists to close?**

## Test plan (sketch, pending Q1)

1. CT: a D-test against `evidence_has_live_chunk` (`commit.rs` test
   module) reproducing the #486 spot check — same text, shifted
   boundaries, new position-bound hash — asserting the containment
   fallback returns true and re-anchor rewrites the hash; plus a
   straddling-quote variant — the quote split across two re-cut
   chunks — asserting adjacent-chunk-concatenation containment still
   rescues it (the split-quote hole from shape (b)'s straddle note);
   plus a same-document-repeats case — the cited chunk's copy removed,
   the quote recurring elsewhere in the document — asserting the
   default policy's expectation: `evidence_has_live_chunk` returns
   true and the re-anchor targets the surviving copy (if Q5 is
   overruled, that expectation is replaced by the
   position-neighborhood one).
2. CT: a regression test that genuinely-dead content (quote absent from
   the document's live text) still soft-deletes — the fallback must
   not paralyze heal; include a cross-document collision case:
   identical text living in a *different* document must not keep the
   dead anchor alive (shape (a)'s collision note).
3. Engine (only if Q2 keeps it in-lane): pin that unchanged text yields
   identical per-passage hashes across a changed re-ingest, and that
   `ImportExportService.ts:116-133,181` import still re-derives hashes
   ignoring dump values.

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
