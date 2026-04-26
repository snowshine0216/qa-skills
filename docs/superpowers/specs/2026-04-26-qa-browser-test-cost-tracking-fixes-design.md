# qa-browser-test cost tracking fixes

**Date:** 2026-04-26
**Status:** Approved design, awaiting implementation plan
**Owner:** QA tooling
**Approach chosen:** 1B (event semantics fix + subagent-aggregate `run_usage.json`)

## Purpose

Fix three cost-tracking defects that surfaced in run `BCFR-3695`:

1. `events.jsonl` records `start_time == end_time` for `object_creation` because the
   end-event timestamp falls back to `started_at` when the stage finishes via
   `'skipped'`. Real wall-clock duration of the orchestrator's per-object dispatch
   work is invisible.
2. The `execution` stage emits no `end` event when a run is interrupted (only
   emits when *all* scenarios are done), so partial runs have no execution timing
   at all.
3. `<runDir>/run_usage.json` is seeded with zeros and never populated by any code
   path — the `SKILL.md` "Cost Tracking" section documents a "Claude Code session
   usage tracker, Copilot session report, or post-run hook" that does not exist.

The fix keeps the existing `lib/cost-tracker/` infrastructure unchanged; it
corrects three call-site bugs and adds an aggregator step at the end of Stage 8
(`final_report`) that derives `run_usage.json` from per-stage subagent usage
blocks already captured in agent output files.

## Non-goals

- No changes to the cost-tracker library (`lib/cost-tracker/`) or the strategy-test
  cost helpers (`bin/strategy-test-cost`, `bin/strategy-test-run`).
- No new event types beyond what already exists. We change *when* and *with what
  timestamp* events are emitted; we do not introduce a new stage shape.
- No attempt to capture the orchestrator's own Claude Code session usage. That
  data is not exposed to a shell skill. Run-level usage is documented as
  "subagent aggregate", not "true session".
- `bin/strategy-test-run finalize` partial-run support is out of scope — Plan 1
  only fixes events on the `qa-browser-test` side. A partial-finalize feature
  would belong to a future strategy-test plan.

## Defects in detail

### D1: skipped-stage end timestamp falls back to `started_at`

`lib/strategy-test/...` is unaffected. The bug is in
`skills/qa-browser-test/scripts/lib/workflowState.mjs:307-316`:

```js
export async function finishStageWithEvent(task, run, stageKey, opts = {}) {
  const { runDir, attempt = 1, ...rest } = opts
  const result = finishStage(task, run, stageKey, rest)
  if (runDir) {
    const stage = result.task.stages[stageKey]
    const ts = stage.completed_at || stage.started_at || nowIso()
    await appendEndEvent(runDir, { stage: stageKey, attempt, timestamp: ts })
  }
  return result
}
```

`finishStage` only sets `completed_at` when `status === 'completed'`. A
`'skipped'` finish leaves `completed_at` undefined, so the end event uses
`started_at` and the recorded duration is `0`.

### D2: Stage 5 timing window does not span the orchestrator dispatch

`runObjectCreation` ([`runStage.mjs:599-714`](skills/qa-browser-test/scripts/lib/runStage.mjs:599))
emits `start` at the synchronous moment the spawn manifest is built, then
`throw spawnSignal(manifestPath)` exits. The orchestrator dispatches one or
more `qa-object-creator` subagents (potentially over ~70 minutes for a
13-object plan), each writing `object_result_<name>.json`. On the *next*
`--resume` call the function re-enters, finds zero pending items, and finishes
via the `'skipped'` branch (`'No pending items in objects_to_create.json'`).

The `start` event therefore reflects manifest-build time, the `end` event
reflects resume-after-all-done time, but with the D1 bug the `end` timestamp
collapses back to `started_at`.

Even *without* D1, the current model is wrong: a re-entered Stage 5 that finds
no pending items is conceptually `'completed'`, not `'skipped'`. The
`'skipped'` reason is reserved for "nothing was ever pending".

### D3: Stage 6 emits no end event on partial runs

`runExecution` ([`runStage.mjs:842-845`](skills/qa-browser-test/scripts/lib/runStage.mjs:842))
emits `finishStageWithEvent('execution', 'completed')` only when
`testable.find(...)` returns no remaining scenario — i.e. when *all* scenarios
have either passed, failed, or been blocked. A run interrupted with even one
scenario still pending leaves the `execution` stage with a single `start` event
and no end event. There is no way to compute partial duration.

### D4: `run_usage.json` is seeded but never populated

`seedRunUsageFile` ([`usageCapture.mjs:31-42`](lib/strategy-test/usageCapture.mjs:31))
writes a zero-valued JSON shape on first init. No subsequent code path mutates
it. `SKILL.md:225-228` claims "the runtime populates totals" but the runtime
in question (Claude Code main session) cannot self-report.

The cost-aware data we *do* have:

- Each text-output subagent prompt has `USAGE_REPORTING_INSTRUCTION` appended.
- Subagents write a `## Usage` block in their primary output file
  (`spawn_manifest_*.json`-derived `output_file`).
- Standalone file creators have a sidecar `standalone_result_<name>.json`.
- `lib/cost-tracker/collectUsageReportsWithFallback` already knows how to
  read these.

So the shape `run_usage.json` should hold is computable at end-of-run from
existing artefacts.

## Design

### Fix D1 — current-time fallback

Modify `finishStageWithEvent` so the end-event timestamp is **always** the
moment the function fires, not a fallback to `started_at`:

```js
export async function finishStageWithEvent(task, run, stageKey, opts = {}) {
  const { runDir, attempt = 1, ...rest } = opts
  const result = finishStage(task, run, stageKey, rest)
  if (runDir) {
    const stage = result.task.stages[stageKey]
    const ts = stage.completed_at || stage.updated_at || nowIso()
    await appendEndEvent(runDir, { stage: stageKey, attempt, timestamp: ts })
  }
  return result
}
```

Rationale: `finishStage` always sets `updated_at: timestamp` regardless of
status, so `updated_at` reflects the actual moment of the finish call. The
`started_at` fallback is removed entirely — it was the bug.

If both `completed_at` and `updated_at` are absent (impossible in normal
flow but defensive), use `nowIso()`.

### Fix D2 — distinguish "completed via no pending" from "skipped"

When `runObjectCreation` re-enters and finds zero pending items, the correct
status is `'completed'`, not `'skipped'`. The `'skipped'` reason only applies
when `objects_to_create.json` was empty *or absent* on first entry.

Modify `runObjectCreation` so:

- If first-entry sees no pending items → finish with `'skipped'`,
  `skipped_reason: 'No pending items'` (current behaviour).
- If re-entry sees no pending items but **any item in
  `objects_to_create.json` is `created: true`** → finish with
  `'completed'`. This is "all items done"; `updated_at` will reflect the
  resume moment, giving real wall-clock duration.

Detection logic:

```js
const allItems = [...(objectsToCreate.standalone_files || []),
                  ...(objectsToCreate.strategy_objects || [])]
const anyCreated = allItems.some(o => o.created === true)
const noPending = standaloneFiles.length === 0 && strategyObjects.length === 0
if (noPending) {
  const status = anyCreated ? 'completed' : 'skipped'
  const skipped_reason = anyCreated ? undefined : 'No pending items in objects_to_create.json'
  const { task: t, run: r } = await finishStageWithEvent(task, run, 'object_creation', {
    runDir: opts.runDir, status, skipped_reason,
  })
  return { ...state, task: t, run: r }
}
```

This change alone — combined with D1's fix — gives `events.jsonl` a real
`object_creation` duration spanning manifest-build to all-objects-created.

### Fix D3 — emit per-attempt execution events

Add a per-scenario *progress* event so partial runs have visible duration.
Two parts:

**(D3-a) Per-scenario start/end events.** When `runExecution` reaches a
specific scenario:

- Before dispatching: append `{kind: "scenario_start", stage: "execution",
  scenario_id, attempt, timestamp}` to `events.jsonl`.
- After consuming the result file (the post-dispatch verification block at
  `runStage.mjs:746-784`): append
  `{kind: "scenario_end", stage: "execution", scenario_id, attempt,
   status: <pass|fail|blocked|degraded>, timestamp}`.

These are new event kinds (`scenario_start`, `scenario_end`) — additive to the
existing `start` / `end` schema. The cost-tracker aggregator and the qa-run
summarizer ignore unknown kinds; we can add aggregation later.

**(D3-b) `progress` checkpoint event on each resume.** In addition to
the per-scenario events, on every `runExecution` re-entry that has at
least one completed scenario, append a checkpoint:

- New event kind `progress` with idempotency key
  `progress::execution::<resume_count>` where `resume_count` is the
  length of `run.json.spawn_history` execution entries at re-entry
  time.
- The kind is additive; existing aggregation in `lib/cost-tracker/`
  ignores unknown kinds.
- The single terminal `end::execution::1` event still fires only when
  all scenarios complete (unchanged from current behaviour).

This lets `--status` and partial-report rendering compute
"elapsed = (latest progress event timestamp) − (start event timestamp)"
without needing a terminal end event.

### Fix D4 — derive `run_usage.json` from subagent aggregate at Stage 8

Add a new step in Stage 8 (`final_report`), executed *before*
`qa-run-summarizer` is dispatched:

```
Step 1: Stage 8 reads:
  - <runDir>/spawn_manifest_*.json (find each subagent's output_file)
  - The output_file for each subagent that has one
  - For standalone files: <runDir>/standalone_result_<name>.json
Step 2: Parse `## Usage` blocks via lib/cost-tracker/usageParser.parseAgentUsageBlock
Step 3: Sum total_tokens, tool_uses, duration_ms
Step 4: Write canonical run_usage.json with:
  - source: "subagent_aggregate"
  - captured_keys: [...stages with parseable Usage blocks]
  - missing_keys: [...stages where the block was missing or malformed]
  - totals: { input_tokens: 0, output_tokens: 0, ..., total_tokens: <sum>,
              tool_uses: <sum>, duration_ms: <sum>,
              total_tokens_scope: "subagent_aggregate" }
  - coverage_status: "complete" | "partial" | "not_reported"
```

This adds **one new field**: `source: "subagent_aggregate"`. Consumers
(`qa-run-summarizer`, `lib/strategy-test/costRecordingCli.mjs`) need a
one-line guard to render this honestly in the cost report ("orchestrator
session not measured; sum is across N subagents").

The seed shape stays compatible — adding `source` to the canonical document
is non-breaking because the existing aggregator path
([`costRecordingCli.mjs:225`](lib/strategy-test/costRecordingCli.mjs:225))
always sets `source: 'run_usage.json'`. We extend the schema with one
optional field.

Implementation detail: `lib/cost-tracker/` already exposes
`collectUsageReportsWithFallback` and `aggregateEvents`. The new code is
about ~40 lines of glue: read manifest list, dispatch the existing
collector, sum, write canonical JSON. The aggregator helper lives in a new
module:

```
skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs
```

with `aggregateRunUsage({ runDir }) -> { canonical, source, captured_keys,
missing_keys }` returning data that callers write to `run_usage.json`.

### Configuration / opt-out

A new env var `QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1` skips Step 1-4 and
leaves the seeded zero-shape in place. Default off — aggregation runs by
default.

## Public artefact changes

- `<runDir>/events.jsonl`
  - End-event timestamps for skipped stages now reflect the finish moment.
  - New event kinds: `scenario_start`, `scenario_end`, `progress`.
  - The terminal `end::execution::1` event continues to fire once when
    all scenarios complete; partial-run duration is derived from
    `start` → latest `progress` on the consumer side.
- `<runDir>/run_usage.json`
  - Same seed shape; on Stage 8 it's overwritten with derived totals.
  - New optional field: `source: "subagent_aggregate"`.

## Tests

All tests added under existing pattern:
`skills/qa-browser-test/scripts/test/<module>.test.mjs`.

### Unit tests

- `eventsLogger.test.mjs` — extend with case asserting end timestamp differs
  from start when status='skipped'. (Currently the test does not exercise
  the fallback path.)
- `workflowState.test.mjs` — add cases for D1 fix:
  - finishStageWithEvent with `status='skipped'` writes end event with
    a non-`started_at` timestamp.
- `runStageObjectCreationManifest.test.mjs` — add cases for D2 fix:
  - re-entry with all items `created: true` finishes with `'completed'`,
    not `'skipped'`.
  - first-entry with no items in `objects_to_create.json` keeps
    `'skipped'` behaviour.
- `runUsageAggregator.test.mjs` *(new)* — pure tests for the aggregator
  given a fixture run dir with three subagent output files containing
  `## Usage` blocks. Asserts canonical shape, captured/missing keys,
  totals.

### Integration tests (subprocess)

- `runStage.test.mjs` extension or new file
  `runStageExecutionInterimEnd.test.mjs` — simulate a partial Stage 6
  by feeding two scenario_results into a temp run dir, call `--resume`,
  assert events.jsonl contains the interim end and per-scenario events.
- `runStageFinalReport.test.mjs` — already exists; extend with one new
  case asserting `run_usage.json` contains derived totals when
  `QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE` is unset.

## Migration / backward compatibility

- Existing seeded `run_usage.json` files with zero totals are
  overwritten on the next Stage 8. No migration step needed.
- New event kinds (`scenario_start`, `scenario_end`) are additive; the
  cost-tracker aggregator ignores unknown kinds — existing parsing
  helpers stay untouched.
- `SKILL.md` "Cost Tracking" section is rewritten to reflect the
  honest source (`subagent_aggregate`).

## Open questions

1. Should `bin/strategy-test-run finalize` also be invoked partially
   when the orchestrator detects an interrupted run? **Decision:** no —
   that's a strategy-test plan, not this one.
2. Should the `progress::execution::<n>` event also fire from Stage 5
   (per-object dispatch)? **Decision:** no — Stage 5's per-object
   completion is already trackable via the `objects_to_create.json`
   `created` flag, which orchestrator code reads on resume. Adding
   per-object progress events would duplicate state without new
   information.
