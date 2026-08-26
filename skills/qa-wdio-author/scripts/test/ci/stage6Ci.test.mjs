import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { confirmCiRun } from '../../lib/ci/confirmCiRun.mjs'
import { driveCiJob } from '../../lib/ci/driveCiJob.mjs'
import { driveAfterPr } from '../../lib/pipeline/driveAfterPr.mjs'
import { driveFinalize } from '../../lib/finalize/driveFinalize.mjs'
import { lifecycle, readJson } from '../local-run/fixtures/pipeline.mjs'
import { readSpy, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'
import {
  CI_JOB_NAME,
  QUEUE_URL,
  SQL_VIEW_IDENTITY,
  customAppJob,
  jenkinsCannedEnv,
  matchingJob,
  statusReceipt,
} from './fixtures/canned.mjs'
import { FEATURE, jenkinsEnv, plantPrClosed, saveTask, spyCommand } from './fixtures/plant.mjs'

describe('ci_job + ci_run (contract identity, one trigger)', () => {
  let root
  let runDir

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-s6-ci-'))
    runDir = join(root, 'run')
    mkdirSync(runDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  const parsed = (ciJob) => ({ feature: FEATURE, ciJob })
  const save = () => saveTask(runDir)

  it('missing --ci-job packed-halts without spawning jenkins', async () => {
    const { task } = await plantPrClosed(runDir)
    const result = await driveCiJob({
      runDir, runId: FEATURE, parsed: parsed(), task, save: save(),
      env: { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' },
    })
    expect(result.halt).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(result.halt).toContain('PHASE: ci_job')
    expect(result.halt).toContain('--ci-job')
    expect(existsSync(join(runDir, 'halt_ci_job.md'))).toBe(true)
    const saved = readJson(join(runDir, 'task.json'))
    expect(saved.ci_job).toBeNull()
    expect(saved.stages.ci_job.status).toBe('halted')
    expect(saved.stages.ci_run.status).toBe('pending')
    expect(existsSync(join(runDir, 'ci_trigger.json'))).toBe(false)
  })

  it('must-match fail packed-halts and does not POST build', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const { task } = await plantPrClosed(runDir)
    const result = await driveCiJob({
      runDir, runId: FEATURE, parsed: parsed(CI_JOB_NAME), task, save: save(),
      env: jenkinsEnv(stubs, jenkinsCannedEnv({ job: customAppJob(SQL_VIEW_IDENTITY) })),
    })
    expect(result.halt).toContain('HALT_REASON: ci-job-unconfirmed')
    const haltBody = readFileSync(join(runDir, 'halt_ci_job.md'), 'utf8')
    expect(haltBody).toContain('leaf')
    expect(haltBody).toMatch(/MultiJob/)
    expect(haltBody).toContain(SQL_VIEW_IDENTITY.configFile)
    expect(readJson(join(runDir, 'task.json')).ci_job).toBeNull()
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toEqual([])
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'job').length).toBeGreaterThan(0)
  })

  it('CI-green completes ci_run, writes trigger receipt, and one POST', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const { sqlView, task, run } = await plantPrClosed(runDir)
    const result = await driveAfterPr({
      runDir, runId: FEATURE, parsed: parsed(CI_JOB_NAME), task, save: save(),
      env: jenkinsEnv(stubs, jenkinsCannedEnv()), run, mainRoot: root,
    })
    expect(result.fail).toBeUndefined()
    expect(result.halt).toBeUndefined()
    expect(result.task.ci_job).toBe(CI_JOB_NAME)
    expect(result.task.stages.ci_job.status).toBe('completed')
    expect(result.task.stages.ci_run.status).toBe('completed')
    const build = spyCommand(readSpy(stubs.jenkinsSpy), 'build')[0]
    const params = JSON.parse(build.argv[build.argv.indexOf('--params') + 1])
    expect(params).toEqual({
      Branch: sqlView.contract.ci.head,
      Tester: sqlView.username,
      TestURL: sqlView.baseUrl,
      Password: '',
      ExtraArgs: '',
    })
    const trigger = readJson(join(runDir, 'ci_trigger.json'))
    expect(trigger).toMatchObject({ queueUrl: QUEUE_URL, job: CI_JOB_NAME, buildNumber: 42 })
    expect(JSON.stringify(trigger)).not.toMatch(/Password/)
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toHaveLength(1)
    expect(lifecycle(runDir)).toContain('ci_run:end:close')
  })

  it('wrong ConfigFile ParametersAction is CI-red, no halt, no finalize', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const { task, run } = await plantPrClosed(runDir)
    const result = await driveAfterPr({
      runDir, runId: FEATURE, parsed: parsed(CI_JOB_NAME), task, save: save(),
      run, mainRoot: root,
      env: jenkinsEnv(stubs, jenkinsCannedEnv({
        job: matchingJob(SQL_VIEW_IDENTITY),
        status: statusReceipt({ identity: SQL_VIEW_IDENTITY, configFile: 'CustomApp.config.xml' }),
      })),
    })
    expect(result.fail.stderr).not.toContain('HALT_REASON:')
    expect(result.task.stages.ci_job.status).toBe('completed')
    expect(result.task.stages.ci_run.status).toBe('failed')
    expect(result.task.stages.finalize.status).toBe('pending')
    expect(readJson(join(runDir, 'run.json')).finalized_at).toBeNull()
    expect(lifecycle(runDir)).toContain('ci_run:end:fail')
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toHaveLength(1)
  })

  it('uses this POST queueUrl executable, not the leftover sibling', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const { task, run } = await plantPrClosed(runDir)
    await driveAfterPr({
      runDir, runId: FEATURE, parsed: parsed(CI_JOB_NAME), task, save: save(),
      env: jenkinsEnv(stubs, jenkinsCannedEnv()), run, mainRoot: root,
    })
    const spy = readSpy(stubs.jenkinsSpy)
    const queue = spyCommand(spy, 'queue-item')[0]
    expect(queue.argv[queue.argv.indexOf('--url') + 1]).toContain('queue/item/99')
    const status = spyCommand(spy, 'status')[0]
    expect(status.argv[status.argv.indexOf('--build') + 1]).toBe('42')
    expect(status.argv[status.argv.indexOf('--build') + 1]).not.toBe('7')
  })

  it('resume uses persisted queueUrl and never POSTs build twice', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const { sqlView, task } = await plantPrClosed(runDir)
    const env = jenkinsEnv(stubs, jenkinsCannedEnv())
    const afterJob = await driveCiJob({
      runDir, runId: FEATURE, parsed: parsed(CI_JOB_NAME), task, save: save(), env,
    })
    await confirmCiRun({ runDir, task: afterJob.task, env, contract: sqlView.contract })
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toHaveLength(1)
    await confirmCiRun({ runDir, task: afterJob.task, env, contract: sqlView.contract })
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toHaveLength(1)
  })

  it('unmanaged run dir reports and stamps, skipping durable twin', async () => {
    const planted = await plantPrClosed(runDir)
    const task = {
      ...planted.task,
      stages: {
        ...planted.task.stages,
        ci_run: { ...planted.task.stages.ci_run, status: 'completed' },
      },
    }
    const result = await driveFinalize({
      runDir, runId: FEATURE, task, run: planted.run, mainRoot: root,
    })
    expect(result.durableSkipped).toBeTruthy()
    expect(existsSync(join(runDir, 'run_report.json'))).toBe(true)
    expect(readJson(join(runDir, 'run.json')).finalized_at).toBeTruthy()
    expect(existsSync(join(root, 'runs', 'qa-wdio-author'))).toBe(false)
  })
})
