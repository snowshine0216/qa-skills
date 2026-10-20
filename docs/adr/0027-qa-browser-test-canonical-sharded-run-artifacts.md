# qa-browser-test replaces writable run-root monoliths with canonical sharded repositories, immutable snapshots, and explicit migration

Prose presentation extends this decision in [ADR 0050](0050-qa-browser-checkpoint-presentation.md); manifest identity and journal authority remain unchanged.

## Status

Accepted — 2026-07-22. Reshapes the on-disk storage of two artifacts [ADR 0024](0024-qa-browser-test-v2-authoritative-manifest-master-mode-and-secondary-fixture-parity.md) already defined — the `test_progress.md` Markdown projection (its decision 1) and the Stage-2 object dependency artifact its typed fixture bindings live in (its decision 3) — without changing manifest authority, execution-unit identity, master/secondary semantics, or check-journal ownership (its decision 8). `coverage_execution_manifest.json` itself is untouched and is not sharded by this ADR (Decision 12). Does not change QPO declaration grammar, coverage-spine validation, or golden-oracle credit.

## Context

Before this decision, `output/qa-browser-test/<ISSUE>/test_progress.md` and `objects_to_create.json` are each a single writable file at the run root. ADR 0024 already established that `test_progress.md` is a validated projection of the authoritative manifest and that `objects_to_create.json` carries exact per-value fixture bindings — but both remain physically one file each, growing with total run size rather than with the unit of work an agent actually touches. On a plan the size of BCIN-8337's 244 browser rows, every planner turn, reviewer turn, and runtime status update re-emits or re-diffs the whole document, colliding with per-step prompt budgets. There is no enforced boundary on which actor may write which field (planner prose has drifted into runtime-owned status text before), no way to freeze one exact plan state for approval short of eyeballing the whole file, and no explicit, auditable path from an existing run's legacy monolith into any new on-disk shape.

This ADR records the accepted architecture that replaces both monoliths with canonical, repository-owned directory stores, bounded per-shard planning/review, immutable content-addressed aggregate snapshots, and an idempotent migration — while leaving ADR 0024's manifest and check-journal authority completely unchanged. It was designed and piloted against the BCIN-8194 run; nothing below is BCIN-8194-specific.

## Decision

1. **Canonical shards replace the run-root monolith.** `test_progress.md` and `objects_to_create.json` are no longer single agent-writable files at the run root. Each becomes a repository-owned directory — `test_progress/` and `objects_to_create/` — holding a lean `manifest.json`, static content, and numbered shard files under `shards/`. `test_progress/manifest.json` stores a canonical global `unit_order` independently of physical shard order; assembly extracts `<!-- unit: id -->` blocks and emits them by `unit_order`, never by concatenating whole shard files. Every shard stays inside its size policy: progress at most 40 units/shard, ~24 KiB target, 32 KiB hard ceiling; objects targeting 48 KiB canonical bytes, 64 KiB hard shard ceiling.

2. **Mutation is repository-only.** Both directories are owned by a single-writer repository interface: progress mutation stays single-writer through its repository, and object mutation reuses the existing unit commit lock rather than adding an inventory-style second global lock. No production code outside these repositories (and the dedicated migration/recovery modules) writes progress or object bytes directly, and the legacy run-root paths are never write targets again once a run's storage is canonical.

3. **Aggregate content is captured as immutable, content-addressed snapshots.** `derived/test_progress.<sha256>.md` and `derived/objects_to_create.<sha256>.json` are digest-named, write-once files: a full assembly of the sharded content, hashed, and never edited in place. Any consumer that needs the traditional whole-document view — a report, a prompt, an approval record — reads or materializes a derived snapshot instead of holding a live mutable monolith open.

4. **Object layouts are schema-aware.** `objects_to_create/manifest.json` declares `artifact_type`, `layout_version`, the aggregate schema, size policy, and ordered JSON-pointer-to-shard mappings; `metadata.json` holds every non-sharded top-level key. `strategy_objects-01.json`, `standalone_files-01.json`, and `bindings-01.json` shard every schema, while `objects-01.json` and `chapters-01.json` exist only under the `sub-object-v1` aggregate schema. New object storage applies to every newly produced manifest under both the legacy and `sub-object-v1` schemas — the shard set adapts to the schema in force rather than the schema being forced into one fixed shard set. Aggregate object identity is namespaced as `(collection, key)`: `strategy_objects/name`, `standalone_files/name`, or `objects/id`.

5. **Planning and review run per shard.** Stage 3 planning and reviewer passes are bounded per shard — `reviews/test-plan/library-01.json` alongside a `header.json` — never against one whole-document prompt. This keeps planner and reviewer prompts under their hard ceilings (64 KiB UTF-8 for the planner prompt and each staged shard; 64 KiB for the local/header reviewer prompt; 32 KiB for a staged reviewer result) regardless of how large a full run's plan grows, and retry/attempt limits are enforced per review target, not per run.

6. **Markdown fields are actor-owned.** Within a unit fragment, field ownership is enforced by actor: the manifest owns identity/title/depth/fixture/dependencies/check text; the planner owns Setup text and allowed Notes; the runtime owns statuses and checkbox glyphs; summaries and aggregate snapshots are always derived, never authored directly by any actor. Progress descriptors deliberately omit live content digests, because runtime-owned glyphs legitimately change in place; every read instead proves exact unit ownership/order against the manifest rather than trusting a stale digest.

7. **Canonical JSON stays lean.** JSON owned by the new stores — both manifests, object shards, and review headers — is recursively key-sorted, minified, and terminated by exactly one LF, minimizing diff noise and prompt bytes. Agent staging JSON (the transient output an agent produces before it is committed into a shard) may use any valid whitespace, and archived legacy bytes are never reformatted or otherwise touched.

8. **Migration to the canonical layout is explicit.** No workflow silently rewrites a legacy monolith into the new shape. Producing sharded artifacts for an existing legacy run requires a dedicated, idempotent migration step that archives the exact legacy bytes (`archive/test_progress.v1.md`, `archive/objects_to_create.v1.json`) alongside a `run-artifact-migration.json` record of source SHA-256 and verification results — proof, to a future reader, that the sharded form is a faithful decomposition of the archived original. Any workflow that would otherwise mutate a legacy artifact in place must go through this migration first.

9. **V1 stays fully monolithic and compatible.** New progress storage applies to every newly produced coverage-contract-v2 run, including one-shard runs; version-1 progress remains monolithic and is read, resumed, and completed on its existing path with no forced upgrade. Legacy monoliths remain readable indefinitely — compatibility here is not a deprecation countdown.

10. **Ambiguity between canonical and legacy forms fails closed.** If a canonical directory store and a legacy monolith coexist for the same artifact, ordinary reads refuse to guess which is authoritative and fail closed; only migration/recovery code is permitted to compare and resolve the two forms.

11. **Whole-plan approval is digest-bound.** Decision 5 shards review work, but user approval of a plan is a single act bound to one immutable assembled snapshot: approval is only reachable once the structural gate, every shard review, and the header review have all passed, and the approval request/record carries that snapshot's exact `snapshot_path`/`snapshot_sha256`. A stale digest is rejected outright; any shard change (a rewrite, an accepted feedback round) produces a new snapshot and invalidates the prior approval. Approval therefore always certifies one exact, provable plan state, never "whatever the shards currently say."

12. **The coverage execution manifest is never sharded.** `coverage_execution_manifest.json` remains monolithic, frozen, and machine-owned — ADR 0024's authoritative execution identity, exactly as decided there. Nothing in this ADR shards, projects, or duplicates it; sharding applies only to the writable Markdown projection and the Stage-2 object artifact.

## Why this shape

### Why not keep one writable file per artifact

A single writable file forces every agent step to hold, diff, and re-emit the entire document, which scales with total run size rather than with the unit of work the step actually touched. Sharding bounds each unit of I/O to a fixed size policy independent of overall run size, which is what makes per-step prompt budgets enforceable at all on a large plan.

### Why content-addressed derived snapshots instead of always assembling on demand

Digest-naming the aggregate under `derived/` gives every consumer — a human review, a downstream report, a regression fixture, an approval record — a fixed, provably-immutable artifact to point at, without reintroducing a mutable monolith at the top level. Assembly stays available for callers that need current state; the digest-named copy exists for callers that need a state frozen at a specific moment, most importantly Decision 11's approval.

### Why fail closed on canonical/legacy coexistence rather than prefer one form

Silently preferring the canonical form on an ordinary read would make a partially completed or abandoned migration invisible: a run could show the new directory layout while the legacy bytes remain the true record, or the reverse, with no read-path signal that anything is wrong. Only the migration/recovery code path, which is written specifically to reconcile and prove the two forms, is trusted to resolve the coexistence; every other reader treats it as an error.

### Why bind approval to a digest instead of trusting "review passed"

Per-shard review (Decision 5) proves each shard independently, but a plan is approved as a whole. Binding the approval record to the exact snapshot digest that produced it — rather than to a looser "all shards currently show reviewed" check — means a shard mutated after review (by a rewrite, by feedback, by a race) cannot silently ride along under an approval that was never actually granted against it.

## Consequences a future reader needs

- Any code that previously read or wrote `test_progress.md` or `objects_to_create.json` directly at the run root must go through the new repository interfaces; a direct file write to those paths outside a repository or migration module is no longer a legitimate call site.
- Reviewer and planner budgets are enforced per shard and per review target, so a large plan degrades gracefully by shard count as it grows, rather than by one ever-growing prompt eventually blowing a ceiling.
- Field-ownership enforcement (Decision 6) means a planner-authored edit to, say, dependencies or check text is an invalid mutation at the boundary, not merely a style nit to catch in review.
- The whole-plan digest (Decision 11) is the only thing approval is ever checked against; any shard-mutation path must be able to invalidate a stale approval by digest mismatch, not by an agent reasoning about "did anything change."
- Migration is a first-class, auditable artifact (`archive/run-artifact-migration.json`), never a silent side effect of an ordinary run touching a legacy monolith.
- `coverage_execution_manifest.json`'s own architecture from ADR 0024 is untouched; this ADR only reshapes the writable Markdown projection and the Stage-2 object artifact around it.

## Compatibility

- ADR 0024's manifest authority is unchanged: `coverage_execution_manifest.json` remains the immutable, content-addressed source of execution identity (its decision 1), and check journals remain the source of granular progress (its decision 8). This ADR only replaces the on-disk storage shape of the Markdown projection ADR 0024's decision 1 describes and the object dependency artifact its decision 3 relies on — both now live through the canonical directory repositories defined here.
- ADR 0024's compatibility boundary (`coverage_contract_version: 2`, version-1 runs never automatically migrated) is unchanged and is what Decision 9 above rests on: sharded storage activates for newly produced v2 runs, and v1 runs stay on their existing monolithic path with no forced upgrade.

## Rollback

Rollback stops generating new sharded artifacts for newly produced runs, while retaining the directory-store readers, so every already-sharded run — its shards, its derived snapshots, and its archive records — stays fully readable. An executing v2 run already writing through the sharded repositories must never be down-converted back into a single monolithic file mid-run: that would erase per-shard review state, actor-owned field boundaries, and the whole-plan approval digest, the same category of evidence loss ADR 0024's own rollback refuses to accept for check identity. Archived legacy sources (`archive/*.v1.*`) remain recoverable regardless of rollback direction, since they are exact, untouched bytes with an independent verification record in `run-artifact-migration.json`. An older binary that predates this ADR and cannot read the directory-store layout is never a valid rollback target — rollback means reverting the write path for newly produced runs, not resurrecting a reader that cannot open the artifacts already on disk.

Full design: `docs/superpowers/plans/2026-07-22-qa-browser-test-run-dir-sharding.md`.
