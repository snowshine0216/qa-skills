import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import {
  beginStage, completeStageIfNeeded, ensureStageOpen, failStage, haltStage, pauseStage,
} from '../../lib/pipeline/stageLifecycle.mjs'

const readJsonl = (path) => readFileSync(path, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))

describe('pauseStage', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-pause-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('records spawn_pause and leaves author cost open', async () => {
    const runId = '20260824T000000Z-author-pause'
    const manifestPath = join(runDir, 'spawn_manifest_author.json')
    const begun = await beginStage({
      runDir,
      runId,
      stage: 'author',
      task: defaultTask('BCED-5250'),
    })
    const paused = await pauseStage({
      runDir,
      runId,
      stage: 'author',
      task: begun.task,
      attempt: begun.attempt,
      manifestPath,
    })

    expect(paused.task.stages.author.status).toBe('in_progress')
    expect(paused.attempt).toBe(begun.attempt)

    const cost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
    const authorCost = cost.filter((event) => event.stage === 'author')
    expect(authorCost.map((event) => event.kind)).toEqual(['start'])
    expect(authorCost.some((event) => event.kind === 'end')).toBe(false)

    const trace = readJsonl(join(runDir, 'trace.jsonl'))
    const opens = trace.filter((row) => row.kind === 'stage' && row.stage === 'author')
    expect(opens.map((row) => row.lifecycle)).toEqual(['open'])
    const pause = trace.find((row) => row.kind === 'step' && row.name === 'spawn_pause')
    expect(pause).toMatchObject({
      status: 'ok',
      stage: 'author',
      attempt: begun.attempt,
    })
    expect(pause.reason).toBe(
      `stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST: ${manifestPath}`,
    )
  })
})

describe('failStage', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-fail-stage-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('records a fail cost end and marks the stage failed', async () => {
    const runId = '20260824T000000Z-local-fail'
    const begun = await beginStage({
      runDir,
      runId,
      stage: 'local_run',
      task: defaultTask('BCED-5250'),
    })
    const failed = await failStage({
      runDir,
      runId,
      stage: 'local_run',
      task: begun.task,
      attempt: begun.attempt,
      error: 'missing 👉✅ for [BCED-5250_05]',
    })

    expect(failed.task.stages.local_run.status).toBe('failed')
    expect(failed.task.stages.local_run.error).toBe('missing 👉✅ for [BCED-5250_05]')
    expect(failed.task.stages.local_run.completed_at).toBeTruthy()
    expect(failed.task.stages.pr.status).toBe('pending')
    expect(failed.task.overall_status).toBe('failed')

    const cost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'local_run')
    expect(cost.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(cost[1]).toMatchObject({ lifecycle: 'fail', error: 'missing 👉✅ for [BCED-5250_05]' })

    const trace = readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'stage' && row.stage === 'local_run')
    expect(trace.map((row) => row.lifecycle)).toEqual(['open', 'fail'])
    expect(trace[1].error).toBe('missing 👉✅ for [BCED-5250_05]')
  })
})

describe('ensureStageOpen', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-ensure-open-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('does not append a second author start when cost is already open', async () => {
    const runId = '20260824T000000Z-author-ensure'
    const begun = await beginStage({
      runDir,
      runId,
      stage: 'author',
      task: defaultTask('BCED-5250'),
    })
    const again = await ensureStageOpen({
      runDir,
      runId,
      stage: 'author',
      task: begun.task,
    })

    expect(again.attempt).toBe(begun.attempt)
    expect(again.task.stages.author.status).toBe('in_progress')
    const cost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'author')
      .map((event) => event.kind)
    expect(cost).toEqual(['start'])
    const trace = readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'stage' && row.stage === 'author')
      .map((row) => row.lifecycle)
    expect(trace).toEqual(['open'])
  })
})

describe('haltStage', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-halt-stage-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('keeps one cost start open and stores the halt reason on the task', async () => {
    const runId = '20260826T000000Z-plan-halt'
    const begun = await beginStage({
      runDir,
      runId,
      stage: 'plan',
      task: defaultTask('FEAT-SYN', {}, { runId }),
    })
    const halted = await haltStage({
      runDir,
      runId,
      stage: 'plan',
      task: begun.task,
      attempt: begun.attempt,
      reason: 'HALT_REASON: plan-unconfirmed',
    })

    expect(halted.task.stages.plan.status).toBe('halted')
    expect(halted.task.stages.plan.reason).toBe('HALT_REASON: plan-unconfirmed')
    expect(halted.task.overall_status).toBe('blocked')

    const cost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'plan')
    expect(cost.map((event) => event.kind)).toEqual(['start'])
    expect(cost.some((event) => event.kind === 'end')).toBe(false)

    const trace = readJsonl(join(runDir, 'trace.jsonl'))
    const stageRows = trace.filter((row) => row.kind === 'stage' && row.stage === 'plan')
    expect(stageRows.map((row) => row.lifecycle)).toEqual(['open'])
    const halt = trace.find((row) => row.kind === 'step' && row.name === 'phase_halt')
    expect(halt).toMatchObject({
      status: 'halted',
      stage: 'plan',
      attempt: begun.attempt,
      reason: 'HALT_REASON: plan-unconfirmed',
    })
  })
})

describe('resume after halt', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-halt-resume-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  async function haltPlan() {
    const runId = '20260826T000000Z-plan-resume'
    const begun = await beginStage({
      runDir,
      runId,
      stage: 'plan',
      task: defaultTask('FEAT-SYN', {}, { runId }),
    })
    const halted = await haltStage({
      runDir,
      runId,
      stage: 'plan',
      task: begun.task,
      attempt: begun.attempt,
      reason: 'HALT_REASON: plan-unconfirmed',
    })
    return { runId, begun, halted }
  }

  function planCostKinds() {
    return readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'plan')
      .map((event) => event.kind)
  }

  function planStageOpens() {
    return readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'stage' && row.stage === 'plan' && row.lifecycle === 'open')
  }

  it('ensureStageOpen after halt does not duplicate cost start or trace open', async () => {
    const { runId, begun, halted } = await haltPlan()
    const resumed = await ensureStageOpen({
      runDir,
      runId,
      stage: 'plan',
      task: halted.task,
    })

    expect(resumed.attempt).toBe(begun.attempt)
    expect(planCostKinds()).toEqual(['start'])
    expect(planStageOpens()).toHaveLength(1)
  })

  it('completeStageIfNeeded after halt reuses the open attempt', async () => {
    const { runId, begun, halted } = await haltPlan()
    const finished = await completeStageIfNeeded({
      runDir,
      runId,
      stage: 'plan',
      task: halted.task,
    })

    expect(finished.attempt).toBe(begun.attempt)
    expect(finished.task.stages.plan.status).toBe('completed')
    expect(planCostKinds()).toEqual(['start', 'end'])
    expect(planStageOpens()).toHaveLength(1)
    const lifecycles = readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'stage' && row.stage === 'plan')
      .map((row) => row.lifecycle)
    expect(lifecycles).toEqual(['open', 'close'])
  })
})

describe('beginStage idempotency', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-begin-twice-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('returns the same attempt and does not append a second open', async () => {
    const runId = '20260826T000000Z-begin-twice'
    const first = await beginStage({
      runDir,
      runId,
      stage: 'analyze',
      task: defaultTask('FEAT-SYN', {}, { runId }),
    })
    const second = await beginStage({
      runDir,
      runId,
      stage: 'analyze',
      task: first.task,
    })

    expect(second.attempt).toBe(first.attempt)
    const cost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'analyze')
      .map((event) => event.kind)
    expect(cost).toEqual(['start'])
    const opens = readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'stage' && row.stage === 'analyze' && row.lifecycle === 'open')
    expect(opens).toHaveLength(1)
  })
})
