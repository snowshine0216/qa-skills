import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { clearStagedScreenshots } from '../../lib/unit-commit/screenshotHop.mjs'
import { json } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { routes, invoke, options, read, starts, submissions, setup } from './capabilityAuthenticationFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})
const changes = {
  'source authority': (fixture) => json(join(fixture.runDir, 'context/environment.json'), {
    ...read(fixture, 'context/environment.json'), authority_revision: 2,
  }),
  'runtime credentials': () => vi.stubEnv('QA_LANE_1_PASS', 'changed-after-login'),
  'authentication receipt': (fixture) => json(join(fixture.runDir, 'lane_auth.json'), {
    ...read(fixture, 'lane_auth.json'), checked_at: -1,
  }),
  'inflight authentication claim': (fixture) => json(join(fixture.runDir, 'lane_auth_inflight.json'), {
    schema_version: 1, state: 'inflight',
  }),
}

it.each(routes.flatMap((route) => Object.keys(changes).map((change) => ({ route, change }))))(
  '$route rejects changed $change before publication or booking', async ({ route, change }) => {
    const fixture = await setup(browser, roots)
    if (change === 'runtime credentials') json(join(fixture.runDir, 'context/environment.json'), {
      library_execution_policy: fixture.env.library_execution_policy, QA_APP_URL: fixture.env.QA_APP_URL,
    })
    const opts = options(fixture)
    await prepBatch(opts)
    // A real screenshot cleanup follows successful browser authentication outside
    // the dispatch claim. Change authority there, before receipt replay acquires it.
    const outcome = await invoke(route, { ...opts, clearStagedScreenshots: async (input) => {
      const receipt = await clearStagedScreenshots(input)
      changes[change](fixture)
      return receipt
    } }).catch((error) => error)
    expect(submissions(browser)).toHaveLength(5)
    expect(outcome).toBeInstanceOf(Error)
    expect(outcome.code).toMatch(/STALE|AUTHENTICATION_IN_PROGRESS/)
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
    expect(starts(fixture)).toEqual([])
  },
)
