import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { pausedBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { recordCapabilities } from '../dispatch-control/capabilityAuthenticationFixtures.mjs'
import { UNIT } from './literalCapabilityFixture.mjs'
import { routes, invoke, options, read, starts, submissions, setup } from './capabilityAuthenticationFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})

it.each(routes.flatMap((route) => [false, true].map((revoke) => ({ route, revoke }))))(
  '$route replays a literal lane-3 plan with capability revocation=$revoke', async ({ route, revoke }) => {
    const fixture = await setup(browser, roots, { literal: true })
    const opts = options(fixture)
    await prepBatch(opts)
    const pause = pausedBrowser(browser)
    const attempt = invoke(route, opts).catch((error) => error)
    try {
      await Promise.race([pause.entered, attempt.then((error) => { throw error })])
      expect(existsSync(join(fixture.runDir, '.commit.lock'))).toBe(false)
      expect(existsSync(join(fixture.runDir, '.dispatch-advance.lock'))).toBe(false)
      if (revoke) await recordCapabilities(fixture.repoRoot, [])
    } finally { pause.release() }
    const outcome = await attempt
    expect(submissions(browser)).toHaveLength(5)
    if (revoke) {
      expect(outcome.message).toMatch(/SETUP_BLOCKED.*CAPABILITIES/)
      expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
      expect(starts(fixture)).toEqual([])
      return
    }
    expect(outcome.manifest_path).toBe(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))
    const request = read(fixture, 'spawn_manifest_exec_batch.json').requests[0]
    expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w3$/)
    expect(request.dispatch.args.task).toContain('ai-admin-3')
    expect(request.dispatch.args.task).toContain('QA_LANE_3_PASS')
    expect(starts(fixture)).toMatchObject([{ id: UNIT, attempt: 1 }])
    expect((await dispatchBatch(opts)).already_dispatched).toEqual([UNIT])
    expect(starts(fixture)).toHaveLength(1)
    expect(submissions(browser)).toHaveLength(5)
  },
)
