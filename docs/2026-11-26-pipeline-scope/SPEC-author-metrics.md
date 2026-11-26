# Spec: qa-wdio-author writes its task metrics — V1

Status: proposed · Module `author-metrics` of the [capability map](capability-map-metrics.md) · Depends on: contract-ext
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

qa-wdio-author records what each authoring run cost, how long it took, where it stopped and how much of the owner's time
it used, so the scorecard no longer prices it from transcripts.

## Facts (2026-11-26)

- **Run folder:** `output/qa-wdio-author/<FEATURE>/runs/<runId>/`.
- **Stamps:** start at `runDriver.mjs:128`, end in a `finally` at `runDriver.mjs:200`.
- **Trace stages:** init, inputs, analyze, plan, bind, author, local_run, pr, ci_job, ci_run, finalize. Halts are
  `phase_halt` steps.
- **Subagents:** `qa-wdio-planner` (analyze) and `implementer` (author).
- **Human stops:** inputs-, plan-, bind- and ci-job-unconfirmed. Only plan approval stores `approved_at`.
- **Outcome:** `run.json.finalized_at` plus `pr_url`, or a `halt_<stage>.md`.

## Design

- **When:** the `runDriver` `finally` writes or rewrites one record after the end stamp, on every exit path,
  including halts. The write is best effort, and a failure is one warning line. `run.sh metrics <run-dir>` rewrites it
  on demand.
- **Record:**
  - `task_type: "wdio_author_run"`, `task_id: "wdio_author:<runId>"`, `run_id: <runId>`,
    `round_id: "<FEATURE>@author-<runId>"`. A `--supersede-run` successor is a new round.
  - `agent_verdict`: `finalized`, `halted`, `failed` or `in-progress`.
  - `context`: `jira_key`, `halt_stage`, `pr_number`, `ci_job` and `plan_feedback_rounds`.
  - `build_id` comes from the CI trigger identity when present.
- **Attempts:** one per session window on the run (kind `run`, then `resume`). The outcome is the last stage reached or
  the halt reason.
- **Steps:**
  - one per trace stage (group `agent`);
  - planner and implementer subagent cost, added to analyze and author (`subagentStage`);
  - `local_run` and `ci_run` wall time as `machine_seconds`;
  - the halt gaps as `gate` steps.
- **Human effort:**
  - Each resume verb that answers a stop (`--approve-plan`, `--plan-feedback`, `--bind-map`, `--ci-job`, the inputs
    flags) takes an optional `--human-minutes <n>`. It appends an effort entry whose activity is the halt reason
    (`plan-unconfirmed` and so on).
  - SKILL.md tells the coordinator to ask the owner for the minutes before resuming.
  - The gate clock runs from the `phase_halt` ts to the next start stamp.
- **SKILL.md:** a `## Metrics` section, the `--human-minutes` flag, and `version: 0.2.0`.
- **Adoption:** the skill is added to `ADOPTED` and `ADOPTED_SKILLS`.
- **Merge:** reference_verdict stays null. The scorecard still settles `author.merged` through GitHub (the author-pr lane).

## Testing

- **Pure:** the record builder for finalized, halted at plan, and failed at local_run. Steps with both subagents, halt
  gaps, and effort sums.
- **I/O:** the `runDriver` path on a temp run folder with a fixture trace, receipts and a transcript: the record is
  written on a halt (exit 5) and on success. A subprocess smoke test for `run.sh metrics`.

## Success criteria

- A halted-then-resumed run has one valid record with two attempts.
- The plan-unconfirmed gate shows both its wall seconds and the reported minutes.
- The cost of the two subagents appears in its own stage steps.
