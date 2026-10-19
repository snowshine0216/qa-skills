import { afterEach, expect, it, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { json, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, literalScenarioThree, read, submits, assertLaneThree,
  assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })

it.each(['runtime', 'persisted'])('%s policy survives literal scenario-03 batch preparation, dispatch and idempotent replay', async (source) => {
  fixture = runtimePolicyFixture(source)
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  const first = await prepBatch(opts)
  expect(first.record.requests).toHaveLength(1)
  expect(first.record.requests[0].lane).toMatch(/-w3$/)
  expect(first.record.requests[0].prompt).toContain('ai-admin-3')
  expect((await prepBatch(opts)).record.batch_hash).toBe(first.record.batch_hash)
  const outcome = await dispatchBatch(opts)
  expect(outcome.dispatched).toEqual(['scenario-03'])
  expect(submits(browser)).toHaveLength(5)
  assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  expect((await dispatchBatch(opts)).already_dispatched).toEqual(['scenario-03'])
  expect(submits(browser)).toHaveLength(5)
  assertTransientRuntime(fixture)
})

it('runtime required batch supports a singleton frozen v3 campaign on its assigned lane', async () => {
  fixture = runtimePolicyFixture('runtime', 'v3')
  fixture.state.task = { ...fixture.state.task, scenarios: [fixture.state.task.scenarios[2]] }
  json(fixture.state.taskPath, fixture.state.task)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  const { record } = await prepBatch(opts)
  expect(record.requests[0].lane).toMatch(/-w3$/)
  expect((await dispatchBatch(opts)).dispatched).toEqual(['campaign_00000003:master'])
  assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  expect(submits(browser)).toHaveLength(5)
  assertTransientRuntime(fixture)
})

it('legacy batch without opt-in keeps its ordinary first-lane assignment', async () => {
  fixture = runtimePolicyFixture('legacy')
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  expect((await prepBatch(opts)).record.requests[0].lane).toMatch(/-w1$/)
  expect((await dispatchBatch(opts)).dispatched).toEqual(['scenario-03'])
  expect(submits(browser)).toHaveLength(1)
  expect(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0].dispatch.args.task)
    .toContain('username=ai-admin-1')
  assertTransientRuntime(fixture)
})

it('advance-dispatch-pool preserves runtime-only policy through nested batch preparation and outside-lock dispatch', async () => {
  fixture = runtimePolicyFixture()
  literalScenarioThree(fixture)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  await prepBatch(opts)
  const outcome = await advanceDispatchPoolOnDisk(opts)
  expect(outcome.manifest_path).toBe(`${fixture.runDir}/spawn_manifest_exec_batch.json`)
  assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  expect(submits(browser)).toHaveLength(5)
  expect(JSON.stringify(outcome)).not.toContain('runtime-password-canary-981')
  expect(JSON.stringify(outcome)).not.toContain('unrelated-runtime-secret-canary-982')
  assertTransientRuntime(fixture)
})
