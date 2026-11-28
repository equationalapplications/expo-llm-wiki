# INTENT — expo-llm-wiki

**Read this file first.** It explains why this repository exists, the rules
it must follow, what it deliberately does not do, and how changes are made.

One document sits below this one:

- **Below it:** the specs, one folder each under `specs/<name>/` (see
  `specs/README.md`; work from before 2026-11-01 stays in
  `docs/superpowers/specs/`). If this file and a spec disagree, this file
  wins on *intent* (what we are trying to do) and the spec wins on *detail*
  (exactly how).

The hosted cloud service and the family's apps build on this engine. Where
they need something it does not do, they file an issue here; this file does
not take orders from their documents.

What is planned next, and in what order, is in `docs/ROADMAP.md`. That
file carries order only.

## Why this repository exists

The family's memory platform is one memory engine with two doors: a hosted
cloud service and an
installed package. This repository is the installed package. The Expo
package is the door for phone apps; the core package is the door for
everything else. The same engine code runs behind both doors.

Three kinds of software depend on what is published from here:

- **Curated Thoughts**, the desktop app, pins an exact core version and
  checks the wiki tables' schema at startup from Rust before the JavaScript
  engine loads.
- **Hosted multi-tenant deployments**, which run the engine in-process over
  one SQLite file per tenant.
- **Developers on npm**, who install one of the published packages into an
  Expo, React, Node, or plain JavaScript app, and who can try the engine in
  the browser playground published to GitHub Pages.

The repository is a pnpm monorepo. Published packages live under
`packages/` (core, expo, react, okf, core-llm-tools, schema-org,
schema-software-org, prisma-outbox, and `mcp-server`, the agent
door to the hosted cloud service; see `specs/mcp-server/spec.md`). Two packages are private and never
published: `integration` (integration tests) and `benchmarks` (the
benchmark harness). Two browser apps live under `apps/`. A Rust crate,
`crates/graphrag-core`, holds the start of a native engine.

## Glossary

- **Entity** — one independent memory ("brain") inside a database,
  identified by an `entityId` string. Many entities share one database.
- **Fact** — one stored unit of memory, with a title, body, confidence and
  a `source_type` saying how it got there.
- **Source type** — `immutable_document` (extracted from a document you
  ingested), `librarian_inferred` (synthesised from events),
  `user_stated`, `user_confirmed` (a person said or confirmed it).
- **Event** — one episodic record written with `write()`. Events are raw
  material; the librarian turns them into facts. An event the host forgot
  with `forget({ eventId })` is no longer raw material: it leaves reads and
  non-backup exports, no pass consumes it, and prune then `erase()` take it
  to gone.
- **Source pointer** — the structured provenance an ops librarian fact
  can carry: the event it came from (`event_id`) plus, when grounding
  permits, the verified quote. When the librarian merges new text into
  an UPDATE or SUPERSEDE, the stored body may rest on more than the
  named event; the pointer is not re-attributed, and the fact's
  `derived_events` list names the further events a merge drew on. The quote survives the
  event's prune and travels with the fact through export and the
  outbox; it is content, not an edit path.
- **Librarian** — the maintenance pass that reads recent events and writes
  facts and tasks. Two strategies exist: `legacy` (add-only) and `ops`
  (add, update, supersede or skip, with a similarity gate).
- **Heal** — the maintenance pass that finds contradictions, downgrades
  stale claims and removes obsolete facts.
- **Ingest** — `ingestDocument()`: chunk a document, extract facts with
  the model, store them as immutable facts.
- **Seed** — loading an ontology manifest (node and edge types) into an
  entity before anything is written.
- **Ontology** — the per-entity set of allowed fact types and edge types.
  Mode is Strict, Emergent, or Off. A type may name one parent type;
  deeper inheritance is rejected.
- **OKF** — Open Knowledge Format, the interchange format the engine
  imports and exports. The `core-okf` package holds the primitives.
- **Draft** — a fact stored with `lifecycle_status = 'draft'` because a
  check did not pass. Drafts stay visible unless a read excludes them.
  `promoteDraft` makes one stable.
- **Grounding** — an opt-in check that asks a writer to quote its source
  and stores a fact as a draft when the quotes are missing or not found.
- **BYOI** — bring your own inference. You hand the engine one
  `generateText` function (and optionally `embed` and `classify`). The
  engine owns prompts, parsing and database writes; it never owns a key.
- **Diagnostic** — a typed, content-free report delivered through
  `onDiagnostic` when the engine drops something or a background job
  fails. It carries IDs, counts and reason slugs, never fact text.
- **Deferred maintenance** — `config.maintenance: 'deferred'`: `write()`
  only records the event, and nothing runs until the host calls
  `runPendingMaintenance` with a token budget and a deadline.
- **Adoption gate** — a measured condition (correctness, performance,
  parity) that must pass before the native crate replaces a TypeScript
  path in production.
- **Superseded** — a fact whose validity has ended: replaced by a newer
  fact through the librarian's SUPERSEDE path (or its UPDATE path, when
  the old fact came from a person — an update to a fact taken from a
  document becomes a draft for review, not a replacement), or ended
  without a replacement by `expire()`. An archive is a superseded
  fact. It stays in the
  store, marked, until the retention window ends; its text is history
  the host chose to keep, not a forgotten row. Erase never shortens
  the host's chosen window for it; once that window ends, an aged
  superseded fact becomes forgotten like any other. `reopen()` returns a
  replaced fact (not an archive) to live (or, if its restored scheduled
  end has already passed, to an archive) once its replacement is
  forgotten or gone.
- **Forgotten** — a fact the host deleted through `forget()` (directly
  or through the chain or source paths), or one a heal pass removed; also
  the event row a host named with `forget({ eventId })`.
  Between that deletion and the hard delete it is soft-deleted: present
  in the file, invisible to reads. "Forgotten" is an instruction, not a
  state the storage layer has honored yet.
- **Gone** — hard-deleted by prune. The rows are deleted but the text
  may still be recovered from the raw database file. Only `erase()`
  takes a forgotten fact all the way to erased.
- **Erased** — the engine's claim, delivered in an `erase()` report,
  that the bytes are unrecoverable. The claim is only as honest as its
  verification: it names the runtime, the `secure_delete` state, each
  step's outcome and whether the read-back passed. An erase that cannot
  verify reports failure — INTENT rule 13.

## The rules

### 1. The engine never calls an AI service you did not hand it

Every model call goes through the `LLMProvider` you pass to `createWiki`.
The package ships no provider, no key handling and no network client of
its own. Search works without a model at all: when there is no `embed`
function, retrieval is keyword search in-process.

*(Scope note, added 2026-11-01 with PR #305: this rule governs the engine
packages — the libraries a host embeds. `packages/mcp-server`, the agent
door approved by Kurt VanDusen on 2026-11-01, is a credential-carrying
stdio server by design: it holds the user's hosted-cloud API key, calls
the hosted cloud API, and never embeds this engine or calls any
model.)*

*Why:* the host decides where thinking comes from; the engine only
decides what to ask. This rule renders that as code.

The core package's only external runtime dependency is the keyword-search
library. Platform packages add only first-party workspace packages plus
the peer dependencies the host already has (`expo-sqlite`, `expo-crypto`,
`react`).

### 2. Your database stays yours

The engine writes only to tables under a prefix you choose (default
`llm_wiki_`) and never touches other tables. Schema migrations add
columns, tables and indexes; they never drop a column or a table that
holds your facts. A host can refuse to run a pending migration inside a
time-critical open (`setup({ migrations: 'refuse' })`) and run it later.

*Why:* the package is installed into someone else's database. Your
memories stay yours in every sense; the smallest version of that
is "we don't rearrange your schema behind your back."

Migrations have never dropped a table that holds facts: v2 dropped an old
full-text search index and its triggers, and v12 swapped one index for a
better one. Migration v9 refuses to run, with instructions, if it finds
data that an older race condition could have left inconsistent, rather
than guessing which rows to keep.

### 3. One database, many memories, never mixed

Every read, write, traversal and maintenance pass is scoped to one
`entityId`. A graph write that tries to claim a node another entity owns
is rejected whole, before any row is written, with an error that names
nothing about the other entity. A dangling edge into another entity
resolves to an unreadable ID, never to that entity's content.

*Why:* memories are never mixed with another customer's. In the cloud
that is one file per tenant; in the package it is
entity isolation inside one file, because hosts do put many brains in one
database.

One boundary is the host's: a custom vector-ranking adapter must filter
by entity itself. `SECURITY.md` says how.

### 4. Search bends, it does not break

If the embedding call fails, returns bad numbers, or the stored vectors
have a different dimension than the query (you switched embedding
models), `read()` falls back to keyword search over your facts' own words
and tells you it did (`onRetrievalFallback`). Facts whose vectors cannot
be used are flagged, and `runReembed()` converts them. Nothing is lost and
nothing is silently worse without a signal. Dimension mismatch is
detected at read and at embed time; the fallback, the callback, the
mismatch count and `runReembed` all exist.

*Why:* search bends instead of breaking, and embedding switches get the
same care; both land here.

### 5. Documents are immutable sources and facts

A fact extracted by `ingestDocument()` is stored as `immutable_document`.
The librarian and heal never rewrite it, and the ops librarian refuses to
supersede it. It leaves only when you call `forget()` or re-ingest the
same source.

The engine may also keep a document's text in the source store. The store
keeps the text as the host handed it. The engine never rewrites, summarizes
or re-chunks stored text into a different shape. Stored text is not
evidence on its own: evidence quotes live inside the fact records that
point at the source. Stored text leaves when you call `forget()` on the
source, when you store a changed copy under the same `sourceRef`, when
you wipe the entity, or when you import a dump with `merge: false`
(which replaces the entity's stored sources with the dump's). The engine
may not edit a document; deleting one at your request is not editing.

Source pointers on librarian facts shipped 2026-11-14
(`specs/source-pointers/`); ops facts carry a `source_pointer`, and
legacy and heal facts carry none — the accepted gap. See
`docs/ROADMAP.md`, steps 3 and 4.

*Why:* a document is evidence. The engine may reason around it; it may
not edit it.

### 6. Honest reporting

Nothing is dropped silently, except the unclaimed-ledger-row removals
described below — rows that go with their pruned facts, rows the
hard-delete trigger drops under an unset marker, and the valve's bounded
trim. Every rejected chunk, rejected fact, dropped
edge and failed background job produces a typed, content-free diagnostic.
A fact that fails a check is stored as a draft, not thrown away. Health
checks (`lint`) report and never repair. Partial ingest failures return a
result with the failures listed; only a total failure throws. Diagnostics
(7.x), draft review, grounding, `lint` and `pendingSources` all ship.
Diagnostics describe work that really happened. Most are delivered after
the transaction commits, and an operation that throws before it commits
delivers none. Some calls deliver diagnostics and then still throw.
`importDump` commits each entity in its own transaction, so entities
committed before the throw have delivered theirs, and so may the entity
that threw, if it threw after its own commit. Ingest delivers its
LLM-pass diagnostics when a duplicate-hash race rolls back its write.
`llm_usage` goes out as each model call returns. A diagnostic delivered
before a throw is still accurate.

Under an unset marker (the store-wide "external index in use" record),
ledger rows leave silently when their facts are hard-deleted: the hookless
prune's own deletes take their rows, and the
hard-delete trigger drops rows for facts deleted outside prune, whichever
process runs it. Unclaimed is not owed-nothing: a hook configured but not
yet set up can have a live drain target for rows in this window — the
owner's valve ruling accepts their bounded, silent trim. During a hookless
prune, an unset marker means no hook has claimed the ledger, so the engine
bounds it silently, trimming toward a per-entity cap in bounded chunks; a
set marker means the rows are owed — they are retained, with a warning
about backlogs above the threshold on host-owned prune passes. Nothing
owed to a claimed store is ever dropped silently while the claim holds — a
force drain releases the claim store-wide (the host's decommission
decision). Confirmed rows are completed obligations, not silent drops.
Amended 2026-11-28 (owner valve ruling, issue #487) — see Amendments.

*Why:* the host cannot fix what it cannot see, and a draft a person can
review is worth more than a silent rejection.

### 7. Nothing spends your allowance invisibly

Every model call in a maintenance run draws from one token budget the
host can set. Usage is reported per call through a diagnostic when the
host asks for it, marked `estimated` when the provider did not report real
counts. In deferred mode nothing runs in the background, with one exception that makes no model call: after `setup()` the engine finishes removals from the host's vector index that the host already requested, when the host turns on `drainExternalDeletionsOnSetup` (off by default). The host decides when and how much.

*Why:* background work that burns a user's allowance without saying so
is the failure this rule exists to prevent.

The 8.0.0 defaults are ruled: `librarian.strategy` flips to `'ops'` and
maintenance to `'deferred'`, and hosts can restore either with explicit
configuration. See the 2026-11-09 amendment.
Amended 2026-11-11 (owner ruling): the "nothing runs in the background"
sentence gained one exception, the no-model drain of owed vector-index
removals after `setup()`. See the 2026-11-11 amendment and
`specs/durable-vector-removal/spec.md`.
Amended 2026-11-12 (owner ruling): that exception is opt-in. See the
2026-11-12 amendment.

### 8. A small, first-party, auditable dependency surface

The core package depends on one external library at runtime (keyword
search) and one first-party workspace package. The OKF and tools packages
have no runtime dependencies. Platform packages depend on first-party
workspace packages plus the peer dependencies the host supplies. The Rust
crate depends on four crates.
This is not "zero dependencies" and should never be described that way.
One 2026-09 spec still carries the overstated "zero runtime dependencies"
wording.

*Why:* the package is installed into other people's apps. Every
dependency we add is a dependency they inherit, and one they cannot
audit as easily as we can.

### 9. The supply-chain gate is binding

No dependency version younger than 14 days enters the lockfile. Audit
fails the build on high-or-worse advisories unless the advisory is
allowlisted with a date-bounded expiry, which forces a revisit. Overrides
live in one place (`pnpm-workspace.yaml`). A version may be admitted early
only with a written waiver from Kurt recorded in that file with a date
and a reason.

Dependabot security updates bypass the cooldown by GitHub's design; the
manual override pattern is what keeps the gate honest. Detail lives in
the supply-chain spec. The waiver rule was recorded 2026-10-29, with one
precedent on file.

*Why:* this repository's build pipeline is the one surface a consumer's
own gate cannot protect, because a library's lockfile never ships.

### 10. Spec first, and status lines tell the truth

Behavior changes start with a spec, `specs/<name>/spec.md` (legacy
specs before 2026-11-01: `docs/superpowers/specs/`). Every
spec carries a Status line. The Status line is updated in the same pull
request that changes the behavior, never later. All 75 specs carry one
today; the rule holds only as long as every PR keeps it.

*Why:* on 2026-10-29 a sweep found three specs whose features had shipped
weeks earlier with "implementation not started" still at the top. A
reader trusting those headers would have been wrong about the product.

### 11. Benchmarks back claims and gate the native engine

A change to retrieval or maintenance behavior is measured before it is
claimed. Accuracy or cost numbers are published only with the run that
produced them, naming the model, the judge, the slice and the caveats.
The native crate replaces a TypeScript path in production only after its
adoption gates pass.

The engine runs whatever model you hand it and puts no benchmark in
front of that choice. How well that model works on your data is yours
to measure.

*Why:* "faster" and "more accurate" are claims consumers build on. Equal
standing for the hosted service and this package, and no invisible
spend, both depend on numbers that are real.

The benchmark harness exists and refuses to spend tokens without an
explicit flag. Supersession results for 7.8.0 versus 7.7.7 are published
with caveats. LongMemEval accuracy and tokens-per-answer are not measured
yet; the first rerun attempt died to a benchmark-CLI shutdown bug, fixed
in 7.8.0 (#247), and has not been re-run. The native crate's performance
gate is scaffolded and has never been run. **Open decision:** when the
native engine's gate runs and who schedules it.

### 12. Four states and their verbs

A fact is exactly one of: **live** (stored and readable), **superseded**
(stored, marked, retained by the host's policy), **forgotten**
(soft-deleted; an instruction awaiting a hard delete) or **gone**
(hard-deleted by prune — the rows are deleted but the text may still be
recovered from the raw database file). Five host verbs move a fact
between states; the engine's own maintenance can also move one, as
described below: `supersede`/`expire` end a fact's validity (supersede names a
replacement; `expire()` ends a fact's validity without a replacement —
an archive, not a deletion); `reopen()` returns a superseded fact to live
(or, if its restored scheduled end has already passed, to an archive)
once its replacement is forgotten or gone (it undoes a supersession, not
an `expire()` archive, and restores the scheduled end `supersede` replaced);
`forget()` forgets it;
`runPrune` applies the retention windows that turn superseded into
forgotten and forgotten into gone on the host's schedule; `erase()`
takes every forgotten fact in scope past gone, verified by what the
database itself reports back: the pragma state, each step's outcome,
the checkpoint result. `remember` and `ingestDocument` create facts; they do not
move a fact between states. "Erased" is not a fifth state: it is the
verified outcome of `erase()`, a claim in its report.

The engine's own maintenance also changes facts when the host runs it.
Heal may forget a fact, and the librarian may rewrite a fact the engine
inferred earlier, in place, without keeping the old text. A fact heal
forgets is forgotten like any other: prune and `erase()` treat it the
same way.

*Why:* hosts build privacy promises on these words, and a delete whose
text can still be read back out of the database file is not finished.
A taxonomy with a state between asked and done keeps the honest one
visible. Today heal reports which: every model-directed move emits a
per-fact receipt (`heal_deleted` / `heal_downgraded`, with `applied`,
`applied_unscreened`, or `below_floor` reasons) and `HealResult`
carries the changed-id lists. The librarian also reports which: each
fact it rewrites in place or supersedes emits a per-fact receipt
(`librarian_rewritten` / `librarian_superseded`), by id and never by
text. Today forget,
prune and supersession exist; `forget()`
leaves the file recoverable (spec `specs/forget-erasure/`,
canary-reproducible), which is why `erase()` exists and claims
erasure only on the database's own read-back. The retention windows are the host's
declaration, readable back through `getRetentionPolicy()`. `expire()`'s
spec home is `specs/expire/`.

### 13. Erasure is verifiable, portability is clean

An erase claim is backed by read-back: the engine surfaces what it did
— the runtime, the `secure_delete` state, each step's outcome, skipped
entities and holds — and marks erasure unverified when any verification
step fails. A failed pre-check is an honest failure, never a false
success. Portability respects erasure the same way: exports exclude
forgotten rows unless the caller explicitly asks for a backup dump, and
an import honors a dump's deletion tombstones over live rows
(forget wins over re-ingest). Retention is the host's declaration; the
engine reads it back on request. The engine ships cautious starting
values — seven days for forgotten facts, thirty days for read events —
reports the values in force, and every host can change them.

*Why:* "trust me, it's deleted" is the one promise that cannot be made
cheaply — the storage layer keeps bytes after deletes, so only
verification distinguishes erased from gone. The same honesty
applies to what travels: a dump that resurrects a forgotten fact would
break the erasure promise through the export door.

## Out of scope (don't build these here)

- A hosted service inside the package. The cloud door lives in a separate
  (private) repository; this one ships code that runs in the host's process.
- A bundled model, a default provider, or key storage. See rule 1.
- An external graph database. Graph retrieval runs on SQLite with one
  recursive query, and stays that way.
- Flipping the ops-librarian or deferred-maintenance defaults in any
  release before 8.0.0. The ruling is made (2026-11-09); it lands only
  with 8.0.0. See rule 7.
- Routing production reads through the native crate before its adoption
  gates pass. See rule 11.
- Prompt-injection defense inside the engine. User text is interpolated
  into prompts verbatim; the host owns that boundary, and `SECURITY.md`
  says how.
- A benchmark that touches a live user database. Benchmarks open fresh
  in-memory or cache-directory SQLite files only.

## How changes are made

1. **Spec first.** Write `specs/<name>/spec.md` from an investigation that
   reads the real code, with a spec Status (Draft → Reviewed →
   Implemented); investigation notes go in the spec's evidence section.
   Open a draft PR carrying the folder; add `plan.md` and
   `LEDGER.md` to the same PR once the spec is Reviewed; implement on the
   same branch. When implementation is done, make one cleanup commit: it
   flips the Status to Implemented and deletes the plan and ledger. Push
   it after the tiered review loops (step 2 below) converge and before
   the `gh pr ready` flip; bot reviews start at the ready flip and are
   not part of this gate. Whether any other commit follows it before
   merge does not matter; any later commit that changes specified
   behavior also amends `spec.md` in the same commit. One PR per cycle,
   no spec-only merges. There is no post-merge cleanup commit and no
   docs-only cleanup PR.
   `specs/README.md` has the mechanics. The Status line changes in the
   same PR as the behavior.
2. **Review, then merge.** CI green (build, typecheck, tests, both audit
   steps, the Rust job). Reviews run in tiers; an unresolved review
   question holds the PR rather than being deferred silently.
3. **Merge commits, never squash.** Every PR into `main`, including the
   automated release PRs, merges as a merge commit (`release.yml` uses
   `gh pr merge --merge`; see issue #137). Squashing breaks release-tag
   reachability and the spec-then-code commit record.
4. **Releases are automated.** semantic-release computes the version from
   conventional commits in two phases. Nobody edits `CHANGELOG.md` or any
   `"version"` field in a PR. A `BREAKING CHANGE` footer publishes a major;
   do not write one without a ruling.
5. **Benchmarks back claims and gate the native engine.** Retrieval and maintenance changes
   are measured on scratch stores with the harness in `packages/benchmarks`
   before numbers are claimed. Native-engine routing waits for its gates.
6. **Supply chain.** Lockfile changes go through the 14-day gate with
   pnpm 10.33.2; never set the gate to zero. Build-time tooling majors may
   ride a grouped bump after a pack-diff of the published type
   declarations; runtime and peer majors get their own PR. Early
   admission needs Kurt's written waiver in `pnpm-workspace.yaml`.
7. **Changes to this file** go through the same review as code, with a
   dated note of what changed and why. Anything that would change a
   promise in this file goes through an amendment to this file first,
   not an edit in the spec.

## Amendments

- 2026-11-28 — Rule 6's lead sentence gains one exception: the
  unclaimed-ledger-row removals under an unset marker. Three paths, no
  diagnostic: rows that go with their pruned facts (shipped under
  `specs/durable-vector-removal/spec.md`), rows the rev-5 hard-delete
  trigger drops while the marker is unset, and the prune-time valve's
  bounded trim. The valve trim is ruled by the owner's valve ruling
  (msgs 1576078199958405121 / 1576081158758998158) — bounded chunks,
  `vector_removals_backlog` above the threshold on a marked store; the
  numbers live in the owning spec. Both shipped-behavior paths — the
  pruned-fact rows and the trigger's drops — are explicitly ratified by
  the owner (Kurt VanDusen, 2026-11-28, PR #493 thread, msg
  1576317435882250382). Recorded with
  `specs/vector-removal-drain/` (issue #487, PR #493). Why: rule 6
  read as an absolute while the shipped engine removes unclaimed rows
  without a diagnostic; the amendment names those removals instead of
  leaving rule 6 in silent conflict with shipped behavior.
- 2026-11-24 — The glossary's Event and Forgotten entries change. An event
  the host forgot with `forget({ eventId })` is marked, not hard-deleted: it
  leaves reads and non-backup exports, no librarian pass consumes it, prune
  deletes it on the soft-delete schedule, and `erase()` takes it to gone
  and counts it in its verification. The Forgotten entry names that event
  row beside the fact. Unforgotten events are unchanged: raw material, kept
  by `erase()`, deleted by the host's `retainEventsFor`. Recorded with
  `specs/forget-event-exclusion/` (issue #472, PR #481). Owner ruling,
  2026-11-24. Why: the glossary called every event raw material, which
  stops being true of a row the host asked to forget; keeping it through
  `erase()` would verify an erasure over text the host asked to remove.
  No rule text changed.
- 2026-11-23 — The glossary's Source pointer entry gains one sentence: an
  ops librarian fact's `derived_events` list names the further events an
  in-place merge drew on, beside the pointer that is not re-attributed.
  A note on rule 12: the record of which events a rewritten fact absorbed
  now exists, so `forget({ eventId })` finds wording that survived inside a
  fact pointing at another event; the per-update receipts shipped with
  roadmap step 13 (PR #471). Recorded with
  `specs/inplace-update-provenance/` (issue #450, PR #469); the follow-up
  `forget-event-exclusion` is issue #472. Owner ruling, 2026-11-23. Why: a
  host cannot honor an erasure request against wording it cannot find. No
  rule text changed.
- 2026-11-23 — Rule 12's "Four host verbs" becomes five: `reopen()`
  returns a superseded fact to live (or, if its restored scheduled end
  has already passed, to an archive) once its replacement is forgotten or
  gone. It undoes a supersession only; an `expire()` archive is not
  reopened, and it restores the scheduled end `supersede` replaced (kept
  in the fact's `prior_valid_to`). The glossary's Superseded entry gains
  a sentence naming it. No promise changes: the verb moves a fact toward
  live over text the host already retains, and `forget`, prune and
  `erase()` are untouched. Why: the owner ruled on 2026-11-23 (spec
  `specs/supersede-future-valid-to/`, Q1, PR #470, issue #451) that a host
  erasing a replacement needs a verb that restores the predecessor with
  the engine's own outbox, search and cache handling, and rule 12
  enumerates the verbs, so a new verb is an amendment.
- 2026-11-23 — Rule 12's "today" sentence changes: the librarian now
  reports which facts it rewrites in place or supersedes, by id only, in
  per-fact diagnostics (`librarian_rewritten`, `librarian_superseded`;
  step 13, `specs/type-on-write/`). Why: the rule promised the librarian's
  per-fact pass report would follow the engine's own destructive edits, and
  step 13 ships it. No promise changes; the sentence stops saying the
  report is only planned.
- 2026-11-20 — Rule 11 is retitled "Benchmarks back claims and gate the
  native engine" and gains a paragraph: the engine runs whatever model
  the host hands it, puts no benchmark in front of that choice, and
  leaves measuring that model to the host. "How changes are made" step 5
  takes the same title. Rule 12 gains a paragraph naming two changes the
  engine's own maintenance makes when the host runs it: heal forgetting
  a fact, and the librarian rewriting a fact the engine inferred
  earlier. It says prune and `erase()` treat such a fact like any other
  forgotten fact; a sentence on per-fact pass reports will be added when
  the engine ships them. The glossary's Forgotten and Superseded entries
  are corrected to match, and the Librarian entry gains the update verb.
  Rules 5 and 13 are unchanged: maintenance still never touches a fact
  taken from a document, and erasure stays verifiable. Why: the owner
  decided that choosing and measuring a model is the host's job, so the
  old title read as a gate the package no longer has. The owner also
  decided to allow these destructive edits so that a fully autonomous
  agent gets the engine's best effort, while a host that wants human
  review will be able to build it from what the engine reports. Rule 12's
  four host verbs did not name these edits.
- 2026-11-22 — Rule 12's promised per-fact pass-report sentence ships
  with PR #463 (step 12): heal now emits a `heal_deleted` /
  `heal_downgraded` receipt for every model-directed move (reasons
  `applied`, `applied_unscreened`, `below_floor`) and returns the
  changed-id lists on `HealResult`; rule 12's "today" line is updated
  accordingly. Receipt persistence is the host's `onDiagnostic` sink,
  not the event table (see PR #463's docs). The librarian's per-fact
  pass report remains planned (step 13).
- 2026-11-17 — Rules 12 and 13 are added, and the glossary gains
  Superseded, Forgotten, Gone and Erased. Owner spec stop A–H for
  issue #401 (forget must erase, `specs/forget-erasure/`): the owner
  ruled secure_delete always-on at FULL with surfaced read-back and
  honest failure (B), the FTS5 gated immediate-erasure deferred behind
  an explicit host opt-in that never self-arms (C), document-as-host-
  property with no engine GC — "we cannot violate the founding
  principle of the LLM Wiki pattern, immutable source files" (E) —
  and compact() renamed erase() throughout (H). Rule 12's status is
  "Partly built, pending erase() and expire()"; rule 5 already names
  every leaving path, so no rule-5 amendment is needed. Why: hosts
  build GDPR and privacy promises on delete/erase vocabulary, and the
  engine's words for those states must not blur "asked" into "done".

- 2026-11-15 — Rule 5 reworded: the source store ships (PR #396,
  `specs/source-store/`). The rule now says the engine may keep a
  document's text in the source store — kept as the host handed it,
  never rewritten, summarized or re-chunked; not evidence on its own;
  it leaves on `forget()` of the source, a changed copy under the same
  `sourceRef`, an entity wipe, or an import of a dump with
  `merge: false` (Opus impl review, 2026-11-15: the import path
  hard-deletes the entity's stored sources, so the rule names it), and
  deleting at your request is not editing. The Planned paragraph's store
  commitments are removed; the source-pointer shipped-status line and
  the roadmap cross-reference stay. Why: the rule promised this reword
  would ride the PR that ships the store, and the store now exists.
- 2026-11-14 — "How changes are made" step 1 and `specs/README.md` pin
  the cleanup-commit timing: the cleanup commit is the PR's last
  lifecycle commit, pushed after the review loops converge and before
  the `gh pr ready` flip (valid bot-review fix commits may follow it
  before merge); there is no post-merge cleanup commit and no
  docs-only cleanup PR. Why: the wording previously said only "the
  final cleanup commit", which read both as in-PR and as post-merge;
  owner ruling during the PR #385 ladder (fewest PRs, no busy-work
  housekeeping). No other INTENT rule text changed. (Superseded the
  same day by the next bullet.)
- 2026-11-14 — The cleanup-commit rule is simplified by owner ruling:
  the cleanup commit closes the plan-and-ledger phase: it flips the
  Status to Implemented and deletes `plan.md` and `LEDGER.md`, in the
  PR. The last-lifecycle-commit framing and the bot-only follow-commit
  exception are removed — the owner ruled the follow-commit question
  immaterial, so the rule widens from bot-only to any commit. Behavior
  the spec does not describe stays governed by the spec-silent rule
  (`specs/README.md`, Authority chain: stop and ask) no matter where
  the commit lands. A behavior-changing commit after the cleanup commit
  carries its verification evidence in the commit or PR thread, since
  the ledger is already gone. The no-separate-cleanup-PR and
  no-post-merge-cleanup-commit parts stand (fewest PRs, no busy-work
  housekeeping). No other INTENT rule text changed.
- 2026-11-14 — Rule 5's Planned note gains its status line: librarian
  facts now carry a source pointer (ops strategy) — the event they came
  from plus the grounding-verified quote. Verified quotes survive
  prune, dump export, OKF export and the outbox inside the fact's own
  record: facts outliving their events is consolidation working as
  designed, and pruning quotes out of facts would be a false deletion
  (dumps already taken keep the quote either way). The deletion path
  for a retained quote is named before merge: `forget({ eventId })`,
  filed as issue #386. Recorded with `specs/source-pointers/`. Why: a
  fact with no trail to its source cannot be checked, and the quote is
  the only reader path back to the passage once the event is pruned.
  Owner ruling, 2026-11-14. No rule text changed.
- 2026-11-13 — Kurt rules that 9.0.0 removes the `handoff` and
  `session_recap` node types, the `handoffFor` edge rows, and
  `prompts.librarianSystemPrompt`, and nothing else; recorded with
  issue #376, PR #380 and `specs/statement-kinds/`. Why: session records
  become working memory that is searched as it is, and outside adoption
  is close to zero, so a clean break costs least now. No rule text
  changed.
- 2026-11-13 — Rule 5 gains a Planned note, and `docs/ROADMAP.md` is
  added. The owner ruled that memory has a Sources layer: the original
  material, searched as it is, beside what the librarian extracts from
  it. For now the host keeps source text. Two things are planned and
  not built: a pointer on each fact the librarian writes (#377, roadmap
  step 3) and a source store in the engine (roadmap step 4).
  Why: a document that can only be found after a model has turned it
  into facts costs tokens and loses detail, and a fact with no trail to
  its source cannot be checked. The roadmap is new: it carries the
  planned order of work, and no status. Owner rulings, 2026-11-12 and
  2026-11-13. No rule text changed.
- 2026-11-12 — Rule 7's one background job in deferred mode (the
  2026-11-11 entry below) is now off by default. Hosts turn it on with
  `drainExternalDeletionsOnSetup: true`. Why: the drain's short
  transactions share the host's connection, and a transaction the host
  opens on that connection itself throws while one of them is open. The
  engine can't serialize transactions it doesn't own. Owed removals are
  still recorded and still delivered by `runPendingMaintenance()`,
  `runExternalDeletions()`, `forget()` and prune. Owner ruling,
  2026-11-12; recorded with `specs/durable-vector-removal/`.
- 2026-11-11 — Rule 7 allows one background job in deferred mode: after
  `setup()`, the engine finishes removals from the host's vector index that
  the host already requested through `forget()`, prune or the other delete
  paths. It makes no model call and spends no tokens. It runs only when a
  removal hook is configured, or when the index is marked decommissioned
  (`forceDeleteIgnoreRankerHook`), in which case it only discards; it is not awaited by `setup()`, stops after 10
  seconds, and hosts turn it off with `drainExternalDeletionsOnSetup: false`.
  Why: charter rule 8 promises deletion, and a delete the host's index never
  heard about is not done; retrying only when the host asks leaves it undone
  after a crash. Owner ruling, 2026-11-11; recorded with
  `specs/durable-vector-removal/`.
- 2026-11-11 — Rule 6's Status no longer says an operation that throws
  delivers no diagnostics. `importDump` commits each entity separately;
  ingest's duplicate-hash path and `llm_usage` also deliver diagnostics
  before a throw. Why: those diagnostics describe work that really
  happened, and hiding them would break rule 6. The diagnostics guide
  carries the per-operation detail. No rule text changed.
- 2026-11-09 — Kurt rules that 8.0.0 flips `librarian.strategy` to `'ops'`
  and `maintenance` to `'deferred'` and removes the deprecated `wiki_*`
  tool names (#324); recorded with `specs/release-8-0-0/`. Why: the owner's
  goal is to release 8.0.0, and `'deferred'` makes "no invisible spend" the
  default. The flips were ruled **without benchmark evidence**: LongMemEval
  remains unrun by the owner's choice, and rule 11 still binds, so no
  accuracy or cost claim about the new defaults may be published until it
  is measured. Rule 7's Status and the out-of-scope line are updated; no
  rule text changed.
- 2026-11-02 — PR #323 lands the deferred `mcp-server` release wiring and
  deletes that cycle's `plan.md`/`LEDGER.md`, ending the 2026-11-01
  keep-past-merge exception. Why: the wiring PR they were kept for is
  #323. The package list drops the "gated before its first npm publish"
  qualifier on `mcp-server`. No rule text changed.
- 2026-11-01 — PR #305 adds the `mcp-server` agent door (rule 1 scope note,
  package list). The three §3 release-wiring edits are deferred to a
  follow-up PR by owner ruling until the spec §0 gates close, and the
  cycle's `plan.md`/`LEDGER.md` stay in the folder past merge so the
  wiring PR resumes from them. Why: the gates block any publish, and
  merging the wiring early would risk one. No rule text changed; the
  scope note under rule 1 carries the detail.
- 2026-11-01 — Spec cycles move to one folder each under `specs/<name>/`
  (`spec.md`, `plan.md`, `LEDGER.md`), the pattern ruled 2026-10-23;
  "Below it", "How changes are made" step 1, and rule 10's location
  pointer updated. Step 1 now requires one PR per cycle; spec-only merges,
  previously allowed, are no longer allowed. Why: the plan and ledger live
  and die in the same PR as the spec, and tracked, resumable plans and
  ledgers replace gitignored plans. Legacy specs and plans under
  `docs/superpowers/` are not migrated. No rule or Status changed.
- 2026-10-29 — Initial version. Authored by Fable from the Tessera
  research dossier; every Status checked against the code that day
  (evidence: `docs/superpowers/INTENT-NOTES.md`). Open decisions on
  record: 8.0.0 ops/deferred-maintenance defaults; native-engine gate
  scheduling.
