// moss.wasted (SPEC-feature-delivery §5, §10 criterion 3) over the rows the real readers make from the frozen
// 2026-11-24 fixtures. BCIN-6386 has 12 MOSS PRs; 5 are on Will Not Fix defects: #1900 (10867), web-dossier
// #25611 (10868), #1898 (10870), #1916 (10911) closed, and #1927 (10935) still open → 5 / 12.
import { beforeAll, describe, expect, it } from 'vitest'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { readGolden } from './goldenDelivery.mjs'
import { receipt } from './deliveryFixtures.mjs'

let ROWS, RECEIPTS
beforeAll(async () => { ({ rows: ROWS, receipts: RECEIPTS } = await readGolden()) })

const run = (options = {}, rows = ROWS) => computeOne('moss.wasted', rows, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const prs = (units) => units.map((u) => `${u.row.facts.repo.split('/')[1]}#${u.row.facts.number}`).sort()

describe('moss.wasted (26.12)', () => {
  it('golden BCIN-6386: 5 of 12 MOSS PRs, on Will Not Fix defects (4 closed, 1 open)', () => {
    const r = run({ filter: { feature: 'BCIN-6386' } })
    expect(r).toMatchObject({ metricId: 'moss.wasted', kind: 'rate', state: 'ok', k: 5, n: 12, count: 5, pending: 0, release: '26.12' })
    expect(r.value).toBeCloseTo(5 / 12, 9)
    expect(r.ci).toMatchObject({ lower: expect.any(Number), upper: expect.any(Number) })
    expect(prs(r.units.filter((u) => u.hit))).toEqual(['react-report-editor#1898', 'react-report-editor#1900', 'react-report-editor#1916', 'react-report-editor#1927', 'web-dossier#25611'])
    const reason = (n) => r.units.find((u) => u.row.facts.number === n).reason.text
    expect(reason(1927)).toBe('MOSS react-report-editor#1927 open · BCIN-10935 resolved Will Not Fix')
    expect(reason(1899)).toBe('MOSS react-report-editor#1899 merged · BCIN-10864 resolved Done')
  })

  it('a person\'s PR is never a unit; a MOSS PR whose defect is unresolved is pending', () => {
    const reopened = ROWS.map((r) => (r.lane === 'delivery-defect' && r.facts.key === 'BCIN-10935' ? { ...r, facts: { ...r.facts, resolution: null, status: 'In Progress' } } : r))
    const r = run({}, reopened)
    expect(r).toMatchObject({ k: 4, n: 11, pending: 1 })
    expect(r.units.find((u) => u.hit === null).reason.text).toBe('MOSS react-report-editor#1927 open · BCIN-10935 unresolved (In Progress)')
    expect(r.units.some((u) => u.row.facts.authorClass === 'person')).toBe(false)
  })

  it('follows the feature filters; no MOSS PR is unavailable, never 0 %; a partial receipt is partial', () => {
    expect(run({ filter: { feature: 'BCIN-6000' } })).toMatchObject({ state: 'unavailable', value: null, n: 0 })
    expect(computeOne('moss.wasted', ROWS, { receipts: [receipt('26.12', 'partial')], release: '26.12' })).toMatchObject({ state: 'partial', k: 5, n: 12 })
  })
})
