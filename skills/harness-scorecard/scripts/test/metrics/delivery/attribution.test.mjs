// Attribution of a defect to a feature (SPEC-feature-delivery §5.3 methods 1 and 2, §11). Pure.
import { describe, expect, it } from 'vitest'
import { attribute, attributeR2, attributionContext, defectsOf } from '../../../lib/metrics/delivery/attribution.mjs'
import { r1Unit } from '../../../lib/metrics/delivery/defectUnits.mjs'
import { OUTSIDE } from '../../../lib/metrics/unitReasons.mjs'
import { ATTRIBUTION_ROWS, C6160, C9001, C9003, C9004, C9005, causationRow, CAUSATIONS, D6150, D6160, F6000, F6001, F7002 } from './attributionFixtures.mjs'
import { defectRow } from './deliveryFixtures.mjs'

const ctx = attributionContext({ release: '26.12', features: [F6000, F6001, F7002], causationRows: CAUSATIONS })
const defect = (...rows) => defectsOf(rows)[0]

describe('defectsOf', () => {
  it('one defect per key: the family joins and the customer row\'s parent and links together', () => {
    const [d] = defectsOf([D6160, C6160])
    expect(d).toMatchObject({ key: 'BCIN-6160', regression: 'Yes', parent: 'BCIN-6000', linkKeys: [], joins: [{ featureKey: 'BCIN-6000', joinedBy: 'parent' }] })
    expect(d.row).toBe(C6160)
    expect(defectsOf([D6160, D6150, C9001]).map((x) => x.key)).toEqual(['BCIN-6150', 'BCIN-6160', 'BCIN-9001'])
  })
})

describe('attribute: first method that matches; every attribution has its method', () => {
  it('causation: the introducing PR\'s key is in a feature family', () => {
    expect(attribute(defect(C9003), ctx)).toEqual({
      featureKey: 'BCIN-6000', method: 'causation', reason: 'introducing PR server#12147 carries BCIN-6100, in BCIN-6000\'s family',
    })
  })

  it('causation beats jira: BCIN-9005 is linked to BCIN-6001, but its introducing PR carries a key of BCIN-6000', () => {
    expect(attribute(defect(C9005), ctx)).toMatchObject({ featureKey: 'BCIN-6000', method: 'causation' })
  })

  it('jira: a family join, a parent in a family, or a link to a family member', () => {
    expect(attribute(defect(D6160), ctx)).toEqual({ featureKey: 'BCIN-6000', method: 'jira', reason: 'parent in BCIN-6000\'s family' })
    expect(attribute(defect(C6160), ctx)).toEqual({ featureKey: 'BCIN-6000', method: 'jira', reason: 'parent is BCIN-6000' })
    expect(attribute(defect(C9004), ctx)).toEqual({ featureKey: 'BCIN-6001', method: 'jira', reason: 'linked to BCIN-6001' })
  })

  it('a release-bucket parent outside the population never attributes, and the reason says so', () => {
    expect(attribute(defect(C9001), ctx)).toEqual({
      featureKey: null, method: null,
      reason: 'parent BI-961 is outside the 26.12 population (a release bucket does not count); no validated introducing PR and no link to a feature in 26.12',
    })
  })

  it('an introducing PR whose keys are in no family falls through to jira, else is not mapped with its reason', () => {
    const only = attributionContext({ release: '26.12', features: [F6000], causationRows: [causationRow('BCIN-9004', ['BCIN-1'])] })
    expect(attribute(defect(C9004), only)).toEqual({
      featureKey: null, method: null, reason: 'introducing PR server#12147 carries no key of a feature family in 26.12; no link to a feature in 26.12',
    })
  })
})

describe('attributeR2: the feature must have been delivered before the defect was created', () => {
  it('created after delivery → attributed, the reason names both days', () => {
    expect(attributeR2(defect(D6160), ctx)).toEqual({
      featureKey: 'BCIN-6000', method: 'jira', basis: 'parent in BCIN-6000\'s family', reason: 'parent in BCIN-6000\'s family · created 2026-10-25, after delivery 2026-10-20',
    })
  })

  it('created before delivery is not R2 (see R1)', () => {
    expect(attributeR2(defect(D6150), ctx)).toEqual({ featureKey: null, method: null, reason: 'created 2026-10-05, before BCIN-6000 was delivered 2026-10-20: not R2 (see R1)' })
  })

  // R1 = found before delivery (created < done), R2 = created at or after delivery: the instant itself is R2.
  it('created at the exact instant of delivery counts in exactly one of R1 / R2: R2', () => {
    const atDone = defectRow('BCIN-6000', 'BCIN-6190', { created: F6000.facts.firstDoneOrValidated, regression: 'Yes', joinedBy: 'parent' })
    expect(attributeR2(defect(atDone), ctx)).toMatchObject({ featureKey: 'BCIN-6000', method: 'jira' })
    expect(r1Unit(atDone, F6000.facts)).toMatchObject({ hit: OUTSIDE, reason: { code: 'after-delivery' } })
  })

  it('a feature not delivered yet is pending', () => {
    expect(attributeR2(defect(C9004), ctx)).toEqual({ featureKey: null, method: null, pending: true, reason: 'linked feature BCIN-6001 not delivered yet' })
  })

  it('the whole fixture: only BCIN-6160 (jira) and BCIN-9003 (causation) are R2 regressions of BCIN-6000', () => {
    const r2 = defectsOf(ATTRIBUTION_ROWS).filter((d) => d.regression === 'Yes').map((d) => [d.key, attributeR2(d, ctx)])
    expect(r2.filter(([, a]) => a.featureKey).map(([key, a]) => [key, a.featureKey, a.method])).toEqual([['BCIN-6160', 'BCIN-6000', 'jira'], ['BCIN-9003', 'BCIN-6000', 'causation']])
  })
})
