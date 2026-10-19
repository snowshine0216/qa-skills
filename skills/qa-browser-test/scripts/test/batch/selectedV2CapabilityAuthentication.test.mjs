import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { pausedBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { recordCapabilities } from '../dispatch-control/capabilityAuthenticationFixtures.mjs'
import { routes, invoke, options, read, starts, submissions } from './capabilityAuthenticationFixtures.mjs'
import { selectedV2CapabilityFixture } from './selectedV2CapabilityFixture.mjs'
import { UNIT } from './literalCapabilityFixture.mjs'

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

it.each(cases)('$route blocks id-only v2 P1 missing capabilities at $root root before browser effects', async ({ route, root }) => {
  const fixture = await selectedV2CapabilityFixture(browser, roots, { capabilities: [], root })
  rmSync(join(fixture.repoRoot, 'environments'), { recursive: true, force: true })
  const opts = options(fixture, root)
  await prepBatch(opts)
  await expect(invoke(route, opts)).rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
  expect(browser).not.toHaveBeenCalled()
  noPublication(fixture)
})

it.each(cases)('$route blocks id-only v2 P1 capability revocation at $root root after authentication', async ({ route, root }) => {
  const fixture = await selectedV2CapabilityFixture(browser, roots, { root })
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

it.each(cases)('$route retains id-only v2 P1 exact lane-3 identity at $root root and retries once', async ({ route, root }) => {
  const fixture = await selectedV2CapabilityFixture(browser, roots, { root })
  const opts = options(fixture, root)
  const prepared = await prepBatch(opts)
  expect((await invoke(route, opts)).manifest_path).toBe(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))
  const request = read(fixture, 'spawn_manifest_exec_batch.json').requests[0]
  expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toBe(prepared.record.requests[0].lane)
  expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w3$/)
  expect(request.dispatch.args.task).toContain('ai-admin-3')
  expect(request.dispatch.args.task).toContain('QA_LANE_3_PASS')
  expect(starts(fixture)).toMatchObject([{ id: UNIT, attempt: 1 }])
  expect(read(fixture, 'lane_auth.json').lanes.map(({ user }) => user)).toEqual([
    'ai-admin-1', 'ai-admin-2', 'ai-admin-3', 'ai-admin-4', 'ai-admin-5',
  ])
  const bookings = read(fixture, 'batches/booked_attempts.json')
  expect(bookings.entries).toMatchObject([{ unit_id: UNIT, generation: 1 }])
  expect(bookings.entries).toHaveLength(1)
  await invoke(route, opts)
  expect(read(fixture, 'batches/booked_attempts.json')).toEqual(bookings)
  expect(starts(fixture)).toHaveLength(1)
  expect(submissions(browser)).toHaveLength(5)
})
