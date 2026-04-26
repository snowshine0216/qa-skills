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

### D0: `beginStage` overwrites `started_at` on every resume *(added per codex review)*

[`workflowState.mjs:172-184`](skills/qa-browser-test/scripts/lib/workflowState.mjs:172) sets
`started_at: timestamp` unconditionally on every call to `beginStage`:

```js
const updatedStage = { ...currentStage, status: 'in_progress', started_at: timestamp }
```

Stage 6 (`runExecution`) calls `beginStageWithEvent` on every resume
([`runStage.mjs:826`](skills/qa-browser-test/scripts/lib/runStage.mjs:826)). The
events.jsonl `start::execution::1` line is idempotent so its timestamp is
correct, but `task.stages.execution.started_at` in `task.json` shifts to
the latest resume timestamp. Any consumer that reads the started_at from
state instead of from events.jsonl gets a wrong value, and `--status`
output drifts forward across resumes.

This is a lifecycle bug independent of D1/D2. Fixing only the event-emit
fallback (D1) is not enough — the underlying state must stop lying.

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

### Fix D0 — preserve `started_at` across resumes

Modify `beginStage` ([`workflowState.mjs:172`](skills/qa-browser-test/scripts/lib/workflowState.mjs:172))
so it preserves an existing `started_at` when the stage is already
`in_progress`:

```js
export function beginStage(task, run, stageKey) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const isResume = currentStage.status === 'in_progress' && currentStage.started_at
  const updatedStage = {
    ...currentStage,
    status: 'in_progress',
    started_at: isResume ? currentStage.started_at : timestamp,
  }
  // ...
}
```

Modify `finishStage` ([`workflowState.mjs:189`](skills/qa-browser-test/scripts/lib/workflowState.mjs:189))
so the skipped branch also stamps a terminal timestamp. Add `skipped_at`
parallel to `completed_at`:

```js
const updatedStage = {
  ...currentStage,
  status,
  ...(status === 'completed' ? { completed_at: timestamp } : {}),
  ...(status === 'skipped' ? { skipped_at: timestamp } : {}),
  ...(skipped_reason ? { skipped_reason } : {}),
}
```

This makes `task.json` honest about timing without depending on the
event log: any consumer reading state directly gets the original
start moment plus a real terminal moment for both completed and
skipped finishes.

`finishStageWithEvent`'s end-event timestamp logic in D1 below picks
up the new `skipped_at` field as part of the chain.

### Fix D1 — current-time fallback

Modify `finishStageWithEvent` so the end-event timestamp is **always** the
moment the function fires, not a fallback to `started_at`:

```js
export async function finishStageWithEvent(task, run, stageKey, opts = {}) {
  const { runDir, attempt = 1, ...rest } = opts
  const result = finishStage(task, run, stageKey, rest)
  if (runDir) {
    const stage = result.task.stages[stageKey]
    const ts = stage.completed_at || stage.skipped_at || stage.updated_at || nowIso()
    await appendEndEvent(runDir, { stage: stageKey, attempt, timestamp: ts })
  }
  return result
}
```

Rationale: with D0 in place, `finishStage` sets `completed_at` for
terminal `'completed'` and `skipped_at` for terminal `'skipped'`. Both
reflect the actual moment of the finish call. `updated_at` is the final
fallback for any future status not enumerated, and `nowIso()` is the
defensive last resort. The `started_at` fallback is removed entirely —
it was the bug.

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

### Fix D3 — emit per-scenario and progress events with extended idempotency

Add two new event kinds that capture per-scenario timing and
resume-checkpoint signals. **Critical**: the existing
[`eventsLogger.mjs:9-11`](skills/qa-browser-test/scripts/lib/eventsLogger.mjs:9)
idempotency key is `${kind}::${stage}::${attempt}` — emitting 13
`scenario_start::execution::1` events would dedupe to one. The fix
requires extending the idempotency key for events that carry an
event-specific identifier.

**(D3-pre) Extend `eventsLogger` to honour an explicit `id`.**

Modify `idempotencyKey` to include the event's optional `id` field:

```js
function idempotencyKey(event) {
  const idPart = event.id ? `::${event.id}` : ''
  return `${event.kind}::${event.stage}::${event.attempt}${idPart}`
}
```

`buildStartEvent` / `buildEndEvent` ignore the new `id` (existing
behaviour preserved). New emitter helpers — `buildScenarioStartEvent`,
`buildScenarioEndEvent`, `buildProgressEvent` — set `id` so events
key uniquely.

Existing tests for `start`/`end` deduplication continue to pass
(empty `id` yields the same key). New tests cover keyed-by-id
deduplication for the new kinds.

**(D3-a) Per-scenario start/end events.** When `runExecution` reaches a
specific scenario:

- Before dispatching: append
  `{kind: "scenario_start", stage: "execution", attempt: 1,
    id: "<scenario_id>", scenario_id, timestamp}`.
- After consuming the result file (the post-dispatch verification block at
  [`runStage.mjs:746-784`](skills/qa-browser-test/scripts/lib/runStage.mjs:746)):
  append
  `{kind: "scenario_end", stage: "execution", attempt: 1,
    id: "<scenario_id>", scenario_id, status, timestamp}`.

Idempotency keys are
`scenario_start::execution::1::scenario-01`, etc. — one entry per
scenario per run.

**(D3-b) `progress` checkpoint on each resume.** On every `runExecution`
re-entry that has at least one completed scenario, append:

- `{kind: "progress", stage: "execution", attempt: 1,
   id: "<resume_count>", resume_count, timestamp}`.
- `resume_count` is the length of `run.json.spawn_history` execution
  entries at re-entry time. Each resume produces a distinct id, so
  events accumulate.
- The single terminal `end::execution::1` event still fires only when
  all scenarios complete (unchanged from current behaviour).

This lets `--status` and partial-report rendering compute
"elapsed = (latest progress event timestamp) − (start event timestamp)"
without needing a terminal end event.

**Aggregator compatibility.** `lib/cost-tracker/` aggregation matches on
`(kind, stage, attempt)` for `start`/`end` pairs. Unknown kinds
(`scenario_start`, `scenario_end`, `progress`) are ignored by current
readers; no breakage. A future aggregator can opt into the new kinds
without re-parsing legacy logs (events without `id` keep their old
shape).

### Fix D4 — derive `run_usage.json` from subagent aggregate at Stage 8

Two parts: **D4-a** writes the canonical file, **D4-b** ensures the
existing readers honour the new `source` field.

**(D4-a) Aggregator runs at Stage 8 entry.**

Before `qa-run-summarizer` is dispatched in Stage 8 (`final_report`):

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

Aggregator helper lives at
`skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs` with
`aggregateRunUsage({ runDir }) -> { canonical, source, captured_keys,
missing_keys }`. ~40 lines of glue over existing
`lib/cost-tracker/usageParser` + `collectUsageReportsWithFallback`.

**(D4-b) Canonical reader + source preservation.**

Two readers today produce divergent results:

- [`collectUsageReportsWithFallback`](lib/cost-tracker/index.mjs) reads
  legacy top-level token fields (`{ input_tokens, output_tokens, ... }`).
- [`readCanonicalRunUsage` in `costRecordingCli.mjs`](lib/strategy-test/costRecordingCli.mjs:180)
  reads the new shape (`{ totals: { ... } }`) but only when called via
  `--run-usage`.
- [`buildRunUsageCapture`](lib/strategy-test/costRecordingCli.mjs:225)
  hard-codes `source: 'run_usage.json'`, ignoring whatever value the
  canonical document carries.

Without fixing the readers, our new `source: "subagent_aggregate"` is
silently dropped on the floor and `qa-run-summarizer` would mislabel the
totals as native run-usage capture.

**Required reader changes:**

1. Promote `readCanonicalRunUsage` to the single canonical reader. Move
   it (or a thin wrapper) into `lib/cost-tracker/runUsageReader.mjs`.
   Both qa-browser-test Stage 8 and `strategy-test-cost aggregate`
   call this reader.
2. The reader returns `{ totals, source, captured_keys, missing_keys,
   coverage_status, breakdown_status }`. Legacy top-level shape is
   migrated transparently: if `totals` is absent, the reader maps the
   top-level fields into a `totals` object and sets `source:
   'legacy_top_level'`.
3. `buildRunUsageCapture` accepts the canonical structure as input and
   passes through `canonical.source` verbatim instead of hard-coding
   the string. The cost-report render line for run-level usage uses
   the source name to label the row honestly:
   - `subagent_aggregate` → "Run usage (subagent aggregate; orchestrator session not measured)"
   - `run_usage.json` → "Run usage (canonical)"
   - `legacy_top_level` → "Run usage (legacy shape)"

Test impact: existing tests for `buildRunUsageCapture` that assert
`source === 'run_usage.json'` need to opt in to the new pass-through
behaviour. The shared reader gets its own unit tests covering the
three shapes (canonical, legacy, missing).

### Configuration / opt-out

A new env var `QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1` skips Step 1-4 and
leaves the seeded zero-shape in place. Default off — aggregation runs by
default.

## Public artefact changes

- `<runDir>/events.jsonl`
  - End-event timestamps for skipped stages now reflect the finish moment.
  - New event kinds: `scenario_start`, `scenario_end`, `progress`, each
    carrying an explicit `id` (scenario id or resume_count). The
    `eventsLogger` idempotency key extends to include `id` so events
    do not collapse.
  - The terminal `end::execution::1` event continues to fire once when
    all scenarios complete; partial-run duration is derived from
    `start` → latest `progress` on the consumer side.
- `<runDir>/task.json`
  - `task.stages.<stage>.started_at` is now stable across resumes (D0).
  - `task.stages.<stage>.skipped_at` is a new optional terminal-timestamp
    field, set when `status === 'skipped'`. Existing readers ignore
    unknown keys so this is additive.
- `lib/cost-tracker/runUsageReader.mjs` *(new shared module)* — single
  canonical reader for `run_usage.json` used by qa-browser-test Stage 8
  and `strategy-test-cost aggregate`. Replaces the divergent paths in
  `collectUsageReportsWithFallback` and `costRecordingCli` for the
  run-level row only.
- `<runDir>/run_usage.json`
  - Same seed shape; on Stage 8 it's overwritten with derived totals.
  - New optional field: `source: "subagent_aggregate"`.

## Tests

All tests added under existing pattern:
`skills/qa-browser-test/scripts/test/<module>.test.mjs`.

### Unit tests

- `eventsLogger.test.mjs` — extend with cases for:
  - end timestamp differs from start when `status='skipped'` (D1 fix).
  - `idempotencyKey` honours optional `id` field — two events with same
    kind+stage+attempt but different ids both get appended (D3-pre fix).
  - empty `id` preserves legacy keying (`start::execution::1` still
    deduplicates as before).
- `workflowState.test.mjs` — add cases for D0/D1 fixes:
  - `beginStage` on already-`in_progress` stage preserves
    `started_at` (does not overwrite).
  - `finishStage` with `status='skipped'` sets `skipped_at`.
  - `finishStageWithEvent` with `status='skipped'` writes end event
    using `skipped_at`, not `started_at`.
- `runStageObjectCreationManifest.test.mjs` — add cases for D2 fix:
  - re-entry with all items `created: true` finishes with `'completed'`,
    not `'skipped'`.
  - first-entry with no items in `objects_to_create.json` keeps
    `'skipped'` behaviour.
- `runUsageAggregator.test.mjs` *(new)* — pure tests for the aggregator
  given a fixture run dir with three subagent output files containing
  `## Usage` blocks. Asserts canonical shape, captured/missing keys,
  totals, `source: "subagent_aggregate"`.
- `runUsageReader.test.mjs` *(new in `lib/cost-tracker/tests/`)* — tests
  for the shared canonical reader (D4-b):
  - canonical shape (`{ totals: {...}, source }`) passes through.
  - legacy top-level shape (no `totals` key) migrates transparently and
    reports `source: 'legacy_top_level'`.
  - missing file returns null (caller handles).
- `costRecordingCli.test.mjs` — extend `buildRunUsageCapture` to assert
  `source` passes through unchanged for all three known shapes.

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
