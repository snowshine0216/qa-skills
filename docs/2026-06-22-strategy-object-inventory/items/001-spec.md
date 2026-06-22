# strategy-object-inventory — Design

**Date:** 2026-06-22
**Status:** Approved design, pending spec review → implementation plan

## Problem

Browser-based QA in this repo repeatedly **creates fresh test objects** (reports,
dashboards, documents, prompts, personal views, users) for every feature, even when a
suitable object already exists in the test environment. `qa-dep-classifier` — the agent that
writes `objects_to_create.json` for both `qa-plan-orchestrator` (Phase 7) and
`qa-browser-test` (Stage 2) — has **no knowledge of pre-existing reusable objects**, so every
fixture defaults to `created: false` (create it).

We want a **per-environment inventory of reusable testable objects** that:

1. lets `qa-plan-orchestrator` avoid re-creating objects when an existing one fits, when it
   builds `objects_to_create.json`;
2. lets `qa-browser-test` draft test plans against real existing objects;
3. lets `strategy-test` scenario executors resolve "an existing X" to a concrete object;
4. **stays maintained** — objects created by a `qa-browser-test` run are synced back into the
   inventory automatically.

## Decisions (locked)

| Decision | Choice |
|---|---|
| Storage & ownership | **New skill** `strategy-object-inventory` owning a **committed, in-repo, env-keyed** store |
| Population mechanism | **Browser scan via `strategy-test`** (playwright-cli, login as `mstr1`) — no REST |
| Initial scan depth | **Shallow** (name/type/path/owner); **deep** enrichment opt-in per object |
| Sync-back | **Automatic best-effort hook** in `qa-browser-test` Stage 5 **+ manual `sync-run` reconcile** |
| Store location | Repo-root **`environments/<env-id>/inventory.json`** (parallel to `knowledge/`) |

Rationale notes:
- The env (`tec-l-1183620.labs.microstrategy.com`) is a stable shared lab; object
  GUIDs/paths/names from it are **not secret**, so an in-repo, reviewable, diffable store is
  preferable to the machine-local secret `profiles.json` registry.
- The `strategy-test` "no REST in browser tests" non-negotiable governs **test runs**. An
  inventory scan is out-of-band data-gathering, but the user chose to keep it on the
  browser path anyway for consistency with existing tooling and the described login flow.

## Architecture

```
                         environments/<env-id>/inventory.json   (committed)
                                   ▲            │
                       scan / record / sync     │ query
                                   │            ▼
   ┌───────────────────────┐   ┌───────────────────────────────────────┐
   │ strategy-object-      │   │  Consumers                            │
   │ inventory (new skill) │   │  • qa-plan-orchestrator  (Phase 7)    │
   │  CLI: scan|query|     │   │  • qa-browser-test  (Stage 2 / 3 / 5) │
   │       record|sync-run │   │  • strategy-test    (Topic-Map query) │
   └───────────────────────┘   └───────────────────────────────────────┘
            │ browser scan (login as mstr1)
            ▼
   strategy-test  ──►  playwright-cli  ──►  MicroStrategy (BI Web mstrWeb)
```

The new skill is the **only writer/owner** of the inventory. Consumers only **query** it (and
Stage 5 calls one **record** verb). Env identity is derived from the environment URL host so
every consumer agrees on which env file to read.

## Data model

Repo-root `environments/<env-id>/inventory.json`. `env-id` = first host label
(`tec-l-1183620`), overridable with `--env-id`.

```jsonc
{
  "env": {
    "id": "tec-l-1183620",
    "host": "tec-l-1183620.labs.microstrategy.com",
    "library_url": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary",
    "web_url": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategy/servlet/mstrWeb",
    "project": "MicroStrategy Tutorial",
    "version": "Library 26.07"
  },
  "scan_roots": [
    { "path": "Shared Reports",            "folder_id": null, "recursive": false },
    { "path": "Shared Reports/BCDA-8653",  "folder_id": null, "recursive": true  },
    { "path": "Shared Reports/BCDA-9155",  "folder_id": null, "recursive": true  },
    { "path": "Shared Reports/BCED-4819",  "folder_id": null, "recursive": true  },
    { "path": "Shared Reports/BCED-4946",  "folder_id": null, "recursive": true  },
    { "path": "Shared Reports/BCIN-7264",  "folder_id": null, "recursive": true  },
    { "path": "02_users/bxu",              "folder_id": null, "recursive": true  },
    { "path": "02_users/xuyin",            "folder_id": null, "recursive": true  }
  ],
  "last_scanned_at": "2026-06-22T00:00:00Z",
  "objects": [
    {
      "name": "Normal report - bxu",
      "object_type": "report",
      "object_id": null,
      "folder_path": "Shared Reports/BCED-4819",
      "owner": "bxu",
      "project": "MicroStrategy Tutorial",
      "capabilities": [],
      "open_url": null,
      "source": "scanned",
      "created_by_run": null,
      "feature_tags": ["BCED-4819"],
      "captured_at": "2026-06-22T00:00:00Z",
      "last_seen_at": "2026-06-22T00:00:00Z",
      "deep": false
    }
  ]
}
```

Field notes:
- `object_type` ∈ `report | dashboard | document | dossier | cube | dataset | prompt |
  personal_view | filter | metric | attribute | user | folder | other`.
- `object_id` / `open_url` / `capabilities` are **best-effort** — populated only by a deep scan
  or a sync-back from a Stage-5 `result.json`. Shallow scan leaves them `null`/empty. Consumers
  match primarily by **name + type + folder_path** (object GUIDs are env-specific and not pinned
  by the existing `objects_to_create.json` contract).
- `source` ∈ `scanned | created`. `feature_tags` derive from the folder name (`BCED-4819`) and,
  for created objects, the source run id.

**Merge key:** `(folder_path, name)` (case-insensitive). Re-scans update matching rows
in place (refresh `last_seen_at`); `source: "created"` rows are **never** clobbered by a scan.
v1 only adds/updates — it never auto-deletes (stale-pruning is a noted future, opt-in).

## Skill: `strategy-object-inventory`

`skills/strategy-object-inventory/SKILL.md` + `scripts/` + `scripts/lib/` + `scripts/test/`.
Follows repo conventions: pure functions in `lib/`, I/O at the edges, telemetry epilogue.

### Commands

| Command | Purpose | I/O boundary |
|---|---|---|
| `scan` | Browser-walk `scan_roots`, merge results into the inventory. `--deep` opens each object for ids/capabilities; `--env-id`, `--root <path>` (repeatable) override config. | browser (strategy-test) + fs |
| `query` | Lookup over an env inventory; returns JSON. Filters: `--keywords`, `--type`, `--feature`, `--limit`. Deterministic token-overlap ranking. | fs read only (pure core) |
| `record` | Append/update a single created object (used by the Stage-5 hook). Idempotent on merge key. | fs |
| `sync-run <runDir>` | Read a finished `qa-browser-test` run's `objects/*/result.json`, append `created` objects. | fs |

`query` is the consumer-facing read API and **must be pure + fast** (no browser). Its core
(load → filter → rank) is a pure function unit-tested against fixtures; only the file read is I/O.

### Browser scan flow (`scan`)

1. Resolve env from `--env-id` or the configured `web_url` host.
2. Bootstrap the shared playwright-cli session and **log in as `mstr1`** via
   `strategy-test/interaction-skills/login.md`. Default surface: **BI Web `mstrWeb`** (the flow
   the user described); the adapter is surface-agnostic and can switch to Library if needed.
3. For each `scan_root`: navigate to the folder, enumerate rows (name + type + owner), recurse
   into subfolders when `recursive: true`. Deep mode additionally opens each object to capture
   `object_id` / `open_url` / a light `capabilities` descriptor.
4. The **adapter returns raw rows**; a **pure parser** (`scanParser.mjs`) normalizes rows →
   inventory objects; a **pure merge** (`inventoryMerge.mjs`) folds them into the existing file.
5. Write the merged inventory; update `last_scanned_at` and each found object's `last_seen_at`.

Browser fragility is contained to the adapter. Parsing + merge are pure and fully unit-tested.

## Consumer integration (additive — reuses existing seams)

### 1. qa-plan-orchestrator — Phase 7 (`objects_to_create.json` build)
Before dispatching `qa-dep-classifier`, query the inventory by `feature_id` (+ deep-research
topics). If there are matches, the prompt builder (`buildDepClassifierPrompt` /
`objectsManifestEmitter.mjs`) appends a **`## Existing Objects (inventory)`** seed block listing
each match as a seed entry with `source: "inventory"`.

`qa-dep-classifier`'s audit-and-enrich rules gain one additive case: a seed entry with
`source: "inventory"` is emitted with **`created: true`**, **`reused_from_inventory: true`**, and
its real `folder_path`/`object_id` preserved — it is **not** added to the creation work. The
agent still decides (with both the plan and the inventory in context) whether an existing object
actually satisfies a needed fixture; matching stays agent-driven, per the repo's
"agents synthesize" rule. No-match features behave exactly as today (Form B / fresh emit).

### 2. qa-browser-test — Stage 2 (seed) & Stage 3 (planner)
Stage 2 already supports `## Seed` audit-and-enrich; the same inventory seed block flows in, so
reused objects are marked `created: true` and skipped in Stage 5. `qa-test-planner` (Stage 3)
receives the same query result as advisory context so steps reference real existing object
names/paths instead of placeholders.

### 3. strategy-test — Topic Map
One Topic-Map line in `strategy-test/SKILL.md` points scenario subagents at
`strategy-object-inventory query` so an executor can resolve "an existing prompted report" to a
concrete object. No behavioral change to the knowledge skill.

### Shared env-id helper
`lib/env-id.mjs` — `envIdFromUrl(url) → first host label`. Lives in `lib/` because ≥2 skills use
it (per the lib/ decision guide). Consumers derive the same env-id from their library/web URL.

## Sync-back (maintenance)

- **Automatic, best-effort:** `qa-browser-test` Stage 5's per-object commit path
  (`commitUnit` / `write-object-meta`) calls `strategy-object-inventory record` after a
  successful `created` object. **Non-fatal** — a missing/disabled inventory never blocks or
  degrades a run. Gated by an opt-out env var (e.g. `QA_OBJECT_INVENTORY_SYNC=0` disables).
- **Manual reconcile:** `sync-run <runDir>` backfills from `objects/*/result.json` for runs that
  predate the hook or ran with sync disabled. Idempotent (merge key).

## Testing (TDD)

- **Pure, no mocks:** `inventoryMerge` (add/update/never-clobber-created/idempotency),
  `queryCore` (keyword/type/feature filter + deterministic ranking), `scanParser`
  (raw rows → objects), `resultToInventory` (Stage-5 `result.json` → object), `envIdFromUrl`.
- **I/O boundary (real temp dirs):** read/write inventory file, `sync-run` over a fixture run dir.
- **Browser adapter:** subprocess smoke test of the scan CLI entry (`spawnSync`) verifying the
  main guard + arg parsing + a clean exit when the browser is unavailable
  (`BROWSER_CAPTURE_UNAVAILABLE`), without requiring a live browser.
- **Consumer changes:** unit-test the `## Existing Objects (inventory)` seed-block builder and
  the qa-dep-classifier `source: "inventory"` → `created: true` rule (fixture-driven).

## Non-goals (v1 / YAGNI)

- No multi-environment federation or cross-env merge — one file per env.
- No automatic stale-object pruning/deletion — scans only add/update; `last_seen_at` is recorded
  so an opt-in `--prune` can come later.
- No rich capability extraction beyond a light descriptor in deep mode.
- No new credential storage — login reuses the existing `mstr1` slot convention.

## Open defaults to confirm at spec review

- Store path `environments/<env-id>/inventory.json` vs `skills/strategy-object-inventory/data/…`.
- Scan surface default = BI Web `mstrWeb` (user-described) vs Library (more automation-stable).
