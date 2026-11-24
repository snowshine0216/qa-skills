// collect --sources delivery with a partial Jira read (H2): a failed family, defect, customer or changelog
// read never retires or blanks what the ledger already holds. Real temp roots and real sqlite; Jira is the
// in-process fake (fakeJira.mjs), GitHub the in-process gh fake with a fake clock. Nothing reaches Jira or GitHub.
import { rmSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { makeRoot, withExampleRun } from '../readers/areview/fixtureRoot.mjs'
import { baseWorld, defectWorld, fakeRun, fixture } from '../readers/delivery/fakeJira.mjs'
import { fakeClock, fakeGh, ghWorld } from '../readers/delivery/fakeGh.mjs'

const NOW = '2026-11-24T08:00:00.000Z'

const latest = (paths) => {
  const store = openStore(paths.store)
  try { return store.latestRows() } finally { store.close() }
}

describe('collect --sources delivery: a partial Jira read keeps the stored rows (H2)', () => {
  let main, paths
  const gh = () => {
    const clock = fakeClock()
    return { run: fakeGh(ghWorld()), now: clock.now, sleep: clock.sleep }
  }
  const collect = (world) => collectCommand(paths, ['--sources', 'delivery'], { now: () => NOW, jiraRun: fakeRun(world), deliveryGh: gh() })
  const idsOf = (lane) => latest(paths).filter((r) => r.lane === lane).map((r) => r.id).sort()
  const withCustomers = (overrides = {}) => defectWorld({ customers: fixture('search-customers-26.12').issues, ...overrides })

  beforeEach(() => {
    main = withExampleRun(makeRoot())
    paths = dataPaths(main)
  })
  afterEach(() => { rmSync(main, { recursive: true, force: true }) })

  it('a failed defect search retires no delivery-defect row', async () => {
    await collect(defectWorld())
    const before = idsOf('delivery-defect')
    expect(before.length).toBeGreaterThan(0)
    const out = await collect(defectWorld({ fail: { defects: 'HTTP' } }))
    expect(out).toMatchObject({ exitCode: 0, retired: 0, receipts: [{ sourceId: 'delivery@26.12', status: 'partial' }] })
    expect(idsOf('delivery-defect')).toEqual(before)
  })

  it('a failed family search retires no delivery-defect row', async () => {
    await collect(defectWorld())
    const before = idsOf('delivery-defect')
    expect(await collect(defectWorld({ fail: { family: 'HTTP' } }))).toMatchObject({ retired: 0, written: 0 })
    expect(idsOf('delivery-defect')).toEqual(before)
  })

  it('a failed customer search retires no delivery-customer row', async () => {
    await collect(withCustomers())
    const before = idsOf('delivery-customer')
    expect(before).toHaveLength(5)
    expect(await collect(withCustomers({ fail: { customers: 'HTTP' } }))).toMatchObject({ retired: 0 })
    expect(idsOf('delivery-customer')).toEqual(before)
  })

  it('a failed changelog keeps the feature\'s stored transitions and first instants (no new revision)', async () => {
    await collect(baseWorld())
    const stored = latest(paths).find((r) => r.id === 'delivery-feature:26.12:BCIN-6000')
    expect(stored.facts.transitions).toHaveLength(4)
    const out = await collect(baseWorld({ fail: { 'changelog:BCIN-6000': 'HTTP' } }))
    expect(out).toMatchObject({ written: 0, retired: 0, receipts: [{ status: 'partial' }] })
    const kept = latest(paths).find((r) => r.id === 'delivery-feature:26.12:BCIN-6000')
    expect(kept.facts).toEqual(stored.facts)
  })

  it('a Jira-partial read keeps a stored PR row of a defect key it no longer covers', async () => {
    await collect(withCustomers())
    const prId = 'delivery-pr:26.12:mstr-kiai/react-report-editor#1899:BCIN-10864'
    expect(idsOf('delivery-pr')).toContain(prId)
    const gone = withCustomers({ fail: { customers: 'HTTP' } })
    const out = await collect({ ...gone, defects: gone.defects.filter((i) => i.key !== 'BCIN-10864') })
    expect(out.receipts).toEqual([{ sourceId: 'delivery@26.12', status: 'partial', itemsRead: expect.any(Number) }])
    expect(idsOf('delivery-pr')).toContain(prId)
  })
})
