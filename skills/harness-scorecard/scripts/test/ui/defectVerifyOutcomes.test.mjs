// Defect verify outcome cards and the "why" breakdown (latest verdict per defect). Pure.
import { describe, expect, it } from 'vitest'
import { blockedCategoryOf, defectVerifyOutcomes } from '../../lib/ui/defectVerifyOutcomes.mjs'

const settle = (outcome) => ({ outcome })
const defect = (key, latestVerdict, why = {}, jiraSettle = null) => ({ key, latestVerdict, jiraSettle, why: { blockedReason: null, blockedCategory: null, notTestableCategory: null, skipReason: null, noEnvSlots: null, nextAction: null, ...why }, totals: { runs: 1 } })

const DEFECTS = [
  defect('A-1', 'FIXED', {}, settle('held')),
  defect('A-2', 'FIXED', {}, settle('awaiting-owner')),
  defect('A-3', 'FIXED', {}, settle('reopened')),
  defect('A-4', 'NOT_FIXED'),
  defect('A-5', 'BLOCKED', { blockedReason: 'feature flag x.enabled is false on tec-l-1' }),
  defect('A-6', 'BLOCKED', { nextAction: 'UNKNOWN' }),
  defect('A-7', 'SKIPPED', { skipReason: 'WAITING_FOR_BUILD' }),
  defect('A-8', 'SKIPPED', { nextAction: 'AWAIT_ENV_UPGRADE' }),
  defect('A-9', 'NO_ENV', { noEnvSlots: 'PQ2SM' }),
  defect('A-10', 'NOT_TESTABLE', { notTestableCategory: 'unsupported-surface' }),
]

describe('defectVerifyOutcomes: cards', () => {
  const o = defectVerifyOutcomes(DEFECTS)

  it('tried counts every defect; each outcome is a share of tried and the outcomes sum to tried', () => {
    expect(o.tried).toBe(10)
    expect(o.cards.map((c) => [c.id, c.value])).toEqual([['fixed', 3], ['notFixed', 1], ['blocked', 2], ['skipped', 3], ['notTestable', 1]])
    expect(o.cards.reduce((a, c) => a + c.value, 0)).toBe(o.tried)
  })

  it('fixed splits by Jira settle; skipped splits fix-not-in-env vs no env', () => {
    expect(o.cards.find((c) => c.id === 'fixed').parts).toEqual({ held: 1, awaitingOwner: 1, reopened: 1, other: 0 })
    expect(o.cards.find((c) => c.id === 'skipped').parts).toEqual({ notInEnv: 2, noEnv: 1 })
  })

  it('a pilot or missing verdict is an Other card, shown only when present', () => {
    expect(defectVerifyOutcomes([defect('B-1', null)]).cards.map((c) => c.id)).toContain('other')
    expect(o.cards.map((c) => c.id)).not.toContain('other')
  })

  it('no defect: tried 0, no cards', () => {
    expect(defectVerifyOutcomes([])).toMatchObject({ tried: 0, cards: [] })
  })
})

describe('defectVerifyOutcomes: why', () => {
  const why = Object.fromEntries(defectVerifyOutcomes(DEFECTS).why.map((g) => [g.id, g]))
  const cats = (id) => why[id].categories.map((c) => [c.id, c.defects.map((d) => d.key)])

  it('blocked: by reason category, each defect keeps its reason', () => {
    expect(cats('blocked')).toEqual([['feature-flag', ['A-5']], ['inclusion-unknown', ['A-6']]])
    expect(why.blocked.categories[0].defects[0].detail).toBe('feature flag x.enabled is false on tec-l-1')
  })

  it('skipped: build not out, env not upgraded, no env (with its slots)', () => {
    expect(cats('skipped')).toEqual([['WAITING_FOR_BUILD', ['A-7']], ['AWAIT_ENV_UPGRADE', ['A-8']], ['NO_ENV', ['A-9']]])
    expect(why.skipped.categories[2].defects[0].detail).toBe('PQ2SM')
  })

  it('not testable: by its recorded category', () => {
    expect(cats('notTestable')).toEqual([['unsupported-surface', ['A-10']]])
  })

  it('reopened: a FIXED that reopened or the owner moved back, and a NOT_FIXED', () => {
    expect(cats('reopened')).toEqual([['reopened', ['A-3']], ['still-reproduces', ['A-4']]])
  })

  it('groups follow a fixed order and an empty group is kept with no categories', () => {
    expect(Object.keys(why)).toEqual(['blocked', 'reopened', 'skipped', 'notTestable'])
    expect(defectVerifyOutcomes([defect('C-1', 'FIXED', {}, settle('held'))]).why.every((g) => g.categories.length === 0)).toBe(true)
  })
})

describe('blockedCategoryOf', () => {
  it.each([
    ['feature flag features.x.enabled is false', null, 'feature-flag'],
    ['no QA_ENV_PQ2SM credentials for the admin account', null, 'access'],
    ['login failed: password rejected', null, 'access'],
    ['the test fixture dashboard is missing on the env', null, 'data'],
    ['env unreachable (502) after three tries', null, 'env-down'],
    ['something odd happened', null, 'other'],
    [null, 'UNKNOWN', 'inclusion-unknown'],
    [null, 'VERIFY', 'not-recorded'],
  ])('%s (%s) → %s', (reason, next, id) => {
    expect(blockedCategoryOf(reason, next)).toBe(id)
  })
})

describe('defectVerifyOutcomes: category order', () => {
  it('most defects first, a tie in the fixed order', () => {
    const many = [defect('D-1', 'SKIPPED', { skipReason: 'WAITING_FOR_BUILD' }), defect('D-2', 'NO_ENV'), defect('D-3', 'NO_ENV')]
    expect(defectVerifyOutcomes(many).why.find((g) => g.id === 'skipped').categories.map((c) => c.id)).toEqual(['NO_ENV', 'WAITING_FOR_BUILD'])
  })
})

describe('defectVerifyOutcomes: recorded blocked category', () => {
  it('a recorded blocked_category wins over the keyword guess', () => {
    const d = defect('E-1', 'BLOCKED', { blockedCategory: 'feature-flag', blockedReason: 'The fix is in the deployed build but its fe…' })
    expect(defectVerifyOutcomes([d]).why.find((g) => g.id === 'blocked').categories.map((c) => c.id)).toEqual(['feature-flag'])
  })
})
