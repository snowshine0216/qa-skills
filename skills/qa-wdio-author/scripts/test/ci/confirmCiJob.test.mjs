import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { confirmCiJob } from '../../lib/ci/confirmCiJob.mjs'
import { writeStage5Stubs } from '../local-run/fixtures/stubBinaries.mjs'
import {
  customAppJob, jenkinsCannedEnv, matchingJob, SQL_VIEW_IDENTITY, SQL_VIEW_TESTER,
} from './fixtures/canned.mjs'

const CONTRACT = loadContractFixture('tc-shape')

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
      contract: CONTRACT,
    })
    expect(result.status).toBe('missing')
  })

  it('throws UsageError on a different --ci-job after persist before lookup', async () => {
    await expect(confirmCiJob({
      task: { ci_job: 'LibraryWeb_A' },
      ciJob: 'LibraryWeb_B',
      env: { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' },
      contract: CONTRACT,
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
      contract: CONTRACT,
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
      contract: CONTRACT,
    })
    expect(result.status).toBe('complete')
  })

  it('returns invalid when the named job fails must-match', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const result = await confirmCiJob({
      task: { ci_job: null },
      ciJob: 'LibraryWeb_CustomApp',
      contract: CONTRACT,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        ...jenkinsCannedEnv({ job: customAppJob(SQL_VIEW_IDENTITY) }),
      },
    })
    expect(result.status).toBe('invalid')
    expect(result.errors.join(' ')).toMatch(/ConfigFile/)
    expect(result.errors.join(' ')).toContain(SQL_VIEW_IDENTITY.configFile)
  })

  it('returns valid for a matching leaf and does not treat 404 as usage', async () => {
    const stubs = writeStage5Stubs(root, { jenkins: true })
    const valid = await confirmCiJob({
      task: { ci_job: null, automation_user: SQL_VIEW_TESTER },
      ciJob: matchingJob(SQL_VIEW_IDENTITY).name,
      contract: CONTRACT,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        ...jenkinsCannedEnv({ job: matchingJob(SQL_VIEW_IDENTITY) }),
      },
    })
    expect(valid.status).toBe('valid')
    expect(valid.name).toBe(matchingJob(SQL_VIEW_IDENTITY).name)

    const missing = await confirmCiJob({
      task: { ci_job: null },
      ciJob: 'LibraryWeb_Missing',
      contract: CONTRACT,
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        ...jenkinsCannedEnv({ job: matchingJob(SQL_VIEW_IDENTITY), jobExit: 1 }),
      },
    })
    expect(missing.status).toBe('invalid')
    expect(missing.errors.join(' ')).toMatch(/exist|404|jenkins/i)
  })

  describe('stored Tester vs automation_user (tracked Jenkinsfile resets Tester)', () => {
    const SPEC = CONTRACT.spec_paths[0]

    function plantSpec(worktree, text) {
      const file = join(worktree, SPEC)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text)
    }

    async function confirmWithTester({ tester, worktree }) {
      const stubs = writeStage5Stubs(root, { jenkins: true })
      const job = matchingJob(SQL_VIEW_IDENTITY, { parameters: { Tester: tester } })
      return confirmCiJob({
        task: { ci_job: null, automation_user: 'report.export' },
        ciJob: job.name,
        contract: CONTRACT,
        env: {
          ...process.env,
          VITEST: 'true',
          QA_WDIO_WORKTREE: worktree,
          QA_WDIO_JENKINS: stubs.jenkins,
          QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
          ...jenkinsCannedEnv({ job }),
        },
      })
    }

    it('rejects a job whose stored Tester differs when the spec reads run credentials', async () => {
      const worktree = join(root, 'wt')
      plantSpec(worktree, 'const credentials = () => browsers.params.credentials;\n')
      const result = await confirmWithTester({ tester: 'app', worktree })
      expect(result.status).toBe('invalid')
      const text = result.errors.join(' ')
      expect(text).toContain("stored Tester 'app'")
      expect(text).toContain(SPEC)
      expect(text).toMatch(/tests\/wdio\/constants\//)
    })

    it('accepts the same job when the spec pins its users', async () => {
      const worktree = join(root, 'wt')
      plantSpec(worktree, 'const credentials = () => advancedPdfSettingsPrimaryUser;\n')
      const result = await confirmWithTester({ tester: 'app', worktree })
      expect(result.status).toBe('valid')
    })

    it('accepts a job whose stored Tester is the automation user without reading specs', async () => {
      const result = await confirmWithTester({ tester: 'report.export', worktree: '' })
      expect(result.status).toBe('valid')
    })

    it('fails closed when the spec cannot be read from the worktree', async () => {
      const result = await confirmWithTester({ tester: 'app', worktree: join(root, 'absent') })
      expect(result.status).toBe('invalid')
      expect(result.errors.join(' ')).toContain('unreadable in the worktree')
    })
  })
})
