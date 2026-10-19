import { afterEach, expect, it, vi } from 'vitest'
import { rmSync, readFileSync } from 'node:fs'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, read, submits, assertLaneThree,
  assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'

import { runtimePolicyCases } from '../dispatch-control/runtimePolicyCases.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })

it.each(['direct', 'classic-parent'])('runtime required singleton campaign three uses its assigned lane through %s v3', async (route) => {
  fixture = runtimePolicyFixture('runtime', 'v3')
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir,
    scenarioFilter: 'campaign_00000003:master' }
  const outcome = await (route === 'direct' ? runV3Execution(fixture.state, opts, fixture.manifest)
    : runExecution(fixture.state, opts)).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  expect(submits(browser)).toHaveLength(5)
  const manifest = read(fixture.runDir, 'spawn_manifest_exec_batch.json')
  expect(manifest.requests).toHaveLength(1)
  assertLaneThree(manifest.requests[0])
  const dispatches = read(fixture.runDir, 'dispatch/stage_pool_requests.json')
  expect(dispatches[0].account_username).toBe('ai-admin-3')
  assertTransientRuntime(fixture)
})

runtimePolicyCases({ route: 'v3', browser, retain: (value) => { fixture = value },
  invoke: (value, opts = {}) => runV3Execution(value.state,
    { runDir: value.runDir, sessionOwnerDir: value.runDir, ...opts }, value.manifest) })

it('persisted required v3 singleton needs no runtime opt-in', async () => {
  fixture = runtimePolicyFixture('persisted', 'v3')
  browser.mockReset().mockImplementation(successfulBrowser)
  const outcome = await runV3Execution(fixture.state, { runDir: fixture.runDir,
    sessionOwnerDir: fixture.runDir, scenarioFilter: 'campaign_00000003:master' }, fixture.manifest)
    .catch((error) => error)
  expect(outcome.message).toBe('spawn')
  assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  expect(submits(browser)).toHaveLength(5)
  assertTransientRuntime(fixture)
})

it.each(['direct', 'classic-parent'])('legacy %s v3 singleton without opt-in keeps its shared-session behavior', async (route) => {
  fixture = runtimePolicyFixture('legacy', 'v3')
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir,
    scenarioFilter: 'campaign_00000003:master' }
  const outcome = await (route === 'direct' ? runV3Execution(fixture.state, opts, fixture.manifest)
    : runExecution(fixture.state, opts)).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  const manifest = JSON.parse(readFileSync(outcome.manifestPath, 'utf8'))
  expect(manifest.requests[0].dispatch.env.QA_BROWSER_PW_SESSION).not.toMatch(/-w\d+$/)
  expect(manifest.requests[0].dispatch.args.task).toContain('username=ai-admin-1')
  expect(submits(browser)).toHaveLength(0)
  assertTransientRuntime(fixture)
})
