import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi } from 'vitest'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { literalCapabilityFixture } from './literalCapabilityFixture.mjs'
import { successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { capabilityExecutionFixture, capabilityRoot, recordCapabilities } from '../dispatch-control/capabilityAuthenticationFixtures.mjs'

export const routes = ['dispatch-batch', 'advance-dispatch-pool']
export const invoke = (route, opts) => (route === 'dispatch-batch' ? dispatchBatch(opts) : advanceDispatchPoolOnDisk(opts))
export const options = (fixture, root = 'default') => ({ runDir: fixture.runDir,
  sessionOwnerDir: fixture.runDir, ...(root === 'explicit' ? { repoRoot: fixture.repoRoot } : {}) })
export const read = (fixture, path) => JSON.parse(readFileSync(join(fixture.runDir, path), 'utf8'))
export const starts = (fixture) => existsSync(join(fixture.runDir, 'events.jsonl'))
  ? readFileSync(join(fixture.runDir, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse)
    .filter((event) => event.kind === 'scenario_start') : []
export const submissions = (browser) => browser.mock.calls.filter(([args]) => args.includes('fill') && args.includes('--submit'))

export async function setup(browser, roots, { capabilities, root = 'default', literal = false, campaignCount } = {}) {
  const fixture = literal ? literalCapabilityFixture() : capabilityExecutionFixture('v3', { campaignCount })
  const repoRoot = capabilityRoot()
  roots.push(fixture.runDir, repoRoot)
  vi.stubEnv('QA_STRATEGY_TEST_REPO_ROOT', root === 'default' ? repoRoot : capabilityRoot())
  if (root === 'explicit') roots.push(process.env.QA_STRATEGY_TEST_REPO_ROOT)
  for (const [key, value] of Object.entries(fixture.env)) vi.stubEnv(key, value)
  await recordCapabilities(repoRoot, capabilities)
  browser.mockReset().mockImplementation(successfulBrowser)
  return { ...fixture, repoRoot }
}
