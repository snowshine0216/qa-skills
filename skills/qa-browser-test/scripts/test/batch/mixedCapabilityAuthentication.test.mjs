import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { routes, invoke, options, read, starts, submissions } from './capabilityAuthenticationFixtures.mjs'
import { selectedCapabilityFixture, selectMixedBatch } from './selectedCapabilityFixture.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})

it.each(routes.flatMap((route) => [false, true].map((valid) => ({ route, valid }))))(
  '$route validates the selected mixed-priority ordered subset against its exact account (valid=$valid)', async ({ route, valid }) => {
    const fixture = await selectedCapabilityFixture(browser, roots, { campaignCount: 3, capabilities: [] })
    selectMixedBatch(fixture)
    // The selected P1 is second in this batch but belongs to campaign/lane 2.
    // Proving capability for lane 1 cannot authorize it; unselected P0 is irrelevant.
    const lane = valid ? 2 : 1
    await recordVerb({ repoRoot: fixture.repoRoot, envId: 'synthetic', scannedAt: '2026-10-19T00:00:00Z',
      object: { name: `ai-admin-${lane}`, username: `ai-admin-${lane}`,
        object_type: 'user', object_id: `user-${lane}`, capabilities: ['report-authoring'] } })
    const opts = options(fixture)
    expect((await prepBatch(opts)).record.requests.map(({ unit_id }) => unit_id)).toEqual([
      'campaign_00000003:master', 'campaign_00000002:master',
    ])
    const outcome = await invoke(route, opts).catch((error) => error)
    if (!valid) {
      expect(outcome.reason?.code).toBe('REQUIRED_LIBRARY_ACCOUNT_CAPABILITIES')
      expect(browser).not.toHaveBeenCalled()
      expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
      expect(existsSync(join(fixture.runDir, 'batches/booked_attempts.json'))).toBe(false)
      expect(starts(fixture)).toEqual([])
      return
    }
    expect(outcome.manifest_path).toBe(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))
    const requests = read(fixture, 'spawn_manifest_exec_batch.json').requests
    expect(requests.map((request) => request.dispatch.env.QA_BROWSER_PW_SESSION.slice(-3))).toEqual(['-w3', '-w2'])
    expect(requests[1].dispatch.args.task).toContain('ai-admin-2')
    expect(requests[1].dispatch.args.task).toContain('QA_LANE_2_PASS')
    expect(starts(fixture).map(({ id }) => id)).toEqual(['campaign_00000003:master', 'campaign_00000002:master'])
    await invoke(route, opts)
    expect(starts(fixture)).toHaveLength(2)
    expect(submissions(browser)).toHaveLength(5)
  },
)
