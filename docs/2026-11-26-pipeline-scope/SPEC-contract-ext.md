# Spec: Task metrics contract extensions — V1

Status: proposed · Module `contract-ext` of the [capability map](capability-map-metrics.md) · Depends on: —
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

Give every skill the same building blocks for writing a detailed record:

- a per-step breakdown;
- an honest label for history recovered from the ledger;
- one way to record human effort;
- one helper that turns a skill's own receipts and transcripts into per-window, per-stage cost.

## Design

### C1. Schema (`lib/task-metrics/schema.mjs`, `validate.mjs`, `checks.mjs`)

- **Optional `steps`:** the M1 of SPEC-plan-run-metrics, moved here. Each step is `{ name, group, llm_cost_usd, tokens,
  ai_seconds, wall_seconds, machine_seconds }`. Two optional keys may be added: `phase`, a skill-defined display group
  such as defect-verify's "Case plan", and `status` (`ok`, `failed`, `skipped` or `open`). `group` is one of `agent`, `lane`, `subagent`, `tla`, `pbt`, `gate`,
  `machine` or `unrecorded`. The step costs sum to `llm_cost_usd` within `SUM_TOLERANCE`. When the record's cost is
  null, every step cost is null.
- **`COST_SOURCES`** gains `backfill`, which is allowed only with `context.backfill_from` (the ledger row id).
- **Cost source of a mixed record:** the record says `unavailable` if any attempt is unpriced. Otherwise it says
  `reported` if any attempt is runtime-reported. Otherwise it says `backfill` if any attempt is from the ledger, and
  `transcript` when every attempt is. A pure `costSourceOf(attempts)` applies this rule, and the validator checks it.
  To make this possible, each attempt gains an optional `cost_source`.
- **New `task_type: "shared_session"`:** it is verdictless (added to `VERDICTLESS_TASK_TYPES`). It is used only by
  backfill, for a session that paid several runs with no per-run split. `context.shared_runs` lists the run
  folders, joined by `;`. `context.shared_run_count` gives the count. The record lives in the first run's `metrics/` folder.

### C2. Human effort log (`lib/task-metrics/effort.mjs` pure, `effortIo.mjs`, `cli/effort.mjs`)

```
node lib/task-metrics/cli/effort.mjs --run-dir <dir> --skill <name> --activity <slug> --minutes <n> [--round <id>] [--note <text>]
```

- **Storage:** the CLI appends `{ schema: "qa-human-effort/v1", at, skill, activity, minutes, round, note }` to
  `<run-dir>/metrics/human-effort.jsonl`.
- **Limits:** minutes must be ≥ 0 and ≤ 1440. The activity matches `^[a-z0-9-]+$`. The note is at most 300 characters,
  is scrubbed with the `redact` patterns, and is refused if it still looks like a secret.
- **Reading it back:** `effortOf(entries, { round })` returns `{ minutes, byActivity }`. Builders put `minutes` in
  `human_intervention_minutes`, and each activity in `context.human_minutes_<activity>`.
- **Best effort:** exit 2 means bad input, and the caller never blocks on it.
- **Gate clock:** `gateSecondsOf(traceSteps, gateNames)` sums the open→close wall time of the gate stages. Builders put
  it in `context.gate_wall_seconds`.

### C3. Own-session cost helper (`lib/task-metrics/ownCost.mjs` pure, `ownCostIo.mjs`)

- `ownSessionsOf(runDir)` (I/O) reads `<runDir>/receipts/*.json` and returns
  `[{ runtime, sessionId, startedAt, endedAt, skill }]`. A stamp that names another skill is skipped.
- `costWindows({ sessions, windows })` (I/O) calls `costSession` per window and returns per-window `{ usd, tokens, aiMs,
  models, bySubagent, cost_source }`. A Codex session or a missing transcript returns `unavailable`.
- `stepsOf({ usage, stageWindows, subagentStage })` (pure) splits usage entries by stage window, reusing
  `lib/run-trace/usage` `bucketByWindow`. It adds a subagent's cost to the stage that dispatched it, and puts anything
  outside every window into `(between steps)` (group `unrecorded`).
- **Window split:** a session that worked on two run folders is split by each folder's stamp window (owner decision 2).
  Overlapping windows are cut at the later start, so no entry is counted twice.

### C4. AGENTS.md rule 7

Rule 7 adds three sentences:

- the scorecard never reads session logs;
- every skill that runs tasks records human effort with `cli/effort.mjs`;
- `steps` is the place for detail.

## Testing

- **Pure functions:** validator cases for `steps` (bad group, negative value, sum mismatch, cost null with a step
  cost set), `backfill` without `backfill_from`, `shared_session`, and `costSourceOf`. Also `effortOf` with rounds,
  window cuts with overlap, and `stepsOf` with a subagent and with `(between steps)`.
- **I/O:** effort CLI subprocess tests (append, bad minutes, a secret in the note), plus `ownSessionsOf` and
  `costWindows` on a temp dir with fixture transcripts.

## Success criteria

- Every existing record and fixture still validates.
- Each new rule has one failing case and one passing case.
- The effort CLI never writes outside `<run-dir>/metrics/`.
- No step sum or record total counts one usage entry twice.

## Boundaries

- **Ask first:** any other contract change.
- **Never:** make `steps` required; change the attempt rules of an existing record.
