import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { driveLocalRun } from '../../lib/local-run/driveLocalRun.mjs'
import { defaultTask, saveState } from '../../lib/pipeline/runState.mjs'
import { writeStage5Stubs, readSpy } from './fixtures/stubBinaries.mjs'

const BASE_URL = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function authorClosedTask() {
  const task = defaultTask('BCED-5250', { env: 'u6btx', envUrl: BASE_URL })
  return {
    ...task,
    automation_user: 'eligible',
    env_url: BASE_URL,
    stages: {
      ...task.stages,
      init: { ...task.stages.init, status: 'completed' },
      inputs: { ...task.stages.inputs, status: 'completed' },
      bind: { ...task.stages.bind, status: 'completed' },
      plan: { ...task.stages.plan, status: 'completed' },
      author: { ...task.stages.author, status: 'completed' },
    },
  }
}

describe('driveLocalRun', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-drive-local-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(join(worktreePath, 'tests/wdio'), { recursive: true })
    mkdirSync(runDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  const envFor = (stubs) => ({
    ...process.env,
    VITEST: 'true',
    QA_WDIO_WORKTREE: worktreePath,
    QA_WDIO_RUNNER: stubs.wdio,
    QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
  })

  const save = async (task) => saveState(runDir, { task, run: { run_id: 'BCED-5250', finalized_at: null } })

  it('finishes local_run on five 👉✅ and WDIO 0', async () => {
    const stubs = writeStage5Stubs(root, { wdio: { checks: 5, exitCode: 0 } })
    const result = await driveLocalRun({
      runDir,
      runId: 'run-green',
      task: authorClosedTask(),
      save,
      env: envFor(stubs),
    })
    expect(result.fail).toBeUndefined()
    expect(result.task.stages.local_run.status).toBe('completed')
    expect(result.task.stages.pr.status).toBe('pending')
    const localCost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'local_run')
    expect(localCost.map((event) => `${event.kind}:${event.lifecycle}`)).toEqual([
      'start:open',
      'end:close',
    ])
  })

  it('fails local_run on four 👉✅ and does not start pr', async () => {
    const stubs = writeStage5Stubs(root, { wdio: { checks: 4, exitCode: 0 } })
    const result = await driveLocalRun({
      runDir,
      runId: 'run-red',
      task: authorClosedTask(),
      save,
      env: envFor(stubs),
    })
    expect(result.fail.stderr).toBeTruthy()
    expect(result.fail.stderr).not.toContain('HALT_REASON:')
    expect(result.task.stages.local_run.status).toBe('failed')
    expect(result.task.stages.pr.status).toBe('pending')
    expect(result.task.stages.ci_job.status).toBe('pending')
    const localCost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'local_run')
    expect(localCost.map((event) => `${event.kind}:${event.lifecycle}`)).toEqual([
      'start:open',
      'end:fail',
    ])
  })

  it('is idempotent when local_run already completed', async () => {
    const stubs = writeStage5Stubs(root, { wdio: { checks: 5, exitCode: 0 } })
    const base = authorClosedTask()
    const task = {
      ...base,
      stages: { ...base.stages, local_run: { ...base.stages.local_run, status: 'completed' } },
    }
    const result = await driveLocalRun({
      runDir,
      runId: 'run-done',
      task,
      save,
      env: envFor(stubs),
    })
    expect(result.task).toBe(task)
    expect(readSpy(stubs.wdioSpy)).toEqual([])
  })
})
