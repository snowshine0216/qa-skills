import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { saveState } from '../../lib/pipeline/runState.mjs'
import { drivePr } from '../../lib/pr/drivePr.mjs'
import { authorClosed } from '../local-run/fixtures/pipeline.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { STUB_PR_URL, readSpy, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'

const FEATURE = 'BCIN-9122'
const { sqlView } = localRunSuites()
const passingPolicy = async () => ({ ok: true, errors: [] })

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

describe('drivePr', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-drive-pr-'))
    runDir = join(root, 'run')
    worktreePath = join(root, 'wt')
    mkdirSync(runDir, { recursive: true })
    mkdirSync(worktreePath, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  const envFor = (stubs, extra = {}) => ({
    ...process.env,
    VITEST: 'true',
    QA_WDIO_WORKTREE: worktreePath,
    QA_WDIO_GIT: stubs.git,
    QA_WDIO_GIT_SPY: stubs.gitSpy,
    QA_WDIO_GH: stubs.gh,
    QA_WDIO_GH_SPY: stubs.ghSpy,
    QA_WDIO_GH_LIST: 'empty',
    ...extra,
  })

  const save = async (task) => saveState(runDir, {
    task,
    run: { run_id: FEATURE, feature: FEATURE, finalized_at: null },
  })

  async function plantedTask() {
    const { task } = await authorClosed({
      runDir,
      feature: FEATURE,
      contract: sqlView.contract,
      envUrl: sqlView.baseUrl,
      env: 'pq2sm',
      automationUser: sqlView.username,
    })
    return {
      ...task,
      stages: { ...task.stages, local_run: { ...task.stages.local_run, status: 'completed' } },
    }
  }

  it('finishes pr and stamps pr_url', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: sqlView.head } })
    const result = await drivePr({
      runDir, runId: 'pr-green', task: await plantedTask(), save, env: envFor(stubs),
      verifyPolicyFn: passingPolicy, changedPathsFn: () => [],
    })
    expect(result.fail).toBeUndefined()
    expect(result.task.stages.pr.status).toBe('completed')
    expect(result.task.pr_url).toBe(STUB_PR_URL)
    expect(result.task.stages.ci_job.status).toBe('pending')
    const prCost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'pr')
    expect(prCost.map((event) => `${event.kind}:${event.lifecycle}`)).toEqual([
      'start:open',
      'end:close',
    ])
  })

  it('is idempotent when pr is completed and pr_url is set', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: sqlView.head } })
    const base = await plantedTask()
    const task = {
      ...base,
      pr_url: STUB_PR_URL,
      stages: { ...base.stages, pr: { ...base.stages.pr, status: 'completed' } },
    }
    const result = await drivePr({
      runDir, runId: 'pr-done', task, save, env: envFor(stubs),
    })
    expect(result.task).toBe(task)
    expect(readSpy(stubs.gitSpy)).toEqual([])
    expect(readSpy(stubs.ghSpy)).toEqual([])
  })

  it('failStage on git push error is exit-3 shape, not a halt', async () => {
    const stubs = writeStage5Stubs(root, { gh: { head: sqlView.head } })
    const result = await drivePr({
      runDir,
      runId: 'pr-red',
      task: await plantedTask(),
      save,
      env: envFor(stubs, { QA_WDIO_GIT_FAIL: 'push' }),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })
    expect(result.fail.stderr).toBeTruthy()
    expect(result.fail.stderr).not.toContain('HALT_REASON:')
    expect(result.task.stages.pr.status).toBe('failed')
    expect(result.task.stages.ci_job.status).toBe('pending')
    const prCost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
      .filter((event) => event.stage === 'pr')
    expect(prCost.map((event) => `${event.kind}:${event.lifecycle}`)).toEqual([
      'start:open',
      'end:fail',
    ])
  })
})
