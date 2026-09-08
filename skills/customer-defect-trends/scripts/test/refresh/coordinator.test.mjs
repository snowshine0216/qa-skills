import { afterEach, describe, expect, it } from 'vitest'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readRecord, writeRecord } from '../../lib/record/persist.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { isFullRefreshComplete } from '../../lib/refresh/status.mjs'
import { historyRoot, snapshotDir } from '../../lib/refresh/store.mjs'
import {
  CONFIG_PATH,
  FIXTURE_PATH,
  baseRefresh,
  fixtureIssueKeys,
  incrementingNow,
  tempRoot,
  withoutKey,
} from './harness.mjs'
import { loadFixtureAdapter } from '../../lib/source/fixture.mjs'
import { loadSourceConfig } from '../../lib/source/jql.mjs'

const dirs = []
const outputRoot = () => tempRoot(dirs)
const keysOf = (dir) => {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, '')).sort()
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const DROPPED = 'BCIN-S001'
const PLANTED_EVIDENCE = 'old-plan-SECRET-EVIDENCE'

describe('runRefresh', () => {
  it('REF-05 Issue disappears from complete current query', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const adapter = loadFixtureAdapter(FIXTURE_PATH)
    const config = loadSourceConfig(CONFIG_PATH)
    const first = await runRefresh(baseRefresh(root, { adapter, config, now }))
    expect(first.written).toBe(8)
    expect(keysOf(join(snapshotDir(root, first.snapshotId), 'records')).sort())
      .toEqual([...fixtureIssueKeys()].sort())

    const firstRecord = await readRecord(snapshotDir(root, first.snapshotId), DROPPED)
    await writeRecord(snapshotDir(root, first.snapshotId), {
      ...firstRecord,
      deliverySurface: ['Library-Report'],
      overlay: {
        ...firstRecord.overlay,
        deliverySurfaceAcceptedAt: '2026-05-01T00:00:00.000Z',
      },
    })

    const second = await runRefresh(baseRefresh(root, {
      adapter: withoutKey(adapter, DROPPED),
      config,
      now,
    }))
    expect(second.snapshotId).not.toBe(first.snapshotId)
    expect((await readCurrent(root)).snapshotId).toBe(second.snapshotId)
    const secondDir = snapshotDir(root, second.snapshotId)
    expect(keysOf(join(secondDir, 'records'))).not.toContain(DROPPED)
    expect(keysOf(join(historyRoot(secondDir), 'records'))).toEqual([DROPPED])
    const history = await readRecord(historyRoot(secondDir), DROPPED)
    expect(history.deliverySurface).toEqual(['Library-Report'])
    expect(history.overlay.deliverySurfaceAcceptedAt).toBe('2026-05-01T00:00:00.000Z')
    const population = await readJson(join(secondDir, 'population.json'))
    expect(population.inactive).toEqual([
      { key: DROPPED, reason: 'absent-from-current-query' },
    ])

    const third = await runRefresh(baseRefresh(root, { adapter, config, now }))
    const thirdDir = snapshotDir(root, third.snapshotId)
    const active = keysOf(join(thirdDir, 'records'))
    expect(active.filter((key) => key === DROPPED)).toEqual([DROPPED])
    expect(keysOf(join(historyRoot(thirdDir), 'records'))).not.toContain(DROPPED)
    const reentered = await readRecord(thirdDir, DROPPED)
    expect(reentered.deliverySurface).toEqual(['Library-Report'])
    const thirdPopulation = await readJson(join(thirdDir, 'population.json'))
    expect(thirdPopulation.reenteredKeys).toEqual([DROPPED])
    expect(thirdPopulation.inactive.map((row) => row.key)).not.toContain(DROPPED)
    expect(third.fullRefreshComplete).toBe(true)
    expect(third.assessmentStatus).toBe('complete')
    expect(third.assessmentIntegrated).toBe(true)
  })

  describe('REF-06 Population page or required history retrieval fails', () => {
    it('does not replace CURRENT when searchJqlPages throws', async () => {
      const root = outputRoot()
      const now = incrementingNow()
      const first = await runRefresh(baseRefresh(root, { now }))
      const before = readFileSync(join(root, 'CURRENT.json'), 'utf8')
      const adapter = {
        searchJqlPages: async () => {
          throw new Error('population page failed')
        },
      }
      await expect(runRefresh(baseRefresh(root, { adapter, now })))
        .rejects.toThrow('population page failed')
      expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
      expect((await readCurrent(root)).snapshotId).toBe(first.snapshotId)
      expect(await readRecord(snapshotDir(root, first.snapshotId), 'BCFR-S001')).toMatchObject({
        key: 'BCFR-S001',
      })
    })

    it('does not replace CURRENT when getAllIssueChangelog throws', async () => {
      const root = outputRoot()
      const now = incrementingNow()
      const first = await runRefresh(baseRefresh(root, { now }))
      const before = readFileSync(join(root, 'CURRENT.json'), 'utf8')
      const adapter = loadFixtureAdapter(FIXTURE_PATH)
      const wrapped = {
        ...adapter,
        getAllIssueChangelog: async () => {
          throw new Error('required history retrieval failed')
        },
      }
      await expect(runRefresh(baseRefresh(root, { adapter: wrapped, now })))
        .rejects.toThrow('required history retrieval failed')
      expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
      expect((await readCurrent(root)).snapshotId).toBe(first.snapshotId)
      expect(keysOf(join(snapshotDir(root, first.snapshotId), 'records')).sort())
        .toEqual([...fixtureIssueKeys()].sort())
    })
  })

  it('REF-08 Assessment dispatch is paused or resumes stale output', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const halted = await runRefresh(baseRefresh(root, { now, haltForAssessment: true }))
    expect(existsSync(join(root, 'CURRENT.json'))).toBe(false)
    expect(halted.refreshStatus).toBe('awaiting_assessment')
    expect(halted.fullRefreshComplete).toBe(false)
    expect(halted.assessmentIntegrated).toBe(false)
    expect(isFullRefreshComplete({
      refreshStatus: halted.refreshStatus,
      assessmentIntegrated: halted.assessmentIntegrated,
      assessmentStatus: halted.assessmentStatus,
    })).toBe(false)
    const pending = await readJson(join(root, 'runs', 'pending.json'))
    await expect(runRefresh(baseRefresh(root, {
      now,
      resume: true,
      resumeDigest: 'not-the-stored-digest',
    }))).rejects.toThrow(/stale/i)
    expect(existsSync(join(root, 'CURRENT.json'))).toBe(false)
    const resumed = await runRefresh(baseRefresh(root, {
      now,
      resume: true,
      resumeDigest: pending.digest,
      haltForAssessment: true,
    }))
    expect(resumed.refreshStatus).toBe('awaiting_assessment')
    expect(resumed.fullRefreshComplete).toBe(false)
    expect(resumed.assessmentIntegrated).toBe(false)
    expect(resumed.assessmentStatus).toBe('pending')
    expect(existsSync(join(root, 'CURRENT.json'))).toBe(false)
    const completed = await runRefresh(baseRefresh(root, {
      now,
      resume: true,
      resumeDigest: pending.digest,
    }))
    expect(completed.refreshStatus).toBe('published')
    expect(completed.fullRefreshComplete).toBe(true)
    expect(completed.assessmentIntegrated).toBe(true)
    expect(completed.assessmentStatus).toBe('complete')
    expect((await readCurrent(root)).snapshotId).toBe(halted.snapshotId)
    expect(completed.snapshotId).toBe(halted.snapshotId)
  })

  it('REF-09 Process crashes during projection/export writes', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const first = await runRefresh(baseRefresh(root, { now }))
    const before = readFileSync(join(root, 'CURRENT.json'), 'utf8')
    let staging = null
    const adapter = withoutKey(loadFixtureAdapter(FIXTURE_PATH), DROPPED)
    await expect(runRefresh(baseRefresh(root, {
      adapter,
      now,
      writeExport: async (dir) => {
        staging = dir
        throw new Error('export boom')
      },
    }))).rejects.toThrow('export boom')
    expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
    expect((await readCurrent(root)).snapshotId).toBe(first.snapshotId)
    expect(keysOf(join(snapshotDir(root, first.snapshotId), 'records'))).toContain(DROPPED)
    expect(staging).toBeTruthy()
    expect(staging).not.toBe(snapshotDir(root, first.snapshotId))
    expect(keysOf(join(staging, 'records'))).not.toContain(DROPPED)
    expect(keysOf(join(staging, 'records')).length).toBe(7)
  })

  it('REF-11 Optional source unavailable', async () => {
    const root = outputRoot()
    const now = incrementingNow()
    const first = await runRefresh(baseRefresh(root, { now }))
    const previousOptional = join(snapshotDir(root, first.snapshotId), 'receipts', 'optional.json')
    mkdirSync(join(snapshotDir(root, first.snapshotId), 'receipts'), { recursive: true })
    writeFileSync(previousOptional, `${JSON.stringify([{
      name: 'qa-plans',
      complete: true,
      current: { plans: [PLANTED_EVIDENCE] },
    }], null, 2)}\n`)
    const published = await runRefresh(baseRefresh(root, {
      now,
      optionalSources: [{
        name: 'qa-plans',
        fetch: async () => {
          throw new Error('qa plans unavailable')
        },
      }],
    }))
    expect(published.refreshStatus).toBe('published')
    expect((await readCurrent(root)).snapshotId).toBe(published.snapshotId)
    expect(published.written).toBe(8)
    const optional = await readJson(join(snapshotDir(root, published.snapshotId), 'receipts', 'optional.json'))
    expect(optional).toHaveLength(1)
    expect(optional[0].complete).toBe(false)
    expect(JSON.stringify(optional)).not.toContain(PLANTED_EVIDENCE)
  })

  describe('REF-12 Two refreshes or review/refresh race', () => {
    it('rejects an overlapping refresh while the first holds the lock', async () => {
      const root = outputRoot()
      const now = incrementingNow()
      const adapter = loadFixtureAdapter(FIXTURE_PATH)
      let releaseSearch
      const gate = new Promise((resolve) => {
        releaseSearch = resolve
      })
      let entered
      const enteredSearch = new Promise((resolve) => {
        entered = resolve
      })
      const blocked = {
        ...adapter,
        searchJqlPages: async (...args) => {
          entered()
          await gate
          return adapter.searchJqlPages(...args)
        },
      }
      const first = runRefresh(baseRefresh(root, { adapter: blocked, now }))
      await enteredSearch
      await expect(runRefresh(baseRefresh(root, { adapter, now })))
        .rejects.toThrow(/locked|in progress/i)
      releaseSearch()
      const result = await first
      expect((await readCurrent(root)).snapshotId).toBe(result.snapshotId)
      expect(readdirSync(join(root, 'snapshots'))).toEqual([result.snapshotId])
    })

    it('keeps overlay-accepts.jsonl and previous reviewRevision', async () => {
      const root = outputRoot()
      const overlayPath = join(root, 'overlay-accepts.jsonl')
      writeFileSync(overlayPath, '{"key":"BCFR-S001","accepted":true}\n')
      writeFileSync(join(root, 'CURRENT.json'), `${JSON.stringify({
        schemaVersion: 'customer-defect-trends-current/v1',
        snapshotId: 'planted-none',
        reviewRevision: 3,
        publishedAt: '2026-09-01T00:00:00.000Z',
        assessmentStatus: 'pending',
        assessmentIntegrated: false,
        fullRefreshComplete: false,
        refreshStatus: 'published',
      }, null, 2)}\n`)
      const published = await runRefresh(baseRefresh(root))
      expect(readFileSync(overlayPath, 'utf8')).toBe('{"key":"BCFR-S001","accepted":true}\n')
      const current = await readCurrent(root)
      expect(current.snapshotId).toBe(published.snapshotId)
      expect(current.reviewRevision).toBe(3)
      expect(current.fullRefreshComplete).toBe(true)
      expect(current.assessmentStatus).toBe('complete')
      expect(current.assessmentIntegrated).toBe(true)
      expect(current.refreshStatus).toBe('published')
    })
  })
})
