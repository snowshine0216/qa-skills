# MASTER-SPEC — strategy-object-inventory

**Mode:** spec (single feature; design doc with Problem / Decisions / Architecture / Data model / Non-goals / Testing — no numbered impl steps)
**Run dir:** `docs/2026-06-22-strategy-object-inventory/`
**Source spec:** `docs/superpowers/specs/2026-06-22-strategy-object-inventory-design.md` (copied verbatim to `items/001-spec.md`)
**Date:** 2026-06-22

## Scope classification

| # | Item | Scope | Rationale |
|---|------|-------|-----------|
| 001 | New skill `strategy-object-inventory` (CLI `scan` / `query` / `record` / `sync-run`) owning a committed, env-keyed inventory store, plus additive consumer integrations (qa-plan-orchestrator Phase 7, qa-browser-test Stage 2/3/5, strategy-test Topic-Map) and shared `lib/env-id.mjs` | IN | Single approved feature. All decisions locked in the design doc. |

No OUT-scope items (single-task spec mode). `SKIPPED.md` is intentionally empty.

## Spec-review confirmations (resolved this run)

The design doc flagged two "Open defaults to confirm at spec review." Confirmed with the user at intake:

- **Store path:** `environments/<env-id>/inventory.json` (repo-root, committed, parallel to `knowledge/`). *Confirmed — matches the locked decision.*
- **Default scan surface:** BI Web (`mstrWeb`), login as `mstr1` via `strategy-test`. Adapter stays surface-agnostic and can switch to Library if needed. *Confirmed.*

These are now hard constraints for the plan phase.

## Acceptance criteria (carried from the design doc)

1. New skill `skills/strategy-object-inventory/` with `SKILL.md` + `scripts/` + `scripts/lib/` + `scripts/test/`; pure functions in `lib/`, I/O at edges, telemetry epilogue, TDD.
2. CLI verbs: `scan` (browser walk + merge; `--deep`, `--env-id`, `--root` flags), `query` (pure read API, deterministic token-overlap ranking; `--keywords`/`--type`/`--feature`/`--limit`), `record` (idempotent single-object upsert), `sync-run <runDir>` (backfill `created` objects from a run's `objects/*/result.json`).
3. Store at repo-root `environments/<env-id>/inventory.json` with the documented schema; merge key `(folder_path, name)` case-insensitive; `source:"created"` rows never clobbered by a scan; v1 add/update only (no auto-delete).
4. Shared `lib/env-id.mjs` exporting `envIdFromUrl(url) → first host label`.
5. Additive consumer integrations: qa-plan-orchestrator Phase 7 inventory seed block + `source:"inventory"` → `created:true,reused_from_inventory:true` rule; qa-browser-test Stage 2 seed / Stage 3 advisory / Stage 5 best-effort `record` hook (opt-out via `QA_OBJECT_INVENTORY_SYNC=0`, non-fatal); strategy-test Topic-Map line.
6. Tests: pure unit tests (no mocks) for `inventoryMerge`, `queryCore`, `scanParser`, `resultToInventory`, `envIdFromUrl`; I/O-boundary tests on real temp dirs; subprocess smoke test of the scan CLI honoring `BROWSER_CAPTURE_UNAVAILABLE`; consumer seed-block + dep-classifier rule unit tests.

## Non-goals (v1 / YAGNI — from the design doc)

- No multi-environment federation / cross-env merge.
- No automatic stale-object pruning (record `last_seen_at`; opt-in `--prune` later).
- No rich capability extraction beyond a light deep-mode descriptor.
- No new credential storage — reuse the existing `mstr1` slot convention.
