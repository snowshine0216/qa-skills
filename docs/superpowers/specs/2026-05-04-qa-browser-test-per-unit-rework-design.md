# qa-browser-test per-unit rework

**Date:** 2026-05-04
**Status:** Approved design, awaiting implementation plan
**Owner:** QA tooling
**Approach chosen:** Unified per-unit rework (clean break from prior layout)

## Purpose

Resolve six observability and durability defects in the `qa-browser-test` skill that
all share a common root cause: the pipeline tracks state at *stage* granularity but the
actual work happens at *per-unit* (per-object, per-scenario) granularity, with no
enforced reconciliation between the two. Symptoms observed in the BCDA-8653 run:

1. **Screenshots scattered.** 208 PNGs at the run-dir root in three different naming
   conventions (`screenshot-NNN-`, `screenshot_NN_`, `step_`); no per-unit grouping.
   `objectCreatorBuilder.mjs` never tells Stage 5 subagents where to put screenshots,
   and Stage 6 subagents ignore the prompt instruction that does exist.
2. **Partial-creation errors invisible.** `object_result_QA-BCDA8653-SliceFilter-Dossier.json`
   reports `status: "created"` but its `notes` field reveals that 2 of 3 filter components
   failed with server error `-2147217147`. `objects_to_create.json` exposes only a boolean
   `created` field, so consumers cannot distinguish full success from silent partial failure.
3. **`run.json` vs `task.json` drift.** `task.json.stages.object_creation` reports
   `items_completed: 0` while 7 `object_result_*.json` files exist on disk.
   `run.json.spawn_history` contains only the four early-stage entries (no Stage 5
   entries) and every post-`user_plan_approval_completed_at` timestamp is null. Both
   files become stale because no per-unit hook updates them.
4. **Findings finalization deferred to Stage 7.** The Stage 5 protocol in SKILL.md
   *documents* a per-object `bin/strategy-test-run sync-findings` call but it is a
   prose-only contract that the orchestrator skipped. BCDA-8653's
   `findings.jsonl` has 2 entries; `run_state.json.applied_doc_files: []`,
   `already_promoted: []`, no `synced_at` markers — none were promoted to skill files.
5. **`events.jsonl` interrupt drift.** 12 stage-level lines, zero per-object/per-scenario
   lines. `eventsLogger.mjs` has `appendScenarioStart/EndEvent` (Stage 6) but no
   equivalent for Stage 5. After a kill mid-Stage 5, no on-disk reconciliation reconstructs
   what was completed.
6. **Token usage missing.** `run_usage.json` is all zeros (`coverage_status: "not_reported"`).
   Aggregation only runs at Stage 8 entry, so any run that doesn't reach Stage 8 sees no
   usage. Stage 5 subagents write JSON `result.json` files which cannot carry a markdown
   `## Usage` block, so even when Stage 8 runs, Stage 5 cost is invisible.

## Architecture overview

The unifying principle: promote the per-unit boundary to a first-class concept across
schemas, filesystem layout, events, findings sync, and token usage.

Three core invariants the new design enforces:

1. **Per-unit completion is atomic and observable.** When a Stage 5 object subagent
   (or Stage 6 scenario subagent) finishes, *one* command — `runStage.mjs write-object-meta`
   / `write-meta` — atomically: writes the unit's `meta.json`, appends `object_end` /
   `scenario_end` to `events.jsonl`, syncs new findings into skill files, updates the
   unit's `usage.json`, refreshes `run_usage.json` totals, and reconciles `task.json`
   from disk. There is no way for downstream consumers (`--status`, `--resume`, final
   report) to see a half-completed unit.

2. **Disk is the source of truth for completion state.** `task.json` is a "live cache"
   but on every `--status`, `--resume`, and `write-*-meta` call, a reconciler scans
   `objects/<name>/result.json` and `scenarios/<id>/result.json` and rebuilds
   `objects_to_create.json[].status` and `task.json.stages.*.items_completed/pending` from
   on-disk artefacts. Mid-stage interruptions self-heal on resume.

3. **Per-unit containers eliminate filesystem chaos.** Every Stage 5 object gets
   `objects/<name>/{result,meta,usage}.json + screenshots/`; every Stage 6 scenario gets
   `scenarios/<id>/{result,meta,usage}.json + screenshots/`. Screenshot paths are pinned
   via `QA_BROWSER_SCREENSHOT_DIR` env var on subagent spawn, with a post-spawn audit
   that sweeps any stray PNGs at the run-dir root into the responsible unit's folder.

## Backwards compatibility

**Clean break.** Existing run dirs in `output/qa-browser-test/` are not resumable under
the new code; `runStage.mjs reconcile`/`--resume` detects old layout
(`object_result_*.json` at root) and exits with a clear error pointing the user at
`--qa-plan` re-run. No migration code, no feature flag, no parallel code paths. The
existing stalled runs (BCDA-8653 with `items_completed: 0` despite 7 created objects)
are already broken; rerunning is cleaner than migrating broken state.

## Data model

### `objects_to_create.json[i]`

```jsonc
{
  "name": "QA-BCDA8653-SliceFilter-Dossier",
  "object_type": "dossier",
  "target_location": "...",
  "when_to_use": "...",
  "creation_steps": "...",
  "scenarios": [...],
  "creation_profile": "admin-shared",
  "env_info": { ... },

  // NEW per-unit lifecycle fields
  "status": "pending" | "in_progress" | "created" | "partial" | "failed",
  "result_path": "objects/QA-BCDA8653-SliceFilter-Dossier/result.json",
  "errors": [
    {
      "component": "cg_filter",
      "code": "-2147217147",
      "message": "DSSError_InvalidObject for all Custom Group objects (t=1, t=4)",
      "screenshot": "objects/QA-BCDA8653-SliceFilter-Dossier/screenshots/047-cg-filter-error.png",
      "captured_at": "2026-05-03T16:32:11Z"
    }
  ],
  "attempts": 1,
  "last_attempt_at": "2026-05-03T17:04:00Z",
  "findings_synced_files": ["domain-skills/library/search-box-selector.md"]
}
```

The legacy `created: boolean` is removed. `status === "created"` carries the same
meaning. `partial` and `failed` surface what previously hid in free-text `notes`.
`errors[]` is the orchestrator's mirror of the same array in the unit's `result.json`,
so a single read of `objects_to_create.json` reveals every problem and its visual
evidence without opening every result file. The `screenshot` field on each error is a
path **relative to the run-dir root** so the run-dir is portable as a tarball.

### `objects/<name>/result.json` (was `object_result_<name>.json` at root)

Same shape as today (object_id, location, notes, screenshots, started_at/completed_at)
plus:

```jsonc
{
  "status": "created" | "partial" | "failed",
  "errors": [ /* same shape as objects_to_create.json[].errors[] */ ],
  "components": {
    "cs_filter": { "status": "configured", ... },
    "cg_filter": { "status": "failed", "reason": "..." }
  }
}
```

### `objects/<name>/meta.json` (new, written by `runStage.mjs write-object-meta`)

```jsonc
{
  "object_name": "...",
  "agent_name": "qa-object-creator",
  "agent_runtime": "claude" | "copilot" | "general-purpose",
  "fallback_used": false,
  "attempt": 1,
  "started_at": "...",
  "completed_at": "...",
  "findings_before": 0,
  "findings_after": 2,
  "findings_captured": 2,
  "findings_synced_files": ["domain-skills/library/search-box-selector.md"],
  "nothing_durable": false,
  "screenshots_count": 47,
  "result_path": "objects/<name>/result.json",
  "usage_path": "objects/<name>/usage.json"
}
```

### `objects/<name>/usage.json` (new sidecar, written by subagent)

```jsonc
{
  "agent": "qa-object-creator",
  "object_name": "...",
  "input_tokens": 12345,
  "output_tokens": 6789,
  "cache_read_tokens": 0,
  "cache_creation_tokens": 0,
  "tool_uses": 42,
  "duration_ms": 234567,
  "model": "claude-opus-4-7"
}
```

Same field set as the existing `## Usage` markdown block, just JSON. The aggregator
already understands the field set; `runUsageAggregator.mjs` gains a JSON-source path
alongside the existing markdown-source path.

### `scenarios/<id>/{result,meta,usage}.json`

Mirror of the object trio. `result.json` is today's `scenario_result_<id>.json`;
`meta.json` keeps today's `scenario_meta_<id>.json` shape plus `findings_synced_files`;
`usage.json` is the new sidecar.

### `task.json` (derived/reconciled)

Schema unchanged from today. Behavior change: every internal read of `task.json`
that drives a decision (i.e., `runStage.mjs --status`, `runStage.mjs --resume`,
the entry of `write-object-meta` / `write-scenario-meta`, and the entry of every
`run*Stage` function) is preceded by a `reconcileFromDisk(runDir)` call which
recomputes `stages.object_creation.items_completed/items_pending/items_total` from
`objects_to_create.json[].status` and `stages.execution.scenarios[].status` from
`scenarios/<id>/result.json`. The reconciler is idempotent and safe to call
repeatedly.

### `run.json` (narrowed to immutable metadata)

```jsonc
{
  "run_id": "BCDA-8653",
  "started_at": "...",
  "qa_plan_path": "/abs/path/to/qa_plan_final.md",
  "strategy_test_run_dir": "output/strategy-test/runs/BCDA-8653",
  "envs": { ... },
  "flags": { ... }
}
```

Removed: `updated_at`, `last_active_stage`, all `*_completed_at`, `spawn_history`,
`summary`. Everything removed lives in `task.json` (live state) or `events.jsonl`
(history) instead.

### `events.jsonl` (new event kinds)

| kind | id | extra fields |
|------|------|--------------|
| `start` / `end` | — | stage, attempt, timestamp (existing) |
| `scenario_start` / `scenario_end` | scenario_id | status (existing) |
| `progress` | resume_count | (existing) |
| **`spawn`** *(new)* | `<stage>::<subagent>::<attempt>` | stage, subagent, manifest_path, attempt |
| **`object_start`** *(new)* | object_name | stage="object_creation", attempt |
| **`object_end`** *(new)* | object_name | status, attempt, reconciled?: bool |

Idempotency: existing `idempotencyKey()` already supports `id`, so new kinds slot in
without changes to the dedup logic.

## Filesystem layout

```
output/qa-browser-test/<RUN_ID>/
├── run.json                          # immutable run metadata (narrowed)
├── task.json                         # live workflow state (reconciled)
├── events.jsonl                      # append-only audit log
├── run_usage.json                    # incrementally aggregated usage
├── objects_to_create.json            # Stage 2; per-unit status mirrored from objects/*/result.json
├── test_progress.md                  # Stage 3
├── review_result.md                  # Stage 4
├── user_approval_result.json         # Stage 4.5
├── profiles_snapshot.json            # Stage 2.5
├── spawn_manifest_*.json             # one per spawn point (unchanged)
├── context/                          # qa_plan_input.md, environment.json
├── test-data/                        # standalone files (Stage 5)
│   └── <name>.result.json            # standalone result sidecar (moved from root)
├── objects/                          # NEW: Stage 5 per-object containers
│   └── <object-name>/
│       ├── result.json
│       ├── meta.json
│       ├── usage.json
│       └── screenshots/
│           ├── 001-login.png
│           └── 002-add-data.png
├── scenarios/                        # NEW: Stage 6 per-scenario containers
│   └── <scenario-id>/
│       ├── result.json
│       ├── meta.json
│       ├── usage.json
│       └── screenshots/
├── _orphan_screenshots/              # NEW: PNGs that the audit could not attribute
│   └── <isoTimestamp>/
├── final_report.md                   # Stage 8
├── improvement_suggestions.md        # Stage 8.5
├── github_issues_filed.json          # Stage 9
└── cost_report.{json,md}             # mirrored from strategy-test (Stage 7)
```

Removed from run-dir root: all `object_result_*.json`, `scenario_result_*.json`,
`scenario_meta_*.json`, and every loose `screenshot-*.png` / `step_*.png`. They live in
their unit container.

## Screenshot enforcement (3-layer defense)

**Layer 1 — env var on subagent spawn.** The orchestrator (driven by `runStage.mjs`)
emits the spawn manifest with two new env hints per entry:

```jsonc
"openclaw": {
  "agentName": "qa-object-creator",
  "args": { "label": "...", "task": "...", "output_file": "...", "output_format": "json" },
  "env": {
    "QA_BROWSER_SCREENSHOT_DIR": "/abs/path/output/qa-browser-test/BCDA-8653/objects/<name>/screenshots",
    "QA_BROWSER_USAGE_PATH": "/abs/path/output/qa-browser-test/BCDA-8653/objects/<name>/usage.json",
    "QA_BROWSER_UNIT_ID": "<name>"
  }
}
```

The orchestrator sets these in the subagent's process env. The subagent passes
`$QA_BROWSER_SCREENSHOT_DIR/NNN-slug.png` into every `playwright-cli screenshot --filename=…` call.

**Layer 2 — prompt instruction.** `objectCreatorBuilder.mjs` and `scenarioRunner.mjs`
prompt builders gain a "Screenshot location" block telling the subagent the env var,
the naming convention (3-digit prefix + lower-kebab-case slug), and that strays will be
swept (i.e., not relied on). This collapses today's three naming conventions into one.

**Layer 3 — post-spawn audit (backstop).** After each `write-object-meta` /
`write-meta`, `runStage.mjs` runs `auditScreenshots(unitDir, runDir)`:
- Globs `<runDir>/*.png` (root-level strays).
- Attributes each stray to the unit currently being committed; on match, moves into
  `<unitDir>/screenshots/`, renumbering to continue the sequence.
- Unattributable strays go to `<runDir>/_orphan_screenshots/<isoTimestamp>/` so they
  are preserved (not deleted) but do not pollute the root.
- Any `result.json.errors[].screenshot` paths referencing a moved file are rewritten to
  the new path.

## Runtime mechanisms

### The atomic per-unit commit

`write-object-meta` (and the symmetric `write-meta` for scenarios) executes the
following in order, fail-fast: any step's failure aborts the remaining steps and
returns a non-zero exit code; the orchestrator can re-invoke the same command (the
sequence is idempotent) or retry the subagent (existing 3-attempt cap, tracked via
`objects_to_create.json[].attempts`). All writes are flushed to disk before the call
returns:

1. **Read inputs**: `objects_to_create.json` entry; the just-written
   `objects/<name>/result.json`.
2. **Validate** `result.json` has required fields. If not, return `RESULT_INVALID` and
   let the orchestrator retry the subagent (existing 3-attempt cap).
3. **Mirror `errors[]` → `objects_to_create.json`.** Copy `result.json.errors[]` (with
   `screenshot` paths) into `objects_to_create.json[].errors[]`. Set
   `objects_to_create.json[].status` from result.
4. **Write `meta.json`** to `objects/<name>/meta.json` (atomic write via tmp + rename).
5. **Append `events.jsonl`**: `object_end` event with `id: <name>`, `status`, `attempt`.
6. **Findings sync** (next subsection).
7. **Usage update** (subsequent subsection).
8. **Reconcile `task.json`** — recompute `items_completed/pending` from disk.
9. **Audit screenshots** — sweep stray PNGs into the unit's screenshots dir.
10. **fsync directory** so the orchestrator can immediately read consistent state on
    resume.

The whole sequence is idempotent: re-running `write-object-meta` for an
already-committed unit is a no-op (events.jsonl idempotency keys + reconciler
converging on the same disk state).

### Findings sync — moved from prose contract to enforced step

- `runStage.mjs` imports `findingsTracker.mjs` and a new `findingsSyncRunner.mjs` (thin
  wrapper around `bin/strategy-test-run sync-findings --json`).
- Step 6 of the commit:
  1. `findings_before` = cached count from when the subagent was dispatched (read from
     `objects/<name>/.findings_before` so it survives a kill+resume).
  2. `findings_after` = `countFindings(strategyTestRunDir)`.
  3. `delta = findings_after - findings_before`.
  4. If `delta > 0`: invoke `sync-findings --json` synchronously, parse stdout for the
     list of skill files modified, record into `meta.json.findings_synced_files` and
     into `objects_to_create.json[].findings_synced_files`.
  5. If `delta === 0` and the subagent did not set `--nothing-durable true`: emit a
     `findings_prompt` manifest (existing behavior; unchanged).

`sync-findings` is already idempotent (uses `synced_at` markers). Calling it per-unit
AND again at Stage 7 is safe — Stage 7 becomes a no-op for already-promoted findings,
plus a backstop for any unit whose per-unit sync crashed.

### Usage — sidecar files + incremental aggregation

1. **Subagent contract**: every Stage 5 / Stage 6 subagent writes
   `objects/<name>/usage.json` (or `scenarios/<id>/usage.json`) using the JSON schema
   above. Prompt instruction is appended by `objectCreatorBuilder` and `scenarioRunner`
   (replacing today's `USAGE_REPORTING_INSTRUCTION` for these subagents — text-output
   subagents like `qa-test-planner` keep the markdown form).
2. **Aggregator updates**: `runUsageAggregator.mjs` gains a JSON-source path. It scans
   `objects/*/usage.json` and `scenarios/*/usage.json`, sums into the existing totals
   shape. Field set is identical to the markdown parser's output, so downstream
   consumers do not change.
3. **Trigger points**: aggregator runs (a) at the end of `write-object-meta` /
   `write-meta` (cheap incremental), (b) on every `runStage.mjs status` call, (c) at
   Stage 8 entry (canonical, unchanged). `run_usage.json.coverage_status` becomes
   `partial` mid-run and `complete` after Stage 8.

For text-output subagents (Stage 2 dep classifier, Stage 3 planner, Stage 4 reviewer,
Stage 8 summarizer, Stage 8.5 suggester), nothing changes — they continue emitting
`## Usage` markdown blocks parsed at Stage 8.

### Per-unit events + resume reconciliation

**Event emission** (from the atomic-commit step that appends `events.jsonl`):
- `object_start` is appended in a new orchestrator-facing helper
  `runStage.mjs mark-object-dispatched <runDir> <objectName>` invoked by the
  orchestrator immediately before spawning the subagent. Same idea for scenarios via
  `mark-scenario-dispatched`. Idempotent.
- `object_end` / `scenario_end` is appended inside the commit.
- `spawn` event (replaces `run.json.spawn_history`) is also appended by
  `mark-*-dispatched`.

**Resume reconciliation** (`runStage.mjs reconcile <runDir>`, called automatically at
the start of every `--resume` and `--status`):
1. Reload `objects_to_create.json` as the index of expected units.
2. For each entry, look for `objects/<name>/result.json` on disk:
   - If present and `entry.status` is `pending`/`in_progress`: synthesize the missing
     `object_end` event (`reconciled: true`) and update `entry.status` from result.
   - If absent and the most recent event for this id is `object_start`: leave
     `entry.status: in_progress` (subagent was killed mid-run; orchestrator will retry
     on next dispatch).
3. Same for scenarios: scan `scenarios/<id>/result.json`, synthesize missing
   `scenario_end`, update `task.json.scenarios[]`.
4. Recompute `task.json.stages.*.items_completed/pending` from
   `objects_to_create.json[].status` distribution and `task.json.scenarios[].status`
   distribution.
5. Re-run usage aggregator (cheap, just re-sums sidecars).

After reconcile, `--status` always shows ground-truth disk state, and `--resume`
proceeds from a known-good baseline. The pathological case in BCDA-8653
(`items_completed: 0` despite 7 results on disk) becomes impossible.

### Orchestrator's reduced surface

After this rework, the orchestrator's per-unit responsibility shrinks to four lines per
unit:

```bash
node runStage.mjs mark-object-dispatched <runDir> <name>
# spawn subagent (existing logic, unchanged)
node runStage.mjs write-object-meta <runDir> <name> \
  --agent-name qa-object-creator --agent-runtime claude --fallback-used false
# (write-object-meta handles sync-findings, usage aggregation, reconcile, audit internally)
```

No more orchestrator-side `bin/strategy-test-run sync-findings` calls in SKILL.md. No
more orchestrator-managed `spawn_history`. No more separate `--findings-count` flag (it
is computed by the commit, not passed in).

## Code module deltas

### New modules

| Path | Purpose |
|------|---------|
| `scripts/lib/unitContainer.mjs` | Pure path helpers: `objectContainerDir(runDir, name)`, `scenarioContainerDir(runDir, id)`, `unitResultPath`, `unitMetaPath`, `unitUsagePath`, `unitScreenshotsDir`. Single source of truth for the new layout. |
| `scripts/lib/reconciler.mjs` | `reconcileFromDisk(runDir)`: scans `objects/*/result.json` + `scenarios/*/result.json`, synthesizes missing events, updates `objects_to_create.json[].status/errors`, recomputes `task.json.stages.*.items_*` and `task.json.scenarios[]`. Idempotent. |
| `scripts/lib/screenshotAuditor.mjs` | `auditScreenshots(runDir, currentUnit)`: globs root-level `*.png`, attributes to `currentUnit`, parks orphans, rewrites moved-file paths in `result.json.errors[].screenshot`. |
| `scripts/lib/findingsSyncRunner.mjs` | Wrapper around `bin/strategy-test-run sync-findings --json`. Returns `{ syncedFiles: [...], delta }`. Keeps subprocess plumbing out of `runStage.mjs`. |
| `scripts/lib/objectsManifest.mjs` | Pure I/O for `objects_to_create.json`: `readObjectsManifest`, `updateEntryStatus(manifest, name, fields)`, `summarizeStatus(manifest)`. Replaces ad-hoc reads scattered through `runStage.mjs`. |

### Modified modules

| File | Changes |
|------|---------|
| `scripts/lib/eventsLogger.mjs` | Add `appendObjectStartEvent`, `appendObjectEndEvent`, `appendSpawnEvent`. Same idempotency-key pattern as today. |
| `scripts/lib/runStage.mjs` | Add CLI subcommands: `mark-object-dispatched`, `mark-scenario-dispatched`, `reconcile`. Rewrite `writeObjectMeta`/`writeScenarioMeta` as the atomic commit. `runObjectCreation`/`runExecution` emit unit-container output paths and `env: { QA_BROWSER_SCREENSHOT_DIR, QA_BROWSER_USAGE_PATH, QA_BROWSER_UNIT_ID }` per manifest entry. Top of every CLI invocation calls `reconcileFromDisk(runDir)`. |
| `scripts/lib/workflowState.mjs` | Strip from `defaultRun()`: `last_active_stage`, all `*_completed_at`, `spawn_history`, `summary`, `updated_at`. Delete `appendSpawnHistory`. `beginStage`/`finishStage` no longer touch `run.*_completed_at`. `recordItemCompletion` deprecated — reconciler is the only writer of `items_completed`. |
| `scripts/lib/objectCreatorBuilder.mjs` | Output path becomes `objects/<name>/result.json`. Prompt gains a "Screenshot location" block and a "Usage sidecar" block. Failure-result example uses `status: "failed"` and the new `errors[]` shape with `screenshot` field. |
| `scripts/lib/scenarioRunner.mjs` | Mirror of objectCreatorBuilder: output path `scenarios/<id>/result.json`, screenshot block, usage sidecar block. |
| `scripts/lib/standaloneFileCreatorBuilder.mjs` | Standalone files stay at top-level `test-data/`. Existing `standalone_result_<name>.json` moves to `test-data/<name>.result.json`; gains `test-data/<name>.usage.json` sidecar. |
| `scripts/lib/runUsageAggregator.mjs` | Add JSON-source path: scan `objects/*/usage.json` and `scenarios/*/usage.json`. `coverage_status` becomes `partial`/`complete` based on whether all expected unit usage files exist. Triggered from `writeObjectMeta`, `writeScenarioMeta`, `showStatus`, Stage 8 entry. |
| `scripts/lib/findingsTracker.mjs` | `countFindings` keeps its shape; gains a `findingsBeforeCacheKey(runDir, unitName)` so the dispatch-time count survives a kill+resume (cached at `objects/<name>/.findings_before`). |
| `scripts/lib/showStatus.mjs` | Calls `reconcileFromDisk` first. Reads `objects/*/meta.json` and `scenarios/*/meta.json` instead of root-level `*_meta_*.json`. Adds an "Objects" table parallel to the existing "Scenarios" table. Surfaces `objects_to_create.json[].errors[].length` so partial failures are visible from `--status`. Reads `run_usage.json.totals` and prints them. |
| `scripts/lib/finalReportBuilder.mjs` | Tells the report agent the new file layout. Adds a "Per-object outcomes" section that surfaces `partial` and `failed` objects with their `errors[]`. |
| `scripts/lib/progressBuilder.mjs`, `progressMdWriter.mjs`, `progressReconciler.mjs`, `progressTracker.mjs` | Audit + simplify. Keep `progressMdWriter.mjs` (writes user-facing `test_progress.md`); fold redundant logic into the new reconciler. **Decision deferred to writing-plans phase.** |
| `SKILL.md` | Pipeline table updated. Stage 5 protocol rewritten (orchestrator's responsibilities shrink to `mark-object-dispatched` → spawn → `write-object-meta`). Findings Capture subsection replaced by "findings sync is automatic; do not call sync-findings yourself." Cost Tracking section updated for sidecar files and three trigger points. |
| `templates/objects_to_create.md` | Document new `status` enum, `errors[]`, `result_path`, `attempts`, `last_attempt_at`, `findings_synced_files`. |
| `templates/test_progress.md` | Mention new `scenarios/<id>/` container; no schema change. |

### Deleted modules / fields

- `run.json.spawn_history` → moved to `events.jsonl` `spawn` events.
- `runStage.mjs --findings-count` flag → computed by the commit, not passed.
- Root-level `object_result_*.json`, `scenario_result_*.json`, `scenario_meta_*.json` →
  live in unit containers now.

## Subagent and cross-skill contracts

### `qa-object-creator` (`.claude/agents/`, `.github/agents/`)

- **New required outputs**:
  - `objects/<name>/usage.json` (JSON sidecar — fields per data-model section). Written
    as the subagent's last filesystem action.
  - All screenshots under `$QA_BROWSER_SCREENSHOT_DIR/NNN-slug.png`.
- **New `result.json` shape**:
  - Always includes `status: "created" | "partial" | "failed"`.
  - When `partial`/`failed`, `errors[]` is required: `component`, `code`, `message`,
    `screenshot` (relative to run-dir root if captured), `captured_at`.
  - Optional `components: { <name>: { status, ... } }` for richer reporting.
- **Removed**: any guidance to write `## Usage` markdown — Stage 5 result files are
  JSON; usage now lives in the sidecar.

### `qa-scenario-executor`

Symmetric to qa-object-creator: `scenarios/<id>/usage.json` sidecar, screenshots under
`$QA_BROWSER_SCREENSHOT_DIR`, optional `errors[]` with `screenshot` field for failed
steps.

### Builder-prompt blocks (objectCreatorBuilder.mjs, scenarioRunner.mjs)

Both prompts gain two appended blocks (after removing `USAGE_REPORTING_INSTRUCTION` for
these specific subagents):

**Block A — Screenshot location:** instructs the subagent to write all screenshots
under `$QA_BROWSER_SCREENSHOT_DIR` with sequential 3-digit prefixes, passing the full
absolute path to `playwright-cli screenshot --filename=…`, and warns that strays will
be moved by the audit but should not be relied on.

**Block B — Usage sidecar:** instructs the subagent to write `$QA_BROWSER_USAGE_PATH`
with the JSON shape as the final filesystem action.

### Cross-skill contracts

- **playwright-cli** — no changes required. Today it accepts `--filename=<path>`. The
  post-spawn audit covers any subagent that ignores the env var.
- **strategy-test snippets** — doc-only update: example `playwright-cli screenshot`
  invocations switch to `--filename="$QA_BROWSER_SCREENSHOT_DIR/NNN-slug.png"`.
- **`bin/strategy-test-run`** — add `--json` flag to `sync-findings`, emitting
  `{ "applied_files": [...], "already_promoted": [...] }`. `findingsSyncRunner.mjs`
  consumes this. `capture-finding` is unchanged.
- **No changes** in `lib/cost-tracker/`, `bin/strategy-test-cost`, `lib/teams/`,
  `lib/feishu/`.

### Backwards compatibility for non-Stage-5/6 subagents

Stage 2 (qa-dep-classifier), Stage 3 (qa-test-planner), Stage 4 (qa-test-reviewer),
Stage 8 (qa-run-summarizer), Stage 8.5 (improvement-suggester) all produce text-output
(Markdown). They keep the existing `## Usage` markdown contract — no JSON sidecar
needed. Only **per-unit subagents** (qa-object-creator, qa-scenario-executor,
qa-standalone-file-creator) get the JSON sidecar.

## Test plan

Each new module gets a unit test file under `scripts/test/` mirroring source path. TDD
per CLAUDE.md.

**Pure-function unit tests**:
- `unitContainer.test.mjs` — path helpers, trivial assertions.
- `objectsManifest.test.mjs` — `updateEntryStatus` returns new object (immutability),
  `summarizeStatus` correctly counts each status across an example manifest, status
  enum validation rejects bad values.
- `runUsageAggregator.test.mjs` *(extend)* — JSON-source path: given a fixture run dir
  with `objects/A/usage.json`, `objects/B/usage.json`, `scenarios/X/usage.json`,
  returns summed totals; missing usage files counted as `coverage_status: partial` with
  the missing keys listed.
- `eventsLogger.test.mjs` *(extend)* — `appendObjectStartEvent`/`appendObjectEndEvent`/
  `appendSpawnEvent` idempotency.
- `workflowState.test.mjs` *(rewrite)* — narrowed `defaultRun` no longer has
  `*_completed_at`/`spawn_history`; deleted `appendSpawnHistory` removed from exports.

**Integration tests** (real temp dirs via `mkdtempSync`, `findingsSyncRunner` stubbed
via `SPAWN_BRIDGE` env):
- `reconciler.test.mjs` — cold run no-op; mid-stage interruption synthesizes missing
  `object_end` and updates state files; partial failure mirrors `errors[]`;
  idempotency on repeat run.
- `screenshotAuditor.test.mjs` — stray PNG attributed to current unit; orphan PNG
  parked under `_orphan_screenshots/`; `result.json.errors[].screenshot` rewriting.
- `runStage.writeObjectMeta.test.mjs` *(extend)* — atomic commit covering all six side
  effects on success; rollback on failure mid-commit; idempotent on repeat call.
- `runStage.markDispatched.test.mjs` *(new)* — `mark-object-dispatched` appends
  `object_start` and `spawn` events with idempotency; `findings_before` cache file
  written.

**Subprocess smoke tests** (CLAUDE.md requirement for CLI entry points):
- `runStage.cli.test.mjs` *(extend)* — spawn `node scripts/lib/runStage.mjs reconcile
  <runDir>` via `spawnSync`; assert exit 0 and disk side effects.

**End-to-end test** (using `TEST_SPAWN_OUTPUT_MODE=materialize`):
- `runStage.endToEnd.test.mjs` *(new)* — drive Stage 5 + Stage 6 with fake subagents
  that just write the expected `result.json`/`usage.json`. Assertions: no PNGs at root
  after audit, all units `status: "created"`/`"pass"`, `run_usage.json.totals` non-zero,
  `events.jsonl` has matched `object_start`/`object_end` pairs for every unit,
  `objects_to_create.json` mirrors errors for any partial subagent.

## Implementation phasing

The plan that comes out of writing-plans should sequence by data dependency:

| Phase | Scope | Why this order |
|-------|-------|----------------|
| **0. Spec + tests scaffolding** | Land the design doc; create empty test files with `it.todo(...)` placeholders for every test in §test plan. | Makes scope concrete; gives every later phase a target. |
| **1. Pure helpers** | `unitContainer.mjs`, `objectsManifest.mjs`, extended `eventsLogger.mjs`, narrowed `workflowState.mjs`. | No I/O, no consumers yet — easiest to land green. |
| **2. Reconciler + screenshot auditor** | `reconciler.mjs`, `screenshotAuditor.mjs`. | Foundation for the per-unit commit. |
| **3. Findings sync runner + usage aggregator extension** | `findingsSyncRunner.mjs` (with `bin/strategy-test-run sync-findings --json` added in same phase), `runUsageAggregator.mjs` extended. | Needed by the per-unit commit; isolated from runStage refactor. |
| **4. The per-unit commit (`writeObjectMeta` / `writeScenarioMeta` rewrite)** | Wire phases 1–3 inside `runStage.mjs`. Add `mark-object-dispatched` / `mark-scenario-dispatched` / `reconcile` CLI subcommands. | Integration step. End-to-end tests pass at end of this phase. |
| **5. Builders + subagent agent.md updates** | `objectCreatorBuilder.mjs`, `scenarioRunner.mjs`, `standaloneFileCreatorBuilder.mjs`. Update `.claude/agents/qa-object-creator.agent.md`, `.claude/agents/qa-scenario-executor.agent.md`, and `.github/agents/` mirrors. | Subagents need new prompts to write `usage.json`. After this phase, real Stage 5 runs produce all artefacts in new layout. |
| **6. `runObjectCreation` + `runExecution` rewiring** | `runStage.mjs` Stage 5 / Stage 6 paths emit new manifest shape (with `env: { QA_BROWSER_SCREENSHOT_DIR, QA_BROWSER_USAGE_PATH, QA_BROWSER_UNIT_ID }`) and use unit-container output paths. Existing tests get updated fixtures. | Final wiring of orchestrator's spawn-side. |
| **7. Status / report / suggestion-agent updates** | `showStatus.mjs` adds Objects table, surfaces errors and live `run_usage.json`. `finalReportBuilder.mjs` mentions new layout, adds Per-object outcomes section. `suggestionAgent.mjs` (Stage 8.5) prompt knows new file shape. | Read-side updates land last because they consume the new schemas non-destructively. |
| **8. SKILL.md + templates rewrite** | Pipeline table, Stage 5 protocol, Cost Tracking section, `templates/objects_to_create.md`. Delete prose-only sync-findings instruction. Add changelog entry. | Doc-only; lands last so docs match shipped code. |
| **9. Decision: progress* consolidation** | Audit `progressBuilder.mjs`, `progressMdWriter.mjs`, `progressReconciler.mjs`, `progressTracker.mjs`. Keep `progressMdWriter` (writes user-facing `test_progress.md`); fold others into reconciler if redundant. | Deferred from §code map — done as follow-up because the new reconciler must be load-bearing first. |

## Rollout / clean break

- **No migration code.** Existing run dirs are not resumable under new code; a clear
  error message in `runStage.mjs reconcile`/`--resume` detects old layout
  (`object_result_*.json` at root) and exits with: *"Run created under pre-2026-05
  layout; not resumable. Re-run from `--qa-plan` or move the run dir aside and start
  fresh."*
- **Changelog entry** flagging breaking change with date and link to this design doc.
- **No feature flag.** Once merged, all new runs use the new layout — the design's
  value depends on consistent enforcement, and a feature flag would let the old chaotic
  behavior linger.

## Verification — does each original concern resolve?

| # | Concern | Resolved by |
|---|---------|-------------|
| 1 | Screenshots scattered, not organized | Filesystem layout (per-unit `objects/<name>/screenshots/`) + screenshot enforcement (env var + audit backstop) |
| 2 | Partial errors invisible in `objects_to_create.json` | Data model (`status: "partial"`, `errors[]`) + atomic commit step 3 (mirror from `result.json`) |
| 3 | `run.json` vs `task.json` drift | Data model (narrowed `run.json`) + per-unit events + reconciler |
| 4 | Findings finalization deferred to Stage 7 | Findings sync runs inside `write-object-meta` |
| 5 | `events.jsonl` out of track on interrupt/resume | Per-unit event kinds + reconciler synthesizes missing `object_end` |
| 6 | Token usage not visible in output folder | `objects/<name>/usage.json` sidecar + incremental aggregator + `showStatus` prints totals |
