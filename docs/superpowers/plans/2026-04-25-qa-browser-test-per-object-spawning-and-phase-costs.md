# qa-browser-test — Per-Object Stage 5 Spawning + Phase-Level Cost Tracking — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Stage 5 dispatch one `qa-object-creator` subagent per uncreated strategy object (sequentially) with verified bookkeeping, surface phase-level cost data for every stage by reusing `lib/cost-tracker/`, and consolidate `reference/stages.md` into SKILL.md.

**Architecture:** Reuse the existing `lib/cost-tracker/` primitives end-to-end — `USAGE_REPORTING_INSTRUCTION`, `buildStartEvent` / `buildEndEvent`, `aggregateEvents`, `collectUsageReportsWithFallback`. Add a thin `eventsLogger.mjs` that lifts the JSONL append pattern out of `costRecordingCli.mjs`, wire it into `workflowState.beginStage` / `finishStage`. Build a per-object Stage 5 manifest builder mirroring the existing `standaloneFileCreatorBuilder.mjs` shape. Update `finalReportBuilder.mjs` to thread the new cost-input paths into `qa-run-summarizer`'s prompt.

**Tech Stack:** Node 22 ESM, vitest, native `fs`/`fs/promises`, the existing repo conventions in `lib/cost-tracker/` and `lib/strategy-test/`.

**Spec:** [docs/superpowers/specs/2026-04-25-qa-browser-test-per-object-spawning-and-phase-costs-design.md](../specs/2026-04-25-qa-browser-test-per-object-spawning-and-phase-costs-design.md)

---

## File Structure

**New files:**
- `skills/qa-browser-test/scripts/lib/eventsLogger.mjs` — idempotent JSONL writer for stage start/end events
- `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`
- `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs` — Stage 5 per-object prompt + manifest entry builder
- `skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`
- `skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs` — line-count assertion (200–300)
- `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs` — lint that the `## Usage` clause is present in `qa-object-creator.agent.md`

**Modified files:**
- `skills/qa-browser-test/scripts/lib/workflowState.mjs` — `beginStage` / `finishStage` append events
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — Stage 1 seeds `run_usage.json`; Stage 5 emits per-object entries; Stage 8 passes new args
- `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` — accept and embed new cost-input paths in the prompt
- `skills/qa-browser-test/SKILL.md` — absorb `reference/stages.md`, add Cost Tracking section
- `skills/qa-browser-test/scripts/test/workflowState.test.mjs` — assert events.jsonl is appended (idempotently)
- `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs` — assert new prompt fields render
- `.claude/agents/qa-object-creator.agent.md` — add `## Usage` clause + `objects_to_create_path` doc + final-action requirement
- `.claude/agents/qa-dep-classifier.agent.md` — document `creation_profile` field
- `.claude/agents/qa-run-summarizer.agent.md` — add new inputs + Cost Summary template
- `.claude/agents/improvement-suggester.agent.md` — add `<runDir>/cost_report.json` input
- `.claude/agents/qa-scenario-executor.agent.md` — add `started_at` / `completed_at` to schema
- `.claude/agents/qa-standalone-file-creator.agent.md` — note timestamps in result-file output

**Deleted files:**
- `skills/qa-browser-test/reference/stages.md` — content absorbed into SKILL.md

---

## Phase A — Cost-Tracking Primitives

### Task 1: `eventsLogger.mjs` — idempotent JSONL append

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/eventsLogger.mjs`
- Test: `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`

The logger appends `start` / `end` events from `lib/cost-tracker/index.mjs` to `<runDir>/events.jsonl`. It is idempotent: a duplicate event for the same `(stage, attempt, kind)` is skipped so repeated `--resume` calls do not bloat the file.

- [ ] **Step 1: Write the failing test**

```js
// skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendStartEvent, appendEndEvent, readEvents } from '../lib/eventsLogger.mjs'

describe('eventsLogger', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appendStartEvent creates events.jsonl with one line', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    const raw = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(raw.trim().split('\n')).toHaveLength(1)
    const event = JSON.parse(raw.trim().split('\n')[0])
    expect(event).toEqual({ kind: 'start', stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
  })

  it('appendEndEvent appends after start', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:01.500Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.kind)).toEqual(['start', 'end'])
  })

  it('is idempotent — duplicate (stage, attempt, kind) is skipped', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:05.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-04-25T08:00:00.000Z')
  })

  it('allows distinct attempts for the same stage', async () => {
    await appendStartEvent(runDir, { stage: 'review', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'review', attempt: 1, timestamp: '2026-04-25T08:00:05.000Z' })
    await appendStartEvent(runDir, { stage: 'review', attempt: 2, timestamp: '2026-04-25T08:01:00.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(3)
  })

  it('readEvents returns [] when events.jsonl is missing', async () => {
    const events = await readEvents(runDir)
    expect(events).toEqual([])
  })

  it('readEvents skips malformed lines (defensive)', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    const path = join(runDir, 'events.jsonl')
    const raw = readFileSync(path, 'utf8')
    require('node:fs').writeFileSync(path, raw + 'not-json\n', 'utf8')
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
```
Expected: FAIL — module `../lib/eventsLogger.mjs` not found.

- [ ] **Step 3: Implement `eventsLogger.mjs`**

```js
// skills/qa-browser-test/scripts/lib/eventsLogger.mjs
// I/O boundary: append stage start/end events as JSONL into <runDir>/events.jsonl.
// Idempotent — duplicate (stage, attempt, kind) is skipped so resume cycles don't
// inflate the events stream. Schema matches lib/cost-tracker buildStart/EndEvent output.

import { appendFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent } from '../../../../lib/cost-tracker/index.mjs'

const EVENTS_FILE = 'events.jsonl'

export async function readEvents(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, EVENTS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const out = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip malformed */ }
  }
  return out
}

function eventKey(event) {
  return `${event.stage}::${event.attempt || 1}::${event.kind}`
}

async function appendIfNew(runDir, event) {
  const existing = await readEvents(runDir)
  const key = eventKey(event)
  if (existing.some(e => eventKey(e) === key)) return false
  await appendFile(join(runDir, EVENTS_FILE), `${JSON.stringify(event)}\n`, 'utf8')
  return true
}

export async function appendStartEvent(runDir, { stage, attempt = 1, timestamp }) {
  const event = buildStartEvent({ stage, attempt, timestamp })
  return appendIfNew(runDir, event)
}

export async function appendEndEvent(runDir, { stage, attempt = 1, timestamp }) {
  const event = buildEndEvent({ stage, attempt, timestamp })
  return appendIfNew(runDir, event)
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
```
Expected: PASS — all 6 cases.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/eventsLogger.mjs skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
git commit -m "feat(qa-browser-test): add eventsLogger for idempotent stage event JSONL"
```

---

### Task 2: Wire `eventsLogger` into `workflowState.beginStage` / `finishStage`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs:171` (`beginStage`) and `:188` (`finishStage`)
- Test: `skills/qa-browser-test/scripts/test/workflowState.test.mjs` (extend existing)

The pure functions stay pure for their state-shape mutations; the side effect (JSONL append) is delegated to a new I/O wrapper exported alongside them. `runStage.mjs` already calls `beginStage` / `finishStage` from inside async stage functions where awaiting an event write is fine.

**Approach:** add two new exported async wrappers `beginStageWithEvent` / `finishStageWithEvent` that call the pure function, then await `appendStartEvent` / `appendEndEvent`. `runStage.mjs` migrates call sites to use the new wrappers; the original pure functions remain (used by other tests and pure callers).

- [ ] **Step 1: Write the failing test**

Add to `skills/qa-browser-test/scripts/test/workflowState.test.mjs` after the existing `finishStage` describe block:

```js
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as pjoin } from 'node:path'
import {
  beginStageWithEvent,
  finishStageWithEvent,
} from '../lib/workflowState.mjs'

describe('beginStageWithEvent / finishStageWithEvent', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(pjoin(tmpdir(), 'qabt-ws-events-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('beginStageWithEvent appends a start event to events.jsonl', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    const raw = readFileSync(pjoin(runDir, 'events.jsonl'), 'utf8')
    expect(raw).toContain('"kind":"start"')
    expect(raw).toContain('"stage":"init"')
  })

  it('finishStageWithEvent appends an end event', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    await finishStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    const lines = readFileSync(pjoin(runDir, 'events.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]).kind).toBe('start')
    expect(JSON.parse(lines[1]).kind).toBe('end')
  })

  it('is idempotent across re-invocation (resume scenario)', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    const lines = readFileSync(pjoin(runDir, 'events.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(1)
  })

  it('returns the same shape as the pure beginStage/finishStage', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1, run: r1 } = await beginStageWithEvent(task, run, 'init', { runDir })
    expect(t1.stages.init.status).toBe('in_progress')
    expect(r1.last_active_stage).toBe('init')
    const { task: t2, run: r2 } = await finishStageWithEvent(t1, r1, 'init', { runDir })
    expect(t2.stages.init.status).toBe('completed')
    expect(r2.init_completed_at).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs
```
Expected: 4 new test cases FAIL — `beginStageWithEvent` / `finishStageWithEvent` not exported.

- [ ] **Step 3: Add the wrappers in `workflowState.mjs`**

Insert immediately after the existing `finishStage` export (around line 212):

```js
// I/O wrappers — call the pure function, then append the corresponding event.
// Use these from runStage.mjs so events.jsonl tracks every stage transition.

import { appendStartEvent, appendEndEvent } from './eventsLogger.mjs'

export async function beginStageWithEvent(task, run, stageKey, { runDir, attempt = 1 } = {}) {
  const result = beginStage(task, run, stageKey)
  if (runDir) {
    await appendStartEvent(runDir, {
      stage: stageKey,
      attempt,
      timestamp: result.task.stages[stageKey].started_at,
    })
  }
  return result
}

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

Make sure the existing `import` block at the top of `workflowState.mjs` already pulls `nowIso` from `../../../../lib/json-io.mjs` — it does (line 17).

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs
```
Expected: PASS — all old tests + the 4 new ones.

- [ ] **Step 5: Migrate `runStage.mjs` call sites to the new wrappers**

Use `grep -n "beginStage\|finishStage" skills/qa-browser-test/scripts/lib/runStage.mjs` to find each call. For each call:
- Add the `import { beginStageWithEvent, finishStageWithEvent } from './workflowState.mjs'` line at the top of `runStage.mjs` (alongside existing workflowState imports).
- Replace `beginStage(task, run, 'X')` with `await beginStageWithEvent(task, run, 'X', { runDir: opts.runDir })`.
- Replace `finishStage(task, run, 'X', opts)` with `await finishStageWithEvent(task, run, 'X', { runDir: opts.runDir, ...opts })`.
- For stages that compute `attempt` from `spawn_history`, pass `attempt: <count>` so the events.jsonl key includes it. Otherwise default `attempt: 1` is fine.

Run the full qa-browser-test test suite to confirm no regressions:
```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test
```
Expected: PASS — all stages keep working; events.jsonl now appears in test fixtures' run dirs.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/workflowState.test.mjs
git commit -m "feat(qa-browser-test): wire eventsLogger into begin/finishStage call sites"
```

---

### Task 3: Wire `seedRunUsageFile` into Stage 1 (`runInit`)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:111` (`runInit`)
- Test: `skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs` (extend existing)

`seedRunUsageFile` already exists in `lib/strategy-test/usageCapture.mjs:31`. Import it directly — no factoring required (the spec lists factoring as optional).

- [ ] **Step 1: Write the failing test**

Add to `skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs` (or create a new test if the file is unwieldy):

```js
it('runInit seeds run_usage.json with canonical shape', async () => {
  // arrange — same fixture as the existing init test
  const runDir = mkdtempSync(join(tmpdir(), 'qabt-init-usage-'))
  // ... reuse the existing init scaffolding (qaPlanPath, envs, stCli stub) ...

  await runInit({ task: baselineTask, run: baselineRun }, { runDir, qaPlan: qaPlanPath })

  const usagePath = join(runDir, 'run_usage.json')
  expect(existsSync(usagePath)).toBe(true)
  const parsed = JSON.parse(readFileSync(usagePath, 'utf8'))
  expect(parsed).toMatchObject({
    requested: true,
    captured_keys: [],
    missing_keys: [],
    coverage_status: 'not_reported',
    breakdown_status: 'not_reported',
    totals: expect.objectContaining({
      input_tokens: 0,
      output_tokens: 0,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: 0,
    }),
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
```
Expected: FAIL — `run_usage.json` does not exist after init.

- [ ] **Step 3: Add the seed call to `runInit`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs` near the top of the file, add the import:

```js
import { seedRunUsageFile } from '../../../../lib/strategy-test/usageCapture.mjs'
```

Inside `runInit`, after the existing `mkdir(join(opts.runDir, 'test-data'), { recursive: true })` line and before the `strategy-test-run begin` spawn (around line 134-135), add:

```js
await seedRunUsageFile(opts.runDir)
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
git commit -m "feat(qa-browser-test): seed run_usage.json during Stage 1 init"
```

---

## Phase B — Stage 5 Per-Object Spawning

### Task 4: `objectCreatorBuilder.mjs` — per-object prompt + manifest entry

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`

Mirrors the shape of `standaloneFileCreatorBuilder.mjs` but appends `USAGE_REPORTING_INSTRUCTION` (standalone files intentionally don't — see existing test at `standaloneFileCreatorBuilder.test.mjs:107`).

- [ ] **Step 1: Write the failing test**

```js
// skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
import { describe, it, expect } from 'vitest'
import {
  buildObjectCreatorPrompt,
  buildObjectCreatorRequest,
} from '../lib/objectCreatorBuilder.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

const sampleObj = {
  name: 'QA-PromptN-FivePrompt-Dashboard',
  object_type: 'dashboard',
  target_location: '/Shared Reports/BCFR-3695/',
  when_to_use: 'Five-prompt dossier with auto-text tokens.',
  creation_steps: 'Create a dossier with five distinct element prompts.',
  scenarios: ['e2e-all-prompts-full-access'],
  creation_profile: 'admin-shared',
  env_info: {
    role: 'library',
    project: 'MicroStrategy Tutorial',
    target_path: 'Shared Reports/_strategy-test/BCFR-3695',
    url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
    username: 'mstr1',
    password: '123456',
    supporting_objects: [],
  },
}

const opts = { strategyTestRunDir: '/tmp/strategy-test/runs/R1' }

describe('buildObjectCreatorPrompt', () => {
  it('includes the object name, type, creation_steps, and target location', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('QA-PromptN-FivePrompt-Dashboard')
    expect(prompt).toContain('dashboard')
    expect(prompt).toContain('Create a dossier with five distinct element prompts.')
    expect(prompt).toContain('/Shared Reports/BCFR-3695/')
  })

  it('includes the absolute objects_to_create_path so bookkeeping has a target', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('/tmp/runs/R1/objects_to_create.json')
  })

  it('includes the absolute output_file path so the agent writes object_result_<name>.json', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('/tmp/runs/R1/object_result_QA-PromptN-FivePrompt-Dashboard.json')
  })

  it('appends USAGE_REPORTING_INSTRUCTION at the end of the prompt', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    expect(prompt.trimEnd().endsWith(USAGE_REPORTING_INSTRUCTION.trimEnd())).toBe(true)
  })

  it('embeds env_info JSON-encoded so the agent gets URL/credentials inline', () => {
    const prompt = buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts)
    expect(prompt).toContain('mstr1')
    expect(prompt).toContain('https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary')
  })

  it('throws when strategyTestRunDir is not provided', () => {
    expect(() => buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', {})).toThrow(/strategyTestRunDir is required/)
  })
})

describe('buildObjectCreatorRequest', () => {
  it('returns an openclaw entry with agentName qa-object-creator', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.agentName).toBe('qa-object-creator')
  })

  it('uses object_result_<name>.json as the output_file', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.args.output_file).toBe('/tmp/runs/R1/object_result_QA-PromptN-FivePrompt-Dashboard.json')
  })

  it('uses output_format json so the orchestrator parses the sentinel file', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.args.output_format).toBe('json')
  })

  it('embeds the prompt in args.task verbatim', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 0, opts)
    expect(entry.openclaw.args.task).toBe(buildObjectCreatorPrompt(sampleObj, '/tmp/runs/R1', opts))
  })

  it('includes a label that identifies the object', () => {
    const entry = buildObjectCreatorRequest(sampleObj, '/tmp/runs/R1', 4, opts)
    expect(entry.openclaw.args.label).toBe('create-object-5-QA-PromptN-FivePrompt-Dashboard')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `objectCreatorBuilder.mjs`**

```js
// skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs
// Pure: build the prompt and openclaw manifest entry for one qa-object-creator subagent.
//
// Stage 5 calls buildObjectCreatorRequest once per uncreated strategy_object in
// objects_to_create.json. The orchestrator dispatches them sequentially so the JSON
// bookkeeping is race-free and later objects can reference earlier objects' GUIDs.

import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildObjectCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const objectsToCreatePath = join(runDir, 'objects_to_create.json')
  const outputFile = join(runDir, `object_result_${obj.name}.json`)
  const envInfoJson = JSON.stringify(obj.env_info || {}, null, 2)

  const baseTask = `You are a QA strategy-object creator.

${preamble}

## Object to create

**Name:** ${obj.name}
**Type:** ${obj.object_type}
**Target location:** ${obj.target_location}
**Purpose:** ${obj.when_to_use || 'Required for test execution.'}
**Scenarios that consume it:** ${(obj.scenarios || []).join(', ') || '(none listed)'}

## Creation steps

${obj.creation_steps}

## Environment

\`\`\`json
${envInfoJson}
\`\`\`

## Bookkeeping target

After successfully creating the object, update \`objects_to_create.json\` at:
${objectsToCreatePath}

Flip \`created: true\` and populate the \`env_info\` for "${obj.name}" — use the
node script in your agent definition (qa-object-creator.agent.md). Do this BEFORE
writing your final-action sentinel file.

## Final action (REQUIRED — orchestrator's completion sentinel)

Write the following file to signal completion:
${outputFile}

Schema:
\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "created" | "failed",
  "env_info": { "object_id": "...", "location": "..." },
  "screenshots": ["screenshots/...png"],
  "notes": "<any blockers or alternative approaches>",
  "started_at": "<ISO-8601 when you started>",
  "completed_at": "<ISO-8601 when you finished>"
}
\`\`\`

The orchestrator polls for this file before dispatching the next object.

`

  return `${baseTask}\n${USAGE_REPORTING_INSTRUCTION}\n`
}

export function buildObjectCreatorRequest(obj, runDir, index, opts = {}) {
  const prompt = buildObjectCreatorPrompt(obj, runDir, opts)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `create-object-${index + 1}-${obj.name}`,
        task: prompt,
        output_file: join(runDir, `object_result_${obj.name}.json`),
        output_format: 'json',
      },
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
```
Expected: PASS — all 11 cases.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
git commit -m "feat(qa-browser-test): add objectCreatorBuilder for per-object Stage 5 spawning"
```

---

### Task 5: Update Stage 5 (`runObjectCreation`) to emit per-object entries

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:594-701` (`runObjectCreation`)
- Test: `skills/qa-browser-test/scripts/test/runStageDependencyClassification.test.mjs` or a new `runStageObjectCreationManifest.test.mjs` (to keep the file focused)

The new manifest emits one entry per pending standalone file (unchanged) AND one entry per pending strategy object using `buildObjectCreatorRequest`. Both arrays are unified under a single `requests` field so the orchestrator dispatches them all sequentially.

- [ ] **Step 1: Write the failing test**

```js
// skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
//
// Calls runObjectCreation(state, opts) directly (it's exported at runStage.mjs:594).
// Catches the SpawnSignal Error thrown by spawnSignal() — `e.message === 'spawn'`
// and `e.manifestPath` carries the emitted manifest path.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runObjectCreation } from '../lib/runStage.mjs'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

function buildState(runDir, overrides = {}) {
  const task = defaultTask('R1', '/p.md', null, {})
  // mark all stages prior to object_creation completed so the handler proceeds
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval']) {
    task.stages[k] = { ...task.stages[k], status: 'completed' }
  }
  const run = defaultRun('R1')
  run.strategy_test_run_dir = '/tmp/strategy-test/runs/R1'
  // state shape mirrors loadState's return: { taskPath, runPath, task, run }
  return {
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    task: { ...task, ...overrides.task },
    run: { ...run, ...overrides.run },
  }
}

async function captureManifest(state, runDir) {
  try {
    await runObjectCreation(state, { runDir })
  } catch (e) {
    if (e?.message === 'spawn' && e.manifestPath) return e.manifestPath
    throw e
  }
  return null
}

describe('Stage 5 (object_creation) — per-object manifest', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits one openclaw entry per uncreated strategy_object (sequential dispatch)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], created: false, env_info: { role: 'library' } },
        { name: 'Obj-B', object_type: 'report',    creation_steps: 'B', scenarios: ['s2'], created: false, env_info: { role: 'library' } },
        { name: 'Obj-C', object_type: 'dashboard', creation_steps: 'C', scenarios: ['s3'], created: true,  env_info: { role: 'library' } },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    expect(manifestPath).toContain('spawn_manifest_objects.json')

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const objectEntries = (manifest.requests || []).filter(r => r.openclaw?.agentName === 'qa-object-creator')
    expect(objectEntries.map(e => e.openclaw.args.label)).toEqual([
      'create-object-1-Obj-A',
      'create-object-2-Obj-B',
    ])
    // Obj-C (created:true) must be skipped — never appears in any request
    const requestLabels = manifest.requests.map(r => r.openclaw.args.label).join('|')
    expect(requestLabels).not.toContain('Obj-C')
  })

  it('each strategy_object entry includes USAGE_REPORTING_INSTRUCTION', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], created: false, env_info: {} },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const obj = manifest.requests.find(r => r.openclaw.agentName === 'qa-object-creator')
    expect(obj.openclaw.args.task).toContain('## Usage reporting (REQUIRED)')
  })

  it('also emits standalone_file entries WITHOUT the usage instruction', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [
        { name: 'fixture.csv', target_path: 'test-data/fixture.csv', format: 'csv', creation_spec: { columns: ['a'], rows: [['1']] }, scenarios: ['s1'], created: false },
      ],
      strategy_objects: [],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const fileEntry = manifest.requests.find(r => r.openclaw.agentName === 'qa-standalone-file-creator')
    expect(fileEntry).toBeDefined()
    expect(fileEntry.openclaw.args.task).not.toContain('## Usage reporting (REQUIRED)')
  })

  it('skips the stage cleanly when nothing is pending', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [{ name: 'x.csv', created: true, target_path: 't', format: 'csv', creation_spec: {}, scenarios: [] }],
      strategy_objects: [{ name: 'Y', created: true, object_type: 'dashboard', creation_steps: '', scenarios: [], env_info: {} }],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('skipped')
    expect(result.task.stages.object_creation.skipped_reason).toMatch(/no pending/i)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
```
Expected: 3 of 4 cases FAIL — current Stage 5 emits a batched manifest with `pending_strategy_objects` rather than per-object `requests` entries. The "skips cleanly" case may pass.

- [ ] **Step 3: Update `runObjectCreation` to emit per-object entries**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`:

Add the import near the existing `buildStandaloneFileCreatorRequest` import:
```js
import { buildObjectCreatorRequest } from './objectCreatorBuilder.mjs'
```

Replace the manifest construction block (lines ~649–678) with:

```js
const standaloneRequests = standaloneFiles.map(
  (f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, { strategyTestRunDir })
)
const objectRequests = strategyObjects.map(
  (o, i) => buildObjectCreatorRequest(o, opts.runDir, i, { strategyTestRunDir })
)

const orchestratorPreamble = buildPreamble({ runDir: strategyTestRunDir })

const manifest = {
  orchestrator_preamble: orchestratorPreamble,
  // requests is the unified, sequential dispatch list — one entry per uncreated item.
  // standalone files first (parallel-safe), then strategy objects (must be sequential
  // for JSON bookkeeping and inter-object GUID references).
  requests: [...standaloneRequests, ...objectRequests],
  objects_to_create_path: join(opts.runDir, 'objects_to_create.json'),
  test_progress_md_path: join(opts.runDir, 'test_progress.md'),
  // Retained for backward compat with any tooling that still inspects the legacy fields.
  pending_standalone_files: standaloneFiles.map(f => ({
    name: f.name, target_path: f.target_path, format: f.format,
    creation_spec: f.creation_spec, when_to_use: f.when_to_use, scenarios: f.scenarios,
  })),
  pending_strategy_objects: strategyObjects.map(o => ({
    name: o.name, object_type: o.object_type, target_location: o.target_location,
    when_to_use: o.when_to_use, creation_steps: o.creation_steps, scenarios: o.scenarios,
  })),
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
```
Expected: PASS — all 4 cases.

Also run the full suite to catch regressions:
```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
git commit -m "feat(qa-browser-test): Stage 5 emits one qa-object-creator entry per object"
```

---

## Phase C — Stage 8 Cost Merger Inputs

### Task 6: Thread cost-input paths through `finalReportBuilder.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs` (extend existing)

The summarizer prompt now lists four cost-related input paths so `qa-run-summarizer` can call `collectUsageReportsWithFallback` + `aggregateEvents` against them.

- [ ] **Step 1: Write the failing test**

Add to `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`:

```js
describe('buildFinalReportPrompt — cost-tracking inputs', () => {
  const baseArgs = {
    runId: 'R1', runDir: '/tmp/runs/R1', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/tmp/runs/R1/final_report.md',
    strategyTestRunDir: '/tmp/strategy-test/runs/R1',
  }

  it('includes phase_events_path pointing at events.jsonl', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/runs/R1/events.jsonl')
  })

  it('includes run_usage_path pointing at run_usage.json', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/runs/R1/run_usage.json')
  })

  it('includes strategy_test_cost_report_path under the strategy-test run dir', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/strategy-test/runs/R1/cost_report.json')
  })

  it('lists per-stage candidate output files for usage parsing', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('test_progress.md')
    expect(prompt).toContain('review_result.md')
  })

  it('instructs the agent to call collectUsageReportsWithFallback + aggregateEvents', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toMatch(/collectUsageReportsWithFallback/)
    expect(prompt).toMatch(/aggregateEvents/)
  })

  it('requires a Cost Summary section in the report template', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('## Cost Summary')
  })

  it('still works when costReportAvailable is false (graceful degradation)', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, costReportAvailable: false })
    expect(prompt).toContain('cost_report.json unavailable')
    expect(prompt).toContain('## Cost Summary')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs
```
Expected: 7 new cases FAIL.

- [ ] **Step 3: Update `buildFinalReportPrompt`**

Replace the body of `buildFinalReportPrompt` in `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`:

```js
import { join } from 'node:path'

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, outputFile, strategyTestRunDir, costReportAvailable = true,
}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildFinalReportPrompt: strategyTestRunDir is required')
  }
  const counts = `Total: ${summary.total}\nPass: ${summary.pass}\nFail: ${summary.fail}\nBlocked: ${summary.blocked}`
  const perScenarioRows = scenarioResults
    .map(r => {
      const obsList = (r.observations || []).map(o => `    - ${o}`).join('\n')
      const lessons = (r.lessons_out || [])
        .map(l => typeof l === 'string' ? `    - ${l}` : `    - ${l.summary || ''}`)
        .join('\n')
      return [
        `### ${r.scenario_id} — ${r.status.toUpperCase()} (${r.steps_pass}/${r.steps_total} steps)`,
        r.knowledge_required ? `  - Knowledge required: ${r.knowledge_required}` : '',
        obsList ? `  - Observations:\n${obsList}` : '',
        lessons ? `  - Lessons:\n${lessons}` : '',
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')

  const phaseEventsPath = join(runDir, 'events.jsonl')
  const runUsagePath = join(runDir, 'run_usage.json')
  const strategyTestCostReport = join(strategyTestRunDir, 'cost_report.json')
  const costAvailNote = costReportAvailable
    ? `- \`${strategyTestCostReport}\` — strategy-test consolidated cost / finding report\n- \`${join(strategyTestRunDir, 'cost_report.md')}\` — human-readable strategy-test summary`
    : `- (strategy-test \`cost_report.json\` unavailable — knowledge_save was skipped)`

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk)

- \`task.json\` and \`run.json\` under ${runDir} — workflow state and run metadata
- \`scenario_result_scenario-NN.json\` (one per scenario) under ${runDir}
- \`screenshots/<scenario-id>/\` under ${runDir} — referenceable screenshots
${costAvailNote}

## Cost-tracking inputs (use lib/cost-tracker primitives — do NOT re-implement)

- \`${phaseEventsPath}\` — JSONL stage start/end events
- \`${runUsagePath}\` — orchestrator session-level usage (may be in seed state)
- Per-stage agent output candidates for \`collectUsageReportsWithFallback\`:
  - dependency_classification: \`objects_to_create.json\`
  - test_plan: \`test_progress.md\`
  - review: \`review_result.md\`
  - final_report: \`final_report.md\`
- Strategy-test run-level: \`${strategyTestCostReport}\`

Use \`collectUsageReportsWithFallback\` from \`lib/cost-tracker/usageParser.mjs\`
and \`aggregateEvents\` from \`lib/cost-tracker/index.mjs\` to compute per-stage
totals. Render the result in the \`## Cost Summary\` section.

## Required output (write to ${outputFile} via the Write tool)

# QA Run Report — ${runId}

## Summary
- ${counts.split('\n').join('\n- ')}
- Duration: <minutes>
- Test environment: <library URL from environment.json>

## Pass / Fail / Blocked Matrix
(one row per scenario)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

## Cost Summary
(table: stage | attempt | duration | input_tok | output_tok | cache_read |
 cache_creation | total | source. If a row has no usage data, render "—" for
 the token columns and "not_reported" for source. If \`run_usage.json\` is in
 seed state, omit the run-level row but still render per-stage rows. If
 strategy-test cost_report.json is missing, omit the strategy-test row.)

## Aggregated Product Findings
(group findings from cost_report.json (if available) plus per-scenario observations into 3-7 top-level findings; deduplicate)

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)

## Per-scenario raw input (use as ground truth)

${perScenarioRows}

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Group failures by root cause where they share one.
- Cite screenshot paths as relative paths.
- Keep section bodies concise (~3-6 lines each).
- Do not hallucinate metadata — read the inputs.
`
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs
```
Expected: PASS — all old tests + the 7 new cases.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs
git commit -m "feat(qa-browser-test): thread cost-tracking inputs into final report prompt"
```

---

### Task 7: No further wiring needed in `runFinalReport`

The `runFinalReport` function (`runStage.mjs:933`) already calls `buildFinalReportPrompt` with `runDir` and `strategyTestRunDir`. Task 6 added all the new fields inline — no additional changes are needed in Stage 8 itself.

- [ ] **Step 1: Manually verify `runFinalReport` doesn't need changes**

```bash
grep -n "buildFinalReportPrompt" skills/qa-browser-test/scripts/lib/runStage.mjs
```
Expected: one call site at line ~972 already passing `runDir` and `strategyTestRunDir`. No code change.

- [ ] **Step 2: Run integration test**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs
```
Expected: PASS — existing tests still pass; the prompt body just got longer.

(No commit — this task is verification-only.)

---

## Phase D — Agent File Updates

### Task 8: Update `qa-object-creator.agent.md`

**Files:**
- Modify: `.claude/agents/qa-object-creator.agent.md`

Three additions: `## Usage` clause, `objects_to_create_path` documentation, and the final-action sentinel-file requirement.

- [ ] **Step 1: Read the current file**

```bash
cat .claude/agents/qa-object-creator.agent.md
```

- [ ] **Step 2: Add the `## Usage` clause**

Append at the end of the file (after the Output JSON section):

```markdown
## Usage
Always include the `## Usage` section exactly as instructed in the prompt. Do not omit it — the cost tracker relies on it.
```

- [ ] **Step 3: Update the Bookkeeping section to reference the orchestrator-supplied path**

Edit the existing line that reads:
```
# Use the path provided in the task as objects_to_create_path
```

To:
```
# The task prompt always includes an absolute objects_to_create_path under the
# "Bookkeeping target" header — use that exact path; never guess.
```

- [ ] **Step 4: Add the Final action section**

Insert immediately before the existing `## Failure handling` section:

```markdown
## Final action (REQUIRED — orchestrator's completion sentinel)

After the bookkeeping write succeeds, write `<runDir>/object_result_<object_name>.json`
with the schema below. The orchestrator polls for this file before dispatching the
next object — without it, Stage 5 deadlocks.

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

`started_at` / `completed_at` are wall-clock ISO-8601 strings that supplement
the `## Usage` token data captured by the cost tracker.
```

- [ ] **Step 5: Commit**

```bash
git add .claude/agents/qa-object-creator.agent.md
git commit -m "docs(qa-object-creator): add Usage clause, sentinel-file final action, path doc"
```

---

### Task 9: Update `qa-run-summarizer.agent.md`

**Files:**
- Modify: `.claude/agents/qa-run-summarizer.agent.md`

Document the new cost inputs and the required `## Cost Summary` section. The agent already has the `## Usage` clause at line 44.

- [ ] **Step 1: Add new inputs**

In the `## Your Inputs` section, append after the existing bullets:

```markdown
- `events.jsonl` (stage start/end events written by `beginStage` / `finishStage`)
- `run_usage.json` (orchestrator session usage; may be in seed state — handle gracefully)
- Strategy-test cost report at `<strategyTestRunDir>/cost_report.json` if present
- Per-stage agent output candidates for `collectUsageReportsWithFallback` —
  these are listed verbatim in the orchestrator's prompt
```

- [ ] **Step 2: Add the Cost Summary section requirement**

In the `## Mandatory Sections (in this order)` list, insert a new entry **after** the existing item 4 (`Failures`) and before item 5 (`Aggregated Product Findings`):

```markdown
5. `## Cost Summary` — table with columns
   `stage | attempt | duration | input_tok | output_tok | cache_read |
    cache_creation | total | source`. Build it by calling
   `collectUsageReportsWithFallback` (from `lib/cost-tracker/usageParser.mjs`)
   plus `aggregateEvents` (from `lib/cost-tracker/index.mjs`) — do NOT
   re-implement parsing or aggregation. If `run_usage.json` is in seed
   state, omit the run-level row but still render per-stage rows. If the
   strategy-test cost report is missing, omit the strategy-test row.
```

Renumber items 5–7 to 6–8.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-run-summarizer.agent.md
git commit -m "docs(qa-run-summarizer): require Cost Summary section, document new inputs"
```

---

### Task 10: Small agent updates

**Files:**
- Modify: `.claude/agents/qa-dep-classifier.agent.md`
- Modify: `.claude/agents/improvement-suggester.agent.md`
- Modify: `.claude/agents/qa-scenario-executor.agent.md`
- Modify: `.claude/agents/qa-standalone-file-creator.agent.md`

- [ ] **Step 1: Document `creation_profile` in `qa-dep-classifier.agent.md`**

In the JSON Schema block, update the `strategy_objects` example entry to include `creation_profile`:

```json
{
  "name": "QA-AttrQual-Category-Dashboard",
  "object_type": "dashboard",
  "target_location": "/Shared Reports/ISSUE_KEY/",
  "when_to_use": "...",
  "creation_steps": "...",
  "scenarios": ["scenario-08", "scenario-10"],
  "creation_profile": "admin-shared",
  "env_info": {},
  "created": false
}
```

In the `## Rules` list, add:
```markdown
- `creation_profile` is the registry profile name used to fill `env_info`
  during Stage 2.5 (Profile Collection). Default is `default`.
```

- [ ] **Step 2: Update `improvement-suggester.agent.md`**

Find the inputs section (look for `cost_report.json`) and add:
```markdown
- `<runDir>/cost_report.json` (qa-browser-test top-level, written by Stage 8) —
  per-phase cost data including duration, tokens, source. Falls back to
  `events.jsonl` + per-stage usage when the report is not yet written.
- Per-stage timing observations are valid suggestion fodder
  (e.g. "Stage 5 took 8 minutes for 12 objects — investigate per-object
  overhead").
```

- [ ] **Step 3: Add `started_at` / `completed_at` to `qa-scenario-executor.agent.md`**

In the JSON output schema (around line 41–53), add the two timestamp fields:

```json
{
  "scenario_id": "scenario-XX",
  "status": "pass" or "fail" or "blocked",
  "steps_total": <number>,
  "steps_pass": <number>,
  "knowledge_required": "what you needed to know to execute this",
  "started_at": "<ISO-8601 when you started this scenario>",
  "completed_at": "<ISO-8601 when you finished>",
  "lessons_in": <count>,
  "lessons": ["lesson 1"],
  "lessons_out": [{ "summary": "...", "capture_mid_run": true }],
  "observations": ["observation 1"]
}
```

- [ ] **Step 4: Update `qa-standalone-file-creator.agent.md`**

Add a new section after the existing `## Rules` block:

```markdown
## Result-file timestamps

Alongside the data file you create, also write a sidecar
`<runDir>/standalone_result_<file_name>.json` with:

```json
{
  "file_name": "test_prompt_3col.csv",
  "status": "created" | "failed",
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
```

The data file itself must remain free of any markdown — the timestamps and
status live in this sidecar so the cost tracker can attribute wall-clock
time to this stage.
```

- [ ] **Step 5: Commit**

```bash
git add .claude/agents/qa-dep-classifier.agent.md .claude/agents/improvement-suggester.agent.md .claude/agents/qa-scenario-executor.agent.md .claude/agents/qa-standalone-file-creator.agent.md
git commit -m "docs(agents): document creation_profile, timestamps, and cost_report.json input"
```

---

## Phase E — SKILL.md Restructure

### Task 11: Absorb `reference/stages.md` into SKILL.md

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

Target final length: 240–280 lines (must be 200–300 to satisfy Task 13's assertion).

- [ ] **Step 1: Update the Pipeline table's Stage 5 row**

Find the Pipeline table (around line 30–43). Change the Stage 5 row to:

```markdown
| 5 | Object Creation | Per-object subagents (`qa-object-creator`) dispatched sequentially; standalone files via `qa-standalone-file-creator`. See **Stage 5 protocol** below. | `objects_to_create.json` updated, `object_result_<name>.json` per object |
```

Remove the `— see reference/stages.md` suffixes from rows 2.5, 4.5, and 5.

- [ ] **Step 2: Insert the absorbed Stages 2.5, 4.5, 5 protocols**

After the existing `### Stage 5 Execution Loop` section (around line 118), add:

```markdown
## Stage 2.5 Protocol — Profile Collection (Orchestrator-Driven)

Stage 2.5 emits `spawn_manifest_profiles.json` when any profile is missing fields or
conflicts with runtime values. Read `type` from the manifest:

**`type: "profile_collection"`** — for each entry in `manifest.profiles[]`:

1. Show `used_by[]` so the user sees which objects/scenarios depend on this profile.
2. For each `conflicts[]` entry, `AskUserQuestion` with three choices:
   - Use runtime value `<X>` and update registry
   - Use runtime value `<X>` for this run only
   - Keep registry value `<Y>` (ignore runtime)
3. For each field in `missing[]`, prompt once (passwords too — see Registry Secrecy Contract below).
4. If `supporting_objects_prompt: true`, ask once per profile whether any existing
   datasets/attributes/filters should be recorded; repeat until blank.
5. Merge answers into `known`; write `profiles_snapshot.json` with just the profiles this run
   touched. Update the global registry at `manifest.registry_path` for every field not marked
   "this run only".
6. Call `--resume <RUN_ID>`.

If nothing to prompt (no `missing`, no `conflicts`), write the snapshot directly and mark
`completed` without emitting a manifest.

### Registry Secrecy Contract

`~/.qa-skills/qa-browser-test/profiles.json` stores test-environment credentials in plaintext
JSON (mode `0600`; parent dir mode `0700`).

- **Never commit** the registry
- **Never copy** it to shared locations
- **Never reuse** production credentials
- `environment.json` carries only a `pass_env` reference — safe to preserve alongside runs

## Stage 4.5 Protocol — User Plan Approval (Orchestrator-Driven)

Stage 4.5 emits `spawn_manifest_user_approval.json` and exits. Read `type` from the manifest:

**`type: "user_plan_approval"`**:
1. Read `test_progress.md` at `manifest.test_plan_path`. Summarise: total scenarios, P1/P2
   breakdown, object count.
2. `AskUserQuestion`: **A) Approve** → proceed to object creation, or **B) Revise** → free-text
   feedback (what to add, fix, or change).
3. Write `<runDir>/user_approval_result.json`:
   - Approved: `{ "approved": true }` → call `--resume`
   - Feedback: `{ "approved": false, "feedback": "<text>" }` → call `--resume`; pipeline resets
     Stages 3–4 and re-dispatches the planner with the feedback.

**`type: "user_plan_revision"`** — Stages were reset; call `--resume` immediately (no user
prompt). Pipeline reruns Stages 3–4 then re-presents the approval gate.

**`--skip-confirm`**: Stage 4.5 auto-completes with no user prompt. Each feedback cycle is
recorded in `run.json.spawn_history` and `task.user_plan_approval_iteration`.

## Stage 5 Protocol — Object Creation (Per-Object Subagents)

Stage 5 emits `spawn_manifest_objects.json` listing one entry per uncreated item under
`requests[]`. The orchestrator dispatches each entry **sequentially**:

1. **Approval prompt** via `AskUserQuestion`: proceed with creating N standalone files and M
   strategy objects?
2. `env_info` is pre-filled from `profiles_snapshot.json` (Stage 2.5) — no per-object env
   prompts.
3. For each entry in `requests[]`:
   - `qa-standalone-file-creator` entries write a data file to `args.output_file`.
   - `qa-object-creator` entries drive the browser via `playwright-cli` and write
     `object_result_<name>.json` to `args.output_file` as their final action.
4. After each subagent returns, **verify** that the matching item in
   `objects_to_create.json` is now `created: true` with `env_info` populated. If not,
   retry the entry up to 3 times before marking the run degraded.
5. Call `--resume` once every item is `created: true`.

**Resume semantics:** items already `created: true` are skipped on re-run. Killing the
orchestrator mid-stage and resuming only re-runs uncreated items.

## Cost Tracking

qa-browser-test reuses the `lib/cost-tracker/` infrastructure end-to-end. Three artefacts
participate:

**Stage events (`<runDir>/events.jsonl`)** — `beginStage` / `finishStage` append
`buildStartEvent` / `buildEndEvent` records. Idempotent: duplicate `(stage, attempt, kind)`
lines are skipped on resume. The file appears from the first stage transition onward.

**Subagent usage (per-stage agent output files)** — every text-output subagent prompt has
`USAGE_REPORTING_INSTRUCTION` appended; the agent writes a `## Usage` block in its primary
output. Standalone file creators are the lone exception (a markdown block would corrupt the
file output) and rely on their sidecar `standalone_result_<name>.json` for timing.

**Orchestrator session usage (`<runDir>/run_usage.json`)** — seeded at Stage 1 by
`seedRunUsageFile`. The runtime (Claude Code session usage tracker, Copilot session report,
or a post-run hook) populates `totals` and `captured_keys`. Optional: when absent, the cost
report omits the run-level row.

Stage 8 (`qa-run-summarizer`) reads all three plus the strategy-test
`<strategyTestRunDir>/cost_report.json`, calls `collectUsageReportsWithFallback` and
`aggregateEvents`, and writes the `## Cost Summary` section of `final_report.md`. Do NOT
re-implement the parser or aggregator — both live in `lib/cost-tracker/`.
```

- [ ] **Step 3: Verify line count is in range**

```bash
wc -l skills/qa-browser-test/SKILL.md
```
Expected: 200–300 lines. If under 200, expand a section by adding context (e.g. examples). If over 300, tighten verbose paragraphs.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): absorb stages.md into SKILL.md, add Cost Tracking section"
```

---

### Task 12: Delete `reference/stages.md`

**Files:**
- Delete: `skills/qa-browser-test/reference/stages.md`

- [ ] **Step 1: Confirm no production code imports the file**

```bash
grep -rn "reference/stages.md" skills/qa-browser-test --include='*.mjs' --include='*.js' --include='*.sh'
```
Expected: zero matches.

- [ ] **Step 2: Confirm SKILL.md no longer references it**

```bash
grep -n "reference/stages.md" skills/qa-browser-test/SKILL.md
```
Expected: zero matches (Task 11 removed the references).

- [ ] **Step 3: Delete the file**

```bash
git rm skills/qa-browser-test/reference/stages.md
```

- [ ] **Step 4: Run the full qa-browser-test suite**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test
```
Expected: PASS — no test depends on the deleted file.

- [ ] **Step 5: Commit**

```bash
git commit -m "docs(qa-browser-test): delete reference/stages.md (absorbed into SKILL.md)"
```

---

### Task 13: SKILL.md line-count assertion test

**Files:**
- Create: `skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs`

- [ ] **Step 1: Write the failing test**

```js
// skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_PATH = join(__dirname, '..', '..', 'SKILL.md')

describe('SKILL.md size budget', () => {
  it('stays between 200 and 300 lines (absorbed reference/stages.md, no over-stuffing)', () => {
    const lines = readFileSync(SKILL_PATH, 'utf8').split('\n').length
    expect(lines).toBeGreaterThanOrEqual(200)
    expect(lines).toBeLessThanOrEqual(300)
  })
})
```

- [ ] **Step 2: Run test to verify it passes (Task 11 already brought SKILL.md into range)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs
```
Expected: PASS — the assertion encodes the budget for future drift.

If it fails (count outside 200–300), fix SKILL.md content first, then re-run.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs
git commit -m "test(qa-browser-test): assert SKILL.md stays within 200-300 lines"
```

---

## Phase F — Lint Test for `qa-object-creator.agent.md`

### Task 14: `qa-object-creator.agent.md` `## Usage` lint test

**Files:**
- Create: `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs`

Mirror the implicit pattern in the codebase (the `## Usage` clause appears in 7 of 8 qa-* agents and the cost tracker assumes it). Pin `qa-object-creator` to the same standard so it can never silently regress.

- [ ] **Step 1: Write the failing test**

```js
// skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AGENT_PATH = join(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-object-creator.agent.md')

describe('qa-object-creator.agent.md', () => {
  let body
  beforeAll(() => { body = readFileSync(AGENT_PATH, 'utf8') })

  it('contains the canonical `## Usage` clause that aligns it with the other 7 qa-* agents', () => {
    expect(body).toMatch(/^## Usage\b/m)
    expect(body).toMatch(/the cost tracker relies on it/)
  })

  it('documents the orchestrator-supplied objects_to_create_path', () => {
    expect(body).toMatch(/objects_to_create_path/)
  })

  it('requires writing object_result_<name>.json as the final action', () => {
    expect(body).toMatch(/object_result_/)
    expect(body).toMatch(/Final action/i)
  })

  it('includes started_at and completed_at in the sentinel-file schema', () => {
    expect(body).toMatch(/started_at/)
    expect(body).toMatch(/completed_at/)
  })
})
```

Note: `beforeAll` is auto-imported by vitest; if the test runner complains, add `import { beforeAll } from 'vitest'`.

- [ ] **Step 2: Run test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs
```
Expected: PASS — Task 8 already added all four required pieces.

If any case fails, the agent file is out of spec — fix `qa-object-creator.agent.md` to match.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs
git commit -m "test(qa-browser-test): lint qa-object-creator.agent.md for cost-tracker contract"
```

---

## Final Verification

- [ ] **Step 1: Run the full qa-browser-test test suite**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-browser-test
```
Expected: ALL PASS.

- [ ] **Step 2: Run the lib/cost-tracker test suite (no regressions)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/cost-tracker
```
Expected: ALL PASS — we didn't change the cost-tracker module surface.

- [ ] **Step 3: Sanity-check against the `Downloads` fixture**

The user identified the issue while inspecting the in-progress `Downloads` run. Verify the new
manifest shape would work for that data:

```bash
node -e "
import('./skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs').then(m => {
  const data = JSON.parse(require('fs').readFileSync('output/qa-browser-test/Downloads/objects_to_create.json'));
  const pending = data.strategy_objects.filter(o => !o.created);
  console.log('would dispatch', pending.length, 'qa-object-creator subagents:');
  pending.slice(0, 3).forEach((o, i) => {
    const entry = m.buildObjectCreatorRequest(o, '/tmp/Downloads', i, { strategyTestRunDir: '/tmp/strategy-test' });
    console.log(' -', entry.openclaw.args.label, '→', entry.openclaw.args.output_file);
  });
});
"
```
Expected: Lists the first 3 of the pending strategy objects with correct labels and output files.

- [ ] **Step 4: Verify SKILL.md final line count**

```bash
wc -l skills/qa-browser-test/SKILL.md
```
Expected: between 200 and 300.

- [ ] **Step 5: Print the new commits for review**

```bash
git log --oneline main..HEAD
```
Expected: 12 new commits, each scoped to one task.
