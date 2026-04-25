# qa-browser-test — per-object Stage 5 spawning + phase-level cost tracking

**Date:** 2026-04-25
**Status:** Approved (brainstorming gate)
**Scope:** `skills/qa-browser-test/`, `.claude/agents/qa-*.agent.md`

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
3. **Phase-level cost tracking covers all stages.** A new `phase_costs.json`
   is appended to incrementally as each stage completes. Stage 8's final
   report merges it with the existing `cost_report.json` from
   `strategy-test-run finalize`.
4. **SKILL.md is the single authoritative source.** It absorbs the
   orchestrator-driven stage protocols currently in `reference/stages.md`
   (Stages 2.5, 4.5, 5) and adds the new cost-tracking contract. Target:
   200–300 lines. `reference/stages.md` is deleted.

## Decisions (locked from brainstorming)

1. **Sequential dispatch for Stage 5 strategy objects.** Avoids JSON write
   races and lets later objects reference earlier objects' GUIDs.
2. **Subagents do NOT compute or report token cost.** Token data comes from
   the runtime (Copilot CLI / Claude Agent tool) at dispatch time. Subagents
   only add `started_at` / `completed_at` to their result files so wall-clock
   duration is captured even when the runtime omits it.
3. **`phase_costs.json` is incremental and survives partial runs.** Cost data
   is available from Stage 1 onward, even if Stage 7 (`knowledge_save`) never
   completes.
4. **`final_report.md` degrades gracefully.** If `cost_report.json` is
   missing (Stage 7 skipped), only the per-phase table is rendered.
5. **`reference/stages.md` is deleted, not deprecated.** SKILL.md is the
   single source. `reference/cli-flags.md` stays — different concern.

## Architecture

```text
Stage 5 (object_creation)
├── runStage.mjs reads objects_to_create.json
├── For each strategy_object with created:false → emit one manifest entry:
│     {agentName: "qa-object-creator",
│      args: { task, objects_to_create_path, output_file: object_result_<name>.json }}
├── For each standalone_file with created:false → emit one entry:
│     {agentName: "qa-standalone-file-creator", ...}
└── Manifest written to spawn_manifest_objects.json; stage exits.

Orchestrator loop (existing)
├── Reads manifest entries sequentially
├── Dispatches each via runSubagent(agentName, task)
├── Waits for output_file to exist (max 3 attempts)
├── Captures runtime cost (input_tokens, output_tokens, model)
├── Appends to phase_costs.json under matching stage entry
└── Verifies objects_to_create.json[name].created === true before next entry

workflowState.finishStage()
├── Records duration_ms in task.json (existing)
└── Appends to phase_costs.json (NEW): {stage, status, started_at,
    completed_at, duration_ms, agents_dispatched: []}

Stage 8 (final_report)
├── qa-run-summarizer receives phase_costs_path + cost_report_path
├── Reads both; renders Phase Cost Summary + Strategy-Test Cost Summary
└── If cost_report.json absent → only phase summary rendered
```

## Component changes

### `skills/qa-browser-test/scripts/lib/runStage.mjs`

**Stage 5 (`runObjectCreation` and friends):**

- Replace the current "emit one batch manifest" path with a per-entry builder.
- Each strategy_object becomes one `entries[]` item with
  `agentName: "qa-object-creator"` and `args.output_file:
  object_result_<name>.json`.
- Each standalone_file remains one entry with
  `agentName: "qa-standalone-file-creator"` (same as today).
- Manifest is still written to `spawn_manifest_objects.json` and the stage
  still exits 0.
- Resume semantics unchanged: items already `created: true` are skipped on
  re-run.

**Stage 8 (`runFinalReport`):**

- Add `phase_costs_path` to the manifest's `args` so `qa-run-summarizer`
  receives it alongside `cost_report_path`.
- Both fields are passed even if the files don't yet exist (subagent handles
  absence).

### `skills/qa-browser-test/scripts/lib/workflowState.mjs`

**`finishStage(task, run, stageName, opts)`:**

- After the existing `task.json` / `run.json` updates, append a single entry
  to `<runDir>/phase_costs.json`:
  ```json
  {
    "stage": "object_creation",
    "status": "completed",
    "started_at": "...",
    "completed_at": "...",
    "duration_ms": 14200,
    "agents_dispatched": []
  }
  ```
- Read–modify–write atomically (existing `writeJson` already does this).
- Idempotent: if the file already contains an entry for this stage with
  `status: completed`, skip the append.
- `agents_dispatched[]` starts empty. The orchestrator (or `recordAgentCost`
  helper) appends to it during dispatch.

**New helper `recordAgentCost(runDir, stageName, entry)`:**

- Appends one agent dispatch record to the matching stage's
  `agents_dispatched[]` in `phase_costs.json`.
- Entry shape:
  ```json
  {
    "agentName": "qa-object-creator",
    "object": "QA-PromptN-FivePrompt-Dashboard",
    "duration_ms": 4200,
    "input_tokens": 1234,
    "output_tokens": 567,
    "model": "claude-sonnet-4-6"
  }
  ```
- Token / model fields are optional — omitted when the runtime doesn't
  report them.
- Used by the orchestrator after every `runSubagent` call.

### `skills/qa-browser-test/SKILL.md`

- Absorb Stage 2.5 (Profile Collection) and 4.5 (User Plan Approval)
  protocols verbatim from `reference/stages.md`.
- Replace the brief Stage 5 description with the new per-object spawning
  protocol (see Architecture).
- Add a new **Cost Tracking** section explaining `phase_costs.json` and the
  `recordAgentCost` contract.
- Update the Pipeline table's Stage 5 row to reference per-object subagents
  rather than orchestrator-driven creation.
- Target line count: 200–300. Estimated final length: 240–280 lines.
- Delete `reference/stages.md` after migration.

### `.claude/agents/qa-object-creator.agent.md`

- Document that the task prompt always includes `objects_to_create_path`
  (absolute path).
- Add a **Final action** requirement: write
  `<runDir>/object_result_<object_name>.json` with
  `{ object_name, status, env_info, screenshots, notes, started_at,
  completed_at }` as the final action. This file is the orchestrator's
  completion sentinel.
- Existing Preflight, Bookkeeping, and Failure handling sections remain
  unchanged.

### `.claude/agents/qa-dep-classifier.agent.md`

- Add `creation_profile` to the strategy_object schema (it already appears
  in real outputs but is not formally documented).
- No other changes.

### `.claude/agents/qa-run-summarizer.agent.md`

- Add `phase_costs_path` to the inputs list.
- Add a **Phase Cost Summary** template section: a table with columns
  `stage | duration | agents | total tokens (if available)`.
- Document graceful degradation: when `cost_report.json` is absent, only the
  Phase Cost Summary is rendered (no Strategy-Test Cost section).

### `.claude/agents/improvement-suggester.agent.md`

- Add `phase_costs.json` as a fallback input when `cost_report.json` is
  absent.
- Document that suggestions can reference per-stage timing
  (e.g. "Stage 5 took 8 minutes for 12 objects — consider parallelizing").

### `.claude/agents/qa-scenario-executor.agent.md` and `qa-standalone-file-creator.agent.md`

- Add `started_at` / `completed_at` to the output JSON schema.
- No other changes — neither agent computes token costs.

## Data files

### `<runDir>/phase_costs.json`

Created by `finishStage()` on first stage completion. Schema:

```json
[
  {
    "stage": "init",
    "status": "completed",
    "started_at": "2026-04-25T08:00:00.000Z",
    "completed_at": "2026-04-25T08:00:01.500Z",
    "duration_ms": 1500,
    "agents_dispatched": []
  },
  {
    "stage": "object_creation",
    "status": "completed",
    "started_at": "...",
    "completed_at": "...",
    "duration_ms": 840000,
    "agents_dispatched": [
      {
        "agentName": "qa-object-creator",
        "object": "QA-PromptN-FivePrompt-Dashboard",
        "duration_ms": 70000,
        "input_tokens": 8200,
        "output_tokens": 1100,
        "model": "claude-sonnet-4-6"
      }
    ]
  }
]
```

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

## Backward compatibility

- **Existing runs** (e.g. `BCED-4945`) already have `cost_report.json` from
  the old pipeline and are unaffected.
- **In-progress runs** (e.g. `Downloads`, currently at `object_creation`)
  resume cleanly: `finishStage()` will start emitting `phase_costs.json`
  from the next completed stage onward; earlier stages are absent but the
  file is still valid.
- **`reference/stages.md` deletion** is safe — no production code reads
  the file at runtime; only humans / agents do.

## Testing

- **Unit tests** for `recordAgentCost` and the new `finishStage` append
  path in `scripts/test/workflowState.test.mjs`.
- **Unit tests** for the new Stage 5 manifest builder (one entry per
  uncreated strategy_object) in `scripts/test/runStage*.test.mjs`.
- **Integration test:** dry-run Stage 5 against `Downloads/objects_to_create.json`
  fixture; assert manifest contains N entries with `agentName:
  qa-object-creator`.
- **Integration test:** end-to-end mini run that completes Stages 1–8
  against a stubbed runtime; assert `phase_costs.json` contains entries
  for every completed stage and `final_report.md` includes the Phase Cost
  Summary section.
- **SKILL.md line-count assertion:** add a test that fails if SKILL.md
  drifts outside 200–300 lines.

## Out of scope

- Parallel dispatch of strategy objects (sequential only — locked).
- Token-cost introspection inside subagents (runtime captures it).
- Migration of historical runs' cost data into the new format.
- Changes to `qa-test-planner`, `qa-test-reviewer`, `qa-reviewer`, or
  `qa-wiki-compiler` — these agents already have correct scoping.

## Open questions

None — all blocking decisions resolved during brainstorming.
