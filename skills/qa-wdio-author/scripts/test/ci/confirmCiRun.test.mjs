import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { confirmCiRun } from '../../lib/ci/confirmCiRun.mjs'
import { writeCiTrigger } from '../../lib/ci/persistTrigger.mjs'
import { writeStage5Stubs, readSpy } from '../local-run/fixtures/stubBinaries.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import {
  CI_JOB_NAME,
  QUEUE_URL,
  THIS_BUILD,
  SQL_VIEW_IDENTITY,
  jenkinsCannedEnv,
  queueItemReceipt,
  statusReceipt,
} from './fixtures/canned.mjs'

const CONTRACT = loadContractFixture('tc-shape')

describe('confirmCiRun crash-window resume', () => {
  let root
  let runDir

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-ci-run-'))
    runDir = join(root, 'run')
    mkdirSync(runDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('uses persisted buildNumber when the queue item is already gone', async () => {
    const { sqlView } = localRunSuites()
    const stubs = writeStage5Stubs(root, { jenkins: true })
    await writeCiTrigger(runDir, {
      queueUrl: QUEUE_URL, job: CI_JOB_NAME, buildNumber: THIS_BUILD,
    })
    const result = await confirmCiRun({
      runDir,
      contract: CONTRACT,
      task: {
        ci_job: CI_JOB_NAME,
        automation_user: sqlView.username,
        env_url: sqlView.baseUrl,
      },
      env: {
        ...process.env,
        VITEST: 'true',
        QA_WDIO_JENKINS: stubs.jenkins,
        QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
        QA_WDIO_CI_POLL_MS: '0',
        ...jenkinsCannedEnv({
          queueItem: queueItemReceipt({ gone: true }),
          status: statusReceipt({ identity: SQL_VIEW_IDENTITY }),
        }),
      },
    })
    expect(result.green).toBe(true)
    expect(result.trigger.buildNumber).toBe(THIS_BUILD)
    const spy = readSpy(stubs.jenkinsSpy)
    expect(spy.filter((entry) => entry.argv.includes('build'))).toEqual([])
    expect(spy.filter((entry) => entry.argv.includes('queue-item'))).toEqual([])
    expect(spy.some((entry) => (
      entry.argv.includes('status') && entry.argv.includes(String(THIS_BUILD))
    ))).toBe(true)
  })
})
