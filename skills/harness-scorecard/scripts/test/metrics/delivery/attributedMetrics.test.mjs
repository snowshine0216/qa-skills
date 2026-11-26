// regression.after-delivery (R2) and customer.by-feature (SPEC-feature-delivery §5, §5.3, T6) over the
// attribution fixture (attributionFixtures.mjs). Hand computation:
//   R2 units = delivered features BCIN-6000 (2 regressions: BCIN-6160 jira, BCIN-9003 causation) and
//   BCIN-7002 (none); BCIN-6001 is pending (not delivered) → k / n = 1 / 2, regressions 2.
//   customer units = BCIN-6160 (family + customer row, one unit), 9001, 9003, 9004, 9005, and BCVE-10283
//   (causation only, its PR carries BCIN-6100); BCVE-11111 maps nowhere and is not a unit →
//   mapped 5 (6000: 6160 jira, 9003, 9005, BCVE-10283 causation; 6001: 9004 jira), not mapped 1 (9001).
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { ATTRIBUTION_ROWS, BLAME_CUSTOMERS, BLAME_ROWS, customerRow } from './attributionFixtures.mjs'
import { defectRow } from './deliveryFixtures.mjs'
import { receipt } from './deliveryFixtures.mjs'

const RECEIPTS = [receipt('26.12')]
const run = (id, options = {}, rows = ATTRIBUTION_ROWS) => computeOne(id, rows, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const keyOf = (u) => u.row.facts.key ?? u.row.facts.defectKey

describe('regression.after-delivery (R2)', () => {
  it('features with an attributed regression after delivery ÷ delivered features, Wilson CI, per-feature counts', () => {
    const r = run('regression.after-delivery')
    expect(r).toMatchObject({ metricId: 'regression.after-delivery', kind: 'rate', state: 'ok', k: 1, n: 2, pending: 1, regressions: 2, byFeature: { 'BCIN-6000': 2, 'BCIN-7002': 0 }, release: '26.12' })
    expect(r.value).toBe(0.5)
    expect(r.ci).toMatchObject({ lower: expect.any(Number), upper: expect.any(Number) })
  })

  it('every hit lists its defects with their method; a miss and a pending feature say why', () => {
    const r = run('regression.after-delivery')
    const why = (key) => r.units.find((u) => u.row.facts.key === key).reason.text
    expect(why('BCIN-6000')).toBe('2 regressions after delivery 2026-10-20: BCIN-6160 (jira: parent in BCIN-6000\'s family), BCIN-9003 (causation: introducing PR server#12147 carries BCIN-6100, in BCIN-6000\'s family)')
    expect(r.units.find((u) => u.row.facts.key === 'BCIN-6000').detail).toEqual({ regressions: [{ key: 'BCIN-6160', method: 'jira' }, { key: 'BCIN-9003', method: 'causation' }] })
    expect(why('BCIN-7002')).toBe('delivered 2026-10-11, no attributed regression after delivery')
    expect(why('BCIN-6001')).toBe('not delivered yet')
    expect(r.units.find((u) => u.row.facts.key === 'BCIN-6001').hit).toBeNull()
  })

  it('L1: a Rejected feature is left out, "rejected, not delivered", not pending', () => {
    const rows = ATTRIBUTION_ROWS.map((r) => (r.id === 'delivery-feature:26.12:BCIN-6001' ? { ...r, facts: { ...r.facts, status: 'Rejected' } } : r))
    const r = run('regression.after-delivery', {}, rows)
    expect(r).toMatchObject({ k: 1, n: 2, pending: 0 })
    expect(r.leftOut.map((u) => [u.row.facts.key, u.reason])).toEqual([['BCIN-6001', { code: 'rejected', text: 'rejected, not delivered' }]])
  })

  it('a regression created before delivery never counts; the feature filter narrows the units', () => {
    expect(run('regression.after-delivery', { filter: { feature: 'BCIN-7002' } })).toMatchObject({ k: 0, n: 1, regressions: 0, byFeature: { 'BCIN-7002': 0 } })
    expect(run('regression.after-delivery', {}, ATTRIBUTION_ROWS.filter((r) => r.lane !== 'delivery-feature'))).toMatchObject({ state: 'unavailable', value: null })
  })
})

describe('customer.by-feature', () => {
  it('mapped per feature plus not mapped, each unit with its method or its reason; customers deduped by key', () => {
    const r = run('customer.by-feature')
    expect(r).toMatchObject({ metricId: 'customer.by-feature', kind: 'count', state: 'ok', count: 5, k: 5, n: 6, notMapped: 1, byFeature: { 'BCIN-6000': 4, 'BCIN-6001': 1, 'BCIN-7002': 0 }, byMethod: { causation: 3, jira: 2, blame: 0 } })
    expect(r.units.map(keyOf).sort()).toEqual(['BCIN-6160', 'BCIN-9001', 'BCIN-9003', 'BCIN-9004', 'BCIN-9005', 'BCVE-10283'])
    const why = (key) => r.units.find((u) => keyOf(u) === key)
    expect(why('BCIN-6160')).toMatchObject({ hit: true, detail: { featureKey: 'BCIN-6000', method: 'jira' }, reason: { code: 'jira', text: 'BCIN-6160 → BCIN-6000 · jira: parent in BCIN-6000\'s family' } })
    expect(why('BCVE-10283')).toMatchObject({ hit: true, detail: { featureKey: 'BCIN-6000', method: 'causation' } })
    expect(why('BCVE-10283').row.lane).toBe('delivery-causation')
    expect(why('BCIN-9001')).toMatchObject({ hit: false, detail: { featureKey: null, method: null }, reason: { code: 'not-mapped' } })
    expect(why('BCIN-9001').reason.text).toBe('BCIN-9001 not mapped: parent BI-961 is outside the 26.12 population (a release bucket does not count); no validated introducing PR and no link to a feature in 26.12; blame: not fixed yet')
  })

  it('a feature filter keeps only that feature\'s customer defects (not-mapped ones belong to no feature)', () => {
    const r = run('customer.by-feature', { filter: { feature: 'BCIN-6001' } })
    expect(r).toMatchObject({ count: 1, n: 1, notMapped: 0, byFeature: { 'BCIN-6001': 1 } })
  })

  it('M2: a family or customer defect created before the cutoff 2026-10-01 (SPEC §5) is not a customer defect', () => {
    const early = defectRow('BCIN-6000', 'BCIN-6140', { created: '2026-09-30T22:00:00.000Z', joinedBy: 'parent' })
    const family = { ...early, facts: { ...early.facts, affectedCustomers: true } }
    const searched = customerRow('BCIN-9000', { created: '2026-09-15T08:00:00.000Z', parent: 'BCIN-6000' })
    const r = run('customer.by-feature', {}, [...ATTRIBUTION_ROWS, family, searched])
    expect(r).toMatchObject({ count: 5, n: 6 })
    expect(r.units.map(keyOf)).not.toContain('BCIN-6140')
    expect(r.units.map(keyOf)).not.toContain('BCIN-9000')
  })

  it('no customer defect at all is unavailable, never 0', () => {
    expect(run('customer.by-feature', {}, ATTRIBUTION_ROWS.filter((r) => r.lane === 'delivery-feature'))).toMatchObject({ state: 'unavailable', count: null })
  })
})

describe('T8: blame in R2 and customer.by-feature (SPEC § 15.6, § 15.9)', () => {
  const rows = [...ATTRIBUTION_ROWS, ...BLAME_CUSTOMERS, ...BLAME_ROWS]

  it('customer.by-feature: BCIN-9006 maps by blame; 9007 and 9008 are not mapped with their blame outcome', () => {
    const r = run('customer.by-feature', {}, rows)
    expect(r).toMatchObject({ count: 6, n: 9, notMapped: 3, byFeature: { 'BCIN-6000': 5 }, byMethod: { causation: 3, jira: 2, blame: 1 } })
    const why = (key) => r.units.find((u) => keyOf(u) === key)
    expect(why('BCIN-9006')).toMatchObject({ hit: true, detail: { featureKey: 'BCIN-6000', method: 'blame' }, reason: { code: 'blame' } })
    expect(why('BCIN-9008').reason.text).toBe('BCIN-9008 not mapped: no validated introducing PR and no link to a feature in 26.12; blame: no merged fix PR carries the key')
  })

  it('R2: BCIN-9006 (Regression Yes, created after delivery) is a third regression of BCIN-6000, with its method', () => {
    const r = run('regression.after-delivery', {}, rows)
    expect(r).toMatchObject({ k: 1, n: 2, regressions: 3, byFeature: { 'BCIN-6000': 3 } })
    expect(r.units.find((u) => u.row.facts.key === 'BCIN-6000').detail.regressions).toContainEqual({ key: 'BCIN-9006', method: 'blame' })
  })

  it('a blame row of another release is ignored', () => {
    const other = BLAME_ROWS.map((b) => ({ ...b, id: b.id.replace('26.12', '27.1'), facts: { ...b.facts, release: '27.1' } }))
    expect(run('customer.by-feature', {}, [...ATTRIBUTION_ROWS, ...BLAME_CUSTOMERS, ...other]).byMethod).toEqual({ causation: 3, jira: 2, blame: 0 })
  })
})
