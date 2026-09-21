import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { driveLocalRun } from '../../lib/local-run/driveLocalRun.mjs'
import { saveState } from '../../lib/pipeline/runState.mjs'
import { authorClosed, lifecycle, readJson } from './fixtures/pipeline.mjs'
import { localRunSuites } from './fixtures/suites.mjs'
import { readSpy, writeStage5Stubs } from './fixtures/stubBinaries.mjs'

const SQL_XML = '--xml=specs/regression/config/reportEditor/reportSqlView.config.xml'
const FEATURE = 'BCIN-9122'
const passingPolicy = async () => ({ ok: true, errors: [] })

describe('local_run pipeline (contract command, no halt)', () => {
  let root
  let runDir
  let worktreePath

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-s5-local-'))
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
    QA_WDIO_GIT: stubs.git,
    QA_WDIO_GIT_SPY: stubs.gitSpy,
    QA_WDIO_GH: stubs.gh,
    QA_WDIO_GH_SPY: stubs.ghSpy,
  })

  const save = async (task) => saveState(runDir, {
    task,
    run: { run_id: FEATURE, feature: FEATURE, finalized_at: null },
  })

  async function plantSqlView() {
    const { sqlView } = localRunSuites()
    const { task } = await authorClosed({
      runDir,
      feature: FEATURE,
      contract: sqlView.contract,
      envUrl: sqlView.baseUrl,
      env: 'pq2sm',
      automationUser: sqlView.username,
    })
    return { sqlView, task }
  }

  it('incomplete marks exits 3, does not start pr or ci_job, does not halt', async () => {
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: [], exitCode: 0 } })
    const { sqlView, task } = await plantSqlView()
    const result = await driveLocalRun({
      runDir,
      runId: 'run-incomplete',
      task,
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })
    expect(result.fail.stderr).toBeTruthy()
    expect(result.fail.stderr).not.toContain('HALT_REASON:')
    expect(result.fail.stderr).toContain(`[${sqlView.caseIds[0]}]`)

    const saved = readJson(join(runDir, 'task.json'))
    expect(saved.stages.local_run.status).toBe('failed')
    expect(saved.stages.pr.status).toBe('pending')
    expect(saved.stages.ci_job.status).toBe('pending')
    expect(saved.stages.ci_run.status).toBe('pending')
    expect(saved.stages.finalize.status).toBe('pending')
    expect(readJson(join(runDir, 'run.json')).finalized_at).toBeNull()
    expect(existsSync(join(runDir, 'pr.json'))).toBe(false)

    const cost = lifecycle(runDir)
    expect(cost).toContain('local_run:start:open')
    expect(cost).toContain('local_run:end:fail')
    expect(cost.some((entry) => entry.startsWith('pr:'))).toBe(false)
    expect(cost.some((entry) => entry.startsWith('ci_job:'))).toBe(false)

    expect(readSpy(stubs.gitSpy)).toEqual([])
    expect(readSpy(stubs.ghSpy)).toEqual([])
    expect(readFileSync(join(runDir, 'local-run-command.txt'), 'utf8')).toContain('HEADLESS=1')
  })

  it('WDIO exit 1 fails local_run and leaves later stages pending', async () => {
    const { sqlView, task } = await plantSqlView()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 1 } })
    const result = await driveLocalRun({
      runDir,
      runId: 'run-exit-1',
      task,
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })
    expect(result.fail.stderr).not.toContain('HALT_REASON:')
    const saved = readJson(join(runDir, 'task.json'))
    expect(saved.stages.local_run.status).toBe('failed')
    expect(saved.stages.pr.status).toBe('pending')
  })

  it('receipt and spy argv match the contract local-green command', async () => {
    const { sqlView, task } = await plantSqlView()
    const stubs = writeStage5Stubs(root, { wdio: { caseIds: sqlView.caseIds, exitCode: 0 } })
    await driveLocalRun({
      runDir,
      runId: 'run-receipt',
      task,
      save,
      env: envFor(stubs),
      verifyPolicyFn: passingPolicy,
      changedPathsFn: () => [],
    })

    const receipt = readFileSync(join(runDir, 'local-run-command.txt'), 'utf8')
    expect(receipt).toContain('HEADLESS=1 npm run regression --')
    expect(receipt).toContain(SQL_XML)
    expect(receipt).toContain(`--baseUrl=${sqlView.baseUrl}`)
    expect(receipt).toContain(`--params.credentials.username=${sqlView.username}`)
    expect(receipt).toMatch(/--params\.credentials\.password=\s*$/m)
    expect(receipt).not.toContain('--tcList')
    expect(receipt).not.toMatch(/spectre/i)
    expect(receipt).not.toMatch(/password=\S/)
    expect(receipt).not.toMatch(/ItemInfo/)

    const spy = readSpy(stubs.wdioSpy)
    expect(spy.length).toBeGreaterThan(0)
    expect(spy[0].cwd.endsWith('tests/wdio')).toBe(true)
    expect(spy[0].HEADLESS).toBe('1')
    const argv = spy[0].argv.join(' ')
    expect(argv).toContain('regression')
    expect(argv).toContain(SQL_XML)
    expect(argv).toContain(`--params.credentials.username=${sqlView.username}`)
    expect(argv).toMatch(/--params\.credentials\.password=(?:\s|$)/)
    expect(argv).not.toContain('--tcList')
  })
})
