import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { successfulBrowser } from './executionAuthenticationFixtures.mjs'
import { capabilityExecutionFixture, capabilityRoot, recordCapabilities } from './capabilityAuthenticationFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})

async function setup(route, capabilities) {
  const fixture = capabilityExecutionFixture(route === 'classic' ? 'classic' : 'v3')
  const repoRoot = capabilityRoot()
  roots.push(fixture.runDir, repoRoot)
  vi.stubEnv('QA_STRATEGY_TEST_REPO_ROOT', repoRoot)
  for (const [key, value] of Object.entries(fixture.env)) vi.stubEnv(key, value)
  await recordCapabilities(repoRoot, capabilities)
  browser.mockReset().mockImplementation(successfulBrowser)
  if (route === 'classic-v3') vi.stubEnv('QA_BROWSER_COVERAGE_CONTRACT', '3')
  return { ...fixture, repoRoot }
}

const invoke = (route, fixture) => {
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  return (route === 'v3' ? runV3Execution(fixture.state, opts, fixture.manifest)
    : runExecution(fixture.state, opts)).catch((error) => error)
}
const submissions = () => browser.mock.calls.filter(([args]) => args.includes('fill') && args.includes('--submit'))
const manifestExists = (fixture) => existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))

it.each(['classic', 'v3', 'classic-v3'])('%s execution publishes a manifest after five logins with verified capability inventory at the default root', async (route) => {
  const fixture = await setup(route)
  const outcome = await invoke(route, fixture)
  expect(submissions()).toHaveLength(5)
  const auth = JSON.parse(readFileSync(join(fixture.runDir, 'lane_auth.json'), 'utf8'))
  expect(auth.lanes).toHaveLength(5)
  expect(auth.lanes.every((lane) => lane.status === 'authed')).toBe(true)
  expect(outcome.message).toBe('spawn')
  expect(auth.lanes.map((lane) => lane.user)).toEqual(['ai-admin-1', 'ai-admin-2', 'ai-admin-3', 'ai-admin-4', 'ai-admin-5'])
  expect(manifestExists(fixture)).toBe(true)
  expect(JSON.stringify(auth)).not.toContain('synthetic-only')
})

it.each(['classic', 'v3'])('%s execution rejects missing capability evidence before browser authentication', async (route) => {
  const fixture = await setup(route, [])
  expect((await invoke(route, fixture)).message).toMatch(/SETUP_BLOCKED.*CAPABILITIES/)
  expect(browser).not.toHaveBeenCalled()
  expect(manifestExists(fixture)).toBe(false)
})

it.each(['classic', 'v3'])('%s execution revalidates capability evidence after successful browser authentication', async (route) => {
  const fixture = await setup(route)
  browser.mockImplementationOnce(async (args) => {
    await recordCapabilities(fixture.repoRoot, [])
    return successfulBrowser(args)
  })
  const outcome = await invoke(route, fixture)
  expect(submissions()).toHaveLength(5)
  expect(outcome.message).toMatch(/SETUP_BLOCKED.*CAPABILITIES/)
  expect(manifestExists(fixture)).toBe(false)
})
