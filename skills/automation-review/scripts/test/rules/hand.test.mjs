import { describe, it, expect } from 'vitest'
import { attachRecentHand, handDecision, handRule, isHandVerdict, recentHand } from '../../lib/rules/hand.mjs'
import { kase } from './fixtures.mjs'

const AS_OF = '2026-11-18'
const hand = (verdict, when, extra = {}) => ({
  verdict, when, class: verdict.startsWith('FAIL') ? verdict.slice(5) : null, jira: null, knownRef: null,
  caseId: 'reporteditor:2026-11-16:wdio-jenkins:J:BCIN-1_01', runId: 'reporteditor:2026-11-16', source: 'hand-file', ...extra,
})

describe('isHandVerdict (Test Bot vocabulary)', () => {
  it.each([
    ['PASS', true], ['FAIL PRODUCT', true], ['FAIL SCRIPT', true], ['BLOCKED (credentials)', true],
    ['INCONCLUSIVE (no create path)', true], ['SKIPPED_KNOWN (BCIN-10483)', true],
    ['FAIL', false], ['BLOCKED', false], ['pass', false], ['FAIL ENV', false], [null, false],
  ])('%s → %s', (verdict, ok) => {
    expect(isHandVerdict(verdict)).toBe(ok)
  })
})

describe('recentHand: latest result within handWindowDays of the review date', () => {
  it('takes the latest result inside the window', () => {
    const out = recentHand([hand('FAIL SCRIPT', '2026-11-16'), hand('PASS', '2026-11-17')], AS_OF, 3)
    expect(out.verdict).toBe('PASS')
  })

  it('window edge: exactly 3 days old is inside, 4 days old is outside', () => {
    expect(recentHand([hand('PASS', '2026-11-15')], AS_OF, 3)?.when).toBe('2026-11-15')
    expect(recentHand([hand('PASS', '2026-11-14')], AS_OF, 3)).toBeNull()
  })

  it('ignores a result dated after the review date, an invalid verdict, and empty or missing input', () => {
    expect(recentHand([hand('PASS', '2026-11-19')], AS_OF, 3)).toBeNull()
    expect(recentHand([hand('MAYBE', '2026-11-18')], AS_OF, 3)).toBeNull()
    expect(recentHand([], AS_OF, 3)).toBeNull()
    expect(recentHand(null, AS_OF, 3)).toBeNull()
  })
})

describe('handDecision (R-HAND)', () => {
  it('FAIL PRODUCT with a Jira key → KNOWN (<key>)', () => {
    expect(handDecision(hand('FAIL PRODUCT', '2026-11-17', { jira: 'BCIN-10526' }))).toEqual({
      class: 'KNOWN', knownRef: 'BCIN-10526', ruleId: 'R-HAND',
      note: 'Hand check 2026-11-17: FAIL PRODUCT (BCIN-10526), from reporteditor:2026-11-16.',
    })
  })

  it('FAIL PRODUCT with a registry ref → KNOWN (K-…)', () => {
    expect(handDecision(hand('FAIL PRODUCT', '2026-11-17', { knownRef: 'K-0007' }))).toMatchObject({ class: 'KNOWN', knownRef: 'K-0007' })
  })

  it('FAIL PRODUCT without a key or ref → POSSIBLE PROD, note names the hand check', () => {
    const out = handDecision(hand('FAIL PRODUCT', '2026-11-17', { source: 'outcome', runId: null }))
    expect(out).toEqual({
      class: 'POSSIBLE PROD', knownRef: null, ruleId: 'R-HAND',
      note: 'Hand check 2026-11-17: FAIL PRODUCT, from outcomes.jsonl; already checked by hand (no Jira key or known ref yet), not handed to QA test again.',
    })
  })

  it('an invalid key is treated as no key', () => {
    expect(handDecision(hand('FAIL PRODUCT', '2026-11-17', { jira: 'not a key' })).class).toBe('POSSIBLE PROD')
  })

  it.each(['PASS', 'FAIL SCRIPT', 'BLOCKED (owner stop)', 'INCONCLUSIVE (fixture)', 'SKIPPED_KNOWN (BCIN-10483)'])('%s → no decision', (verdict) => {
    expect(handDecision(hand(verdict, '2026-11-17', { jira: 'BCIN-1' }))).toBeNull()
  })
})

describe('attachRecentHand: the Hand check column source', () => {
  const c = kase({ tcId: 'BCIN-1_01', job: 'J' })
  const other = kase({ tcId: 'BCIN-1_02', job: 'J' })
  const history = { [c.caseKey]: { hand: [hand('PASS', '2026-11-17'), hand('FAIL SCRIPT', '2026-11-10')] }, [other.caseKey]: { hand: [hand('PASS', '2026-11-01')] } }

  it('attaches the recent result to cases with one (any verdict), leaves others and the input untouched', () => {
    const out = attachRecentHand([c, other], history, AS_OF, 3)
    expect(out[0].hand).toMatchObject({ verdict: 'PASS', when: '2026-11-17' })
    expect(out[1].hand).toBeNull()
    expect(c.hand).toBeNull()
  })

  it('keeps a hand result the case already has', () => {
    const own = { ...c, hand: { verdict: 'FAIL PRODUCT', when: '2026-11-18' } }
    expect(attachRecentHand([own], history, AS_OF, 3)[0].hand.verdict).toBe('FAIL PRODUCT')
  })
})

describe('handRule: the injected decide built-in', () => {
  const c = kase({ tcId: 'BCIN-1_01', job: 'J' })
  const history = { [c.caseKey]: { hand: [hand('FAIL PRODUCT', '2026-11-16', { jira: 'BCIN-9' })] } }
  const params = { handWindowDays: 3 }

  it('decides from the case\'s history inside the window', () => {
    expect(handRule({ history, asOf: AS_OF, params })(c)).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-9', ruleId: 'R-HAND' })
  })

  it('no history, or a result outside the window → no match', () => {
    expect(handRule({ history: {}, asOf: AS_OF, params })(c)).toBeNull()
    expect(handRule({ history, asOf: '2026-11-25', params })(c)).toBeNull()
  })
})
