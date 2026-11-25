// collect --sources delivery (plan D1, D2, D6): real temp roots and real sqlite; Jira is the in-process
// fake behind the invoker's run seam (test/readers/delivery/fakeJira.mjs), GitHub the in-process gh fake
// (fakeGh.mjs) with a fake clock for the pacer. Nothing reaches Jira or GitHub.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { ALL_SOURCES } from '../../lib/collector/sources.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { makeRoot, withExampleRun } from '../readers/areview/fixtureRoot.mjs'
import { baseWorld, defectWorld, fakeRun, population } from '../readers/delivery/fakeJira.mjs'
import { fakeClock, fakeGh, ghWorld, isSearch } from '../readers/delivery/fakeGh.mjs'

const NOW = '2026-11-24T08:00:00.000Z'
const LATE = '2027-04-01T08:00:00.000Z' // more than 90 days after the fixture's release date 2026-12-15

const latest = (paths) => {
  const store = openStore(paths.store)
  try { return store.latestRows() } finally { store.close() }
}
const deliveryIds = (paths, release) => latest(paths).filter((r) => r.lane === 'delivery-feature' && r.facts.release === release).map((r) => r.id)
const without = (pop, key) => ({ features: pop.features.filter((i) => i.key !== key), stories: pop.stories.filter((i) => i.key !== key) })
const track = (paths, release) => {
  mkdirSync(paths.dir, { recursive: true })
  writeFileSync(join(paths.dir, 'delivery-releases.jsonl'), `not json\n${JSON.stringify({ at: NOW, action: 'add', release })}\n`)
}

describe('collect --sources delivery', () => {
  let main, paths
  const gh = (world = ghWorld(), calls = []) => {
    const clock = fakeClock()
    return { run: fakeGh(world, calls), now: clock.now, sleep: clock.sleep }
  }
  const collect = (args, world, now = NOW, extra = {}) => collectCommand(paths, args, { now: () => now, jiraRun: fakeRun(world), deliveryGh: gh(), ...extra })
  const prIds = () => latest(paths).filter((r) => r.lane === 'delivery-pr').map((r) => r.id)
  const prFacts = (id) => latest(paths).find((r) => r.id === id)?.facts

  beforeEach(() => {
    main = withExampleRun(makeRoot())
    paths = dataPaths(main)
  })
  afterEach(() => { rmSync(main, { recursive: true, force: true }) })

  it('delivery is a source and runs after skills (it needs the plan and run lanes)', () => {
    expect(ALL_SOURCES.indexOf('delivery')).toBeGreaterThan(ALL_SOURCES.indexOf('skills'))
  })

  it('writes one row per feature with a per-release receipt; a second collect writes nothing new', async () => {
    const first = await collect(['--sources', 'delivery'], baseWorld())
    expect(first).toMatchObject({ exitCode: 0, written: 3, rejected: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 3 }] })
    expect(await collect(['--sources', 'delivery'], baseWorld())).toMatchObject({ written: 0, unchanged: 3 })
  })

  it('T3: delivery-defect rows ride the same release receipt; a re-read without a defect retires its row', async () => {
    const first = await collect(['--sources', 'delivery'], defectWorld(), NOW, { deliveryGh: gh(ghWorld({ hits: [] })) })
    expect(first).toMatchObject({ exitCode: 0, written: 22, receipts: [{ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 22 }] })
    const fewer = defectWorld({ defects: defectWorld().defects.filter((i) => i.key !== 'BCIN-10864') })
    expect(await collect(['--sources', 'delivery'], fewer, NOW, { deliveryGh: gh(ghWorld({ hits: [] })) })).toMatchObject({ retired: 1 })
    expect(latest(paths).filter((r) => r.lane === 'delivery-defect').map((r) => r.id)).not.toContain('delivery-defect:26.12:BCIN-6386:BCIN-10864')
  })

  it('T4: delivery-pr rows ride the same receipt and the cache under the data dir; a second collect searches only what is not settled', async () => {
    const calls = []
    const first = await collect(['--sources', 'delivery'], defectWorld(), NOW, { deliveryGh: gh(ghWorld(), calls) })
    expect(first).toMatchObject({ exitCode: 0, written: 35, rejected: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 35 }] })
    expect(first.notes.delivery.releases[0]).toMatchObject({ prs: { searches: 4, keysSearched: 18, keysFromCache: 0, prRows: 13 } })
    expect(prIds()).toContain('delivery-pr:26.12:mstr-kiai/productstrings#17539:BCIN-10865')
    // T5: 4 searches, then one read-only comments read per closed MOSS PR (6), nothing else.
    expect(calls.slice(0, 4).every(isSearch)).toBe(true)
    expect(calls).toHaveLength(10)
    expect(calls.slice(4).every((a) => a.length === 7 && a[0] === 'pr' && a[1] === 'view' && a[3] === '-R' && a.slice(5).join(' ') === '--json comments')).toBe(true)
    expect(prFacts('delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#944:BCIN-10936').closeComment).toMatchObject({ author: 'enli_mstr', body: 'string will update automatically. close PR' })
    expect(existsSync(join(paths.dir, 'cache', 'delivery-prs.json'))).toBe(true)
    const again = []
    const second = await collect(['--sources', 'delivery'], defectWorld(), NOW, { deliveryGh: gh(ghWorld(), again) })
    expect(second).toMatchObject({ written: 0, unchanged: 35, retired: 0 })
    expect(again.map((args) => args[2])).toEqual(['BCIN-6160 OR BCIN-10935 in:title'])
  })

  it('T4: a complete read retires a PR row GitHub no longer returns', async () => {
    await collect(['--sources', 'delivery'], defectWorld())
    const cache = join(paths.dir, 'cache', 'delivery-prs.json')
    rmSync(cache)
    const without939 = ghWorld({ hits: ghWorld().hits.filter((h) => h.number !== 939) })
    expect(await collect(['--sources', 'delivery'], defectWorld(), NOW, { deliveryGh: gh(without939) })).toMatchObject({ retired: 1, receipts: [{ status: 'ok' }] })
    expect(prIds()).not.toContain('delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#939:BCIN-10865')
  })

  it('T4: a gh 403 makes the receipt partial and retires no PR row of a key it did not search, even with the cache gone', async () => {
    await collect(['--sources', 'delivery'], defectWorld())
    const before = prIds()
    rmSync(join(paths.dir, 'cache', 'delivery-prs.json'))
    const out = await collect(['--sources', 'delivery'], defectWorld(), NOW, { deliveryGh: gh(ghWorld({ failAt: 1 })) })
    expect(out).toMatchObject({ exitCode: 0, retired: 0, written: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'partial' }] })
    expect(out.notes.delivery.releases[0].prs).toMatchObject({ searches: 1, keysSearched: 0, keysNotSearched: 18, carried: 13 })
    expect(prIds()).toEqual(before)
    expect(JSON.parse(readFileSync(join(paths.dir, 'cache', 'delivery-prs.json'), 'utf8')).keys).toEqual({})
  })

  it('D2: a read of only 26.12 retires only 26.12 rows; 27.1 rows stay even when Jira no longer lists them', async () => {
    track(paths, '27.1')
    const both = { '26.12': population(), '27.1': population('27.1', 1000) }
    const first = await collect(['--sources', 'delivery'], baseWorld({ populations: both }))
    expect(first.receipts.map((r) => r.sourceId)).toEqual(['delivery@26.12', 'delivery@27.1'])
    const shrunk = { '26.12': without(both['26.12'], 'BCIN-6001'), '27.1': without(both['27.1'], 'BCIN-7001') }
    const second = await collect(['--sources', 'delivery', '--release', '26.12'], baseWorld({ populations: shrunk }))
    expect(second).toMatchObject({ exitCode: 0, retired: 1, receipts: [{ sourceId: 'delivery@26.12', status: 'ok' }] })
    expect(deliveryIds(paths, '26.12')).toEqual(['delivery-feature:26.12:BCIN-6000', 'delivery-feature:26.12:BCIN-6386'])
    expect(deliveryIds(paths, '27.1')).toHaveLength(3)
  })

  it('D6: a frozen release is skipped (no receipt, rows kept, listed in notes) unless --refresh', async () => {
    await collect(['--sources', 'delivery'], baseWorld())
    const empty = baseWorld({ populations: { '26.12': { features: [], stories: [] } } })
    const frozenRun = await collect(['--sources', 'delivery'], empty, LATE)
    expect(frozenRun).toMatchObject({ exitCode: 0, retired: 0, receipts: [] })
    expect(frozenRun.notes.delivery.skipped).toEqual([{ release: '26.12', releaseDate: '2026-12-15', reason: 'frozen' }])
    expect(deliveryIds(paths, '26.12')).toHaveLength(3)
    const refreshed = await collect(['--sources', 'delivery', '--release', '26.12', '--refresh'], empty, LATE)
    expect(refreshed).toMatchObject({ retired: 3, receipts: [{ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 0 }] })
  })

  it('a failed changelog is a partial receipt; a failed population search is an error that retires nothing', async () => {
    const partial = await collect(['--sources', 'delivery'], baseWorld({ fail: { 'changelog:BCIN-6000': 'TIMEOUT' } }))
    expect(partial.receipts).toEqual([{ sourceId: 'delivery@26.12', status: 'partial', itemsRead: 3 }])
    const error = await collect(['--sources', 'delivery'], baseWorld({ fail: { 'features:26.12': 'AUTH' } }))
    expect(error).toMatchObject({ retired: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'error' }] })
    expect(deliveryIds(paths, '26.12')).toHaveLength(3)
  })

  it('aiTested comes from the plan lane rows already in the ledger', async () => {
    const store = openStore(paths.store)
    store.appendRows([{ id: 'plan-scenario:p1', lane: 'plan-scenario', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, facts: { kind: 'plan', key: 'BCIN-6386' }, source: { kind: 'qa-test-plan', ref: 'r', hash: null, readAt: NOW } }], NOW)
    store.close()
    await collect(['--sources', 'delivery'], baseWorld())
    expect(latest(paths).filter((r) => r.facts.aiTested).map((r) => r.id)).toEqual(['delivery-feature:26.12:BCIN-6386'])
  })

  it('--release must be tracked and well formed', async () => {
    expect(await collect(['--sources', 'delivery', '--release', '27.1'], baseWorld())).toMatchObject({ exitCode: 1, error: 'RELEASE_NOT_TRACKED' })
    expect(await collect(['--sources', 'delivery', '--release', '26.12 OR 1=1'], baseWorld())).toMatchObject({ exitCode: 1, error: 'BAD_RELEASE' })
  })

  it('N1: --release with sources that leave out delivery is refused, RELEASE_NEEDS_DELIVERY, and reads nothing', async () => {
    const calls = []
    const out = await collectCommand(paths, ['--sources', 'areview', '--release', '26.12'], { now: () => NOW, jiraRun: fakeRun(baseWorld(), calls), deliveryGh: gh() })
    expect(out).toMatchObject({ exitCode: 1, error: 'RELEASE_NEEDS_DELIVERY' })
    expect(calls).toEqual([])
    expect(existsSync(paths.store)).toBe(false)
  })

  it('an invalid config is a delivery error receipt CONFIG_INVALID; other sources are unaffected', async () => {
    const bad = join(main, 'bad-config.json')
    writeFileSync(bad, JSON.stringify({ defaultReleases: ['26.12'], owners: [] }))
    const out = await collect(['--sources', 'areview,delivery'], baseWorld(), NOW, { deliveryConfigPath: bad })
    expect(out.receipts.filter((r) => r.sourceId.startsWith('areview')).some((r) => r.status === 'ok')).toBe(true)
    expect(out.receipts.find((r) => r.sourceId === 'delivery')).toEqual({ sourceId: 'delivery', status: 'error', itemsRead: 0 })
  })
})
