import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readDelivery } from '../../../lib/readers/delivery/index.mjs'
import { baseWorld, defectWorld, fakeRun, population } from './fakeJira.mjs'
import { fakeClock, fakeGh, ghWorld, isBlameCall, isTitleView } from './fakeGh.mjs'
import { fixture } from './fakeJira.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const PROVEN = {
  schemaVersion: 1, changeStatus: 'proven-regression', causalStatus: 'established',
  candidateChanges: [{ url: 'https://github.com/mstr-kiai/server/pull/12147', role: 'introducing', mergeDate: '2026-05-19', withinFirstBadWindow: true }],
}
const CONFIG = { owners: ['5c6689ca27daf22edc5dc5be'] }
// Every read gets the in-process gh fake and a fake clock, so nothing ever reaches GitHub.
const noGh = () => { const clock = fakeClock(); return { run: fakeGh(ghWorld({ hits: [] })), now: clock.now, sleep: clock.sleep } }
const plan = (read, extra = {}) => ({ read, skipped: [], receiptIds: read.map((r) => `delivery@${r}`), configErrors: [], ...extra })

describe('readDelivery: one receipt per release read', () => {
  it('reads each planned release; skipped releases are in notes and have no receipt', async () => {
    const world = baseWorld({ populations: { '26.12': population(), '27.1': population('27.1', 1000) } })
    const skipped = [{ release: '26.6', releaseDate: '2026-06-15', reason: 'frozen' }]
    const out = await readDelivery({ plan: plan(['26.12', '27.1'], { skipped }), config: CONFIG, tested: ['BCIN-7000'], readAt: READ_AT, run: fakeRun(world), gh: noGh() })
    expect(out.receipts.map((r) => [r.sourceId, r.status, r.itemsRead])).toEqual([['delivery@26.12', 'ok', 3], ['delivery@27.1', 'ok', 3]])
    expect(out.rows.filter((r) => r.facts.release === '27.1').map((r) => r.id)).toEqual(['delivery-feature:27.1:BCIN-7000', 'delivery-feature:27.1:BCIN-7001', 'delivery-feature:27.1:BCIN-7386'])
    expect(out.rows.find((r) => r.facts.key === 'BCIN-7000').facts.aiTested).toBe(true)
    expect(out.notes).toMatchObject({ skipped, releases: [{ release: '26.12', features: 2, erStories: 1 }, { release: '27.1', features: 2, erStories: 1 }] })
  })

  it('T4: GitHub after Jira under the same receipt; a gh failure makes it partial and keeps the Jira rows', async () => {
    const clock = fakeClock()
    const config = { ...CONFIG, mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'] }
    const gh = (world) => ({ run: fakeGh(world), now: clock.now, sleep: clock.sleep })
    const ok = await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(defectWorld()), gh: gh(ghWorld()) })
    expect(ok.receipts.map((r) => [r.status, r.itemsRead])).toEqual([['ok', 35]])
    // 4 searches, then T5's 6 comment reads (the closed MOSS PRs).
    expect(ok.notes).toMatchObject({ ghCalls: 10, releases: [{ prs: { prRows: 13, commentsRead: 6 } }] })
    const failed = await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(defectWorld()), gh: gh(ghWorld({ failAt: 1 })) })
    expect(failed.receipts[0]).toMatchObject({ status: 'partial', itemsRead: 22, warnings: [{ code: 'GITHUB_SEARCH_FAILED', keysNotSearched: 18 }] })
    expect(failed.rows.filter((r) => r.lane === 'delivery-defect')).toHaveLength(19)
  })

  describe('the search gap', () => {
    afterEach(() => { vi.unstubAllEnvs() })
    const config = { ...CONFIG, mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'] }
    const searchSleeps = async () => {
      const clock = fakeClock()
      await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(defectWorld()), gh: { run: fakeGh(ghWorld()), now: clock.now, sleep: clock.sleep } })
      return clock.sleeps()
    }

    it('2.5 s between searches by default; HARNESS_DELIVERY_MIN_GAP_MS=0 (tests only) removes the wait', async () => {
      vi.stubEnv('HARNESS_DELIVERY_MIN_GAP_MS', undefined)
      expect(await searchSleeps()).toEqual([2500, 2500, 2500])
      vi.stubEnv('HARNESS_DELIVERY_MIN_GAP_MS', '0')
      expect(await searchSleeps()).toEqual([])
      vi.stubEnv('HARNESS_DELIVERY_MIN_GAP_MS', '-5')
      expect(await searchSleeps()).toEqual([2500, 2500, 2500])
    })
  })

  it('T6: the causation read rides the delivery source under its own receipt, after the releases', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hs-delivery-causation-'))
    try {
      const root = join(dir, 'customer-defect-analysis')
      mkdirSync(join(root, 'BCIN-9003', 'analysis'), { recursive: true })
      writeFileSync(join(root, 'BCIN-9003', 'analysis', 'causation.json'), JSON.stringify(PROVEN))
      const calls = []
      const clock = fakeClock()
      const config = { ...CONFIG, mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'] }
      const gh = { run: fakeGh(ghWorld({ hits: [], titles: { 'mstr-kiai/server#12147': 'BCIN-6100 Export delegation' } }), calls), now: clock.now, sleep: clock.sleep }
      const out = await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(baseWorld()), gh, causationRoot: root, cachePath: join(dir, 'cache', 'delivery-prs.json') })
      expect(out.receipts.map((r) => [r.sourceId, r.status])).toEqual([['delivery@26.12', 'ok'], ['delivery-causation', 'ok']])
      expect(out.rows.find((r) => r.lane === 'delivery-causation').facts.introducingPr.keys).toEqual(['BCIN-6100'])
      expect(out.notes.causation).toMatchObject({ files: 1, valid: 1, titlesRead: 1 })
      expect(calls.filter(isTitleView)).toEqual([['pr', 'view', '12147', '-R', 'mstr-kiai/server', '--json', 'title,number,url']])
      expect(existsSync(join(dir, 'cache', 'delivery-pr-titles.json'))).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('T8: a resolved customer defect is blamed under the release receipt; the blame cache is saved next to the PR cache', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hs-delivery-blame-'))
    try {
      const MB = '2222222222222222222222222222222222222222'
      const OID = 'b7dbd5c6c9c082789ac6abed8d4665baf5c0b872'
      const customers = fixture('search-customers-26.12').issues.map((i) => (i.key === 'BCIN-9002' ? { ...i, fields: { ...i.fields, resolution: { name: 'Done' }, resolutiondate: '2026-11-20T00:00:00.000+0000' } } : i))
      const hit = { repository: { nameWithOwner: 'mstr-kiai/server' }, number: 14314, title: 'BCIN-9002; fix', author: { login: 'dev_mstr' }, state: 'merged', createdAt: '2026-11-19T00:00:00Z', closedAt: '2026-11-19T10:00:00Z', labels: [], url: 'https://github.com/mstr-kiai/server/pull/14314' }
      const blame = {
        prs: { 'mstr-kiai/server#14314': { base: '1'.repeat(40), head: '3'.repeat(40), ref: 'm2021', mergedAt: '2026-11-19T10:00:00Z', mergeBase: MB, files: [{ filename: 'src/a.cpp', status: 'modified', patch: '@@ -10,3 +10,3 @@\n a\n-b\n+c\n d' }] } },
        ranges: { [`mstr-kiai/server@${MB}:src/a.cpp`]: [{ startingLine: 1, endingLine: 50, commit: { oid: OID } }] },
        commits: { [OID]: { oid: OID, committedDate: '2026-07-03T03:05:01Z', messageHeadline: 'BCIN-6100; export (#12835)', associatedPullRequests: { nodes: [{ number: 12835, title: 'BCIN-6100; export', state: 'MERGED', baseRefName: 'm2021' }] } } },
      }
      const calls = []
      const clock = fakeClock()
      const config = { ...CONFIG, mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'] }
      const gh = { run: fakeGh(ghWorld({ hits: [hit], blame }), calls), now: clock.now, sleep: clock.sleep }
      const out = await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(baseWorld({ customers })), gh, cachePath: join(dir, 'cache', 'delivery-prs.json') })
      const blameRows = out.rows.filter((r) => r.lane === 'delivery-blame')
      expect(blameRows.map((r) => [r.id, r.facts.status, r.facts.blamed.map((c) => c.keys)])).toEqual([['delivery-blame:26.12:BCIN-9002', 'blamed', [['BCIN-6100']]]])
      expect(out.receipts).toMatchObject([{ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 9 }]) // 3 features, 5 customer rows, 1 blame row
      expect(out.notes.releases[0].blame).toMatchObject({ defects: 1, fixPrs: 1, rows: 1 })
      expect(calls.filter(isBlameCall)).toHaveLength(5)
      expect(existsSync(join(dir, 'cache', 'delivery-blame.json'))).toBe(true)
      const again = []
      await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(baseWorld({ customers })), gh: { ...gh, run: fakeGh(ghWorld({ hits: [hit], blame }), again) }, cachePath: join(dir, 'cache', 'delivery-prs.json') })
      expect(again.filter(isBlameCall)).toEqual([])
      const failing = await readDelivery({ plan: plan(['26.12']), config, readAt: READ_AT, run: fakeRun(baseWorld({ customers })), gh: { ...gh, run: fakeGh(ghWorld({ hits: [hit], blame: { ...blame, fail: ['mstr-kiai/server#14314'] } })) }, cachePath: join(dir, 'other', 'delivery-prs.json') })
      expect(failing.receipts[0]).toMatchObject({ sourceId: 'delivery@26.12', status: 'partial', warnings: [{ code: 'GITHUB_BLAME_FAILED', defectsNotBlamed: 1, fixPrsFailed: 1 }] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('an invalid config is an error receipt CONFIG_INVALID and reads nothing', async () => {
    const calls = []
    const out = await readDelivery({ plan: plan([], { receiptIds: ['delivery'], configErrors: ['owners'] }), config: null, tested: [], readAt: READ_AT, run: fakeRun(baseWorld(), calls), gh: noGh() })
    expect(out.rows).toEqual([])
    expect(out.receipts).toMatchObject([{ sourceId: 'delivery', status: 'error', error: 'CONFIG_INVALID', warnings: [{ code: 'CONFIG_INVALID', fields: ['owners'] }] }])
    expect(calls).toEqual([])
  })
})
