# qa-browser-test — per-object Stage 5 spawning + phase-level cost tracking

**Date:** 2026-04-25
**Status:** Approved (brainstorming gate)
**Scope:** `skills/qa-browser-test/`, `.claude/agents/qa-*.agent.md`,
reuse of `lib/cost-tracker/`

## Goal

Tighten the qa-browser-test orchestration contract along four axes the user
identified while inspecting the in-progress `Downloads` run:

1. **Stage 5 spawns per-object subagents.** Today the orchestrator drives
   browser creation for every strategy object inside the main session. After
   this change, each uncreated `strategy_object` in `objects_to_create.json`
   becomes its own `qa-object-creator` subagent dispatched sequentially.
2. **`objects_to_create.json` bookkeeping is verified.** After each per-object
   subagent returns, the orchestrator confirms the matching item is now
   `created: true` with populated `env_info` before advancing.
3. **Phase-level cost tracking covers all stages.** Reuse the existing
   `lib/cost-tracker/` infrastructure (already used by `strategy-test`):
   - `finishStage()` appends start/end events to a per-run JSONL events file
   - Every subagent prompt gets `USAGE_REPORTING_INSTRUCTION` appended; the
     subagent writes a `## Usage` block in its output file
   - Stage 8 calls `aggregateEvents` + `collectUsageReportsWithFallback` to
     emit `cost_report.json` / `cost_report.md` at the qa-browser-test run dir
4. **SKILL.md is the single authoritative source.** It absorbs the
   orchestrator-driven stage protocols currently in `reference/stages.md`
   (Stages 2.5, 4.5, 5) and adds the new cost-tracking contract. Target:
   200–300 lines. `reference/stages.md` is deleted.

## Decisions (locked from brainstorming)

1. **Sequential dispatch for Stage 5 strategy objects.** Avoids JSON write
   races and lets later objects reference earlier objects' GUIDs.
2. **Subagents report their own token cost via `## Usage` block.** This is
   the existing convention — 7 of 8 qa-* agents already document it.
   `qa-object-creator` is the only missing one and gets updated.
3. **Reuse `lib/cost-tracker/` end-to-end.** No new parsers, no new
   aggregators, no new schemas. The Stage 8 summarizer calls
   `collectUsageReportsWithFallback` + `aggregateEvents` exactly as
   `strategy-test` does in `costRecordingCli.mjs`.
4. **Run-level (orchestrator main-session) cost is captured via
   `run_usage.json`** seeded at run init — same pattern as
   `lib/strategy-test/usageCapture.mjs`. Optional: when absent, the report
   shows only per-subagent costs.
5. **`reference/stages.md` is deleted, not deprecated.** SKILL.md is the
   single source. `reference/cli-flags.md` stays — different concern.

## Architecture

```text
Stage 5 (object_creation)
├── runStage.mjs reads objects_to_create.json
├── For each strategy_object with created:false → emit one manifest entry:
│     {agentName: "qa-object-creator",
│      args: { task: <prompt + USAGE_REPORTING_INSTRUCTION>,
│              objects_to_create_path,
│              output_file: object_result_<name>.json }}
├── For each standalone_file with created:false → emit one entry:
│     {agentName: "qa-standalone-file-creator", ...}  (unchanged)
└── Manifest written to spawn_manifest_objects.json; stage exits.

Orchestrator loop (existing)
├── Reads manifest entries sequentially
├── Dispatches each via runSubagent(agentName, task)
├── Waits for output_file to exist (max 3 attempts)
└── Verifies objects_to_create.json[name].created === true before next entry

Subagents (every text-output agent)
├── Receive task prompt with USAGE_REPORTING_INSTRUCTION appended
├── Append `## Usage` block to their output file (or write usage_<stage>.json sidecar)
└── Already implemented for 7 of 8 qa-* agents — extend to qa-object-creator

workflowState.finishStage()
├── Records timestamps in task.json (existing)
└── Appends start/end events (NEW) to <runDir>/events.jsonl using
    buildStartEvent / buildEndEvent from lib/cost-tracker/index.mjs

Stage 1 (init) — in addition to existing work:
└── Calls seedRunUsageFile equivalent → <runDir>/run_usage.json
    (same shape as lib/strategy-test/usageCapture.mjs)

Stage 8 (final_report)
├── qa-run-summarizer receives:
│     - phase_events_path: <runDir>/events.jsonl
│     - phase_stage_files: { dependency_classification: "objects_to_create.json",
│                            test_plan: "test_progress.md",
│                            review: "review_result.md",
│                            object_creation: ["object_result_*.json"],
│                            execution: ["scenario_result_*.json"], ... }
│     - run_usage_path: <runDir>/run_usage.json (optional)
│     - strategy_test_cost_report_path: <strategyTestRunDir>/cost_report.json (optional)
├── Calls collectUsageReportsWithFallback + aggregateEvents
└── Writes:
      - <runDir>/cost_report.json — qa-browser-test run-level aggregate
      - <runDir>/cost_report.md — human-readable summary
      - <runDir>/final_report.md — full report including Cost Summary section
```

## Component changes

### `skills/qa-browser-test/scripts/lib/runStage.mjs`

**Stage 5 (`runObjectCreation`):**

- Replace the current "emit one batch manifest" path with a per-entry builder.
- Each strategy_object becomes one `entries[]` item with
  `agentName: "qa-object-creator"`, prompt that ends with
  `USAGE_REPORTING_INSTRUCTION`, and `args.output_file:
  object_result_<name>.json`.
- Each standalone_file remains one entry with
  `agentName: "qa-standalone-file-creator"`. Note: standalone-file prompts
  intentionally do NOT include `USAGE_REPORTING_INSTRUCTION` (the file
  output would be corrupted by a markdown block); the existing test
  `standaloneFileCreatorBuilder.test.mjs:107` enforces this.
- Manifest still written to `spawn_manifest_objects.json`; stage still
  exits 0.
- Resume semantics unchanged: items already `created: true` are skipped on
  re-run.

**Stage 1 (`runInit`):**

- After existing work, call `seedRunUsageFile(<runDir>)` (port the helper
  from `lib/strategy-test/usageCapture.mjs` or factor it into
  `lib/cost-tracker/runUsageCapture.mjs` and import from both places).

**Stage 8 (`runFinalReport`):**

- Add to the manifest's `args`:
  - `phase_events_path: <runDir>/events.jsonl`
  - `phase_stage_files: { ... }` — map of stage → primary output file path
  - `run_usage_path: <runDir>/run_usage.json`
  - `strategy_test_cost_report_path: <strategyTestRunDir>/cost_report.json`
    (optional)
- All paths are passed even if files don't yet exist (subagent handles
  absence gracefully).

### `skills/qa-browser-test/scripts/lib/workflowState.mjs`

**`finishStage(task, run, stageName, opts)`:**

- After the existing `task.json` / `run.json` updates, append
  `buildEndEvent({ stage: stageName, attempt, timestamp: now })` to
  `<runDir>/events.jsonl`.
- Idempotent: skip the append if the last `end` event for this
  `(stage, attempt)` is already present (avoid duplicates on resume).

**`beginStage(task, run, stageName, opts)`:**

- Symmetric: append `buildStartEvent({ stage, attempt, timestamp })`.
- Idempotent: skip if a start event for this `(stage, attempt)` already
  exists.

**No new schemas.** `events.jsonl` is JSONL with the exact shape produced
by `buildStartEvent` / `buildEndEvent` (already exercised by strategy-test).

### `skills/qa-browser-test/SKILL.md`

- Absorb Stage 2.5 (Profile Collection) and 4.5 (User Plan Approval)
  protocols verbatim from `reference/stages.md`.
- Replace the brief Stage 5 description with the new per-object spawning
  protocol (see Architecture).
- Add a new **Cost Tracking** section with three short subsections:
  - *Stage events* — what `finishStage` writes
  - *Subagent usage* — every text-output subagent appends `## Usage`;
    standalone-file creators don't (would corrupt files)
  - *Orchestrator session usage* — `run_usage.json` is optional, seeded
    at Stage 1
- Update the Pipeline table's Stage 5 row to reference per-object subagents.
- Target line count: 200–300. Estimated final length: 240–280 lines.
- Delete `reference/stages.md` after migration.

### `.claude/agents/qa-object-creator.agent.md`

Three additions:

1. **Add the `## Usage` clause** the other 7 qa-* agents have:
   > "Always include the `## Usage` section exactly as instructed in the
   > prompt. Do not omit it — the cost tracker relies on it."
2. Document that the task prompt always includes `objects_to_create_path`
   (absolute path).
3. Add a **Final action** requirement: write
   `<runDir>/object_result_<object_name>.json` with
   `{ object_name, status, env_info, screenshots, notes, started_at,
   completed_at }`. This file is the orchestrator's completion sentinel
   AND carries the wall-clock timing that supplements the `## Usage`
   token data.

Existing Preflight, Bookkeeping, and Failure handling sections remain
unchanged.

### `.claude/agents/qa-dep-classifier.agent.md`

- Add `creation_profile` to the strategy_object schema (already appears in
  real outputs but is not formally documented).
- No other changes.

### `.claude/agents/qa-run-summarizer.agent.md`

- Add inputs: `phase_events_path`, `phase_stage_files`, `run_usage_path`,
  `strategy_test_cost_report_path`.
- Add a **Cost Summary** template section: a table with columns
  `stage | attempt | duration | input_tok | output_tok | cache_read |
  cache_creation | total | source`.
- Document graceful degradation: when `run_usage.json` is absent, the
  per-subagent rows are still rendered. When the strategy-test cost report
  is absent, only the qa-browser-test row breakdown is shown.
- The summarizer must use `collectUsageReportsWithFallback` + 
  `aggregateEvents` from `lib/cost-tracker/`. Do NOT re-implement.

### `.claude/agents/improvement-suggester.agent.md`

- Add `<runDir>/cost_report.json` (qa-browser-test top-level, written by
  Stage 8) to the inputs list. Falls back to `events.jsonl` + per-stage
  usage when the report isn't yet written.
- Document that suggestions can reference per-stage timing
  (e.g. "Stage 5 took 8 minutes for 12 objects — investigate
  per-object overhead").

### `.claude/agents/qa-scenario-executor.agent.md`

- Add `started_at` / `completed_at` to the output JSON schema for
  `scenario_result_<id>.json` (supplements the `## Usage` block already
  required).

### `.claude/agents/qa-standalone-file-creator.agent.md`

- No change to the `## Usage` reporting clause (it already states the
  contract). Add `started_at` / `completed_at` to the result file written
  alongside the data file (NOT inside the data file itself).

## Data files

### `<runDir>/events.jsonl`

Created by `beginStage` / `finishStage` on the first stage transition.
JSONL — one event per line, each produced by `buildStartEvent` /
`buildEndEvent`:

```jsonl
{"kind":"start","stage":"init","attempt":1,"timestamp":"2026-04-25T08:00:00.000Z"}
{"kind":"end","stage":"init","attempt":1,"timestamp":"2026-04-25T08:00:01.500Z"}
{"kind":"start","stage":"dependency_classification","attempt":1,"timestamp":"..."}
```

### `<runDir>/run_usage.json`

Seeded by Stage 1 with the canonical shape from `usageCapture.mjs`:

```json
{
  "requested": true,
  "captured_keys": [],
  "missing_keys": [],
  "coverage_status": "not_reported",
  "breakdown_status": "not_reported",
  "totals": {
    "input_tokens": 0,
    "output_tokens": 0,
    "cache_read_tokens": 0,
    "cache_creation_tokens": 0,
    "total_tokens": 0
  }
}
```

The runtime (Claude Code session usage tracker, Copilot session report,
or a post-run hook) populates the `totals` and `captured_keys` fields.
When the runtime cannot supply these values, the file remains in its
seed state and the cost report omits the run-level row.

### `<runDir>/object_result_<name>.json`

Written by `qa-object-creator` as its final action. Schema:

```json
{
  "object_name": "QA-PromptN-FivePrompt-Dashboard",
  "status": "created",
  "env_info": { "object_id": "...", "location": "..." },
  "screenshots": ["screenshots/QA-PromptN-FivePrompt-Dashboard-final.png"],
  "notes": "Created via Library; required prompt embedded.",
  "started_at": "2026-04-25T08:10:00.000Z",
  "completed_at": "2026-04-25T08:11:10.000Z"
}
```

The token-usage data lives in the agent's `## Usage` block in its
chat-message response (parsed by `collectUsageReportsWithFallback` via
`agentUsageBlock` candidate match) — it is NOT duplicated inside this
JSON file.

### `<runDir>/cost_report.json` and `<runDir>/cost_report.md`

Generated by Stage 8 `qa-run-summarizer` via `aggregateEvents`. Same
schema as the strategy-test `cost_report.json` — already documented in
`lib/cost-tracker/index.mjs`.

## Backward compatibility

- **Existing runs** (e.g. `BCED-4945`) already have a strategy-test
  `cost_report.json` from the old pipeline. The new top-level
  `<runDir>/cost_report.json` is additive — old runs simply lack it.
- **In-progress runs** (e.g. `Downloads`, currently at `object_creation`)
  resume cleanly: `events.jsonl` will start being written from the next
  stage transition onward. Earlier stages have no events; the cost
  report shows them as "missing" rows but doesn't fail.
- **`reference/stages.md` deletion** is safe — no production code reads
  the file at runtime; only humans / agents do.

## Testing

- **Unit tests** for the new `beginStage` / `finishStage` event-write
  paths in `scripts/test/workflowState.test.mjs`. Verify idempotency
  (no duplicate events on resume).
- **Unit tests** for the new Stage 5 manifest builder (one entry per
  uncreated strategy_object, each with `USAGE_REPORTING_INSTRUCTION`
  appended) in `scripts/test/runStage*.test.mjs`.
- **Integration test:** dry-run Stage 5 against `Downloads/objects_to_create.json`
  fixture; assert manifest contains N entries with `agentName:
  qa-object-creator` and that each entry's `task` includes the usage
  instruction.
- **Integration test:** end-to-end mini run that completes Stages 1–8
  against a stubbed runtime; assert `<runDir>/events.jsonl` contains
  matched start/end pairs for every completed stage and
  `<runDir>/cost_report.json` is generated by Stage 8 with a row for
  each stage.
- **SKILL.md line-count assertion:** add a test that fails if SKILL.md
  drifts outside 200–300 lines.
- **`qa-object-creator.agent.md` lint:** add a test that asserts the
  `## Usage` clause is present (mirror the existing tests for the other
  qa-* agents).

## Out of scope

- Parallel dispatch of strategy objects (sequential only — locked).
- Inventing a new cost schema — we reuse `lib/cost-tracker/` fully.
- Auto-population of `run_usage.json` by Claude Code — that's a runtime
  concern; this spec only seeds the file and reads it if populated.
- Migration of historical runs' cost data into the new format.
- Changes to `qa-test-planner`, `qa-test-reviewer`, `qa-reviewer`, or
  `qa-wiki-compiler` — these agents already have correct scoping.

## Open questions

None — all blocking decisions resolved during brainstorming.
