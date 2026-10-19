import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { pausedBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { recordCapabilities } from '../dispatch-control/capabilityAuthenticationFixtures.mjs'
import { routes, invoke, options, read, starts, submissions, setup } from './capabilityAuthenticationFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})
const cases = routes.flatMap((route) => ['default', 'explicit'].map((root) => ({ route, root })))
const noPublication = (fixture) => {
  expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
  expect(starts(fixture)).toEqual([])
}

it.each(cases)('$route rejects missing capability evidence at $root root before browser effects', async ({ route, root }) => {
  const fixture = await setup(browser, roots, { capabilities: [], root })
  const opts = options(fixture, root)
  await prepBatch(opts)
  await expect(invoke(route, opts)).rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
  expect(browser).not.toHaveBeenCalled()
  noPublication(fixture)
})

it.each(cases)('$route revalidates revoked capability evidence at $root root after authentication', async ({ route, root }) => {
  const fixture = await setup(browser, roots, { root })
  const opts = options(fixture, root)
  await prepBatch(opts)
  const pause = pausedBrowser(browser)
  const attempt = invoke(route, opts).catch((error) => error)
  try {
    await Promise.race([pause.entered, attempt.then((error) => { throw error })])
    await recordCapabilities(fixture.repoRoot, [])
  } finally { pause.release() }
  const outcome = await attempt
  expect(submissions(browser)).toHaveLength(5)
  expect(outcome.code).toBe('SETUP_BLOCKED')
  expect(outcome.reason.code).toBe('REQUIRED_LIBRARY_ACCOUNT_CAPABILITIES')
  noPublication(fixture)
})

it.each(cases)('$route accepts unchanged capability evidence at $root root with exact identity and idempotent retry', async ({ route, root }) => {
  const fixture = await setup(browser, roots, { root })
  const opts = options(fixture, root)
  await prepBatch(opts)
  expect((await invoke(route, opts)).manifest_path).toBe(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))
  const request = read(fixture, 'spawn_manifest_exec_batch.json').requests[0]
  expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w1$/)
  expect(request.dispatch.args.task).toContain('ai-admin-1')
  expect(request.dispatch.args.task).toContain('QA_LANE_1_PASS')
  expect(starts(fixture)).toMatchObject([{ id: 'campaign_00000001:master', attempt: 1 }])
  expect(read(fixture, 'lane_auth.json').lanes.map(({ user }) => user)).toEqual([
    'ai-admin-1', 'ai-admin-2', 'ai-admin-3', 'ai-admin-4', 'ai-admin-5',
  ])
  expect((await dispatchBatch(opts)).already_dispatched).toEqual(['campaign_00000001:master'])
  expect(starts(fixture)).toHaveLength(1)
  expect(submissions(browser)).toHaveLength(5)
})
