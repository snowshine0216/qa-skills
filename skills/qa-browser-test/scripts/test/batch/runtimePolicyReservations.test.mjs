import { afterEach, expect, it, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { json, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, read, submits, assertLaneThree,
  assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })

it('runtime required batch slot fill preserves active lane and excludes shared fixtures and occupied assigned lanes', async () => {
  fixture = runtimePolicyFixture()
  const active = { ...fixture.state.task.scenarios[0], fixture_name: 'shared-report' }
  fixture.state.task = { ...fixture.state.task, scenarios: [active] }
  json(fixture.state.taskPath, fixture.state.task)
  browser.mockReset().mockImplementation(successfulBrowser)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  await prepBatch(opts)
  expect((await dispatchBatch(opts)).dispatched).toEqual(['scenario-01'])
  fixture.state.task = { ...fixture.state.task, scenarios: [active,
    { ...active, id: 'scenario-02' },
    { ...active, id: 'scenario-06', fixture_name: 'different-report' },
    { ...active, id: 'scenario-03', fixture_name: 'independent-report' }] }
  json(fixture.state.taskPath, fixture.state.task)
  const { record } = await prepBatch(opts)
  expect(record.requests.map((request) => request.unit_id)).toEqual(['scenario-01', 'scenario-03'])
  expect(record.requests.map((request) => request.lane)).toEqual([
    expect.stringMatching(/-w1$/), expect.stringMatching(/-w3$/)])
  browser.mockClear()
  expect((await dispatchBatch(opts)).dispatched).toEqual(['scenario-03'])
  assertLaneThree(read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests[0])
  expect(submits(browser)).toHaveLength(4)
  expect(browser.mock.calls.some(([args]) => args.some((arg) => arg.endsWith('-w1')))).toBe(false)
  assertTransientRuntime(fixture)
})
