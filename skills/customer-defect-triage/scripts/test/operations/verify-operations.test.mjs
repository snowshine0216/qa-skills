import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stage7OperationsHandlers } from '../../lib/stage7/operationsHandlers.mjs'
import { runVerifyOperations } from '../../lib/operations/verify-operations.mjs'
import {
  CALENDAR_PATH, fakeRuntime, JENKINS_PATH, MATRIX_PATH, PLIST_PATH, tempOutput,
} from './fixtures.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

describe('verify-operations A1', () => {
  it('writes a green operations result against a temp output dir', async () => {
    const outputDir = await tempOutput('a1')
    const { path, document } = await runVerifyOperations([
      '--fixture', MATRIX_PATH,
      '--jenkins-config', JENKINS_PATH,
      '--launchd-plist', PLIST_PATH,
      '--output-dir', outputDir,
    ], fakeRuntime())
    const result = await readJson(join(outputDir, 'result.json'))
    expect(path).toBe(join(outputDir, 'result.json'))
    expect(document).toMatchObject({
      schemaVersion: 'customer-defect-triage/operations-verification/v1',
      candidateCommit: fakeRuntime().currentCommit(),
      candidateTree: fakeRuntime().currentTree(),
      status: 'green',
      residualFindingCount: 0,
      missedHourlyTriggerCount: 0,
      duplicateReservationCount: 0,
      resumeMismatchCount: 0,
      cursorLossCount: 0,
      serveSupervisionPass: true,
      bindCheckPass: true,
    })
    expect(document.metrics).toEqual(expect.any(Object))
    expect(result).toEqual(document)
  })
})

describe('verify-production-delivery A2', () => {
  it('writes a green production-delivery result against a temp output dir', async () => {
    const outputDir = await tempOutput('a2')
    const handlers = stage7OperationsHandlers(fakeRuntime())
    const dispatched = await handlers['verify-production-delivery']([
      '--fixture', CALENDAR_PATH,
      '--timezone', 'Asia/Shanghai',
      '--output-dir', outputDir,
    ])
    const result = await readJson(join(outputDir, 'result.json'))
    expect(dispatched.exitCode).toBe(0)
    expect(result).toMatchObject({
      schemaVersion: 'customer-defect-triage/production-delivery-verification/v1',
      status: 'green',
      residualFindingCount: 0,
      missingHourlyWindowCount: 0,
      missingDailyChannelSummaryCount: 0,
      duplicateLogicalDeliveryCount: 0,
      weekendCarryForwardReconciled: true,
    })
  })
})

describe('run-once CLI', () => {
  it('dispatches run-once and --resume through operations handlers only', async () => {
    const outputDir = await tempOutput('cli')
    const handlers = stage7OperationsHandlers(fakeRuntime())
    const stopped = await handlers['run-once']([
      '--output-dir', outputDir, '--run-id', 'run-cli', '--proposal-needed',
    ])
    expect(stopped.exitCode).toBe(0)
    expect(stopped.stdout).toMatch(/awaiting_outer_orchestrator|spawn-manifest/)
    const resultPath = join(outputDir, 'runs', 'run-cli', 'result.json')
    await fakeRuntime().writeJson(resultPath, {
      status: 'completed', issueFingerprint: 'x', disposition: 'accepted',
    })
    const resumed = await handlers['run-once']([
      '--resume', '--output-dir', outputDir, '--run-id', 'run-cli', '--result', resultPath,
    ])
    expect(resumed.exitCode).toBe(0)
    expect(resumed.stdout).toMatch(/complete|report\.json/)
  })
})
