# Spec: plan-stage-trace — V1

Status: approved (owner, 2026-11-24, in chat) · 2026-11-24 · Module of the [capability map](capability-map.md)

## Objective

qa-test-plan records **when each planning step starts and ends**, so the scorecard's existing run-cost split shows
tokens, USD and AI time per step, and the owner's turn as a separate gate. "Where the extra time and cost goes" is
then a comparison of the model steps with the rest, on any plan, with no new cost logic.

Acceptance:

1. **A small CLI.** `node lib/run-trace/cli/stage.mjs --run-dir <dir> --stage <name> --open|--close|--fail|--skip`
   appends one `buildStageRecord` line through `appendTrace` to `<dir>/trace.jsonl` (the shape
   `lib/run-trace/usage/traceSteps.mjs` pairs into steps).
   - It reuses the existing writer and builder; if `runTrace.mjs` already has such a verb, that verb is used instead.
   - Best effort, like the stamp: exit 2 with one JSON line on bad arguments; a failure never blocks the plan.
   - The stage name must be in the qa-test-plan step list.
2. **The step list**, in a frozen constant in `skills/qa-test-plan/scripts/lib/stages.mjs`:
   - `sources`: SKILL.md skeleton steps 1–4;
   - `draft`: step 5;
   - `model-author`, `model-run`, `coverage`: step 6; they may reopen, and each reopening is a new window;
   - `freeze`: step 7;
   - `questions`: step 8;
   - `briefing`: step 9;
   - `owner-review`: the gate, opened at every stop for the owner and closed when the owner answers;
   - `detailed`: the detailed stage.
3. **SKILL.md** gets one short "Stage trace" paragraph beside the stamp instruction: the command and the step list.
   The skillBudget test stays green.
4. **Run-cost config.** `RUN_COST_CONFIG['qa-test-plan']` = `{ traceFile: 'trace.jsonl', gateSteps:
   ['owner-review'], stepsInWindow: true, agentTypeSteps: {} }`, and `COST_STEP_VIEWS` gets a flat view for the
   new-feature tab and for the formal tab. Wall time in `owner-review` counts as gate wait, not AI time.
5. **Owner minutes.** The gate's wall time is an upper bound (the owner may be away). At each stop the agent asks
   for the actual review minutes. Their answer goes in the plan's Context, and `stage.mjs --close --minutes <n>`
   stores it on the close record (`reason: "owner-minutes:<n>"`), so the tab can show both.
6. **Fixture test.** A plan trace (sources → draft → model-author → model-run → model-author → coverage → freeze →
   owner-review) plus a synthetic session transcript splits into those steps, with owner-review as `gateWaitMs` and
   zero AI time. It goes through the real harness-scorecard run-cost path (`runSteps.mjs`), with no mocks.

## Tech stack

Node 22.18+ (ESM, vitest). It reuses `lib/run-trace/writer.mjs` and `events.mjs`, and harness-scorecard usage
readers.

## Commands

```bash
npx vitest run lib/run-trace/tests skills/qa-test-plan/scripts/test/stages.test.mjs skills/harness-scorecard/scripts/test/readers/usage
npx vitest run skills/qa-test-plan   # skillBudget stays green
```

## Project structure

```text
lib/run-trace/cli/stage.mjs                     # thin generic CLI (I/O edge); a skill passes its step list
skills/qa-test-plan/scripts/stage.mjs           # the plan's entry: the shared CLI limited to QA_TEST_PLAN_STAGES (lib never imports skills)
lib/run-trace/tests/stageCli.test.mjs           # subprocess smoke test in a temp dir
skills/qa-test-plan/scripts/lib/stages.mjs      # QA_TEST_PLAN_STAGES, gate list
skills/qa-test-plan/SKILL.md                    # one paragraph
skills/harness-scorecard/scripts/lib/readers/usage/runCostConfig.mjs, lib/ui/costStepViews.mjs
skills/harness-scorecard/scripts/test/readers/usage/qaTestPlanSteps.test.mjs
```

## Code style

As in the other two specs: pure constants and builders, with one I/O call at the edge.

## Testing strategy

- **Write the tests first:**
  - the CLI subprocess test, with a temp run dir and an unknown stage giving exit 2;
  - the run-cost fixture test above;
  - a test that the step list and SKILL.md's paragraph name the same steps.

## Boundaries

- **Always:** the trace lives in the plan's canonical folder (`<feature-dir>/trace.jsonl`), next to the stamps.
- **Ask first:** making the trace mandatory (it stays best effort).
- **Never:** write token counts into the trace; tokens come from the session transcripts, as for every other skill.

## Success criteria

The commands exit 0. On the pilot, the scorecard's cost-by-step for `BCIN-6386-formal` shows a non-empty row for
each step that ran, with the owner's turn as gate wait.

## Out of scope (deferred)

- Stage traces for qa-test-run (its own config exists elsewhere).
- Backfilling traces for old plans: they show as one window, as today.

## Open questions

None blocking.
