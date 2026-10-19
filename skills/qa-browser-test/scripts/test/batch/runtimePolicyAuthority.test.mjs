import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { clearStagedScreenshots } from '../../lib/unit-commit/screenshotHop.mjs'
import { json, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'
import { routes, invoke, options, read, starts, submissions } from './capabilityAuthenticationFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})

function identicalPromptFixture(source = 'runtime') {
  const fixture = runtimePolicyFixture(source)
  roots.push(fixture.runDir)
  const persisted = { ...fixture.persisted, envs: { library: {
    ...fixture.persisted.envs.library,
    users: { default: { user: 'ai-admin-1', pass_env: 'QA_LANE_1_PASS' } },
  } } }
  json(join(fixture.runDir, 'context/environment.json'), persisted)
  browser.mockReset().mockImplementation(successfulBrowser)
  return { ...fixture, persisted }
}

const cases = routes.flatMap((route) => ['legacy', '', 'invalid-policy'].map((override) => ({ route, override })))
it.each(cases)('$route rejects runtime policy override "$override" even when scenario-01 prompt is identical', async ({ route, override }) => {
  const fixture = identicalPromptFixture()
  const opts = options(fixture)
  await prepBatch(opts)
  const outcome = await invoke(route, { ...opts, clearStagedScreenshots: async (input) => {
    const result = await clearStagedScreenshots(input)
    vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', override)
    return result
  } }).catch((error) => error)
  expect(submissions(browser)).toHaveLength(5)
  expect(outcome.code).toBe('EXECUTION_AUTHENTICATION_STALE')
  expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
  expect(starts(fixture)).toEqual([])
  assertTransientRuntime(fixture)
})

it.each(routes)('%s rejects disappearance of recorded required policy with the same prompt', async (route) => {
  const fixture = identicalPromptFixture('persisted')
  const opts = options(fixture)
  await prepBatch(opts)
  const { library_execution_policy: _removedPolicy, ...withoutPolicy } = fixture.persisted
  const outcome = await invoke(route, { ...opts, clearStagedScreenshots: async (input) => {
    const result = await clearStagedScreenshots(input)
    json(join(fixture.runDir, 'context/environment.json'), withoutPolicy)
    return result
  } }).catch((error) => error)
  expect(submissions(browser)).toHaveLength(5)
  expect(outcome.code).toBe('EXECUTION_AUTHENTICATION_STALE')
  expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
  expect(starts(fixture)).toEqual([])
  assertTransientRuntime({ ...fixture, persisted: withoutPolicy })
})

it.each(routes.flatMap((route) => ['runtime', 'persisted', 'legacy'].map((source) => ({ route, source }))))(
  '$route preserves $source authority, exact scenario-01 identity and completed replay', async ({ route, source }) => {
    const fixture = identicalPromptFixture(source)
    const opts = options(fixture)
    await prepBatch(opts)
    await invoke(route, { ...opts, clearStagedScreenshots: async (input) => {
      const result = await clearStagedScreenshots(input)
      if (source === 'persisted') vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', 'invalid-policy')
      return result
    } })
    const request = read(fixture, 'spawn_manifest_exec_batch.json').requests[0]
    expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w1$/)
    expect(request.dispatch.args.task).toContain('ai-admin-1')
    expect(request.dispatch.args.task).toContain('QA_LANE_1_PASS')
    expect(starts(fixture)).toMatchObject([{ id: 'scenario-01', attempt: 1 }])
    expect(submissions(browser)).toHaveLength(source === 'legacy' ? 1 : 5)
    await invoke(route, opts)
    expect(starts(fixture)).toHaveLength(1)
    expect(submissions(browser)).toHaveLength(source === 'legacy' ? 1 : 5)
    assertTransientRuntime(fixture)
  },
)
