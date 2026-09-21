import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { driveLocalRun } from '../../lib/local-run/driveLocalRun.mjs'
import { saveState } from '../../lib/pipeline/runState.mjs'
import { authorClosed } from './fixtures/pipeline.mjs'
import { localRunSuites } from './fixtures/suites.mjs'
import { writeStage5Stubs, readSpy } from './fixtures/stubBinaries.mjs'

const SQL_XML = '--xml=specs/regression/config/reportEditor/reportSqlView.config.xml'
const FEATURE = 'BCIN-9122'
const passingPolicy = async () => ({ ok: true, errors: [] })

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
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

  const save = async (task) => saveState(runDir, {
    task,
    run: { run_id: FEATURE, feature: FEATURE, finalized_at: null },
  })

  async function plantedTask({ sqlView, extra = {} } = {}) {
    const { task } = await authorClosed({
      runDir,
      feature: FEATURE,
      contract: sqlView.contract,
      envUrl: sqlView.baseUrl,
      env: 'pq2sm',
      automationUser: sqlView.username,
      roleEnv: { primary: 'WDIO_PRIMARY_PASSWORD' },
      ...extra,
    })
    return task
  }

  it('finishes local_run on matching 👉✅ and WDIO 0', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    const result = await driveLocalRun({
      runDir,
      runId: 'run-green',
      task: await plantedTask({ sqlView }),
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })
    expect(result.fail).toBeUndefined()
    expect(result.task.stages.local_run.status).toBe('completed')
    expect(result.task.stages.pr.status).toBe('pending')
    const receipt = readFileSync(join(runDir, 'local-run-command.txt'), 'utf8')
    expect(receipt).toContain(SQL_XML)
    expect(receipt).toContain(`--baseUrl=${sqlView.baseUrl}`)
    expect(receipt).toContain(`--params.credentials.username=${sqlView.username}`)
    const localCost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'local_run')
    expect(localCost.map((event) => `${event.kind}:${event.lifecycle}`)).toEqual([
      'start:open',
      'end:close',
    ])
  })

  it('fails local_run on 👉🚫 and does not start pr', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, {
      wdio: { caseIds: sqlView.caseIds, exitCode: 0, failId: sqlView.caseIds[0] },
    })
    const result = await driveLocalRun({
      runDir,
      runId: 'run-red',
      task: await plantedTask({ sqlView }),
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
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
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    const base = await plantedTask({ sqlView })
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
