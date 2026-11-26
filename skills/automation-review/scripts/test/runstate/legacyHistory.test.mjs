// history.legacyProfiles (SPEC D1): the customapp pipeline reads the retired afternoon runs, only its own view's cases.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { buildHistory } from '../../lib/runstate/history.mjs'
import { listEarlierRuns } from '../../lib/runstate/historyRuns.mjs'
import { historySources } from '../../lib/runstate/historySources.mjs'
import { loadOpenCalls } from '../../lib/outcomes/openCallsIo.mjs'
import { earlierRunIds } from '../../lib/hand/earlierRuns.mjs'
import { runFolderOf } from '../../lib/hand/inputs.mjs'
import { caseAt, summaryOf } from './historyFixtures.mjs'

const PROFILE = { id: 'customapp', timeZone: 'Asia/Shanghai', history: { legacyProfiles: [{ id: 'afternoon', sources: ['CustomAppWebTest'] }] } }
const CURRENT = 'customapp:2026-11-27'
let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-legacy-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const put = (path, value) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, JSON.stringify(value)) }

// One run of `profileId` with one call per [tcId, view]; the summary entries carry no view (the case file's source is read).
const writeRunOf = (profileId, folder, calls, cls = 'POSSIBLE PROD') => {
  const runId = `${profileId}:${folder}`
  const kases = calls.map(([tcId, view]) => ({ ...caseAt({ runId, tcId }), source: view }))
  const dir = join(root, 'output', 'automation-review', profileId, folder)
  put(join(dir, 'review-summary.json'), summaryOf(runId, kases.map((kase) => ({ kase, cls, decidedBy: 'rule:R-X' }))))
  kases.forEach((k) => put(join(dir, 'cases', `${slug(k.caseId)}.json`), k))
  return kases
}

describe('legacy profile history', () => {
  it('historySources: own profile first (all), then the legacy slices', () => {
    expect(historySources(PROFILE)).toEqual([{ profileId: 'customapp', sources: null }, { profileId: 'afternoon', sources: ['CustomAppWebTest'] }])
    expect(historySources({ id: 'grid' })).toEqual([{ profileId: 'grid', sources: null }])
  })

  it('lists runs of both profiles ordered by reviewDate then n, legacy runIds keeping their prefix', async () => {
    writeRunOf('afternoon', '2026-11-20-2', [['BCIN-1_01', 'CustomAppWebTest']])
    writeRunOf('afternoon', '2026-11-20', [['BCIN-1_01', 'CustomAppWebTest']])
    writeRunOf('customapp', '2026-11-24', [['BCIN-1_01', 'CustomAppWebTest']])
    const runs = await listEarlierRuns({ dataRoot: root, profile: PROFILE, runId: CURRENT })
    expect(runs.map((r) => r.runId)).toEqual(['customapp:2026-11-24', 'afternoon:2026-11-20-2', 'afternoon:2026-11-20'])
  })

  it('buildHistory and open calls see only the CustomAppWebTest calls of afternoon', async () => {
    const [mine] = writeRunOf('afternoon', '2026-11-25', [['BCIN-1_01', 'CustomAppWebTest'], ['BCIN-2_01', 'LibraryHome']])
    const other = caseAt({ runId: 'afternoon:2026-11-25', tcId: 'BCIN-2_01' })
    const cases = [{ ...caseAt({ runId: CURRENT, tcId: 'BCIN-1_01' }) }, { ...caseAt({ runId: CURRENT, tcId: 'BCIN-2_01' }) }]
    const h = await buildHistory({ cases, dataRoot: root, profile: PROFILE, runId: CURRENT, windowDays: 7 })
    expect(h.runsRead).toEqual(['afternoon:2026-11-25'])
    expect(h.entries[cases[0].caseKey].calls.map((c) => c.caseId)).toEqual([mine.caseId]) // R-DUP window across the boundary
    expect(h.entries[cases[0].caseKey].windowCalls).toHaveLength(1)
    expect(h.entries[cases[1].caseKey].calls).toEqual([]) // the LibraryHome call is not this pipeline's
    expect(other.caseKey).toBe(cases[1].caseKey)
    const open = await loadOpenCalls({ dataRoot: root, profile: PROFILE, runId: CURRENT })
    expect(open.calls.map((c) => c.id)).toEqual([mine.caseId])
  })

  it('the 30-day open-call window applies across the profile boundary', async () => {
    writeRunOf('afternoon', '2026-10-20', [['BCIN-1_01', 'CustomAppWebTest']])
    writeRunOf('afternoon', '2026-11-05', [['BCIN-3_01', 'CustomAppWebTest']])
    const open = await loadOpenCalls({ dataRoot: root, profile: PROFILE, runId: CURRENT })
    expect(open.calls.map((c) => c.runId)).toEqual(['afternoon:2026-11-05'])
  })

  it('the hand re-render of a legacy call targets the afternoon folder', () => {
    const id = caseAt({ runId: 'afternoon:2026-11-25', tcId: 'BCIN-1_01' }).caseId
    const results = [{ origin: 'earlier', caseId: id, siblings: [] }]
    expect(earlierRunIds(results, CURRENT)).toEqual(['afternoon:2026-11-25'])
    const runDir = join(root, 'output', 'automation-review', 'customapp', '2026-11-27')
    expect(runFolderOf(runDir, id)).toBe(join(root, 'output', 'automation-review', 'afternoon', '2026-11-25'))
    expect(runFolderOf(runDir, id.replace('afternoon', 'customapp'))).toBe(join(root, 'output', 'automation-review', 'customapp', '2026-11-25'))
  })
})
