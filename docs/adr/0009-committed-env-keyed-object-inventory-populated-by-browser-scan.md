# Committed, env-keyed object inventory populated by browser scan

The `strategy-object-inventory` skill owns a per-environment inventory of reusable testable
MicroStrategy objects (reports, dashboards, prompts, users, …) stored as a **committed, in-repo
JSON file** at repo-root `environments/<env-id>/inventory.json` (parallel to `knowledge/`), where
`env-id` is the first host label of the environment URL (e.g. `tec-l-1183620`). The skill is the
**only writer/owner**; consumers (`qa-plan-orchestrator` Phase 7, `qa-browser-test` Stage 2/3/5,
`strategy-test`) only **query** it (plus the Stage-5 best-effort `record`). The store is populated by
a **browser scan via `strategy-test`** (playwright-cli, login as `mstr1`, default surface BI Web
`mstrWeb`) — **not** by REST — and kept current by an automatic, non-fatal Stage-5 sync-back hook plus
a manual `sync-run` reconcile. Objects are matched primarily by **name + type + folder_path**
(case-insensitive merge key `(folder_path, name)`); GUIDs are best-effort. v1 only adds/updates — it
never auto-deletes.

## Why committed-in-repo (not a machine-local registry)

The target env (`tec-l-1183620.labs.microstrategy.com`) is a stable shared lab; object
GUIDs / paths / names from it are **not secret**. An in-repo, reviewable, diffable store is therefore
preferable to the machine-local secret `profiles.json` registry: it travels with the repo, is visible
in PR review, and every consumer derives the same `env-id` from its library/web URL via the shared
`lib/env-id.mjs` helper, so they all agree on which env file to read. The trade-off is that the file
is environment-specific and must be regenerated per env (no cross-env federation in v1).

## Why browser scan (not REST), despite the "no REST in browser tests" rule

`strategy-test`'s "no REST in browser tests" non-negotiable governs **test runs**. An inventory scan
is out-of-band data gathering and could legitimately use REST. We kept it on the browser path anyway
for consistency with existing tooling and the described `mstr1` login flow; the adapter is
surface-agnostic (switchable to Library). This is the surprising part of the decision and is called
out deliberately. In v1 the live browser walk is an interface stub guarded by
`STRATEGY_OBJECT_INVENTORY_BROWSER` (surfaces `BROWSER_CAPTURE_UNAVAILABLE`); the inventory fills via
`record` / `sync-run` until the walk is wired (see TODOS.md).

## Consequences

- **Matching is by name+type+folder_path, not GUID.** This aligns with the existing
  `objects_to_create.json` contract (which does not pin env-specific GUIDs) and keeps the store
  portable, but two objects sharing a folder+name collide on the merge key (the U+0000 separator keeps
  the key injective for names/paths that contain spaces). `source:"created"` rows are never clobbered
  by a scan.
- **Consumers stay decoupled and additive.** A missing or disabled inventory degrades to today's
  behavior (fresh emit / fresh creation); the Stage-5 hook is non-fatal and opt-out via
  `QA_OBJECT_INVENTORY_SYNC=0`. No consumer hard-depends on the store existing.
- **The store is reviewable but grows in git.** Each env file accumulates rows over time; v1 records
  `last_seen_at` but does not prune. An opt-in `--prune` and live-scan wiring are deferred (TODOS.md).
- **Concurrency is bounded by a same-host advisory lock** (`inventoryLock.mjs`, O_EXCL, ~30s stale
  recovery) around the read-modify-write, since `qa-browser-test` runs parallel lanes against one env
  file; a holder-pid-liveness hardening for NFS-hosted stores is a noted follow-up.

Full design and the locked decision table: `docs/2026-06-22-strategy-object-inventory/items/001-spec.md`.
