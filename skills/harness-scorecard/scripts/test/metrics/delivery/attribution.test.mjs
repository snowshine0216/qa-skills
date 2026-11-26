// Attribution of a defect to a feature (SPEC-feature-delivery §5.3 methods 1 and 2, §11). Pure.
import { describe, expect, it } from 'vitest'
import { attribute, attributeR2, attributionContext, defectsOf } from '../../../lib/metrics/delivery/attribution.mjs'
import { r1Unit } from '../../../lib/metrics/delivery/defectUnits.mjs'
import { OUTSIDE } from '../../../lib/metrics/unitReasons.mjs'
import { ATTRIBUTION_ROWS, BLAME_ROWS, blameRowOf, C6160, C9001, C9003, C9004, C9005, C9006, C9007, C9008, causationRow, CAUSATIONS, D6150, D6160, F6000, F6001, F7002 } from './attributionFixtures.mjs'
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
      reason: 'parent BI-961 is outside the 26.12 population (a release bucket does not count); no validated introducing PR and no link to a feature in 26.12; blame: not fixed yet',
    })
  })

  it('an introducing PR whose keys are in no family falls through to jira, else is not mapped with its reason', () => {
    const only = attributionContext({ release: '26.12', features: [F6000], causationRows: [causationRow('BCIN-9004', ['BCIN-1'])] })
    expect(attribute(defect(C9004), only)).toEqual({
      featureKey: null, method: null, reason: 'introducing PR server#12147 carries no key of a feature family in 26.12; no link to a feature in 26.12; blame: not fixed yet',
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

describe('blame (method 3, SPEC § 15.6, § 15.7)', () => {
  const bctx = attributionContext({ release: '26.12', features: [F6000, F6001, F7002], causationRows: CAUSATIONS, blameRows: BLAME_ROWS, defectRows: [D6160, D6150] })

  it('a blamed change whose key is in a family, or is a family defect, maps; the feature with the most lines wins', () => {
    expect(attribute(defect(C9006), bctx)).toEqual({
      featureKey: 'BCIN-6000', method: 'blame',
      reason: "fix server#14314 changed 3 lines; 2 last touched by server#12001 (BCIN-6101, in BCIN-6000's family) and 1 more change",
    })
  })

  it('blame comes after causation and jira', () => {
    const both = attributionContext({ release: '26.12', features: [F6000, F6001, F7002], causationRows: CAUSATIONS, blameRows: [blameRowOf('BCIN-9004', { fixPrs: BLAME_ROWS[0].facts.fixPrs, blamed: BLAME_ROWS[0].facts.blamed })], defectRows: [] })
    expect(attribute(defect(C9004), both)).toMatchObject({ featureKey: 'BCIN-6001', method: 'jira' })
  })

  it('a change committed after the defect was created never counts; the not-mapped reason says what blame found', () => {
    expect(attribute(defect(C9007), bctx)).toEqual({
      featureKey: null, method: null,
      reason: 'no validated introducing PR and no link to a feature in 26.12; blame: fix server#14314 changed 1 line, last touched by server#12500 (BCIN-7002); none counts: 1 committed after the defect was created',
    })
  })

  it('no merged fix PR, not fixed yet, and not read yet are said as such', () => {
    expect(attribute(defect(C9008), bctx).reason).toBe('no validated introducing PR and no link to a feature in 26.12; blame: no merged fix PR carries the key')
    expect(attribute(defect(C9001), bctx).reason).toBe('parent BI-961 is outside the 26.12 population (a release bucket does not count); no validated introducing PR and no link to a feature in 26.12; blame: not fixed yet')
    expect(attribute(defect(C9006), ctx).reason).toBe('no validated introducing PR and no link to a feature in 26.12; blame: not read yet')
  })

  it('fix PRs with no line to blame, and blamed changes with no family key', () => {
    const noLines = blameRowOf('BCIN-9008', { status: 'no-lines', fixPrs: [{ ...BLAME_ROWS[0].facts.fixPrs[0], files: 0, lines: 0, skipped: { test: 2, added: 1 } }] })
    const noKey = blameRowOf('BCIN-9008', { fixPrs: BLAME_ROWS[0].facts.fixPrs, blamed: [{ ...BLAME_ROWS[1].facts.blamed[0], number: null, title: 'tidy', keys: [], committedAt: '2026-01-01T00:00:00Z' }] })
    const at = (row) => attribute(defect(C9008), attributionContext({ release: '26.12', features: [F6000], blameRows: [row] })).reason
    expect(at(noLines)).toBe('no validated introducing PR and no link to a feature in 26.12; blame: fix server#14314 changed no line that can be blamed (added 1, test 2)')
    expect(at(noKey)).toBe('no validated introducing PR and no link to a feature in 26.12; blame: fix server#14314 changed 3 lines, last touched by server@0000000 (no key); none carries a key of a feature family in 26.12')
  })

  it('competing features: the most blamed lines win, a tie goes to the lower key', () => {
    const blamed = (a, b) => [
      { repo: 'mstr-kiai/server', number: 1, commit: '1'.repeat(40), committedAt: '2026-09-01T00:00:00Z', title: 'BCIN-7002; a', keys: ['BCIN-7002'], lines: a },
      { repo: 'mstr-kiai/server', number: 2, commit: '2'.repeat(40), committedAt: '2026-09-01T00:00:00Z', title: 'BCIN-6001; b', keys: ['BCIN-6001'], lines: b },
    ]
    const ctxOf = (list) => attributionContext({ release: '26.12', features: [F6000, F6001, F7002], blameRows: [blameRowOf('BCIN-9008', { fixPrs: BLAME_ROWS[0].facts.fixPrs, blamed: list })] })
    expect(attribute(defect(C9008), ctxOf(blamed(3, 2))).featureKey).toBe('BCIN-7002')
    expect(attribute(defect(C9008), ctxOf(blamed(2, 2))).featureKey).toBe('BCIN-6001')
  })

  it('a family defect reaches its feature only when that feature is in the release', () => {
    const stale = defectRow('BCIN-9999', 'BCIN-6150', { created: '2026-10-05T07:00:00.000Z', joinedBy: 'parent' })
    const only = attributionContext({ release: '26.12', features: [F6000], blameRows: [blameRowOf('BCIN-9008', { fixPrs: BLAME_ROWS[0].facts.fixPrs, blamed: [BLAME_ROWS[0].facts.blamed[1]] })], defectRows: [stale] })
    expect(attribute(defect(C9008), only).featureKey).toBeNull()
  })

  it('R2: a blamed feature not delivered yet is pending, worded for blame', () => {
    const toPending = attributionContext({ release: '26.12', features: [F6000, F6001], blameRows: [blameRowOf('BCIN-9006', { fixPrs: BLAME_ROWS[0].facts.fixPrs, blamed: [{ ...BLAME_ROWS[0].facts.blamed[0], title: 'BCIN-6001; x', keys: ['BCIN-6001'] }] })] })
    expect(attributeR2(defect(C9006), toPending)).toEqual({ featureKey: null, method: null, pending: true, reason: 'blamed feature BCIN-6001 not delivered yet' })
  })

  it('a defect with no created date: no change can be shown to come first, and the reason says so', () => {
    const undated = { ...C9007, facts: { ...C9007.facts, created: null } }
    expect(attribute(defect(undated), attributionContext({ release: '26.12', features: [F7002], blameRows: BLAME_ROWS })).reason).toContain('none counts: the defect has no created date')
  })

  it('R2 keeps its date rule for blame: BCIN-9006 was created after BCIN-6000 was delivered', () => {
    expect(attributeR2(defect(C9006), bctx)).toMatchObject({ featureKey: 'BCIN-6000', method: 'blame', reason: expect.stringContaining('created 2026-11-07, after delivery 2026-10-20') })
  })
})
