import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'
import { readSpy, writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'
import { STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'
import { haltThenApprove, lifecycle, materializeResume, readJson } from '../local-run/fixtures/pipeline.mjs'
import {
  CI_JOB_NAME,
  QUEUE_URL,
  customAppJob,
  jenkinsCannedEnv,
  matchingJob,
  statusReceipt,
} from './fixtures/canned.mjs'

function spyCommand(entries, command) {
  return entries.filter((entry) => entry.argv.includes(command))
}

function buildParams(entries) {
  const build = spyCommand(entries, 'build')[0]
  expect(build, 'expected a build spy entry').toBeTruthy()
  const json = build.argv[build.argv.indexOf('--params') + 1]
  return JSON.parse(json)
}

describe('Stage 6 ci_job + ci_run + finalize (A2–A6)', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s6-ci-'))
    origin = createGitOrigin()
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  it('A2: missing --ci-job packed-halts without spawning jenkins', async () => {
    const stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 5, exitCode: 0 } })
    const { first, env } = await haltThenApprove({ mainRoot, origin, stubs })
    const closed = await materializeResume({ runId: first.runId, env })
    expect(closed.exitCode).toBe(5)
    expect(closed.stderr).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(closed.stderr).toContain('PHASE: ci_job')
    expect(closed.stderr).toContain('--ci-job')
    expect(existsSync(join(first.runDir, 'halt_ci_job.md'))).toBe(true)
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.ci_job).toBeNull()
    expect(task.stages.pr.status).toBe('completed')
    expect(task.stages.ci_job.status).toBe('halted')
    expect(task.stages.ci_run.status).toBe('pending')
    expect(readJson(join(first.runDir, 'run.json')).finalized_at).toBeNull()
    expect(existsSync(join(first.runDir, 'ci_trigger.json'))).toBe(false)
  })

  it('A2: must-match fail packed-halts and does not POST build', async () => {
    const stubs = writeStage5Stubs(mainRoot, {
      wdio: { checks: 5, exitCode: 0 },
      jenkins: true,
    })
    const { first, env } = await haltThenApprove({
      mainRoot, origin, stubs, extraEnv: jenkinsCannedEnv({ job: customAppJob() }),
    })
    const closed = await materializeResume({
      runId: first.runId,
      env,
      extraArgv: ['--ci-job', CI_JOB_NAME],
    })
    expect(closed.exitCode).toBe(5)
    expect(closed.stderr).toContain('HALT_REASON: ci-job-unconfirmed')
    expect(existsSync(join(first.runDir, 'halt_ci_job.md'))).toBe(true)
    const haltBody = (await import('node:fs')).readFileSync(join(first.runDir, 'halt_ci_job.md'), 'utf8')
    expect(haltBody).toContain('leaf')
    expect(haltBody).toContain(WDIO_BRANCH)
    expect(haltBody).toMatch(/MultiJob/)
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.ci_job).toBeNull()
    expect(task.stages.ci_job.status).toBe('halted')
    expect(task.stages.ci_run.status).toBe('pending')
    expect(readJson(join(first.runDir, 'run.json')).finalized_at).toBeNull()
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toEqual([])
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'job').length).toBeGreaterThan(0)
  })

  it('A3: CI-green closes ci_run, writes run_report.json, and finalizes', async () => {
    const stubs = writeStage5Stubs(mainRoot, {
      wdio: { checks: 5, exitCode: 0 },
      jenkins: true,
    })
    const { first, env } = await haltThenApprove({
      mainRoot, origin, stubs, extraEnv: jenkinsCannedEnv(),
    })
    const closed = await materializeResume({
      runId: first.runId,
      env,
      extraArgv: ['--ci-job', CI_JOB_NAME],
    })
    expect(closed.exitCode).toBe(0)
    expect(closed.stderr).not.toContain('HALT_REASON:')
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.ci_job).toBe(CI_JOB_NAME)
    expect(task.stages.ci_job.status).toBe('completed')
    expect(task.stages.ci_run.status).toBe('completed')
    expect(task.stages.finalize.status).toBe('completed')
    expect(readJson(join(first.runDir, 'run.json')).finalized_at).toBeTruthy()
    expect(existsSync(join(first.runDir, 'run_report.json'))).toBe(true)
    const report = readJson(join(first.runDir, 'run_report.json'))
    expect(report.run.finalized_at).toBeTruthy()
    expect(report.stages.map((row) => row.stage)).toEqual([...STAGE_ORDER])
    expect(report.stages.find((row) => row.stage === 'local_run')).toMatchObject({
      gate: 'local_run', outcome: 'closed',
    })
    expect(report.stages.find((row) => row.stage === 'ci_run')).toMatchObject({
      gate: 'ci_run', outcome: 'closed',
    })
    expect(report.stages.find((row) => row.stage === 'finalize')).toMatchObject({
      gate: 'finalize', outcome: 'closed',
    })
    const cost = lifecycle(first.runDir)
    expect(cost).toContain('ci_run:end:close')
    expect(cost).toContain('finalize:end:close')
    const params = buildParams(readSpy(stubs.jenkinsSpy))
    expect(params).toEqual({
      Branch: WDIO_BRANCH,
      Tester: 'eligible',
      TestURL: ENV_URLS.u6btx,
      Password: '',
      ExtraArgs: '',
    })
    const trigger = readJson(join(first.runDir, 'ci_trigger.json'))
    expect(trigger.queueUrl).toBe(QUEUE_URL)
    expect(trigger.job).toBe(CI_JOB_NAME)
    expect(trigger.buildNumber).toBe(42)
    expect(JSON.stringify(trigger)).not.toMatch(/Password/)
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toHaveLength(1)
  })

  it('A4: SUCCESS with wrong ConfigFile is CI-red, no halt, no finalize, one POST', async () => {
    const stubs = writeStage5Stubs(mainRoot, {
      wdio: { checks: 5, exitCode: 0 },
      jenkins: true,
    })
    const { first, env } = await haltThenApprove({
      mainRoot,
      origin,
      stubs,
      extraEnv: jenkinsCannedEnv({
        job: matchingJob(),
        status: statusReceipt({ configFile: 'CustomApp.config.xml' }),
      }),
    })
    const closed = await materializeResume({
      runId: first.runId,
      env,
      extraArgv: ['--ci-job', CI_JOB_NAME],
    })
    expect(closed.exitCode).toBe(3)
    expect(closed.stderr).not.toContain('HALT_REASON:')
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.stages.ci_job.status).toBe('completed')
    expect(task.stages.ci_run.status).toBe('failed')
    expect(task.stages.finalize.status).toBe('pending')
    expect(readJson(join(first.runDir, 'run.json')).finalized_at).toBeNull()
    expect(existsSync(join(first.runDir, 'run_report.json'))).toBe(false)
    const cost = lifecycle(first.runDir)
    expect(cost).toContain('ci_run:end:fail')
    expect(cost.some((entry) => entry.startsWith('finalize:'))).toBe(false)
    expect(spyCommand(readSpy(stubs.jenkinsSpy), 'build')).toHaveLength(1)
  })

  it('A5: gate uses this POST queueUrl executable, not the leftover sibling', async () => {
    const stubs = writeStage5Stubs(mainRoot, {
      wdio: { checks: 5, exitCode: 0 },
      jenkins: true,
    })
    const { first, env } = await haltThenApprove({
      mainRoot, origin, stubs, extraEnv: jenkinsCannedEnv(),
    })
    await materializeResume({
      runId: first.runId,
      env,
      extraArgv: ['--ci-job', CI_JOB_NAME],
    })
    const spy = readSpy(stubs.jenkinsSpy)
    const queue = spyCommand(spy, 'queue-item')[0]
    expect(queue).toBeTruthy()
    expect(queue.argv[queue.argv.indexOf('--url') + 1]).toContain('queue/item/99')
    const status = spyCommand(spy, 'status')[0]
    expect(status).toBeTruthy()
    expect(status.argv[status.argv.indexOf('--build') + 1]).toBe('42')
    expect(status.argv[status.argv.indexOf('--build') + 1]).not.toBe('7')
  })

  it('A6: unmanaged QA_WDIO_RUN_DIR still reports and stamps, skipping durable twin', async () => {
    const stubs = writeStage5Stubs(mainRoot, {
      wdio: { checks: 5, exitCode: 0 },
      jenkins: true,
    })
    const unmanaged = join(mainRoot, 'unmanaged-run')
    mkdirSync(unmanaged, { recursive: true })
    const { first, env } = await haltThenApprove({
      mainRoot,
      origin,
      stubs,
      extraEnv: { QA_WDIO_RUN_DIR: unmanaged, ...jenkinsCannedEnv() },
    })
    const closed = await materializeResume({
      runId: first.runId,
      env,
      extraArgv: ['--ci-job', CI_JOB_NAME],
    })
    expect(closed.exitCode).toBe(0)
    expect(`${closed.stderr}\n${closed.stdout}`).toContain('DURABLE_RECORD_SKIPPED')
    expect(existsSync(join(unmanaged, 'run_report.json'))).toBe(true)
    expect(readJson(join(unmanaged, 'run.json')).finalized_at).toBeTruthy()
    expect(existsSync(join(mainRoot, 'runs', 'qa-wdio-author'))).toBe(false)
  })
})
