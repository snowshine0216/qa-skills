import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { beginStage, ensureStageOpen, failStage, pauseStage } from '../../lib/pipeline/stageLifecycle.mjs'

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
