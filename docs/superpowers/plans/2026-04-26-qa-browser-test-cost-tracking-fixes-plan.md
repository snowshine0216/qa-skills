# qa-browser-test cost tracking fixes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix five cost-tracking defects in `skills/qa-browser-test` so that `events.jsonl` records honest stage durations, partial Stage 6 runs are timeable, and `<runDir>/run_usage.json` is populated with real per-subagent token totals at Stage 8.

**Architecture:** Five small, independent code fixes wired through TDD: (1) make `workflowState.beginStage` resume-safe and add a `skipped_at` terminal stamp; (2) remove the `started_at` fallback in the end-event emitter; (3) recategorize "all items already done" Stage 5 re-entries as `completed` instead of `skipped`; (4) extend `eventsLogger` idempotency keys with an optional `id` so per-scenario and per-resume events do not collapse; (5) add `runUsageAggregator` that derives `run_usage.json` from `## Usage` blocks at Stage 8, and promote `readCanonicalRunUsage` into `lib/cost-tracker/runUsageReader.mjs` so the new `source: "subagent_aggregate"` field is honoured by every consumer.

**Tech Stack:** Node 22+ (ESM), vitest, `lib/cost-tracker/usageParser.parseAgentUsageBlock`, `lib/cost-tracker/collectUsageReportsWithFallback`. No new runtime dependencies.

---

## File Structure

**Modify**
- `skills/qa-browser-test/scripts/lib/workflowState.mjs` — D0 (preserve `started_at`, add `skipped_at`) and D1 (end-event timestamp chain).
- `skills/qa-browser-test/scripts/lib/eventsLogger.mjs` — D3-pre extend `idempotencyKey`; add `appendScenarioStartEvent`, `appendScenarioEndEvent`, `appendProgressEvent` helpers.
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — D2 status logic in `runObjectCreation`; D3-a/b emitters in `runExecution`; D4-a aggregator wiring at Stage 8 entry.
- `lib/strategy-test/costRecordingCli.mjs` — `buildRunUsageCapture` consumes `canonical.source` instead of hardcoding; renderRunUsageCaptureSection labels rows by source.
- `skills/qa-browser-test/SKILL.md` — Cost Tracking section rewritten to reflect honest source.

**Create**
- `skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs` — `aggregateRunUsage({ runDir })` reads spawn manifests + subagent output files, parses `## Usage` blocks, sums totals, returns canonical shape.
- `lib/cost-tracker/runUsageReader.mjs` — single canonical reader; transparent legacy migration.

**Test (new files)**
- `skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`
- `lib/cost-tracker/tests/runUsageReader.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs`

**Test (extend)**
- `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs` — D3-pre id-keying + skipped end-timestamp assertion.
- `skills/qa-browser-test/scripts/test/workflowState.test.mjs` — D0 resume preservation + skipped_at terminal field.
- `skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs` — D2 re-entry status.
- `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs` — Stage 8 aggregator side-effect.
- `lib/strategy-test/tests/costRecordingCli.test.mjs` (or equivalent) — `buildRunUsageCapture` source pass-through.

---

### Task 1: D0 — `beginStage` preserves `started_at` on resume

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs:172-184`
- Test: `skills/qa-browser-test/scripts/test/workflowState.test.mjs`

**Why first:** Every later task assumes `task.json` is honest about lifecycle timestamps. Land this before D1 — D1's chain (`completed_at || skipped_at || updated_at`) only works if `started_at` doesn't shift on resume.

- [ ] **Step 1: Write the failing test (resume preserves started_at)**

Append to `workflowState.test.mjs` inside an existing or new `describe('beginStage', ...)` block:

```js
import { beginStage } from '../lib/workflowState.mjs'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

describe('beginStage — D0 resume safety', () => {
  it('preserves started_at when stage is already in_progress', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const first = beginStage(task, run, 'object_creation')
    const originalStartedAt = first.task.stages.object_creation.started_at
    expect(originalStartedAt).toBeTruthy()

    await new Promise(r => setTimeout(r, 5))
    const second = beginStage(first.task, first.run, 'object_creation')
    expect(second.task.stages.object_creation.started_at).toBe(originalStartedAt)
  })

  it('sets started_at on first call from pending', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    expect(task.stages.object_creation.started_at).toBe(null)
    const result = beginStage(task, run, 'object_creation')
    expect(result.task.stages.object_creation.started_at).toBeTruthy()
    expect(result.task.stages.object_creation.status).toBe('in_progress')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs -t "preserves started_at when stage is already in_progress"`

Expected: FAIL — current `beginStage` overwrites `started_at` on every call.

- [ ] **Step 3: Fix `beginStage` in `workflowState.mjs`**

Replace lines 172-184 of `skills/qa-browser-test/scripts/lib/workflowState.mjs`:

```js
// Pure: mark a stage as in_progress — returns updated task
// Sets started_at on first transition into in_progress; preserves the original
// started_at across resumes so wall-clock duration is accurate.
export function beginStage(task, run, stageKey) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const isResume = currentStage.status === 'in_progress' && currentStage.started_at
  const updatedStage = {
    ...currentStage,
    status: 'in_progress',
    started_at: isResume ? currentStage.started_at : timestamp,
  }
  const updatedTask = {
    ...task,
    status: task.status === 'completed' ? 'completed' : 'in_progress',
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  const updatedRun = { ...run, last_active_stage: stageKey, updated_at: timestamp }
  return { task: updatedTask, run: updatedRun }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`

Expected: PASS — both new D0 tests, plus all existing workflowState tests still green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs skills/qa-browser-test/scripts/test/workflowState.test.mjs
git commit -m "fix(qa-browser-test): preserve stage started_at across resumes (D0)"
```

---

### Task 2: D0 — `finishStage` adds `skipped_at` terminal stamp

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs:189-213`
- Test: `skills/qa-browser-test/scripts/test/workflowState.test.mjs`

- [ ] **Step 1: Write the failing test (skipped_at populated)**

Append to `workflowState.test.mjs`:

```js
import { finishStage } from '../lib/workflowState.mjs'

describe('finishStage — D0 skipped_at', () => {
  it('sets skipped_at when status is skipped', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1 } = beginStage(task, run, 'object_creation')
    const { task: t2 } = finishStage(t1, run, 'object_creation', {
      status: 'skipped',
      skipped_reason: 'no work',
    })
    expect(t2.stages.object_creation.skipped_at).toBeTruthy()
    expect(t2.stages.object_creation.completed_at).toBeUndefined()
    expect(t2.stages.object_creation.skipped_reason).toBe('no work')
  })

  it('sets completed_at (not skipped_at) when status is completed', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1 } = beginStage(task, run, 'object_creation')
    const { task: t2 } = finishStage(t1, run, 'object_creation', { status: 'completed' })
    expect(t2.stages.object_creation.completed_at).toBeTruthy()
    expect(t2.stages.object_creation.skipped_at).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs -t "sets skipped_at when status is skipped"`

Expected: FAIL — current `finishStage` only sets `completed_at`.

- [ ] **Step 3: Modify `finishStage` to set `skipped_at`**

Replace the `updatedStage` block in `skills/qa-browser-test/scripts/lib/workflowState.mjs:189-213`:

```js
export function finishStage(task, run, stageKey, { status = 'completed', skipped_reason } = {}) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const updatedStage = {
    ...currentStage,
    status,
    ...(status === 'completed' ? { completed_at: timestamp } : {}),
    ...(status === 'skipped' ? { skipped_at: timestamp } : {}),
    ...(skipped_reason ? { skipped_reason } : {}),
  }
  const taskStatus = stageKey === 'final_report' ? 'completed' : task.status === 'completed' ? 'completed' : 'in_progress'
  const updatedTask = {
    ...task,
    status: taskStatus,
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  const completedKey = `${stageKey}_completed_at`
  const updatedRun = {
    ...run,
    ...(status === 'completed' ? { [completedKey]: timestamp } : {}),
    updated_at: timestamp,
  }
  return { task: updatedTask, run: updatedRun }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`

Expected: PASS — both new finishStage tests, all existing tests still green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs skills/qa-browser-test/scripts/test/workflowState.test.mjs
git commit -m "feat(qa-browser-test): add skipped_at terminal timestamp to finishStage (D0)"
```

---

### Task 3: D1 — `finishStageWithEvent` removes `started_at` fallback

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs:307-316`
- Test: `skills/qa-browser-test/scripts/test/workflowState.test.mjs`

**Depends on Task 2** for the `skipped_at` field to exist.

- [ ] **Step 1: Write the failing test (skipped end-event ≠ start)**

Append to `workflowState.test.mjs`:

```js
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finishStageWithEvent, beginStageWithEvent } from '../lib/workflowState.mjs'

describe('finishStageWithEvent — D1 end timestamp', () => {
  it('end event for skipped stage uses skipped_at, not started_at', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qabt-d1-'))
    try {
      const task = defaultTask('R1', '/p.md', null, {})
      const run = defaultRun('R1')
      const begun = await beginStageWithEvent(task, run, 'object_creation', { runDir })
      await new Promise(r => setTimeout(r, 10))
      const finished = await finishStageWithEvent(begun.task, begun.run, 'object_creation', {
        runDir,
        status: 'skipped',
        skipped_reason: 'no work',
      })
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
        .trim().split('\n').map(l => JSON.parse(l))
      const start = events.find(e => e.kind === 'start')
      const end = events.find(e => e.kind === 'end')
      expect(start.timestamp).toBe(begun.task.stages.object_creation.started_at)
      expect(end.timestamp).toBe(finished.task.stages.object_creation.skipped_at)
      expect(end.timestamp).not.toBe(start.timestamp)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs -t "end event for skipped stage uses skipped_at"`

Expected: FAIL — current code falls back to `started_at` when `completed_at` is missing.

- [ ] **Step 3: Update the timestamp chain in `finishStageWithEvent`**

Replace lines 307-316 of `skills/qa-browser-test/scripts/lib/workflowState.mjs`:

```js
// I/O: wrap finishStage with an idempotent end-event append to events.jsonl.
// Timestamp chain: completed_at → skipped_at → updated_at → nowIso().
// `started_at` is NOT a fallback — using it would collapse the duration to 0.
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

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`

Expected: PASS — D1 test, plus all existing tests still green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs skills/qa-browser-test/scripts/test/workflowState.test.mjs
git commit -m "fix(qa-browser-test): use real terminal timestamp for skipped end events (D1)"
```

---

### Task 4: D2 — `runObjectCreation` re-entry uses `'completed'` not `'skipped'` when items were already done

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:599-714` (specifically the `noPending` branch around line 639)
- Test: `skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`

- [ ] **Step 1: Write the failing test (re-entry with all created → completed)**

Append to `runStageObjectCreationManifest.test.mjs`:

```js
describe('Stage 5 — D2 re-entry status', () => {
  it('finishes as completed when all items have created:true on re-entry', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [
        { name: 'fixture.csv', target_path: 't', format: 'csv', creation_spec: {}, scenarios: [], created: true },
      ],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: [], created: true, env_info: {} },
      ],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(result.task.stages.object_creation.skipped_reason).toBeUndefined()
    expect(result.task.stages.object_creation.completed_at).toBeTruthy()
  })

  it('keeps skipped status when objects_to_create.json is empty (first entry)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('skipped')
    expect(result.task.stages.object_creation.skipped_reason).toMatch(/no pending/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs -t "finishes as completed when all items have created:true on re-entry"`

Expected: FAIL — current code marks all empty-pending re-entries as `skipped`.

- [ ] **Step 3: Modify the no-pending branch in `runObjectCreation`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`, replace the block at lines 636-646 with:

```js
const standaloneFiles = (objectsToCreate.standalone_files || []).filter(f => !f.created)
const strategyObjects = (objectsToCreate.strategy_objects || []).filter(o => !o.created)

if (standaloneFiles.length === 0 && strategyObjects.length === 0) {
  // Distinguish "all items already done" (re-entry → completed) from
  // "nothing was ever pending" (first entry → skipped). The created flag is the signal.
  const allItems = [
    ...(objectsToCreate.standalone_files || []),
    ...(objectsToCreate.strategy_objects || []),
  ]
  const anyCreated = allItems.some(o => o.created === true)
  const status = anyCreated ? 'completed' : 'skipped'
  const finishOpts = anyCreated
    ? { runDir: opts.runDir, status }
    : { runDir: opts.runDir, status, skipped_reason: 'No pending items in objects_to_create.json' }
  const { task: updatedTask, run: updatedRun } = await finishStageWithEvent(task, run, 'object_creation', finishOpts)
  return { ...state, task: updatedTask, run: updatedRun }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`

Expected: PASS — both new D2 tests; the existing `skips the stage cleanly when nothing is pending` test was rewritten in Step 1 (the second test in the new describe) — verify both pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
git commit -m "fix(qa-browser-test): mark re-entered Stage 5 with all-done items as completed (D2)"
```

---

### Task 5: D3-pre — Extend `eventsLogger` idempotency key with optional `id`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/eventsLogger.mjs`
- Test: `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`

**Why this exact shape:** the existing key `${kind}::${stage}::${attempt}` would collapse 13 `scenario_start::execution::1` events into one. Extending the key with an optional `id` keeps legacy behaviour (empty `id` → empty suffix) while letting new event kinds key uniquely.

- [ ] **Step 1: Write failing tests for keyed-by-id and legacy preservation**

Append to `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`:

```js
import { appendEvent, readEvents } from '../lib/eventsLogger.mjs'

describe('eventsLogger — D3-pre id-keyed idempotency', () => {
  it('two events with same kind+stage+attempt but different id both append', async () => {
    await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'scenario-01', timestamp: '2026-04-26T00:00:00.000Z' })
    await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'scenario-02', timestamp: '2026-04-26T00:00:01.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.id)).toEqual(['scenario-01', 'scenario-02'])
  })

  it('events with same kind+stage+attempt+id deduplicate', async () => {
    await appendEvent(runDir, { kind: 'progress', stage: 'execution', attempt: 1, id: '1', timestamp: '2026-04-26T00:00:00.000Z' })
    await appendEvent(runDir, { kind: 'progress', stage: 'execution', attempt: 1, id: '1', timestamp: '2026-04-26T00:00:99.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-04-26T00:00:00.000Z')
  })

  it('events with absent id preserve legacy keying (start::execution::1 still dedupes)', async () => {
    await appendStartEvent(runDir, { stage: 'execution', attempt: 1, timestamp: '2026-04-26T00:00:00.000Z' })
    await appendStartEvent(runDir, { stage: 'execution', attempt: 1, timestamp: '2026-04-26T00:00:99.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs -t "D3-pre id-keyed idempotency"`

Expected: FAIL — `appendEvent` is not exported and the key currently ignores `id`.

- [ ] **Step 3: Extend `eventsLogger.mjs` to honour optional `id`**

Replace `skills/qa-browser-test/scripts/lib/eventsLogger.mjs` body (keep existing imports):

```js
// Pure I/O layer: idempotent JSONL append for stage lifecycle events.
// Reads/writes <runDir>/events.jsonl — one JSON object per line.
import { readFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent } from '../../../../lib/cost-tracker/index.mjs'

const EVENTS_FILE = 'events.jsonl'

// Idempotency key. Optional `id` lets event kinds carrying their own identifier
// (scenario_start, scenario_end, progress) key uniquely without colliding with
// legacy stage-level events whose id is absent.
function idempotencyKey(event) {
  const idPart = event.id ? `::${event.id}` : ''
  return `${event.kind}::${event.stage}::${event.attempt}${idPart}`
}

export async function readEvents(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, EVENTS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  return raw.split('\n').filter(l => l.trim()).flatMap(l => {
    try { return [JSON.parse(l)] } catch { return [] }
  })
}

export async function appendEvent(runDir, event) {
  const existing = await readEvents(runDir)
  const key = idempotencyKey(event)
  if (existing.some(e => idempotencyKey(e) === key)) return
  await appendFile(join(runDir, EVENTS_FILE), JSON.stringify(event) + '\n', 'utf8')
}

export async function appendStartEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, buildStartEvent({ stage, attempt, timestamp }))
}

export async function appendEndEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, buildEndEvent({ stage, attempt, timestamp }))
}

export async function appendScenarioStartEvent(runDir, { stage, attempt = 1, scenario_id, timestamp }) {
  await appendEvent(runDir, {
    kind: 'scenario_start', stage, attempt, id: scenario_id, scenario_id, timestamp,
  })
}

export async function appendScenarioEndEvent(runDir, { stage, attempt = 1, scenario_id, status, timestamp }) {
  await appendEvent(runDir, {
    kind: 'scenario_end', stage, attempt, id: scenario_id, scenario_id, status, timestamp,
  })
}

export async function appendProgressEvent(runDir, { stage, attempt = 1, resume_count, timestamp }) {
  await appendEvent(runDir, {
    kind: 'progress', stage, attempt, id: String(resume_count), resume_count, timestamp,
  })
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`

Expected: PASS — D3-pre tests + all existing eventsLogger tests still green (legacy `start::stage::attempt` key shape unchanged when `id` is absent).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/eventsLogger.mjs skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
git commit -m "feat(qa-browser-test): extend events idempotency key with optional id (D3-pre)"
```

---

### Task 6: D3-a / D3-b — Emit `scenario_start`, `scenario_end`, `progress` from `runExecution`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:716-900` (the `runExecution` function)
- Test: Create `skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs`

- [ ] **Step 1: Write the failing integration test**

Create `skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function setupExecutionRun(runDir, runId = 'EX-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  const run = { ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
    'Title\n- Cat\n        - Sub\n            - Scenario A <P1>\n                - Step one\n')
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

describe('runExecution — D3 events', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-d3-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits scenario_start when dispatching a scenario, scenario_end when consuming the result', () => {
    setupExecutionRun(runDir)
    // First call: dispatch scenario-01
    const r1 = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r1.stdout).toMatch(/SPAWN_MANIFEST/)
    let events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const startEv = events.find(e => e.kind === 'scenario_start' && e.scenario_id === 'scenario-01')
    expect(startEv).toBeTruthy()
    expect(startEv.id).toBe('scenario-01')

    // Provide a scenario_result and re-resume — scenario_end should fire
    writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: 15000,
    })
    events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const endEv = events.find(e => e.kind === 'scenario_end' && e.scenario_id === 'scenario-01')
    expect(endEv).toBeTruthy()
    expect(endEv.status).toBe('pass')
  })

  it('emits a progress event on each resume that has at least one completed scenario', () => {
    setupExecutionRun(runDir)
    spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: 15000,
    })
    writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: 15000,
    })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const progressEvents = events.filter(e => e.kind === 'progress')
    expect(progressEvents.length).toBeGreaterThanOrEqual(1)
    expect(progressEvents[0].id).toBeTruthy()
    expect(progressEvents[0].resume_count).toBeGreaterThanOrEqual(1)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs`

Expected: FAIL — `runExecution` does not yet emit per-scenario or progress events.

- [ ] **Step 3: Wire scenario_start emission before dispatch**

In `skills/qa-browser-test/scripts/lib/runStage.mjs` add the import (around line 18-24, near the existing `eventsLogger` consumers — note: the helpers are already imported transitively via workflowState; add a direct import at the top of the file):

```js
import { appendScenarioStartEvent, appendScenarioEndEvent, appendProgressEvent } from './eventsLogger.mjs'
```

Then, in `runExecution` (around line 858-866, just BEFORE `await saveState({ ...state, task: stagedTask, run: runWithHistory })`), insert:

```js
await appendScenarioStartEvent(opts.runDir, {
  stage: 'execution',
  attempt: 1,
  scenario_id: nextScenario.id,
  timestamp: nowIso(),
})
```

- [ ] **Step 4: Wire scenario_end emission after consuming a scenario result**

Inside the `for (const scenario of updatedTask.scenarios)` loop in `runExecution` (around line 747-784), AFTER `updateScenarioStatus(...)` and BEFORE the `progressPath` write, add:

```js
await appendScenarioEndEvent(opts.runDir, {
  stage: 'execution',
  attempt: 1,
  scenario_id: scenario.id,
  status: resolvedStatus,
  timestamp: nowIso(),
})
```

- [ ] **Step 5: Wire progress checkpoint on each re-entry**

In `runExecution`, after the consume-results loop completes and BEFORE `beginStageWithEvent` runs (around line 825 — right before the `const { task: stagedTask, ... } = await beginStageWithEvent(...)` line), insert:

```js
const completedScenariosSoFar = updatedTask.scenarios.filter(
  s => s.status !== 'pending' && s.status !== 'error',
).length
if (completedScenariosSoFar > 0) {
  const resumeCount = (run.spawn_history || []).filter(e => e.stage === 'execution').length + 1
  await appendProgressEvent(opts.runDir, {
    stage: 'execution',
    attempt: 1,
    resume_count: resumeCount,
    timestamp: nowIso(),
  })
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs`

Expected: PASS — both D3 tests. Run the full skill test suite to verify no regression: `npx vitest run skills/qa-browser-test/`.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageExecutionInterimEnd.test.mjs
git commit -m "feat(qa-browser-test): emit per-scenario and progress events in execution stage (D3)"
```

---

### Task 7: D4-b — Promote `readCanonicalRunUsage` to shared `lib/cost-tracker/runUsageReader.mjs`

**Files:**
- Create: `lib/cost-tracker/runUsageReader.mjs`
- Test: Create `lib/cost-tracker/tests/runUsageReader.test.mjs`

**Why this exact shape:** the spec promotes the reader so qa-browser-test Stage 8 and `strategy-test-cost aggregate` use one source of truth. Legacy top-level shape (`{ input_tokens, ... }` without a `totals` key) must be transparently migrated and labelled `source: 'legacy_top_level'`; canonical shape passes through; missing returns `null`.

- [ ] **Step 1: Write failing unit tests**

Create `lib/cost-tracker/tests/runUsageReader.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCanonicalRunUsage } from '../runUsageReader.mjs'

describe('runUsageReader.readCanonicalRunUsage', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rur-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('returns null when run_usage.json is missing', async () => {
    const result = await readCanonicalRunUsage(join(runDir, 'run_usage.json'))
    expect(result).toBeNull()
  })

  it('passes through canonical shape with explicit source', async () => {
    const canonical = {
      requested: true,
      captured_keys: ['stage_a'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      totals: { input_tokens: 10, output_tokens: 20, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 30, tool_uses: 5, duration_ms: 100, total_tokens_scope: 'subagent_aggregate' },
      source: 'subagent_aggregate',
    }
    const path = join(runDir, 'run_usage.json')
    writeFileSync(path, JSON.stringify(canonical))
    const result = await readCanonicalRunUsage(path)
    expect(result.source).toBe('subagent_aggregate')
    expect(result.totals.total_tokens).toBe(30)
    expect(result.captured_keys).toEqual(['stage_a'])
  })

  it('migrates legacy top-level shape and marks source legacy_top_level', async () => {
    const legacy = {
      input_tokens: 100,
      output_tokens: 200,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: 300,
      tool_uses: 10,
      duration_ms: 500,
    }
    const path = join(runDir, 'run_usage.json')
    writeFileSync(path, JSON.stringify(legacy))
    const result = await readCanonicalRunUsage(path)
    expect(result.source).toBe('legacy_top_level')
    expect(result.totals.input_tokens).toBe(100)
    expect(result.totals.total_tokens).toBe(300)
  })

  it('canonical with no source falls back to source: run_usage.json', async () => {
    const canonical = {
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'not_reported',
      breakdown_status: 'not_reported',
      totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported' },
    }
    const path = join(runDir, 'run_usage.json')
    writeFileSync(path, JSON.stringify(canonical))
    const result = await readCanonicalRunUsage(path)
    expect(result.source).toBe('run_usage.json')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/cost-tracker/tests/runUsageReader.test.mjs`

Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `runUsageReader.mjs`**

Create `lib/cost-tracker/runUsageReader.mjs`:

```js
// Pure I/O: single canonical reader for <runDir>/run_usage.json.
// Three input shapes are handled:
//   1. Canonical with `totals` and explicit `source` → pass through.
//   2. Canonical with `totals` and no `source`       → source defaults to 'run_usage.json'.
//   3. Legacy top-level (no `totals`)                → migrate fields into a totals object,
//                                                      mark source: 'legacy_top_level'.
// Returns null when the file is missing (caller handles).
import { readFile } from 'node:fs/promises'

const NUMERIC_FIELDS = [
  'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens',
  'total_tokens', 'tool_uses', 'duration_ms',
]

function legacyToCanonical(legacy) {
  const totals = { total_tokens_scope: 'legacy' }
  for (const f of NUMERIC_FIELDS) totals[f] = Number(legacy[f] ?? 0)
  return {
    requested: true,
    captured_keys: [],
    missing_keys: [],
    coverage_status: legacy.total_tokens > 0 ? 'partial' : 'not_reported',
    breakdown_status: 'total_only',
    totals,
    source: 'legacy_top_level',
  }
}

export async function readCanonicalRunUsage(absPath) {
  let raw
  try {
    raw = await readFile(absPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const parsed = JSON.parse(raw)
  if (!parsed.totals) return legacyToCanonical(parsed)
  const source = parsed.source || 'run_usage.json'
  return { ...parsed, source }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/cost-tracker/tests/runUsageReader.test.mjs`

Expected: PASS — all four tests.

- [ ] **Step 5: Commit**

```bash
git add lib/cost-tracker/runUsageReader.mjs lib/cost-tracker/tests/runUsageReader.test.mjs
git commit -m "feat(cost-tracker): add canonical run_usage.json reader with legacy migration (D4-b)"
```

---

### Task 8: D4-b — `buildRunUsageCapture` passes through `canonical.source`

**Files:**
- Modify: `lib/strategy-test/costRecordingCli.mjs:198-249` (`readCanonicalRunUsage`, `buildRunUsageCapture`, `renderRunUsageCaptureSection`)
- Test: Find or create `lib/strategy-test/tests/costRecordingCli.test.mjs`

**Why:** without this change, the new `subagent_aggregate` source written by Task 9's aggregator is silently dropped on the floor, and the cost report mislabels totals as native run-usage capture.

- [ ] **Step 1: Locate or create the costRecordingCli test file**

Run: `ls lib/strategy-test/tests/ 2>/dev/null || echo "MISSING"`

If `costRecordingCli.test.mjs` exists, append the new describe block. If absent, create the file with the imports below. Verify the path: tests live under `lib/strategy-test/tests/` per CLAUDE.md.

- [ ] **Step 2: Write the failing test**

Append to (or create) `lib/strategy-test/tests/costRecordingCli.test.mjs`:

```js
import { describe, it, expect } from 'vitest'

// buildRunUsageCapture is currently NOT exported. Step 4 below adds the export so
// this test can import it. If you cannot wait for Step 4, keep this test xit() for
// now and unskip it after Step 4 lands.
import { buildRunUsageCapture } from '../costRecordingCli.mjs'

describe('buildRunUsageCapture — D4-b source pass-through', () => {
  it('uses canonical.source verbatim for subagent_aggregate', () => {
    const canonical = {
      requested: true,
      captured_keys: ['stage_a'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      totals: { tool_uses: 3, duration_ms: 500 },
      source: 'subagent_aggregate',
    }
    const capture = buildRunUsageCapture(canonical)
    expect(capture.source).toBe('subagent_aggregate')
    expect(capture.captured).toBe(true)
    expect(capture.tool_uses).toBe(3)
  })

  it('uses canonical.source for legacy_top_level', () => {
    const canonical = {
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'partial',
      breakdown_status: 'total_only',
      totals: { tool_uses: 0, duration_ms: 0 },
      source: 'legacy_top_level',
    }
    const capture = buildRunUsageCapture(canonical)
    expect(capture.source).toBe('legacy_top_level')
  })

  it('falls back to run_usage.json when source is missing on canonical', () => {
    const canonical = {
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'not_reported',
      breakdown_status: 'not_reported',
      totals: { tool_uses: 0, duration_ms: 0 },
    }
    const capture = buildRunUsageCapture(canonical)
    expect(capture.source).toBe('run_usage.json')
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/costRecordingCli.test.mjs -t "D4-b source pass-through"`

Expected: FAIL — `buildRunUsageCapture` is not exported and currently hardcodes `'run_usage.json'`.

- [ ] **Step 4: Modify `buildRunUsageCapture` to pass `source` through, and export it**

In `lib/strategy-test/costRecordingCli.mjs`, replace lines 220-233:

```js
export function buildRunUsageCapture(canonical) {
  const captured = canonical.captured_keys.length > 0
  return {
    requested: Boolean(canonical.requested),
    captured,
    source: canonical.source || 'run_usage.json',
    captured_keys: [...canonical.captured_keys],
    missing_keys: [...canonical.missing_keys],
    coverage_status: canonical.coverage_status,
    breakdown_status: canonical.breakdown_status,
    tool_uses: Number(canonical.totals?.tool_uses ?? 0),
    duration_ms: Number(canonical.totals?.duration_ms ?? 0),
  }
}
```

- [ ] **Step 5: Update `renderRunUsageCaptureSection` to label rows by source**

Replace the body of `renderRunUsageCaptureSection` in `lib/strategy-test/costRecordingCli.mjs:235-250`:

```js
function runUsageHeading(source) {
  if (source === 'subagent_aggregate') return 'Run usage (subagent aggregate; orchestrator session not measured)'
  if (source === 'legacy_top_level') return 'Run usage (legacy shape)'
  return 'Run usage capture'
}

function renderRunUsageCaptureSection(capture) {
  if (!capture) return ''
  const lines = ['', `## ${runUsageHeading(capture.source)}`, '']
  if (capture.coverage_status === 'not_reported') {
    lines.push('Token totals not reported.')
  } else {
    const n = capture.captured_keys.length
    const m = n + capture.missing_keys.length
    if (capture.breakdown_status === 'total_only') {
      lines.push(`Exact total_tokens captured for ${n}/${m} usage keys; input/output breakdown not reported.`)
    } else if (capture.breakdown_status === 'exact_breakdown') {
      lines.push(`Exact input/output breakdown captured for ${n}/${m} usage keys.`)
    }
  }
  return `${lines.join('\n')}\n`
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/costRecordingCli.test.mjs`

Expected: PASS — three D4-b tests, plus all existing costRecordingCli tests still green.

- [ ] **Step 7: Commit**

```bash
git add lib/strategy-test/costRecordingCli.mjs lib/strategy-test/tests/costRecordingCli.test.mjs
git commit -m "fix(strategy-test): pass through canonical run_usage source instead of hardcoding (D4-b)"
```

---

### Task 9: D4-a — Build `runUsageAggregator.mjs`

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs`
- Test: Create `skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`

**Reuses:** `lib/cost-tracker/usageParser.parseAgentUsageBlock` (parses `## Usage` blocks) and `lib/cost-tracker/usageParser.collectUsageReportsWithFallback` (collects subagent reports). Do NOT reimplement parsing.

- [ ] **Step 1: Write failing unit tests with a fixture run dir**

Create `skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregateRunUsage } from '../lib/runUsageAggregator.mjs'

const usageBlock = (total, tools, dur) =>
  `Output...\n\n## Usage\n<usage>\ntotal_tokens: ${total}\ntool_uses: ${tools}\nduration_ms: ${dur}\n</usage>\n`

function writeManifest(runDir, name, requests) {
  const manifest = { requests }
  writeFileSync(join(runDir, `spawn_manifest_${name}.json`), JSON.stringify(manifest))
}

describe('runUsageAggregator', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sums totals from all subagent output files referenced by spawn manifests', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), usageBlock(200, 3, 2000))
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(300)
    expect(result.canonical.totals.tool_uses).toBe(8)
    expect(result.canonical.totals.duration_ms).toBe(3000)
    expect(result.canonical.source).toBe('subagent_aggregate')
    expect(result.canonical.captured_keys.sort()).toEqual(['agent-a', 'agent-b'])
    expect(result.canonical.missing_keys).toEqual([])
    expect(result.canonical.coverage_status).toBe('complete')
  })

  it('marks output files without a usage block as missing_keys, partial coverage', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), 'no usage block here\n')
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toEqual(['agent-a'])
    expect(result.canonical.missing_keys).toEqual(['agent-b'])
    expect(result.canonical.coverage_status).toBe('partial')
    expect(result.canonical.totals.total_tokens).toBe(100)
  })

  it('returns zero totals + not_reported when no spawn manifests exist', async () => {
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(0)
    expect(result.canonical.captured_keys).toEqual([])
    expect(result.canonical.coverage_status).toBe('not_reported')
    expect(result.canonical.source).toBe('subagent_aggregate')
  })

  it('falls back to standalone_result_<name>.json sidecar for standalone files', async () => {
    writeFileSync(join(runDir, 'standalone_result_fixture.json'),
      JSON.stringify({ tool_uses: 2, duration_ms: 500, total_tokens: 0 }))
    writeManifest(runDir, 'objects', [
      { openclaw: { agentName: 'qa-standalone-file-creator', args: { output_file: join(runDir, 'fixture.csv'), label: 'fixture' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.tool_uses).toBe(2)
    expect(result.canonical.totals.duration_ms).toBe(500)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`

Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `runUsageAggregator.mjs`**

Create `skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs`:

```js
// Pure-ish I/O: derive a canonical run_usage.json shape from per-subagent
// `## Usage` blocks already captured in agent output files. Used by Stage 8
// to produce honest run-level totals when the orchestrator session itself
// cannot self-report.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parseAgentUsageBlock } from '../../../../lib/cost-tracker/usageParser.mjs'
import { readJson } from '../../../../lib/json-io.mjs'

const SPAWN_MANIFEST_GLOB = /^spawn_manifest_.*\.json$/

function emptyTotals() {
  return {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    total_tokens_scope: 'subagent_aggregate',
  }
}

async function listSpawnManifestPaths(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(f => SPAWN_MANIFEST_GLOB.test(f)).map(f => join(runDir, f))
}

async function collectRequests(runDir) {
  const manifests = await listSpawnManifestPaths(runDir)
  const requests = []
  for (const path of manifests) {
    const manifest = await readJson(path, null)
    for (const r of manifest?.requests || []) {
      const args = r?.openclaw?.args
      if (!args?.output_file || !args?.label) continue
      requests.push({
        label: args.label,
        outputFile: args.output_file,
        agentName: r.openclaw?.agentName ?? null,
      })
    }
  }
  return requests
}

async function readUsageForRequest(req, runDir) {
  // Standalone file creator: usage lives in standalone_result_<base>.json sidecar.
  if (req.agentName === 'qa-standalone-file-creator') {
    const base = req.label.replace(/[^A-Za-z0-9._-]/g, '_')
    const sidecar = await readJson(join(runDir, `standalone_result_${base}.json`), null)
    if (!sidecar) return null
    return {
      total_tokens: Number(sidecar.total_tokens ?? 0),
      tool_uses: Number(sidecar.tool_uses ?? 0),
      duration_ms: Number(sidecar.duration_ms ?? 0),
    }
  }
  // Text-output subagent: parse `## Usage` block from output file.
  let raw
  try { raw = await readFile(req.outputFile, 'utf8') }
  catch { return null }
  return parseAgentUsageBlock(raw)
}

export async function aggregateRunUsage({ runDir }) {
  const requests = await collectRequests(runDir)
  const totals = emptyTotals()
  const capturedKeys = []
  const missingKeys = []
  for (const req of requests) {
    const tokens = await readUsageForRequest(req, runDir)
    if (!tokens) {
      missingKeys.push(req.label)
      continue
    }
    capturedKeys.push(req.label)
    totals.total_tokens += Number(tokens.total_tokens ?? 0)
    totals.tool_uses += Number(tokens.tool_uses ?? 0)
    totals.duration_ms += Number(tokens.duration_ms ?? 0)
  }
  const coverage_status = capturedKeys.length === 0
    ? 'not_reported'
    : missingKeys.length === 0 ? 'complete' : 'partial'
  return {
    canonical: {
      requested: true,
      captured_keys: capturedKeys.sort(),
      missing_keys: missingKeys.sort(),
      coverage_status,
      breakdown_status: capturedKeys.length === 0 ? 'not_reported' : 'total_only',
      totals,
      source: 'subagent_aggregate',
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs`

Expected: PASS — all four tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs skills/qa-browser-test/scripts/test/runUsageAggregator.test.mjs
git commit -m "feat(qa-browser-test): add subagent-aggregate run_usage aggregator (D4-a)"
```

---

### Task 10: D4-a — Wire aggregator into Stage 8 entry

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:946-1008` (`runFinalReport`)
- Test: Extend `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`:

```js
import { writeFileSync, readFileSync, existsSync } from 'node:fs'

describe('runStage — final_report — D4-a aggregator', () => {
  it('writes derived run_usage.json with source subagent_aggregate before dispatching the summarizer', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-aggr-'))
    try {
      setupReadyForFinalReport(runDir)
      // Seed run_usage.json with the zero shape (matches seedRunUsageFile output).
      writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
        requested: true, captured_keys: [], missing_keys: [],
        coverage_status: 'not_reported', breakdown_status: 'not_reported',
        totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported' },
      }))
      // Drop a spawn manifest + an output file with a `## Usage` block so the aggregator finds something to sum.
      writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
        requests: [{ openclaw: { args: { output_file: join(runDir, 'agent_a.md'), label: 'agent-a' } } }],
      }))
      writeFileSync(join(runDir, 'agent_a.md'),
        '## Usage\n<usage>\ntotal_tokens: 1234\ntool_uses: 7\nduration_ms: 9000\n</usage>\n')

      spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: 15000,
      })

      const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
      expect(usage.source).toBe('subagent_aggregate')
      expect(usage.totals.total_tokens).toBe(1234)
      expect(usage.captured_keys).toEqual(['agent-a'])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('skips aggregation when QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-aggr-skip-'))
    try {
      setupReadyForFinalReport(runDir)
      writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
        requested: true, captured_keys: [], missing_keys: [],
        coverage_status: 'not_reported', breakdown_status: 'not_reported',
        totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported' },
      }))
      writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
        requests: [{ openclaw: { args: { output_file: join(runDir, 'agent_a.md'), label: 'agent-a' } } }],
      }))
      writeFileSync(join(runDir, 'agent_a.md'),
        '## Usage\n<usage>\ntotal_tokens: 1234\ntool_uses: 7\nduration_ms: 9000\n</usage>\n')

      spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1', QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE: '1' },
        encoding: 'utf8', timeout: 15000,
      })
      const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
      expect(usage.totals.total_tokens).toBe(0)
      expect(usage.source).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs -t "D4-a aggregator"`

Expected: FAIL — Stage 8 does not yet write derived totals.

- [ ] **Step 3: Wire the aggregator into `runFinalReport`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`, add the import near the others (around line 39):

```js
import { aggregateRunUsage } from './runUsageAggregator.mjs'
```

And add a helper near the bottom of the file (or just above `runFinalReport`):

```js
async function maybeWriteDerivedRunUsage(runDir) {
  if (process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE === '1') return
  const { canonical } = await aggregateRunUsage({ runDir })
  await writeJson(join(runDir, 'run_usage.json'), canonical)
}
```

In `runFinalReport` (line 946), insert a call BEFORE the resume-completion check at line 953:

```js
async function runFinalReport(state, opts) {
  const { task, run } = state
  const stage = task.stages.final_report
  if (stage?.status === 'completed') return state

  await maybeWriteDerivedRunUsage(opts.runDir)

  const reportPath = join(opts.runDir, 'final_report.md')
  // ... rest unchanged
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`

Expected: PASS — both new D4-a tests, plus the two existing tests still green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs
git commit -m "feat(qa-browser-test): derive run_usage.json from subagent aggregate at Stage 8 (D4-a)"
```

---

### Task 11: SKILL.md — Rewrite Cost Tracking section to reflect honest source

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md:211-234`

- [ ] **Step 1: Rewrite the Cost Tracking section**

Replace lines 211-234 of `skills/qa-browser-test/SKILL.md`:

```markdown
## Cost Tracking

qa-browser-test reuses `lib/cost-tracker/` infrastructure end-to-end. Three artefacts
participate:

**Stage events (`<runDir>/events.jsonl`)** — `beginStage` / `finishStage` append
`buildStartEvent` / `buildEndEvent` records. Idempotent: duplicate
`(kind, stage, attempt[, id])` lines are skipped on resume. Per-scenario
`scenario_start`/`scenario_end` events and per-resume `progress` checkpoints
share the `(stage, attempt)` triplet but key uniquely on their `id` field
(scenario id or resume_count).

**Subagent usage (per-stage agent output files)** — every text-output subagent prompt has
`USAGE_REPORTING_INSTRUCTION` appended; the agent writes a `## Usage` block in its primary
output. Standalone file creators rely on their sidecar `standalone_result_<name>.json`.

**Derived run usage (`<runDir>/run_usage.json`)** — seeded at Stage 1 by
`seedRunUsageFile`. At Stage 8 entry, `runUsageAggregator.aggregateRunUsage` reads each
spawn manifest's referenced output file, parses the `## Usage` block via
`lib/cost-tracker/usageParser.parseAgentUsageBlock`, and overwrites `run_usage.json`
with `source: "subagent_aggregate"` and the summed totals. The orchestrator session's own
Claude Code usage is not measured by this skill — the file is honest about that. Set
`QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1` to skip aggregation and leave the seed in place.

Stage 8 (`qa-run-summarizer`) reads all three plus the strategy-test
`<strategyTestRunDir>/cost_report.json`, calls `collectUsageReportsWithFallback` and
`aggregateEvents`, and writes the `## Cost Summary` section of `final_report.md`. Do NOT
re-implement the parser or aggregator — both live in `lib/cost-tracker/`.
```

- [ ] **Step 2: Verify the SKILL.md line-count test still passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs`

Expected: PASS — the section rewrite is roughly the same length; if the assertion has a strict line count, re-tune the new text to fit.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): document subagent-aggregate run_usage.json source"
```

---

### Task 12: Final regression sweep

- [ ] **Step 1: Run the full skill test suite**

Run: `npx vitest run skills/qa-browser-test/`

Expected: PASS — all tests green, including the new D0–D4 tests added in Tasks 1–10.

- [ ] **Step 2: Run cost-tracker and strategy-test test suites**

Run: `npx vitest run lib/cost-tracker/ lib/strategy-test/`

Expected: PASS.

- [ ] **Step 3: Smoke-test by tailing a real BCFR-3695-style fixture**

Use the artefacts under `output/qa-browser-test/BCFR-3695/` to manually verify:
- `events.jsonl` contains a non-zero duration between the `start::object_creation::1` and `end::object_creation::1` events when the run is replayed (or use `node skills/qa-browser-test/scripts/lib/runStage.mjs --status <runDir>`).
- `run_usage.json` has `source: "subagent_aggregate"` after Stage 8 runs.

This is a manual confirmation step — no test expected to fail. Report the findings in the PR description.

---

## Out of scope / open follow-ups

- `bin/strategy-test-run finalize` partial-run support (called out in the spec as a future strategy-test plan, not this one).
- Stage 5 per-object `progress` events (spec explicitly decides against — already trackable via `objects_to_create.json.created`).
- Aggregator opt-in for the new `scenario_start` / `scenario_end` event kinds in `lib/cost-tracker/aggregateEvents` — the events are written today and ignored by current readers; a future cost-tracker update can opt in without re-parsing legacy logs.
