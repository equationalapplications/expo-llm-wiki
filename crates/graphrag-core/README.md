# graphrag-core

Portable native GraphRAG engine (vertical slice). Owns graph algorithms, graph
SQL, and typed results. No Tauri, windowing, Node, or React Native dependency.
The host owns connections, credentials, and lifecycle (REQ-OWN-01).

## Headless proof

```sh
cargo run -p graphrag-core --example proof
```

Builds an in-memory SQLite database, seeds a 3-node graph, runs a full
neighborhood traversal through `GraphRagEngine::traverse`, and prints the
result as TS-shaped JSON. Exits nonzero on any error. This is the
REQ-SLICE-03 proof artifact: a downstream host can run the engine without any
TS/JS.

## Public surface

- `GraphRagEngine::traverse` — **connection entry path** (REQ-SQL-01): the
  engine BEGINS a deferred snapshot read transaction, runs the whole pipeline
  inside it, and ENDS it before returning. On error the transaction is rolled
  back; none is ever left open on the host's connection.
- `GraphRagEngine::traverse_tx` — **transaction entry path** (REQ-SQL-01): the
  host owns the transaction; the engine never begins, commits, or rolls back.
  An engine error leaves the caller's transaction open and usable.
- Supporting modules: `error`, `types`, `validation`, `schema_check`, `okf`,
  `walk`, `edges`, `hydrate`.

Pipeline (both paths): validate schema → validate request → walk → induced
edges (chunk 500) → hydrate (chunk 500) → re-filter edges → assemble.

## Validation contract (REQ-INPUT-01)

`TraversalOptions` binds the exact TS input shape: camelCase JSON keys
(`maxDepth`, `direction`, `edgeTypes`, `maxTraversalNodes`,
`minTraversalConfidence`, `excludeSourceTypes`). Unknown keys are ignored;
snake_case keys are not recognized. Numeric options are clamped to their
documented bands; impossible requests surface as `UnsupportedLimit`, never a
silent reinterpretation.

## Schema contract (REQ-SQL-04)

`schema_check::validate_schema_conn` requires the `llm_wiki_entries`,
`llm_wiki_edges`, and `llm_wiki_meta` tables and the
`llm_wiki_meta.schema_version = 20` marker. Validation is read-only: the
engine never migrates or mutates the host schema. A wrong or missing version
is an error.
Hydration applies core's v0.3 read rules: a raw `stale_after` is never fresh,
and trust tiers count current events only.

## Declared differences vs the TS baseline

Documented in module doc comments and pinned by fixtures in `tests/fixtures/`:

- **BFS in Rust instead of the recursive CTE** the baseline uses — the spec
  allows either implementation of the same traversal semantics.
- **Collision-free visited set** (HashSet of entry ids) instead of the
  baseline's array scan.
- **Unrounded real-valued depth** — depths stay `f64`; the baseline rounded
  through JS `Math` semantics.
- **Caller-supplied clock** — `now_ms` is a parameter on both entry paths;
  the baseline read the wall clock internally.
- **`embedding_blob` excluded from the projection** — the native `WikiFact`
  DTO does not carry it.
- **Deterministic induced-edge ordering** — edges are ordered deterministically
  rather than relying on SQLite row visitation order.
- **A `null` element in `okf_verified` on a row with an actor.** Core's
  filter evaluates `v.at` with no null guard (`v02-helpers.ts:38`).
  `parseJsonArray` keeps `null` elements
  (`packages/core/src/repositories/rowMappers.ts:11-22`). Core's
  `mapRowToFact` therefore throws a `TypeError`. The crate treats that
  element as a non-current event and continues. The JSON dump import cannot
  write such an element. It calls `latestVerified`, which also reads `e.at`
  and throws first
  (`packages/core/src/services/ImportExportService.ts:1030`,
  `v02-helpers.ts:160-161`). A host's own SQL can write one.
- **TEXT or BLOB in the `stale_after` column.** Core reads the column
  through `Number(value)` (`EntryRepository.ts:74`). The crate reads every
  TEXT and every BLOB value as stale, with a `stale_after` value of `None`
  (Proposed change §2). No engine writer puts either storage class in this
  column.
  - *TEXT.* A date string or prose gives `NaN` in core. `NaN` reads stale
    and serializes as `null`, so both crate results match for those values.
    A text that JavaScript reads as a finite number differs in two ways.
    Core returns that number as `stale_after`, where the crate returns
    `None`. If the number is in the future, core also reads the fact fresh,
    where the crate reads it stale. Hexadecimal such as `0xFFFFFFFFFFFF` is
    one example, because SQLite's INTEGER affinity keeps it as text.
  - *BLOB.* Core's `Number(blob)` converts the blob through its string
    form, and the result depends on the driver's return type. A driver that
    returns a `Uint8Array` stringifies by joining the bytes, so a one-byte
    blob holding `5` becomes the number `5`: core returns `5` as
    `stale_after` and compares `now >= 5`. A driver that returns a Node
    `Buffer` (as `better-sqlite3` does) decodes the bytes as UTF-8 text, so
    the same blob gives `NaN`. The crate returns `None` and reads the fact
    stale either way. Where the string form is not a number, core gets
    `NaN` and both results match.
- **A non-TEXT `generated_by` on a row with an actor.** Core passes
  `row.generated_by ?? null` through unchanged, so an INTEGER, REAL or BLOB
  actor stays on the fact with its own type
  (`packages/core/src/repositories/EntryRepository.ts:107`). The crate's
  DTO is `Option<String>`: any non-NULL `generated_by` turns the currency
  cutoff on, but only TEXT decodes (lossily) into the DTO — INTEGER, REAL
  and BLOB actors restrict the tier while `generated_by` reads `None`. No
  engine writer puts a non-TEXT storage class in this column.
- **A non-INTEGER `updated_at` on a row with an actor.** The column is
  `INTEGER NOT NULL` (`packages/core/src/db/schema.ts:16`). Core passes
  `Number(updated_at)` as the cutoff. The crate passes the hydrated DTO
  value, which is `0` for any REAL, TEXT or BLOB value (in
  `map_row_to_fact`). With a cutoff of `0`, every event with a parseable
  `at` ≥ epoch 0 is current. An event dated before 1970 stays non-current.
  Core gets a fractional cutoff from a REAL value, and a `NaN` cutoff from
  most text, which makes no event current. The crate does not add a second
  `updated_at` coercion for this rule.

## Compatibility fixtures

`tests/fixtures/` JSON files are generated by
`packages/core/__tests__/traversalFixtures.generator.test.ts` from the real TS
baseline. Regenerate by running that vitest file; do **not** hand-edit them.

## Performance (REQ-PERF-01)

The benchmark harness scaffold lands with the CI task. Published numbers are
an adoption gate; none are claimed here.

## Host responsibilities

`rusqlite::Connection` and `Transaction` are `!Sync`: a host must not share one
across threads — keep each connection on its owning execution context and
serialize access host-side (REQ-SQL-01). The engine holds only `EngineConfig`
(trusted `table_prefix`, traversal defaults), which is `Clone` and freely
shareable.

## Tests

```sh
cargo test -p graphrag-core
cargo run -p graphrag-core --example proof   # REQ-SLICE-03 headless proof
```
