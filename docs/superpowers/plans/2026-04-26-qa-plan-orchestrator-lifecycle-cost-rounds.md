# QA Plan Orchestrator Lifecycle Cost Rounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `qa-plan-orchestrator` cost timing span manifest dispatch through resume validation, preserve every generated draft round, and report tokens across all attempts.

**Architecture:** Add pure lifecycle and artifact-mapping helpers, keep shell and filesystem work at the edges, and make `run.sh` open or close lifecycle attempts around each phase. Version round-tracked output summaries so retries cannot be mistaken for completed work, then aggregate usage by ordered summary-to-draft fallbacks for every discovered attempt.

**Tech Stack:** Node.js ESM, Vitest, Bash, existing `lib/cost-tracker`, `skills/qa-plan-orchestrator/scripts/lib`, native filesystem APIs.

---

## File Structure

- Create `lib/cost-tracker/lifecycle.mjs`: pure event helpers for open/close idempotency, active attempt lookup, skipped row filtering, and event parsing.
- Create `lib/cost-tracker/tests/lifecycle.test.mjs`: unit tests for lifecycle helpers.
- Modify `lib/cost-tracker/index.mjs`: reuse lifecycle row filtering/status fields while keeping old `start`/`end` compatibility.
- Modify `lib/cost-tracker/usageParser.mjs`: support ordered candidate objects and stage override fields.
- Modify `lib/cost-tracker/tests/usageParser.test.mjs`: tests for summary-first parsing and draft estimate fallback.
- Create `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs`: pure phase preflight, attempt resolution, and run.sh CLI output helpers.
- Create `skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs`: unit tests for preflight skip/open/resume and round attempt selection.
- Modify `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`: add `open`, `close`, and `fail` commands and keep existing commands compatible.
- Modify `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`: subprocess coverage for lifecycle commands and aggregate behavior.
- Modify `skills/qa-plan-orchestrator/scripts/run.sh`: call preflight/open before phase execution, safely capture non-zero exits, close attempts after success, and leave attempts open when manifest is emitted.
- Create `skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs`: shell-level tests for manifest-open, resume-close, skip, and failure-close behavior using a temporary stub `runPhase.mjs`.
- Modify `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`: version per-attempt output summary paths and seed draft copies before dispatch.
- Modify `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`: tests for `r1/r2/r3` draft/output paths and prompt wording.
- Modify `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`: discover all attempts and return ordered usage-summary plus draft-estimate candidates.
- Modify `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`: tests for all-round mappings and phase5b review output path.
- Modify `skills/qa-plan-orchestrator/references/phase4b-contract.md`: Journey Synthesis preservation and no draft `## Usage`.
- Modify `skills/qa-plan-orchestrator/references/review-rubric-phase6.md`: document `minScenariosPerCanonical = 2` and failure/decision rules.
- Modify `skills/qa-plan-orchestrator/references/subagent-quick-checklist.md`: iOS camelCase trap, Journey Synthesis preservation, draft Usage prohibition, and Phase 6 two-scenario self-count.
- Modify `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs` and `phase6.mjs`: put the new rules directly in prompts.
- Modify `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`: add Phase 4b Journey Synthesis plus draft Usage validation coverage if the validator needs a new prohibition helper.

## Known Baseline

Before this work, `npm test` fails on unrelated `skills/qa-browser-test/scripts/test/agentObjectCreatorUsageClause.test.mjs` assertions about `qa-object-creator.agent.md`. Do not edit those files in this plan. Run targeted tests for this change and rerun `npm test`; if the same unrelated failures remain, record them in the final verification.

### Task 1: Lifecycle Pure Helpers

**Files:**
- Create: `lib/cost-tracker/lifecycle.mjs`
- Create: `lib/cost-tracker/tests/lifecycle.test.mjs`
- Modify: `lib/cost-tracker/index.mjs`
- Test: `lib/cost-tracker/tests/lifecycle.test.mjs`

- [ ] **Step 1: Write failing lifecycle helper tests**

Create `lib/cost-tracker/tests/lifecycle.test.mjs`:

```js
import { describe, expect, it } from 'vitest'
import {
  buildCloseEvent,
  buildFailEvent,
  buildOpenEvent,
  findOpenAttempt,
  isAttemptOpen,
  shouldRecordOpen,
  shouldSkipStageRow,
} from '../lifecycle.mjs'

const t0 = '2026-04-26T00:00:00.000Z'
const t1 = '2026-04-26T00:05:00.000Z'

describe('cost lifecycle helpers', () => {
  it('builds open and close events with start/end compatibility', () => {
    expect(buildOpenEvent({ stage: 'phase4b', attempt: 2, timestamp: t0 })).toEqual({
      kind: 'start',
      stage: 'phase4b',
      attempt: 2,
      timestamp: t0,
      lifecycle: 'open',
    })
    expect(buildCloseEvent({ stage: 'phase4b', attempt: 2, timestamp: t1 })).toEqual({
      kind: 'end',
      stage: 'phase4b',
      attempt: 2,
      timestamp: t1,
      lifecycle: 'close',
    })
  })

  it('treats duplicate opens as idempotent while an attempt is open', () => {
    const events = [buildOpenEvent({ stage: 'phase4b', attempt: 2, timestamp: t0 })]
    expect(isAttemptOpen(events, 'phase4b', 2)).toBe(true)
    expect(shouldRecordOpen(events, 'phase4b', 2)).toBe(false)
  })

  it('finds the active open attempt for resume', () => {
    const events = [
      buildOpenEvent({ stage: 'phase4b', attempt: 1, timestamp: t0 }),
      buildCloseEvent({ stage: 'phase4b', attempt: 1, timestamp: t1 }),
      buildOpenEvent({ stage: 'phase4b', attempt: 2, timestamp: t1 }),
    ]
    expect(findOpenAttempt(events, 'phase4b')).toBe(2)
  })

  it('marks failed attempts with status metadata', () => {
    expect(buildFailEvent({
      stage: 'phase6',
      attempt: 1,
      timestamp: t1,
      error: 'validation failed',
    })).toEqual({
      kind: 'end',
      stage: 'phase6',
      attempt: 1,
      timestamp: t1,
      lifecycle: 'fail',
      status: 'error',
      error: 'validation failed',
    })
  })

  it('identifies skipped wrapper rows for aggregate filtering', () => {
    expect(shouldSkipStageRow({ status: 'skipped' })).toBe(true)
    expect(shouldSkipStageRow({ lifecycle: 'skip' })).toBe(true)
    expect(shouldSkipStageRow({ stage: 'phase4a' })).toBe(false)
  })
})
```

- [ ] **Step 2: Run lifecycle tests and confirm they fail**

Run:

```bash
npx vitest run lib/cost-tracker/tests/lifecycle.test.mjs
```

Expected: fail with an import error for `../lifecycle.mjs`.

- [ ] **Step 3: Implement lifecycle helpers**

Create `lib/cost-tracker/lifecycle.mjs`:

```js
function normalizeAttempt(attempt) {
  const value = Number(attempt || 1)
  return Number.isFinite(value) && value > 0 ? value : 1
}

function keyOf(stage, attempt) {
  return `${stage}::${normalizeAttempt(attempt)}`
}

function normalizeEvents(events = []) {
  return Array.isArray(events) ? events.filter((event) => event && event.stage) : []
}

export function buildOpenEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'start', stage, attempt: normalizeAttempt(attempt), timestamp, lifecycle: 'open' }
}

export function buildCloseEvent({ stage, attempt = 1, timestamp }) {
  return { kind: 'end', stage, attempt: normalizeAttempt(attempt), timestamp, lifecycle: 'close' }
}

export function buildFailEvent({ stage, attempt = 1, timestamp, error = '' }) {
  return {
    kind: 'end',
    stage,
    attempt: normalizeAttempt(attempt),
    timestamp,
    lifecycle: 'fail',
    status: 'error',
    error,
  }
}

export function buildSkippedEvent({ stage, attempt = 1, timestamp }) {
  return {
    kind: 'end',
    stage,
    attempt: normalizeAttempt(attempt),
    timestamp,
    lifecycle: 'skip',
    status: 'skipped',
  }
}

export function isAttemptOpen(events = [], stage, attempt = 1) {
  const target = keyOf(stage, attempt)
  let open = false
  for (const event of normalizeEvents(events)) {
    if (keyOf(event.stage, event.attempt) !== target) continue
    if (event.kind === 'start') open = true
    if (event.kind === 'end') open = false
  }
  return open
}

export function findOpenAttempt(events = [], stage) {
  const openAttempts = new Set()
  for (const event of normalizeEvents(events)) {
    if (event.stage !== stage) continue
    const attempt = normalizeAttempt(event.attempt)
    if (event.kind === 'start') openAttempts.add(attempt)
    if (event.kind === 'end') openAttempts.delete(attempt)
  }
  return [...openAttempts].sort((left, right) => right - left)[0] || null
}

export function shouldRecordOpen(events = [], stage, attempt = 1) {
  return !isAttemptOpen(events, stage, attempt)
}

export function shouldRecordClose(events = [], stage, attempt = 1) {
  return isAttemptOpen(events, stage, attempt)
}

export function shouldSkipStageRow(stage = {}) {
  return stage.status === 'skipped' || stage.lifecycle === 'skip'
}
```

- [ ] **Step 4: Filter skipped rows in aggregation**

Modify `lib/cost-tracker/index.mjs`:

```js
import { shouldSkipStageRow } from './lifecycle.mjs'
```

In the `end` branch inside `aggregateEvents`, preserve lifecycle metadata:

```js
} else if (e.kind === 'end') {
  const earlier = !existing.ended_at || e.timestamp < existing.ended_at
  const next = {
    ...existing,
    ended_at: e.timestamp,
    lifecycle: e.lifecycle || existing.lifecycle,
    status: e.status || existing.status,
    error: e.error || existing.error,
  }
  byKey.set(k, earlier ? next : existing)
}
```

Before mapping `stages`, filter skipped values:

```js
const stages = [...byKey.values()]
  .filter((stage) => !shouldSkipStageRow(stage))
  .sort((a, b) => {
```

In the mapped row, include status only when present:

```js
const row = {
  stage: stage.stage,
  attempt: stage.attempt,
  started_at: stage.started_at || null,
  ended_at: stage.ended_at || null,
  duration_ms,
  tokens: usage?.tokens || emptyTokens(),
  tokens_source: usage?.source || 'not_reported',
}
return stage.status ? { ...row, status: stage.status, error: stage.error || null } : row
```

- [ ] **Step 5: Run lifecycle tests**

Run:

```bash
npx vitest run lib/cost-tracker/tests/lifecycle.test.mjs lib/cost-tracker/tests/index.test.mjs
```

Expected: all tests pass.

- [ ] **Step 6: Commit lifecycle helpers**

Run:

```bash
git add lib/cost-tracker/lifecycle.mjs lib/cost-tracker/tests/lifecycle.test.mjs lib/cost-tracker/index.mjs
git commit -m "feat(cost-tracker): add lifecycle attempt helpers"
```

### Task 2: Cost Hook Lifecycle Commands

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`

- [ ] **Step 1: Write failing lifecycle hook subprocess tests**

Append to `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`:

```js
  it('open is idempotent and close records lifecycle duration across resumes', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-lifecycle-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-2',
        requested_source_families: [],
        deep_research_topics: [],
      }), 'utf8')

      expect(runHook(['open', runDir, 'phase4b', '2']).status).toBe(0)
      expect(runHook(['open', runDir, 'phase4b', '2']).status).toBe(0)
      expect(runHook(['close', runDir, 'phase4b', '2']).status).toBe(0)
      expect(runHook(['aggregate', runDir, '--run-id', 'BCIN-2']).status).toBe(0)

      const events = (await readFile(join(runDir, 'cost_events.jsonl'), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      expect(events.filter((event) => event.kind === 'start')).toHaveLength(1)
      expect(events.filter((event) => event.kind === 'end')).toHaveLength(1)

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.stages).toHaveLength(1)
      expect(reportJson.stages[0]).toMatchObject({ stage: 'phase4b', attempt: 2 })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('fail closes an open lifecycle row with status=error', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-lifecycle-'))
    try {
      await writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-3' }), 'utf8')
      runHook(['open', runDir, 'phase6', '1'])
      runHook(['fail', runDir, 'phase6', '1', 'validator failed'])
      runHook(['aggregate', runDir, '--run-id', 'BCIN-3'])

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      expect(reportJson.stages[0]).toMatchObject({
        stage: 'phase6',
        attempt: 1,
        status: 'error',
        error: 'validator failed',
      })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run hook tests and confirm they fail**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs
```

Expected: fail because `open`, `close`, and `fail` are not handled.

- [ ] **Step 3: Implement lifecycle commands**

Modify imports in `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs`:

```js
import {
  buildCloseEvent,
  buildFailEvent,
  buildOpenEvent,
  shouldRecordClose,
  shouldRecordOpen,
} from '../../../../lib/cost-tracker/lifecycle.mjs'
```

Add helper functions near `readTask`:

```js
async function readEvents(runDir) {
  const eventsPath = join(runDir, 'cost_events.jsonl')
  let raw = ''
  try { raw = await readFile(eventsPath, 'utf8') } catch { return [] }
  return raw.trim().split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

async function appendEvent(runDir, event) {
  await mkdir(runDir, { recursive: true })
  await appendFile(join(runDir, 'cost_events.jsonl'), JSON.stringify(event) + '\n', 'utf8')
}
```

Add command implementation:

```js
async function cmdLifecycle(kind, runDir, stage, attemptArg, message = '') {
  if (!stage) return
  const attempt = Number(attemptArg || 1) || 1
  const timestamp = new Date().toISOString()
  const events = await readEvents(runDir)

  if (kind === 'open') {
    if (!shouldRecordOpen(events, stage, attempt)) return
    await appendEvent(runDir, buildOpenEvent({ stage, attempt, timestamp }))
    return
  }

  if (kind === 'close') {
    if (!shouldRecordClose(events, stage, attempt)) return
    await appendEvent(runDir, buildCloseEvent({ stage, attempt, timestamp }))
    return
  }

  if (kind === 'fail') {
    if (!shouldRecordClose(events, stage, attempt)) return
    await appendEvent(runDir, buildFailEvent({ stage, attempt, timestamp, error: message }))
  }
}
```

In `main`, route lifecycle subcommands before aggregate:

```js
if (sub === 'open' || sub === 'close' || sub === 'fail') {
  await cmdLifecycle(sub, runDir, rest[0], rest[1], rest.slice(2).join(' '))
  return
}
```

Export it:

```js
export { cmdAggregate, cmdStartEnd, cmdSuggest, cmdFileIssues, cmdLifecycle }
```

- [ ] **Step 4: Run hook tests**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs lib/cost-tracker/tests/lifecycle.test.mjs
```

Expected: all tests pass.

- [ ] **Step 5: Commit hook lifecycle commands**

Run:

```bash
git add skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs
git commit -m "feat(qa-plan): record lifecycle cost events"
```

### Task 3: Phase Preflight and Safe Shell Capture

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh`
- Create: `skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs`

- [ ] **Step 1: Write failing preflight tests**

Create `skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs`:

```js
import { describe, expect, it } from 'vitest'
import { decidePhaseLifecycle, resolveLifecycleAttempt } from '../lib/phaseLifecycle.mjs'

describe('phase lifecycle preflight', () => {
  it('skips a phase already past its gate with no rerun request', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase3',
      task: { current_phase: 'phase_4a_subcategory_draft', return_to_phase: null },
      openAttempt: null,
    })).toEqual({ action: 'skip', attempt: 1 })
  })

  it('opens the next round-tracked attempt when no attempt is active', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase4b',
      task: { current_phase: 'phase_4a_subcategory_draft', phase4b_round: 1 },
      openAttempt: null,
    })).toEqual({ action: 'open', attempt: 2 })
  })

  it('resumes an active open round instead of advancing', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase4b',
      task: { current_phase: 'phase_4a_subcategory_draft', phase4b_round: 1 },
      openAttempt: 2,
    })).toEqual({ action: 'resume', attempt: 2 })
  })

  it('opens rerun-requested phases even when current phase is later', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase5a',
      task: {
        current_phase: 'phase_6_quality_refactor',
        return_to_phase: 'phase5a',
        phase5a_round: 2,
      },
      openAttempt: null,
    })).toEqual({ action: 'open', attempt: 3 })
  })

  it('uses attempt 1 for non-round phases', () => {
    expect(resolveLifecycleAttempt({ phaseId: 'phase3', task: { phase3_round: 9 }, openAttempt: null })).toBe(1)
  })
})
```

- [ ] **Step 2: Run preflight tests and confirm they fail**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs
```

Expected: fail with an import error for `phaseLifecycle.mjs`.

- [ ] **Step 3: Implement preflight helper**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs`:

```js
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findOpenAttempt } from '../../../../lib/cost-tracker/lifecycle.mjs'
import { isPhasePast } from './workflowState.mjs'

const PHASE_TO_GATE = {
  phase0: 'phase_0_runtime_setup',
  phase1: 'phase_1_evidence_gathering',
  phase2: 'phase_2_artifact_index',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4b: 'phase_4b_top_category_draft',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
  phase7: 'phase_7_finalization',
}

const ROUND_TRACKED = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

export function resolveLifecycleAttempt({ phaseId, task = {}, openAttempt = null }) {
  if (openAttempt) return Number(openAttempt)
  if (!ROUND_TRACKED.has(phaseId)) return 1
  const current = Number(task?.[`${phaseId}_round`] || 0)
  return current + 1
}

export function decidePhaseLifecycle({ phaseId, task = {}, openAttempt = null }) {
  const attempt = resolveLifecycleAttempt({ phaseId, task, openAttempt })
  if (openAttempt) return { action: 'resume', attempt }

  const gate = PHASE_TO_GATE[phaseId]
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === phaseId
  if (gate && isPhasePast(task.current_phase, gate) && !rerunRequested) {
    return { action: 'skip', attempt }
  }

  return { action: 'open', attempt }
}

async function readJsonFile(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

async function readEvents(runDir) {
  let raw = ''
  try { raw = await readFile(join(runDir, 'cost_events.jsonl'), 'utf8') } catch { return [] }
  return raw.trim().split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

export async function decidePhaseLifecycleFromRunDir({ runDir, phaseId }) {
  const task = await readJsonFile(join(runDir, 'task.json'), {})
  const events = await readEvents(runDir)
  return decidePhaseLifecycle({
    phaseId,
    task,
    openAttempt: findOpenAttempt(events, phaseId),
  })
}

async function main(argv = process.argv.slice(2)) {
  const [runDir, phaseId] = argv
  if (!runDir || !phaseId) {
    console.error('Usage: phaseLifecycle.mjs <run-dir> <phase-id>')
    process.exit(1)
  }
  const decision = await decidePhaseLifecycleFromRunDir({ runDir, phaseId })
  process.stdout.write(JSON.stringify(decision))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
```

- [ ] **Step 4: Write failing run.sh lifecycle tests**

Create `skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs`:

```js
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-plan-orchestrator/scripts/run.sh')

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'fqpo-runsh-life-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  return dir
}

function readEvents(runDir) {
  if (!existsSync(join(runDir, 'cost_events.jsonl'))) return []
  return readFileSync(join(runDir, 'cost_events.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

function writePhaseStub(runDir, body) {
  const stubPath = join(runDir, 'runPhaseStub.mjs')
  writeFileSync(stubPath, body, 'utf8')
  return stubPath
}

describe('run.sh lifecycle cost events', () => {
  it('does not record a cost row when a phase is skipped as already complete', () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-TEST',
        current_phase: 'phase_7_finalization',
      }), 'utf8')
      const phaseStub = writePhaseStub(runDir, `
const [phaseId] = process.argv.slice(2)
console.log(\`PHASE_ALREADY_COMPLETE: \${phaseId}\`)
`)

      const result = spawnSync('bash', [RUN_SH, 'BCIN-TEST', '--resume', '--dry-run'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          FQPO_RUN_DIR: runDir,
          FQPO_RUN_PHASE_BIN: phaseStub,
          SPAWN_BRIDGE: 'orchestrator',
        },
        encoding: 'utf8',
        timeout: 20_000,
      })

      expect(result.status).toBe(0)
      const events = readEvents(runDir)
      expect(events).toEqual([])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('leaves a lifecycle attempt open when a manifest is emitted', () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-TEST',
        current_phase: 'phase_3_coverage_mapping',
        phase4a_round: 0,
      }), 'utf8')
      const manifestPath = join(runDir, '.manifest.json')
      writeFileSync(manifestPath, '{"requests":[]}', 'utf8')
      const phaseStub = writePhaseStub(runDir, `
const [phaseId] = process.argv.slice(2)
if (phaseId === 'phase4a') console.log('SPAWN_MANIFEST: ${manifestPath}')
else console.log(\`PHASE_ALREADY_COMPLETE: \${phaseId}\`)
`)

      const result = spawnSync('bash', [RUN_SH, 'BCIN-TEST', '--resume', '--dry-run'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          FQPO_RUN_DIR: runDir,
          FQPO_RUN_PHASE_BIN: phaseStub,
          SPAWN_BRIDGE: 'orchestrator',
        },
        encoding: 'utf8',
        timeout: 20_000,
      })

      expect(result.status).toBe(0)
      const events = readEvents(runDir)
      expect(events).toEqual([
        expect.objectContaining({ kind: 'start', stage: 'phase4a', attempt: 1 }),
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 5: Update `run.sh` with preflight and safe capture**

In `skills/qa-plan-orchestrator/scripts/run.sh`, add:

```bash
LIFECYCLE="${SCRIPT_DIR}/lib/phaseLifecycle.mjs"
PHASE_BIN="${FQPO_RUN_PHASE_BIN:-${SCRIPT_DIR}/lib/runPhase.mjs}"
```

Replace `current_round_for_phase` usage inside `run_phase` with preflight JSON:

```bash
run_phase() {
  local phase_name="$1"; shift
  local decision_json action round out phase_status

  decision_json="$(node "${LIFECYCLE}" "${RUN_DIR}" "${phase_name}" 2>/dev/null || printf '{"action":"open","attempt":1}')"
  action="$(node -e 'const d=JSON.parse(process.argv[1]); process.stdout.write(d.action || "open")' "${decision_json}")"
  round="$(node -e 'const d=JSON.parse(process.argv[1]); process.stdout.write(String(d.attempt || 1))' "${decision_json}")"

  if [[ "${action}" == "skip" ]]; then
    out="$(node "${PHASE_BIN}" "${phase_name}" "${ISSUE_KEY}" "${RUN_DIR}" "$@")"
    printf '%s\n' "${out}"
    return 0
  fi

  node "${HOOK}" open "${RUN_DIR}" "${phase_name}" "${round}" || true

  set +e
  out="$(node "${PHASE_BIN}" "${phase_name}" "${ISSUE_KEY}" "${RUN_DIR}" "$@" 2>&1)"
  phase_status=$?
  set -e

  printf '%s\n' "${out}"

  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then
    exit 0
  fi

  if [[ "${phase_status}" -ne 0 ]]; then
    node "${HOOK}" fail "${RUN_DIR}" "${phase_name}" "${round}" "${out}" || true
    return "${phase_status}"
  fi

  if printf '%s\n' "${out}" | grep -q '^PHASE_ALREADY_COMPLETE'; then
    return 0
  fi

  node "${HOOK}" close "${RUN_DIR}" "${phase_name}" "${round}" || true
}
```

Keep `current_round_for_phase` until all tests pass, then remove it if `rg current_round_for_phase` shows no remaining references.

- [ ] **Step 6: Run phase lifecycle and run.sh tests**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs
```

Expected: all tests pass after fixture adjustment.

- [ ] **Step 7: Commit phase lifecycle shell changes**

Run:

```bash
git add skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs skills/qa-plan-orchestrator/scripts/run.sh
git commit -m "fix(qa-plan): track phase lifecycle across resumes"
```

### Task 4: Versioned Round Outputs and Draft Copy Seeds

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

- [ ] **Step 1: Write failing prompt path tests for r1/r2/r3**

Append tests to `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`:

```js
describe('round-tracked output paths', () => {
  it('phase4b attempt 3 uses r3 draft and r3 output summary', async () => {
    const dir = await makeFullRunDir('FEAT-R3')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# r1\n')
      await writeFile(join(dir, 'drafts', 'qa_plan_phase4b_r2.md'), '# r2\n')
      const task = {
        feature_id: 'FEAT-R3',
        latest_draft_phase: 'phase4b',
        latest_draft_path: 'drafts/qa_plan_phase4b_r2.md',
        phase4b_round: 2,
      }
      await writeFile(join(dir, 'task.json'), JSON.stringify(task), 'utf8')

      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-R3', dir, task)
      expect(agent.outputDraftPath).toBe(join(dir, 'drafts', 'qa_plan_phase4b_r3.md'))
      expect(agent.outputFile).toBe(join(dir, 'phase4b_output_r3.md'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase5b attempt 3 uses r3 review output and r3 draft output path', async () => {
    const dir = await makeFullRunDir('FEAT-5B-R3')
    try {
      await writeFile(join(dir, 'drafts', 'qa_plan_phase5a_r2.md'), '# phase5a r2\n')
      const task = {
        feature_id: 'FEAT-5B-R3',
        latest_draft_phase: 'phase5a',
        latest_draft_path: 'drafts/qa_plan_phase5a_r2.md',
        phase5b_round: 2,
      }
      await writeFile(join(dir, 'task.json'), JSON.stringify(task), 'utf8')

      const agent = await buildSinglePhaseReviewAgent('phase5b', 'FEAT-5B-R3', dir, task)
      expect(agent.outputDraftPath).toBe(join(dir, 'drafts', 'qa_plan_phase5b_r3.md'))
      expect(agent.outputFile).toBe(join(dir, 'phase5b_review_output_r3.md'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run prompt tests and confirm they fail**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs
```

Expected: fail because output files are unversioned.

- [ ] **Step 3: Add output path helper in `promptBuilders.mjs`**

In `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`, add near `resolvePhasePaths`:

```js
const ROUND_TRACKED_PHASES = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

function nextRound(task, phaseId) {
  return getNextPhaseRound(task, phaseId)
}

function resolvePhaseOutputFile(phaseId, runDir, task = {}, kind = 'agent') {
  if (!ROUND_TRACKED_PHASES.has(phaseId)) return join(runDir, `${phaseId}_output.md`)
  const round = nextRound(task, phaseId)
  const suffix = kind === 'review' ? 'review_output' : 'output'
  return join(runDir, `${phaseId}_${suffix}_r${round}.md`)
}
```

Update `buildSinglePhaseAgent`:

```js
outputFile: resolvePhaseOutputFile(phaseId, runDir, task),
```

Update `buildSinglePhaseReviewAgent`:

```js
outputFile: resolvePhaseOutputFile(phaseId, runDir, task, 'review'),
```

- [ ] **Step 4: Write failing draft seed tests**

Append to `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`:

```js
import { existsSync } from 'node:fs'
import { seedOutputDraftCopy } from '../lib/runPhase.mjs'

describe('seedOutputDraftCopy', () => {
  it('copies the previous draft into the new round path without overwriting existing output', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'seed-draft-test-'))
    try {
      const inputPath = join(runDir, 'drafts', 'qa_plan_phase4b_r1.md')
      const outputPath = join(runDir, 'drafts', 'qa_plan_phase4b_r2.md')
      writeFileSync(inputPath, '# original\n', 'utf8')

      await seedOutputDraftCopy({ inputDraftPath: inputPath, outputDraftPath: outputPath })
      expect(existsSync(outputPath)).toBe(true)
      expect(readFileSync(outputPath, 'utf8')).toBe('# original\n')

      writeFileSync(outputPath, '# edited\n', 'utf8')
      await seedOutputDraftCopy({ inputDraftPath: inputPath, outputDraftPath: outputPath })
      expect(readFileSync(outputPath, 'utf8')).toBe('# edited\n')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 5: Implement draft copy seeding**

Modify the import list in `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`:

```js
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
```

Add:

```js
export async function seedOutputDraftCopy({ inputDraftPath, outputDraftPath }) {
  if (!inputDraftPath || !outputDraftPath) return
  if (await fileExists(outputDraftPath)) return
  if (!(await fileExists(inputDraftPath))) return
  await mkdir(dirname(outputDraftPath), { recursive: true })
  await copyFile(inputDraftPath, outputDraftPath)
}
```

In `runSpawnPhase`, after building a single phase or review agent and before `runSingleAgent`, call:

```js
await seedOutputDraftCopy({
  inputDraftPath: agent.inputDraftPath || agent.paths?.inputDraftPath,
  outputDraftPath: agent.outputDraftPath,
})
```

If the agent object does not expose `inputDraftPath`, add it in `promptBuilders.mjs` return objects:

```js
inputDraftPath: request.source?.input_draft_path || '',
```

and in review agent:

```js
inputDraftPath: paths.inputDraftPath || '',
```

- [ ] **Step 6: Run round output tests**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
```

Expected: all tests pass.

- [ ] **Step 7: Commit round output changes**

Run:

```bash
git add skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
git commit -m "fix(qa-plan): version retry artifacts by round"
```

### Task 5: All-Attempt Usage Mapping

**Files:**
- Modify: `lib/cost-tracker/usageParser.mjs`
- Modify: `lib/cost-tracker/tests/usageParser.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`
- Test: `lib/cost-tracker/tests/usageParser.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`

- [ ] **Step 1: Write failing usage parser tests for ordered candidates**

Append to `lib/cost-tracker/tests/usageParser.test.mjs`:

```js
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('collectUsageReportsWithFallback ordered candidate objects', () => {
  it('uses summary usage before draft estimate', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'usage-candidates-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'phase4b_output_r2.md'), '## Usage\n\n- input_tokens: 10\n- output_tokens: 20\n')
      await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r2.md'), 'x'.repeat(1000))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          'phase4b::attempt::2': {
            stage: 'phase4b',
            attempt: 2,
            candidates: [
              { path: 'phase4b_output_r2.md', estimate: false },
              { path: 'drafts/qa_plan_phase4b_r2.md', estimate: true },
            ],
          },
        },
        estimator: () => ({ input: 0, output: 250, cache_read: 0, cache_creation: 0 }),
      })

      expect(reports).toEqual([{
        stage: 'phase4b',
        attempt: 2,
        tokens: { input: 10, output: 20, cache_read: 0, cache_creation: 0 },
        source: 'block',
      }])
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('falls back to draft estimate when summary is missing or has no usage', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'usage-candidates-'))
    try {
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'phase6_output_r3.md'), 'completed without usage block')
      await writeFile(join(runDir, 'drafts', 'qa_plan_phase6_r3.md'), 'x'.repeat(400))

      const reports = await collectUsageReportsWithFallback(runDir, {
        stageFiles: {
          'phase6::attempt::3': {
            stage: 'phase6',
            attempt: 3,
            candidates: [
              { path: 'phase6_output_r3.md', estimate: false },
              { path: 'drafts/qa_plan_phase6_r3.md', estimate: true },
            ],
          },
        },
        estimator: () => ({ input: 0, output: 100, cache_read: 0, cache_creation: 0 }),
      })

      expect(reports[0]).toMatchObject({
        stage: 'phase6',
        attempt: 3,
        source: 'estimated',
        tokens: { input: 0, output: 100, cache_read: 0, cache_creation: 0 },
      })
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Implement candidate object support**

Modify `normalizeStageFileEntry` in `lib/cost-tracker/usageParser.mjs`:

```js
function normalizeCandidate(candidate, fallbackEstimate) {
  if (typeof candidate === 'string') return { path: candidate, estimate: fallbackEstimate }
  return {
    path: candidate.path,
    estimate: candidate.estimate !== false,
  }
}

function normalizeStageFileEntry(entry, stageKey) {
  if (typeof entry === 'string') {
    return { stage: stageKey, candidates: [normalizeCandidate(entry, true)], attempt: 1 }
  }

  if (Array.isArray(entry?.candidates)) {
    return {
      stage: entry.stage || stageKey,
      candidates: entry.candidates.map((candidate) => normalizeCandidate(candidate, false)),
      attempt: Number(entry.attempt || 1),
    }
  }

  return {
    stage: entry.stage || stageKey,
    candidates: [normalizeCandidate(entry.path, true)],
    attempt: Number(entry.attempt || 1),
  }
}
```

Update the loop:

```js
const normalized = normalizeStageFileEntry(entry, stage)

for (const candidate of normalized.candidates) {
  const abs = join(runDir, candidate.path)
  let raw
  try {
    raw = await readFile(abs, 'utf8')
  } catch {
    continue
  }

  const parsed = parseUsageCandidate(candidate.path, raw, {
    allowAgentUsageBlocks,
    estimator: candidate.estimate ? estimator : undefined,
  })

  if (parsed) {
    reports.push({ stage: normalized.stage, attempt: normalized.attempt, ...parsed })
    break
  }
}
```

- [ ] **Step 3: Write failing all-round map tests**

Replace the current round-focused tests in `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs` with tests that expect all attempts:

```js
  it('maps every discovered round for phase4a/4b/5a/5b/6', () => {
    const map = buildStageFileMap({
      featureId,
      task: {
        requested_source_families: [],
        deep_research_topics: [],
        phase4a_round: 3,
        phase4b_round: 3,
        phase5a_round: 3,
        phase5b_round: 3,
        phase6_round: 3,
      },
    })

    expect(map['phase4a::attempt::1']).toMatchObject({ stage: 'phase4a', attempt: 1 })
    expect(map['phase4a::attempt::2']).toMatchObject({ stage: 'phase4a', attempt: 2 })
    expect(map['phase4a::attempt::3']).toMatchObject({ stage: 'phase4a', attempt: 3 })
    expect(map['phase5b::attempt::3'].candidates[0].path).toBe('phase5b_review_output_r3.md')
    expect(map['phase5b::attempt::3'].candidates[1].path).toBe('phase5b_review_output.md')
    expect(map['phase5b::attempt::3'].candidates[2].path).toBe('drafts/qa_plan_phase5b_r3.md')
  })
```

- [ ] **Step 4: Implement all-round mappings**

In `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`, replace `currentRound` and `phasePrimaryEntry` with:

```js
function completedRounds(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  const max = round > 0 ? round : 1
  return Array.from({ length: max }, (_, index) => index + 1)
}

function phaseEntry(phaseId, attempt) {
  const draft = `drafts/qa_plan_${phaseId}_r${attempt}.md`
  if (phaseId === 'phase4a') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `phase4a_output_r${attempt}.md`, estimate: false },
        { path: 'phase4a_output.md', estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  if (phaseId === 'phase4b') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `phase4b_output_r${attempt}.md`, estimate: false },
        { path: 'phase4b_output.md', estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  if (phaseId === 'phase5a' || phaseId === 'phase5b') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `${phaseId}_review_output_r${attempt}.md`, estimate: false },
        { path: `${phaseId}_review_output.md`, estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  if (phaseId === 'phase6') {
    return {
      stage: phaseId,
      attempt,
      candidates: [
        { path: `phase6_output_r${attempt}.md`, estimate: false },
        { path: 'phase6_output.md', estimate: false },
        { path: draft, estimate: true },
      ],
    }
  }
  return null
}
```

In `buildStageFileMap`, create one key per attempt:

```js
for (const phaseId of ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']) {
  for (const attempt of completedRounds(task, phaseId)) {
    map[`${phaseId}::attempt::${attempt}`] = phaseEntry(phaseId, attempt)
  }
}
map.phase3 = {
  stage: 'phase3',
  attempt: 1,
  candidates: [
    { path: 'phase3_output.md', estimate: false },
    { path: `context/coverage_ledger_${featureId}.md`, estimate: true },
  ],
}
```

- [ ] **Step 5: Run usage mapping tests**

Run:

```bash
npx vitest run lib/cost-tracker/tests/usageParser.test.mjs skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs
```

Expected: all tests pass.

- [ ] **Step 6: Commit usage mapping**

Run:

```bash
git add lib/cost-tracker/usageParser.mjs lib/cost-tracker/tests/usageParser.test.mjs skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs
git commit -m "fix(qa-plan): aggregate usage across all rounds"
```

### Task 6: Phase Contracts, Prompts, and Draft Usage Guard

**Files:**
- Modify: `skills/qa-plan-orchestrator/references/phase4b-contract.md`
- Modify: `skills/qa-plan-orchestrator/references/review-rubric-phase6.md`
- Modify: `skills/qa-plan-orchestrator/references/subagent-quick-checklist.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase6.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`

- [ ] **Step 1: Write failing prompt/reference tests**

Append to `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`:

```js
  it('phase4b prompt requires Journey Synthesis preservation and forbids draft Usage', async () => {
    const dir = await makeFullRunDir('FEAT-JOURNEY')
    try {
      const agent = await buildSinglePhaseAgent('phase4b', 'FEAT-JOURNEY', dir, {})
      expect(agent.prompt).toContain('Journey Synthesis Table')
      expect(agent.prompt).toContain('copied verbatim')
      expect(agent.prompt).toContain('Do not write `## Usage` inside the draft')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('phase6 prompt mentions the two-scenario canonical minimum', async () => {
    const dir = await makeFullRunDir('FEAT-PHASE6')
    try {
      const agent = await buildSinglePhaseAgent('phase6', 'FEAT-PHASE6', dir, {})
      expect(agent.prompt).toContain('minScenariosPerCanonical = 2')
      expect(agent.prompt).toContain('at least two scenario lines')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
```

Append to `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`:

```js
describe('draft Usage prohibition', () => {
  it('fails when a generated draft contains ## Usage', () => {
    const content = `Plan

- EndToEnd
    - Main flow
        * <P1> Open and save
            - Open the page
            - Confirm the save succeeds

## Usage
- input_tokens: 1
`
    const result = validateNoDraftUsageSection(content)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('Draft markdown must not contain ## Usage')
  })
})
```

Add `validateNoDraftUsageSection` to the import list in that test file.

- [ ] **Step 2: Run prompt and validator tests and confirm they fail**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
```

Expected: fail because the new prompt text and validator export do not exist.

- [ ] **Step 3: Update references**

In `skills/qa-plan-orchestrator/references/phase4b-contract.md`, under `## Output Shape`, add:

```md
- copy `## Journey Synthesis Table` verbatim from the Phase 4a input when it exists
- do not reduce Journey Synthesis Table data rows; validators enforce row-count preservation
- do not write `## Usage` inside the draft markdown file; usage belongs in the phase output summary only
```

In `skills/qa-plan-orchestrator/references/review-rubric-phase6.md`, add:

```md
## Minimum Scenario Count per Canonical Top Layer

Phase 6 runs `validateFinalLayering(..., { minScenariosPerCanonical: 2 })`.
Every canonical top layer must contain at least two scenario lines.

Exact failure shape:

```text
Final draft top layer "<label>" has <n> scenario line(s) but requires at least 2.
```

Decision tree:

1. If the one scenario is too broad, split it into two observable scenarios.
2. If source evidence supports another behavior in the same layer, add that second scenario.
3. If the layer is only a misplaced duplicate, merge it into the correct canonical layer and keep two scenarios in the destination.
4. If the concern is truly out of scope, move it under `Out of Scope / Assumptions` with a scenario-level assumption.

This prevents single-scenario failures such as `Performance / Resilience` containing only one row.
```

In `skills/qa-plan-orchestrator/references/subagent-quick-checklist.md`, add `iOS` under the camelCase examples:

```md
  - `iOS` → "iOS app", "iOS device", or "mobile app on iOS" because `i` followed by `O` matches the camelCase regex
```

Under "For Phase 4b and later", add:

```md
- Did I preserve `## Journey Synthesis Table` from the prior draft without deleting rows?
- Did I keep `## Usage` out of the draft markdown file?
```

Add a Phase 6 block:

```md
### For Phase 6 specifically
- Does every canonical top layer contain at least two scenario lines?
- If a canonical layer has one scenario, did I split it, add an evidence-backed second scenario, or merge it into the correct layer before submitting?
```

- [ ] **Step 4: Update phase descriptions**

In `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs`, add before `${featureTokenBlock}`:

```js

Journey Synthesis preservation: if ${paths.inputDraftPath} contains `## Journey Synthesis Table`, copy that section heading and table verbatim into ${paths.outputDraftPath}. Do not delete data rows; row-count preservation is validator-enforced. Do not write `## Usage` inside the draft markdown file. Usage reporting belongs only in ${runDir}/phase4b_output_r${Number(task?.phase4b_round || 0) + 1}.md or the phase output summary.
```

In `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase6.mjs`, add:

```js

Minimum canonical scenario rule: Phase 6 is validated with minScenariosPerCanonical = 2. Every canonical top layer must have at least two scenario lines. If a layer has one scenario, split it, add an evidence-backed second scenario, or merge it into the correct canonical layer before writing the final draft.
```

- [ ] **Step 5: Add no-draft-Usage validator**

In `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`, export:

```js
export function validateNoDraftUsageSection(content) {
  return /^##\s+Usage\s*$/m.test(String(content || ''))
    ? { ok: false, failures: ['Draft markdown must not contain ## Usage; usage belongs in the phase output summary.'], warnings: [] }
    : { ok: true, failures: [], warnings: [] }
}
```

Call it in `postValidatePhase4a`, `postValidatePhase4b`, `postValidatePhase5a`, `postValidatePhase5b`, and `postValidatePhase6` by adding a `runValidations` check for each draft content:

```js
{ label: 'phase4b draft usage section', result: validateNoDraftUsageSection(content) },
```

Use the phase's draft content variable name in each post-validator.

- [ ] **Step 6: Run prompt and validator tests**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs skills/qa-plan-orchestrator/scripts/test/runEval.test.mjs
```

Expected: all tests pass.

- [ ] **Step 7: Commit contract and prompt updates**

Run:

```bash
git add skills/qa-plan-orchestrator/references/phase4b-contract.md skills/qa-plan-orchestrator/references/review-rubric-phase6.md skills/qa-plan-orchestrator/references/subagent-quick-checklist.md skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase6.mjs skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
git commit -m "docs(qa-plan): harden phase draft contracts"
```

### Task 7: Integration Verification and BCIN-7624 Regression Shape

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`
- Test: targeted orchestrator and cost tracker tests

- [ ] **Step 1: Add an aggregate regression smoke test**

Append to `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs`:

```js
  it('aggregates lifecycle duration and tokens across r1/r2/r3 attempts', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'cost-hook-rounds-'))
    try {
      const { mkdir } = await import('node:fs/promises')
      await mkdir(join(runDir, 'drafts'), { recursive: true })
      await writeFile(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-7624',
        requested_source_families: [],
        deep_research_topics: [],
        phase4b_round: 3,
      }), 'utf8')
      await writeFile(join(runDir, 'phase4b_output_r1.md'), '## Usage\n\n- input_tokens: 10\n- output_tokens: 20\n', 'utf8')
      await writeFile(join(runDir, 'drafts/qa_plan_phase4b_r2.md'), 'x'.repeat(80), 'utf8')
      await writeFile(join(runDir, 'phase4b_output_r3.md'), '## Usage\n\n- input_tokens: 30\n- output_tokens: 40\n', 'utf8')

      runHook(['open', runDir, 'phase4b', '1'])
      runHook(['close', runDir, 'phase4b', '1'])
      runHook(['open', runDir, 'phase4b', '2'])
      runHook(['close', runDir, 'phase4b', '2'])
      runHook(['open', runDir, 'phase4b', '3'])
      runHook(['close', runDir, 'phase4b', '3'])
      runHook(['aggregate', runDir, '--run-id', 'BCIN-7624'])

      const reportJson = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
      const phase4bRows = reportJson.stages.filter((stage) => stage.stage === 'phase4b')
      expect(phase4bRows.map((stage) => stage.attempt)).toEqual([1, 2, 3])
      expect(reportJson.totals.tokens_covered_stages).toBe(3)
      expect(reportJson.totals.input_tokens).toBe(40)
      expect(reportJson.totals.output_tokens).toBeGreaterThan(60)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run targeted regression tests**

Run:

```bash
npx vitest run \
  lib/cost-tracker/tests/lifecycle.test.mjs \
  lib/cost-tracker/tests/index.test.mjs \
  lib/cost-tracker/tests/usageParser.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runShLifecycle.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
```

Expected: all targeted tests pass.

- [ ] **Step 3: Run full test gate**

Run:

```bash
npm test
```

Expected: all tests pass, or the only failures are the known unrelated `agentObjectCreatorUsageClause.test.mjs` failures listed in the Known Baseline section. If new failures appear in files touched by this plan, fix them before finalizing.

- [ ] **Step 4: Commit regression smoke coverage**

Run:

```bash
git add skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs
git commit -m "test(qa-plan): cover lifecycle cost round aggregation"
```

## Self-Review Checklist

- Spec coverage: lifecycle timing is covered in Tasks 1 to 3; `r1/r2/r3` round artifacts are covered in Task 4; token aggregation across attempts is covered in Task 5; Phase 4b/6 contract updates are covered in Task 6; regression verification is covered in Task 7.
- Placeholder scan: no task uses deferred placeholders; each code-changing step includes concrete code or exact edits.
- Type consistency: lifecycle events use existing `kind: start/end` plus optional `lifecycle/status/error`; usage mappings use `{ stage, attempt, candidates: [{ path, estimate }] }`; prompt builders return `outputFile`, `outputDraftPath`, and `inputDraftPath`.
- Isolation: the plan does not edit unrelated `qa-browser-test` agent files despite the current full-suite failure.
