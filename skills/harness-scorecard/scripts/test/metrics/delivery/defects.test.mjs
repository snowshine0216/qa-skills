// rework.count and regression.during-test (R1) (SPEC-feature-delivery §5, §13 answer 2) over the rows the
// real reader makes from the frozen 2026-11-24 fixtures (readers/delivery/fakeJira.mjs defectWorld):
//   BCIN-6386 (Done 2026-11-24): 14 linked defects, 6 Done + 8 Will Not Fix, all "Found by new feature testing";
//   BCIN-6000 (Validated 2026-10-20): 6150 Done Yes, 6160 open Yes (after delivery), 6170 Duplicate No, 6180 Done unset;
//   BCIN-6001 (not delivered): 6170 (linked) Duplicate No.
// R1 by hand: n = 14 (BCIN-6386) + 6150, 6170 (BCIN-6000) = 16, k = 1 (6150); 6170 counts once, as
// BCIN-6000's (M3: the first feature by key).
import { beforeAll, describe, expect, it } from 'vitest'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { createInvoker } from '../../../lib/readers/jira/client.mjs'
import { readRelease } from '../../../lib/readers/delivery/featuresRead.mjs'
import { defectWorld, fakeRun } from '../../readers/delivery/fakeJira.mjs'
import { deliveryRow, receipt } from './deliveryFixtures.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
let ROWS, RECEIPTS

beforeAll(async () => {
  const client = createInvoker({ scriptPath: 'unused', run: fakeRun(defectWorld()) })
  const out = await readRelease(client.invoke, { release: '26.12', owners: ['5c6689ca27daf22edc5dc5be'], readAt: READ_AT, tested: new Set() })
  ROWS = out.rows
  RECEIPTS = [out.receipt]
})

const run = (id, options = {}, rows = ROWS) => computeOne(id, rows, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const keysOf = (units) => units.map((u) => u.row.facts.key)
const reasons = (units) => units.map((u) => [u.row.facts.key, u.reason.text])

describe('rework.count (26.12)', () => {
  it('golden BCIN-6386: 6 rework (Done), 8 left out "resolved Will Not Fix: not rework", all linked', () => {
    const r = run('rework.count', { filter: { feature: 'BCIN-6386' } })
    expect(r).toMatchObject({ metricId: 'rework.count', kind: 'count', state: 'ok', count: 6, pending: 0, byFeature: { 'BCIN-6386': 6 }, release: '26.12' })
    expect(keysOf(r.units)).toEqual(['BCIN-10864', 'BCIN-10865', 'BCIN-10866', 'BCIN-10875', 'BCIN-10887', 'BCIN-10936'])
    expect(r.units[0].reason.text).toBe('BCIN-10864 Done 2026-11-18 · linked')
    expect(r.leftOut).toHaveLength(8)
    expect(new Set(r.leftOut.map((u) => u.reason.text))).toEqual(new Set(['resolved Will Not Fix: not rework']))
  })

  it('in total and per feature: Done = rework, unresolved = pending, any other resolution left out', () => {
    const r = run('rework.count')
    expect(r).toMatchObject({ state: 'ok', count: 8, k: 8, n: 8, pending: 1, byFeature: { 'BCIN-6000': 2, 'BCIN-6001': 0, 'BCIN-6386': 6 } })
    expect(reasons(r.units.filter((u) => u.row.facts.featureKey === 'BCIN-6000'))).toEqual([
      ['BCIN-6150', 'BCIN-6150 Done 2026-10-08 · by parent'],
      ['BCIN-6160', 'BCIN-6160 unresolved (In Progress) · by parent'],
      ['BCIN-6180', 'BCIN-6180 Done 2026-10-06 · by parent'],
    ])
    expect(r.units.find((u) => u.row.facts.key === 'BCIN-6160').hit).toBeNull()
    expect(reasons(r.leftOut.filter((u) => u.row.facts.key === 'BCIN-6170'))).toEqual([['BCIN-6170', 'resolved Duplicate: not rework']])
  })

  it('follows the feature filters: kind, AI tested and project apply to the defect\'s feature', () => {
    expect(run('rework.count', { extraPredicate: (row) => row.facts.kind === 'er-story' })).toMatchObject({ count: 6, pending: 0 })
    expect(run('rework.count', { filter: { project: 'OTHER' } })).toMatchObject({ state: 'unavailable', count: null })
  })

  it('features but no defect is a count of 0; no delivery row at all is an error', () => {
    const featuresOnly = ROWS.filter((r) => r.lane === 'delivery-feature')
    expect(run('rework.count', {}, featuresOnly)).toMatchObject({ state: 'ok', count: 0, pending: 0 })
    expect(computeOne('rework.count', [], { receipts: [] })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:delivery' })
  })
})

// BCIN-6170 joins BCIN-6000 (parent) and BCIN-6001 (link): two rows, one defect.
const with6170Done = () => ROWS.map((r) => (r.facts.key === 'BCIN-6170' ? { ...r, facts: { ...r.facts, resolution: 'Done' } } : r))

describe('M3: a defect joined to two features counts once in the release total', () => {
  it('rework.count: 6170 Done is 1 in the total and 1 in each feature\'s byFeature', () => {
    const r = run('rework.count', {}, with6170Done())
    expect(r).toMatchObject({ count: 9, k: 9, n: 9, pending: 1, byFeature: { 'BCIN-6000': 3, 'BCIN-6001': 1, 'BCIN-6386': 6 } })
    expect(keysOf(r.units).filter((k) => k === 'BCIN-6170')).toHaveLength(1)
  })

  it('R1: 6170 is one unit, the one of the first feature by key (BCIN-6000)', () => {
    const r = run('regression.during-test')
    expect(r).toMatchObject({ k: 1, n: 16 })
    expect(reasons(r.units.filter((u) => u.row.facts.key === 'BCIN-6170'))).toEqual([['BCIN-6170', 'BCIN-6170 Regression No · created 2026-10-01, before delivery 2026-10-20']])
  })
})

describe('regression.during-test (R1, 26.12)', () => {
  it('golden BCIN-6386: R1 = 0 / 14 (every defect Found by new feature testing, created before Done 2026-11-24)', () => {
    const r = run('regression.during-test', { filter: { feature: 'BCIN-6386' } })
    expect(r).toMatchObject({ metricId: 'regression.during-test', kind: 'rate', state: 'ok', k: 0, n: 14, value: 0, pending: 0 })
    expect(r.ci).toMatchObject({ lower: 0 })
    expect(r.units[0].reason.text).toBe('BCIN-10864 Regression Found by new feature testing · created 2026-11-17, before delivery 2026-11-24')
  })

  it('k = Regression Yes among defects created before delivery (or the feature not delivered) with Regression set', () => {
    const r = run('regression.during-test')
    expect(r).toMatchObject({ state: 'ok', k: 1, n: 16 })
    expect(reasons(r.units.filter((u) => u.hit))).toEqual([['BCIN-6150', 'BCIN-6150 Regression Yes · created 2026-10-05, before delivery 2026-10-20']])
    expect(reasons(r.units.filter((u) => u.row.facts.featureKey === 'BCIN-6001'))).toEqual([])
    expect(reasons(r.leftOut)).toEqual([['BCIN-6160', 'created after delivery: see R2'], ['BCIN-6180', 'Regression not set']])
  })

  it('a feature whose transitions are unreadable leaves its defects out; Yes matches whatever its case', () => {
    const feature = deliveryRow('BCIN-7007', { status: 'Done', transitions: null, transitionsReason: 'CHANGELOG_UNREADABLE' })
    const open = deliveryRow('BCIN-7008', { status: 'To Do', transitions: [] })
    const defect = (featureKey, regression, key) => ({
      ...ROWS.find((r) => r.facts.key === 'BCIN-10864'), id: `delivery-defect:26.12:${featureKey}:${key}`,
      facts: { ...ROWS.find((r) => r.facts.key === 'BCIN-10864').facts, key, featureKey, regression },
    })
    const r = run('regression.during-test', {}, [feature, open, defect('BCIN-7007', 'Yes', 'BCIN-1'), defect('BCIN-7008', ' yes ', 'BCIN-2')])
    expect(r).toMatchObject({ k: 1, n: 1 })
    expect(reasons(r.leftOut)).toEqual([['BCIN-1', 'feature transitions unreadable (CHANGELOG_UNREADABLE)']])
  })

  it('L1: a Rejected feature leaves its defects out of R1, "rejected, not delivered" (never pending forever)', () => {
    const rejected = deliveryRow('BCIN-7006', { status: 'Rejected', transitions: [] })
    const defect = { ...ROWS.find((r) => r.facts.key === 'BCIN-10864'), id: 'delivery-defect:26.12:BCIN-7006:BCIN-3' }
    const row = { ...defect, facts: { ...defect.facts, key: 'BCIN-3', featureKey: 'BCIN-7006', regression: 'Yes' } }
    const r = run('regression.during-test', {}, [rejected, row])
    expect(r).toMatchObject({ n: 0 })
    expect(r.leftOut.map((u) => u.reason)).toEqual([{ code: 'rejected', text: 'rejected, not delivered' }])
  })

  it('nothing to measure is unavailable, never 0 %', () => {
    const featuresOnly = ROWS.filter((r) => r.lane === 'delivery-feature')
    expect(run('regression.during-test', {}, featuresOnly)).toMatchObject({ state: 'unavailable', value: null, n: 0 })
    expect(computeOne('regression.during-test', ROWS, { receipts: [receipt('26.12', 'partial')], release: '26.12' })).toMatchObject({ state: 'partial', k: 1, n: 16 })
  })
})
