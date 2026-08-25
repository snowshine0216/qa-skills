import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { confirmCiJob } from '../../lib/ci/confirmCiJob.mjs'
import { writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'
import { customAppJob, jenkinsCannedEnv, matchingJob } from './fixtures/canned.mjs'

describe('confirmCiJob', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-ci-job-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('reports missing without spawning jenkins', async () => {
    const result = await confirmCiJob({
      task: { ci_job: null },
      env: { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' },
    })
    expect(result.status).toBe('missing')
  })

  it('throws UsageError on a different --ci-job after persist before lookup', async () => {
    await expect(confirmCiJob({
      task: { ci_job: 'LibraryWeb_A' },
      ciJob: 'LibraryWeb_B',
      env: { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' },
    })).rejects.toBeInstanceOf(UsageError)
  })

  it('clashes after ci_job completed without spawning jenkins', async () => {
    await expect(confirmCiJob({
      task: {
        ci_job: 'LibraryWeb_A',
        stages: { ci_job: { status: 'completed' } },
      },
      ciJob: 'LibraryWeb_B',
      env: { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' },
    })).rejects.toBeInstanceOf(UsageError)
  })

  it('skips lookup when ci_job is already completed and the flag matches', async () => {
    const result = await confirmCiJob({
      task: {
        ci_job: 'LibraryWeb_A',
        stages: { ci_job: { status: 'completed' } },
      },
      ciJob: 'LibraryWeb_A',
      env: { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' },
    })
    expect(result.status).toBe('complete')
  })

  it('returns invalid when the named job fails must-match', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const result = await confirmCiJob({
      task: { ci_job: null },
      ciJob: 'LibraryWeb_CustomApp',
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        ...jenkinsCannedEnv({ job: customAppJob() }),
      },
    })
    expect(result.status).toBe('invalid')
    expect(result.errors.join(' ')).toMatch(/ConfigFile/)
  })

  it('returns valid for a matching leaf and does not treat 404 as usage', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const valid = await confirmCiJob({
      task: { ci_job: null },
      ciJob: matchingJob().name,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        ...jenkinsCannedEnv({ job: matchingJob() }),
      },
    })
    expect(valid.status).toBe('valid')
    expect(valid.name).toBe(matchingJob().name)

    const missing = await confirmCiJob({
      task: { ci_job: null },
      ciJob: 'LibraryWeb_Missing',
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        ...jenkinsCannedEnv({ job: matchingJob(), jobExit: 1 }),
      },
    })
    expect(missing.status).toBe('invalid')
    expect(missing.errors.join(' ')).toMatch(/exist|404|jenkins/i)
  })
})
