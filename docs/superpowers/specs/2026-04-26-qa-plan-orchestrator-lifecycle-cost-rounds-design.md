# QA Plan Orchestrator Lifecycle Cost and Round Tracking Design

Date: 2026-04-26

## Context

The `qa-plan-orchestrator` skill records cost and usage data for multi-phase QA plan generation. The current report for `BCIN-7624` shows misleading stage durations and incomplete token coverage:

- `cost_events.jsonl` records repeated wrapper executions, such as phase0 through phase3 on every resume.
- Stage durations are often tens of milliseconds because `run.sh` records start and end after `runPhase.mjs` has already returned.
- Manifest-driven phases do not keep timing open while the outer orchestrator dispatches and waits for subagents.
- Retry attempts and generated draft rounds drift apart. The run can attempt multiple rounds, but `drafts/` only contains `r1` files.
- `cost_report.json` maps usage for only the current task round, so earlier or later attempts often appear as `not_reported`.
- Draft files should not contain `## Usage`, but usage should still be collected from output summaries or estimated from artifacts.

The desired behavior is lifecycle timing: a stage starts before a phase emits its first manifest and ends only after the agent output is present and post-validation succeeds.

## Goals

1. Record actual wall-clock lifecycle duration for each phase attempt.
2. Preserve a distinct draft artifact for every generated round: `r1`, `r2`, `r3`, and so on.
3. On retry, create the next round by copying the previous draft first, then modifying the copy.
4. Aggregate token reporting across all discovered attempts, not only the latest task round.
5. Keep draft markdown free of `## Usage` sections.
6. Update phase contracts and quick checklists so subagents preserve Journey Synthesis tables and satisfy Phase 6 final-layer counts.
7. Cover the behavior with failing tests before implementation.

## Non-Goals

- Do not redesign the seven-phase workflow.
- Do not change the Teams or Feishu notification flow.
- Do not add GitHub Actions.
- Do not require agents to report exact model billing before the lifecycle fixes are useful.
- Do not rewrite existing QA plan validators except where a test exposes a validator-contract mismatch.

## Recommended Approach

Use a lifecycle event model owned by `run.sh` and `costTrackerHook.mjs`.

When a phase is about to run, `run.sh` determines the effective attempt and calls a hook command that opens that `phase + attempt` if it is not already open. If `runPhase.mjs` emits `SPAWN_MANIFEST`, the attempt remains open and `run.sh` exits. On the resume pass, the same open attempt is reused. When `runPhase.mjs` completes post-validation for that phase, `run.sh` closes the attempt.

This makes the report match the operator-visible lifecycle:

```text
phase start -> manifest emitted -> external agent work -> resume -> post-validation -> phase end
```

Already-complete phases should not create new cost rows. They remain idempotent resume checks and should be omitted from lifecycle cost events.

Because `run.sh` currently learns `PHASE_ALREADY_COMPLETE` only after invoking `runPhase.mjs`, implementation should add a small preflight helper before opening an attempt. The helper should inspect `task.json`, the target phase gate, and `return_to_phase` using the same phase-order semantics as `runPhase.mjs`. It should return one of:

- `skip`: the phase is already past the gate and no rerun is requested
- `open`: no active lifecycle attempt exists and this invocation should open one
- `resume`: an active lifecycle attempt exists and this invocation should reuse it

If a defensive open still happens and `runPhase.mjs` returns `PHASE_ALREADY_COMPLETE`, aggregation must ignore that wrapper-only row or the hook must mark it as `status: skipped` so it is excluded from user-facing totals.

## Components

### Lifecycle Cost Hook

Extend `costTrackerHook.mjs` with commands that can safely manage open attempts:

- `open <runDir> <stage> <attempt>` records a start event only when the same key is not already open.
- `close <runDir> <stage> <attempt>` records an end event only when the same key has an open start without an end.
- Existing `start` and `end` can remain for compatibility, but `run.sh` should use the lifecycle commands.

The hook should tolerate corrupt or missing event files and continue the fire-and-forget behavior.

### Attempt Resolution

Attempt selection should be based on the phase type:

- Non-round phases: attempt `1`.
- Round-tracked phases: the next output round before dispatch, and the active open round on resume.
- Review phases: use the same attempt for the review output and the draft output.

The active open attempt can be derived from `cost_events.jsonl` or a small state sidecar such as `cost_attempts.json`. A pure helper should compute open attempts from events so tests can validate it without I/O.

### Draft Round Lineage

Round-tracked phases must produce the next draft path from `getNextPhaseRound(task, phaseId)` unless an active rerun has already claimed a round.

For retries:

- identify the previous draft for the phase chain
- copy it to the new round path before asking the agent or orchestrator to refactor
- pass the new output path through the manifest
- validate that non-accept rounds differ from the input
- update task metadata only after post-validation succeeds

This gives the filesystem a full lineage:

```text
drafts/qa_plan_phase4b_r1.md
drafts/qa_plan_phase4b_r2.md
drafts/qa_plan_phase4b_r3.md
```

### Usage Aggregation

`buildStageFileMap` should return entries for every discovered attempt, not only the latest task round.

For example:

- `phase4a` attempt 1 maps to `drafts/qa_plan_phase4a_r1.md`
- `phase4a` attempt 2 maps to `drafts/qa_plan_phase4a_r2.md`
- `phase5a` attempt 2 maps to review output candidates plus `drafts/qa_plan_phase5a_r2.md`

The mapping must distinguish usage summaries from draft/artifact estimates. For each `stage + attempt`, use this fallback order:

1. Parse usage from phase output summaries when present. These files may contain `## Usage` or `<usage>` blocks.
2. If no usage summary is parseable, estimate output tokens from the generated draft or main artifact.
3. Do not add the summary usage and draft estimate together for the same row unless the parser grows explicit non-overlapping token fields. This avoids double-counting output tokens.

Concrete mapping:

- `phase1::jira`, `phase1::confluence`, `phase1::github`, `phase1::figma`: usage summary is `phase1_<family>_output.md`; fallback estimate is the corresponding required context artifact only if the summary is missing.
- `phase3`: usage summary is `phase3_output.md`; fallback estimate is `context/coverage_ledger_<feature-id>.md`.
- `phase4a`: usage summary is `phase4a_output.md`; fallback estimate is `drafts/qa_plan_phase4a_r<attempt>.md`.
- `phase4b`: usage summary is `phase4b_output.md`; fallback estimate is `drafts/qa_plan_phase4b_r<attempt>.md`.
- `phase5a`: usage summary is `phase5a_review_output.md`; fallback estimate is `drafts/qa_plan_phase5a_r<attempt>.md`.
- `phase5b`: usage summary is `phase5b_review_output.md`; fallback estimate is `drafts/qa_plan_phase5b_r<attempt>.md`.
- `phase6`: usage summary is `phase6_output.md`; fallback estimate is `drafts/qa_plan_phase6_r<attempt>.md`.

When a draft has no `## Usage`, the report should estimate output tokens from the draft content. Agent output summaries can still use `## Usage` or `<usage>` blocks.

The markdown report should keep one row per `stage + attempt` and should not collapse attempts into a single total row. Totals should sum all attempts.

### Reference and Prompt Updates

Update the orchestrator references:

- `phase4b-contract.md`
  - Require `## Journey Synthesis Table` to be copied verbatim from Phase 4a.
  - State that row count is enforced by validation.
  - Prohibit writing `## Usage` inside draft markdown.

- `review-rubric-phase6.md`
  - Document `minScenariosPerCanonical = 2`.
  - Include the exact failure shape: `Final draft top layer "<label>" has <n> scenario line(s) but requires at least 2.`
  - Add a merge-or-add decision tree for one-scenario canonical sections.

- `subagent-quick-checklist.md`
  - Add `iOS` to the camelCase trap list because `i` followed by `O` matches the validator regex.
  - Add replacement suggestions such as `iOS app`, `iOS device`, or `mobile app on iOS`.
  - Add Phase 4b and later checks for Journey Synthesis Table preservation and draft `## Usage` prohibition.
  - Add a Phase 6 check that each canonical top layer has at least two scenario lines or an explicit merge/add correction before submitting.

Prompt builders should reference these rules in the phase descriptions where subagents need them most.

## Data Flow

1. `run.sh` starts a lifecycle attempt before invoking `runPhase.mjs`.
2. `runPhase.mjs` either:
   - emits `SPAWN_MANIFEST` and exits, leaving the lifecycle attempt open, or
   - completes validation and returns success.
3. On manifest completion, the outer orchestrator writes agent output files.
4. `run.sh --resume` reuses the active open attempt for the same phase.
5. After post-validation succeeds, `run.sh` closes the lifecycle attempt.
6. `costTrackerHook.mjs aggregate` reads lifecycle events, discovers all draft/output artifacts, collects usage or estimates tokens, and renders `cost_report.json` plus `cost_report.md`.

## Error Handling

- If a phase exits non-zero before manifest emission, close the attempt with an error marker so reports do not show an endless open phase.
- If a phase emits a manifest, do not close the attempt on that pass.
- If resume sees a stale open attempt but no matching output exists, keep it open.
- If resume sees a stale open attempt and the phase is already complete, close it with the current timestamp and mark the row source as recovered.
- If cost tracking fails, log a non-fatal warning and preserve the orchestrator run.

`run.sh` must capture phase failures without being short-circuited by `set -e`. The phase invocation should temporarily disable immediate exit, capture stdout/stderr and exit status, restore `set -e`, then close or mark the lifecycle attempt before returning the original status. This prevents failed phases from leaving permanently open timing rows.

## Testing Plan

Write failing tests first:

1. Unit tests for lifecycle event aggregation:
   - duplicate `open` is idempotent
   - `close` only closes an open attempt
   - elapsed time spans manifest and resume timestamps

2. Shell or subprocess tests for `run.sh`:
   - manifest pass records only start/open
   - resume success records end/close
   - `PHASE_ALREADY_COMPLETE` does not create new events

3. Unit tests for round path selection:
   - phase retry produces `r2` when `r1` exists
   - retries can advance through `r1`, `r2`, and `r3` for `phase4a`, `phase4b`, `phase5a`, `phase5b`, and `phase6`
   - active rerun reuses its claimed round
   - active resume does not overwrite previous round files
   - post-validation updates task metadata only after the file exists

4. Unit tests for `buildStageFileMap`:
   - discovers all draft rounds
   - maps `phase4a`, `phase4b`, `phase5a`, `phase5b`, and `phase6` usage-summary candidates before draft-estimate fallbacks
   - maps `phase5b` to `phase5b_review_output.md`, not `phase5b_output.md`
   - estimates draft tokens without requiring `## Usage`

5. Prompt/reference tests:
   - Phase 4b prompt mentions Journey Synthesis preservation and no draft `## Usage`
   - Phase 6 prompt mentions the two-scenario canonical minimum
   - quick checklist contains the `iOS` camelCase trap explanation
   - Phase 4b validation or integration coverage proves `## Journey Synthesis Table` is preserved and draft `## Usage` is rejected or removed while aggregation still reports usage from the output summary or fallback estimate

6. Run targeted tests first, then full `npm test`.

## Rollout

The change is backward-compatible with existing `cost_events.jsonl` files. Aggregation should still parse old `start/end` events, but new runs will prefer lifecycle `open/close` behavior. Existing draft lineages remain readable; future runs will produce explicit `r2` and `r3` files when retries occur.

## Open Questions

- Whether to preserve old wrapper-timing rows in reports as hidden debug data. Recommendation: omit them from the user-facing report and keep only lifecycle rows.
- Whether to add a `status` field to cost report stages. Recommendation: add it only for error or recovered rows to avoid cluttering successful reports.
