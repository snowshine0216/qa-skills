// recentIndicatedRuns (Checkpoint F O3): the registries are read once per call, not once per run.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readActionRegistries } from '../../lib/actions/inputsIo.mjs'
import { recentIndicatedRuns } from '../../lib/actions/recentRunsIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { plantFailProduct } from '../file/readyFixture.mjs'

const profile = JSON.parse(readFileSync(join(PROFILES_DIR, 'afternoon.json'), 'utf8'))
const NOW = new Date('2026-11-20T06:00:00Z')

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-recent-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('recentIndicatedRuns', () => {
  it('reads approvals.jsonl and outcomes.jsonl once for all the runs of the window', async () => {
    ;['2026-11-16', '2026-11-17', '2026-11-18'].forEach((date) => plantFailProduct(root, { date }))
    const calls = []
    const readRegistries = (dataRoot) => { calls.push(dataRoot); return readActionRegistries(dataRoot) }
    const out = await recentIndicatedRuns({ dataRoot: root, profile, now: NOW, readRegistries })
    expect(out.runs.map((r) => r.runId)).toEqual(['afternoon:2026-11-18', 'afternoon:2026-11-17', 'afternoon:2026-11-16'])
    expect(out.runs.every((r) => r.approvals.length === 3)).toBe(true)
    expect(calls).toEqual([root])
  })

  it('an unreadable registry → invalid, no runs', async () => {
    plantFailProduct(root, { date: '2026-11-18' })
    const readRegistries = async () => ({ approvals: [], outcomes: [], warnings: ['x'], invalid: [{ registry: 'outcomes', path: 'p', errors: ['e'] }] })
    expect(await recentIndicatedRuns({ dataRoot: root, profile, now: NOW, readRegistries })).toEqual({ today: '2026-11-20', runs: [], invalid: true })
  })
})
