import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { pausedBrowser, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, literalScenarioThree, read, submits, assertLaneThree,
  assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })

it.each(['runtime', 'persisted'])('%s batch rechecks effective policy after outside-lock authentication', async (source) => {
  fixture = runtimePolicyFixture(source)
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  await prepBatch(opts)
  const pause = pausedBrowser(browser)
  const attempt = dispatchBatch(opts).catch((error) => error)
  try {
    await Promise.race([pause.entered, attempt.then((error) => { throw error })])
    vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', 'legacy')
  } finally { pause.release() }
  const outcome = await attempt
  expect(submits(browser)).toHaveLength(5)
  if (source === 'runtime') {
    expect(outcome.code).toBe('PREPARED_BATCH_STALE')
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
  } else {
    expect(outcome.dispatched).toEqual(['scenario-03'])
    assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  }
  assertTransientRuntime(fixture)
})

it('batch prepared without opt-in refuses an incompatible required-policy activation before authentication', async () => {
  fixture = runtimePolicyFixture('legacy')
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  await prepBatch(opts)
  vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', 'required-five-ai-admin-v1')
  await expect(dispatchBatch(opts)).rejects.toThrow(/SETUP_BLOCKED.*LANE_ASSIGNMENT/)
  expect(browser).not.toHaveBeenCalled()
  expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
})

it.each([['QA_LANE_5_PASS', ''], ['QA_LANE_3_USER', 'inventory-substitute']])(
  'batch required policy rejects invalid %s before preparing or authenticating', async (key, value) => {
    fixture = runtimePolicyFixture()
    literalScenarioThree(fixture)
    browser.mockReset().mockImplementation(successfulBrowser)
    vi.stubEnv(key, value)
    await expect(prepBatch({ runDir: fixture.runDir })).rejects.toThrow(/SETUP_BLOCKED/)
    expect(browser).not.toHaveBeenCalled()
    expect(existsSync(join(fixture.runDir, 'batches/prepared_batch.json'))).toBe(false)
  })
