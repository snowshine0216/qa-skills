import { afterEach, expect, it, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, literalScenarioThree, read, submits, assertLaneThree,
  assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'

import { runtimePolicyCases } from '../dispatch-control/runtimePolicyCases.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })

it.each(['runtime', 'persisted'])('%s required policy agrees with literal scenario-03 Setup through real classic dispatch', async (source) => {
  fixture = runtimePolicyFixture(source)
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const outcome = await runExecution(fixture.state, { runDir: fixture.runDir,
    sessionOwnerDir: fixture.runDir }).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  expect(submits(browser)).toHaveLength(5)
  expect(read(fixture.runDir, 'lane_auth.json').lanes.map((lane) => lane.user))
    .toEqual(['ai-admin-1', 'ai-admin-2', 'ai-admin-3', 'ai-admin-4', 'ai-admin-5'])
  assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  assertTransientRuntime(fixture)
})

runtimePolicyCases({ route: 'classic', browser, retain: (value) => { fixture = value },
  invoke: (value, opts = {}) => runExecution(value.state,
    { runDir: value.runDir, sessionOwnerDir: value.runDir, ...opts }) })

it('legacy classic execution without opt-in retains ordinary lane assignment and skips required-pool auth', async () => {
  fixture = runtimePolicyFixture('legacy')
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const outcome = await runExecution(fixture.state, { runDir: fixture.runDir,
    sessionOwnerDir: fixture.runDir }).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  const request = read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0]
  expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w1$/)
  expect(request.dispatch.args.task).toContain('username=ai-admin-1')
  expect(submits(browser)).toHaveLength(0)
  assertTransientRuntime(fixture)
})
