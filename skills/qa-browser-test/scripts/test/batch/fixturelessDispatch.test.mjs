import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { pausedBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { recordCapabilities } from '../dispatch-control/capabilityAuthenticationFixtures.mjs'
import { routes, invoke, options, read, starts, submissions, setup } from './capabilityAuthenticationFixtures.mjs'
import { fixturelessId, renderFixturelessUnits } from './fixturelessUnitsFixture.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})
const cases = routes.flatMap((route) => ['default', 'explicit'].map((root) => ({ route, root })))

function noPublication(fixture) {
  expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
  expect(starts(fixture)).toEqual([])
}

it.each(cases)('$route dispatches both fixtureless lanes at $root root with idempotent authentication', async ({ route, root }) => {
  const fixture = await setup(browser, roots, { literal: true, root })
  renderFixturelessUnits(fixture, [3, 4], [[], ['report-authoring']])
  const opts = options(fixture, root)
  const prepared = await prepBatch(opts)
  await invoke(route, opts)
  const requests = read(fixture, 'spawn_manifest_exec_batch.json').requests
  expect(requests.map((request) => request.dispatch.env.QA_BROWSER_PW_SESSION)).toEqual(prepared.record.requests.map((request) => request.lane))
  for (const [index, lane] of [3, 4].entries()) {
    expect(requests[index].dispatch.env.QA_BROWSER_PW_SESSION).toMatch(new RegExp(`-w${lane}$`))
    expect(requests[index].dispatch.args.task).toContain(`username=ai-admin-${lane}`)
    expect(requests[index].dispatch.args.task).toContain(`QA_LANE_${lane}_PASS`)
  }
  expect(starts(fixture)).toMatchObject([3, 4].map((n) => ({ id: fixturelessId(n), attempt: 1 })))
  expect(read(fixture, 'lane_auth.json').lanes.map(({ user }) => user)).toEqual([1, 2, 3, 4, 5].map((n) => `ai-admin-${n}`))
  const bookings = read(fixture, 'batches/booked_attempts.json')
  expect(bookings.entries).toMatchObject([3, 4].map((n) => ({ unit_id: fixturelessId(n), generation: 1 })))
  expect(bookings.entries).toHaveLength(2)
  await invoke(route, opts)
  expect(read(fixture, 'batches/booked_attempts.json')).toEqual(bookings)
  expect(starts(fixture)).toHaveLength(2)
  expect(submissions(browser)).toHaveLength(5)
})

it.each(cases)('$route validates every selected fixtureless capability at $root root before authentication', async ({ route, root }) => {
  const fixture = await setup(browser, roots, { literal: true, root, capabilities: [] })
  renderFixturelessUnits(fixture, [3, 4], [[], ['report-authoring']])
  const opts = options(fixture, root)
  expect((await prepBatch(opts)).record.requests).toHaveLength(2)
  await expect(invoke(route, opts)).rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
  expect(browser).not.toHaveBeenCalled()
  noPublication(fixture)
})

it.each(cases)('$route revalidates selected fixtureless capabilities at $root root after authentication', async ({ route, root }) => {
  const fixture = await setup(browser, roots, { literal: true, root })
  renderFixturelessUnits(fixture, [3, 4], [[], ['report-authoring']])
  const opts = options(fixture, root)
  expect((await prepBatch(opts)).record.requests).toHaveLength(2)
  const pause = pausedBrowser(browser)
  const attempt = invoke(route, opts).catch((error) => error)
  try {
    await Promise.race([pause.entered, attempt.then((error) => { throw error })])
    await recordCapabilities(fixture.repoRoot, [])
  } finally { pause.release() }
  expect((await attempt).reason.code).toBe('REQUIRED_LIBRARY_ACCOUNT_CAPABILITIES')
  expect(submissions(browser)).toHaveLength(5)
  noPublication(fixture)
})
