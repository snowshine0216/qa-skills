---
name: strategy-object-inventory
description: Owns a committed, env-keyed inventory of reusable test objects at environments/<env-id>/inventory.json. CLI verbs scan (browser walk via strategy-test) / query (pure read API with deterministic token-overlap ranking) / record (idempotent upsert) / sync-run (backfill created objects from a qa-browser-test run). Consumers query it so QA reuses existing objects instead of re-creating them.
version: 0.1.0
command: bash skills/strategy-object-inventory/scripts/run.sh
---

# strategy-object-inventory

Single owner/writer of `environments/<env-id>/inventory.json`. `env-id` = first host
label of the env URL (e.g. `tec-l-1183620`), overridable with `--env-id`.

## Verbs

| Verb | Purpose |
|---|---|
| `scan [--env-id X] [--root path]... [--deep]` | Browser-walk the configured `scan_roots` (login as `mstr1`, BI Web `mstrWeb` by default) and merge results. `--deep` opens each object for ids/capabilities. Requires `STRATEGY_OBJECT_INVENTORY_BROWSER=1` + playwright-cli + strategy-test; otherwise exits `3` (`BROWSER_CAPTURE_UNAVAILABLE`). |
| `query --env-id X [--keywords k] [--type t] [--feature f] [--limit n]` | Pure, fast read API (no browser). Prints a JSON array. Deterministic token-overlap ranking over `name + folder_path + object_type + capabilities + feature_tags`. Zero-overlap rows are dropped when `--keywords` is given. A keyword token that names a known object type acts as a hard type filter, so `--keywords "mdx report"` means capability=`mdx` AND type=`report` (camelCase names like `mdxReport` are split, so they match `mdx` too). |
| `record --env-id X --json '<object>'` | Idempotent single-object upsert on merge key `(folder_path, name)`. |
| `sync-run <runDir> [--env-id X]` | Backfill `created` objects from a finished qa-browser-test run's `objects/*/result.json`. Idempotent. |

## Store

Repo-root `environments/<env-id>/inventory.json` (committed, diffable). Merge key
`(folder_path, name)` case-insensitive. v1 adds/updates only — never auto-deletes;
`source:"created"` rows are never clobbered by a scan. `last_seen_at` is recorded so an
opt-in `--prune` can come later.

## Consumers

- `qa-plan-orchestrator` Phase 7 — seeds matches into `objects_to_create.json`.
- `qa-browser-test` — Stage 2 seed / Stage 3 advisory context / Stage 5 best-effort `record` hook (opt-out `QA_OBJECT_INVENTORY_SYNC=0`).
- `strategy-test` — Topic-Map line so scenario executors resolve "an existing X" to a concrete object.

## Telemetry (run last)

After completing this skill's workflow, record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "strategy-object-inventory" "success" 2>/dev/null || true
```

Replace `success` with `error` on failure, `unknown` if unsure. Fire-and-forget, opt-in, never blocks.
