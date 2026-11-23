import { describe, expect, it } from 'vitest'
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { TARGETS, gateFor, handoffLists } from '../../lib/handoff/gate.mjs'
import { PARAMS, PROFILE, approval, decidedCase, handResult } from './fixtures.mjs'

const entry = (kase, target, { hand = kase.hand, approvals = [], profile = PROFILE, params = PARAMS } = {}) =>
  gateFor(kase, hand, approvals, profile, params).find((e) => e.target === target)

describe('gateFor: shape', () => {
  it('returns one entry per target, in target order', () => {
    const out = gateFor(decidedCase(), null, [], PROFILE, PARAMS)
    expect(TARGETS).toEqual(['qa-test', 'diagnose', 'fix', 'jira'])
    expect(out.map((e) => e.target)).toEqual(TARGETS)
    out.forEach((e) => expect(Object.keys(e).toSorted()).toEqual(['eligible', 'ready', 'reason', 'required', 'satisfied', 'target']))
  })
})

describe('gateFor: qa-test (no gate)', () => {
  it.each([
    ['POSSIBLE PROD, never hand-checked', decidedCase(), true],
    ['POSSIBLE PROD with an unresolved open URL (hand-check BLOCKs it)', decidedCase({ openUrl: false }), true],
    ['visual POSSIBLE PROD', decidedCase({ d: { decidedBy: 'guardrail:G2', guardrails: [{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'x' }] } }), true],
    ['POSSIBLE PROD after a BLOCKED hand check', decidedCase({ hand: handResult('BLOCKED (login failed)') }), true],
    ['POSSIBLE PROD hand-checked outside the window', decidedCase({ hand: handResult('FAIL PRODUCT', { when: '2026-11-10' }) }), true],
    ['POSSIBLE PROD hand-checked within the window', decidedCase({ hand: handResult('FAIL PRODUCT') }), false],
    ['POSSIBLE PROD hand-checked PASS within the window', decidedCase({ hand: handResult('PASS') }), false],
    ['POSSIBLE PROD by R-DUP (a duplicate: already checked, handTo null)', decidedCase({ d: { decidedBy: 'rule:R-DUP', rulesFired: ['R-DUP'], handTo: null } }), false],
    ['SCRIPT', decidedCase({ cls: 'SCRIPT' }), false],
    ['IMAGE', decidedCase({ cls: 'IMAGE' }), false],
    ['undecided', decidedCase({ over: { decision: null, prose: null } }), false],
  ])('%s → eligible %s', (_, kase, eligible) => {
    const e = entry(kase, 'qa-test')
    expect(e).toMatchObject({ eligible, ready: eligible, required: [], satisfied: [] })
    expect(e.reason).toEqual(expect.any(String))
  })

  it('says a duplicate skips the hand repro', () => {
    const dup = decidedCase({ d: { decidedBy: 'rule:R-DUP', rulesFired: ['R-DUP'], handTo: null } })
    expect(entry(dup, 'qa-test').reason).toBe('duplicate of an earlier checked failure (R-DUP): hand repro skipped')
  })

  it('says why an unresolved POSSIBLE PROD is still written', () => {
    expect(entry(decidedCase({ openUrl: false }), 'qa-test').reason).toMatch(/UNRESOLVED/)
  })
})

describe('gateFor: fix (mode from the profile, no approval)', () => {
  it.each([
    ['SCRIPT with spec, build and error', decidedCase({ cls: 'SCRIPT' }), true],
    ['SCRIPT that could be product (doubt printed)', decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: true, doubt: 'maybe product' } }), true],
    ['SCRIPT without a resolved spec', decidedCase({ cls: 'SCRIPT', spec: false }), false],
    ['SCRIPT without an error', decidedCase({ cls: 'SCRIPT', over: { attempts: [], actual: unresolved('none') } }), false],
    ['SCRIPT without a build', decidedCase({ cls: 'SCRIPT', over: { build: null } }), false],
    ['ENV', decidedCase({ cls: 'ENV' }), false],
    ['POSSIBLE PROD', decidedCase(), false],
    ['unresolved POSSIBLE PROD', decidedCase({ openUrl: false }), false],
    ['IMAGE', decidedCase({ cls: 'IMAGE' }), false],
  ])('%s → eligible %s', (_, kase, eligible) => {
    expect(entry(kase, 'fix')).toMatchObject({ eligible, ready: eligible, required: [], satisfied: [] })
  })

  it('names the mode and the doubt in the reason', () => {
    expect(entry(decidedCase({ cls: 'SCRIPT' }), 'fix').reason).toMatch(/plan-only/)
    expect(entry(decidedCase({ cls: 'SCRIPT' }), 'fix', { profile: { handoff: { fix: { mode: 'approved-draft' } } } }).reason).toMatch(/approved-draft/)
    expect(entry(decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: true } }), 'fix').reason).toMatch(/could be product/)
  })
})

describe.each([
  ['diagnose', 'jira'],
  ['jira', 'diagnose'],
])('gateFor: %s (hand FAIL PRODUCT + its own approval)', (target, other) => {
  const product = decidedCase({ hand: handResult('FAIL PRODUCT') })
  const id = product.caseId

  it.each([
    ['no hand result', decidedCase(), [], { eligible: false, ready: false, satisfied: [] }],
    ['hand PASS', decidedCase({ hand: handResult('PASS') }), [], { eligible: false, ready: false, satisfied: [] }],
    ['hand FAIL PRODUCT outside the window', decidedCase({ hand: handResult('FAIL PRODUCT', { when: '2026-11-01' }) }), [], { eligible: false, ready: false }],
    ['hand FAIL PRODUCT, no approval (waiting)', product, [], { eligible: true, ready: false, satisfied: ['hand-product'] }],
    ['approval for the other target only', product, [approval(id, other)], { eligible: true, ready: false, satisfied: ['hand-product'] }],
    ['approval for another case', product, [approval(`${id}X`, target)], { eligible: true, ready: false, satisfied: ['hand-product'] }],
    ['its own approval', product, [approval(id, target)], { eligible: true, ready: true, satisfied: ['hand-product', 'owner-approval'] }],
    ['approval without a hand-confirmed verdict', decidedCase(), [approval(id, target)], { eligible: false, ready: false, satisfied: ['owner-approval'] }],
  ])('%s', (_, kase, approvals, expected) => {
    expect(entry(kase, target, { approvals })).toMatchObject({ required: ['hand-product', 'owner-approval'], ...expected })
  })
})

describe('property: no ENV or unresolved case in fix, no unconfirmed case in jira', () => {
  const CLASSES = ['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED', 'KNOWN']
  const HANDS = [null, 'PASS', 'FAIL PRODUCT', 'FAIL SCRIPT', 'BLOCKED (x)', 'INCONCLUSIVE (y)']
  const WHEN = ['2026-11-17', '2026-11-01']
  const combos = CLASSES.flatMap((cls) => [true, false].flatMap((openUrl) => [true, false].flatMap((spec) => [true, false].flatMap((couldBeProduct) =>
    HANDS.flatMap((verdict) => WHEN.flatMap((when) => [[], ['diagnose'], ['jira'], ['diagnose', 'jira']].map((kinds) => ({ cls, openUrl, spec, couldBeProduct, verdict, when, kinds }))))))))

  const run = (c) => {
    const kase = decidedCase({ cls: c.cls, openUrl: c.openUrl, spec: c.spec, d: { couldBeProduct: c.couldBeProduct }, hand: c.verdict ? handResult(c.verdict, { when: c.when }) : null })
    const gates = gateFor(kase, kase.hand, c.kinds.map((k) => approval(kase.caseId, k)), PROFILE, PARAMS)
    return { c, kase, by: Object.fromEntries(gates.map((g) => [g.target, g])) }
  }

  it(`holds over ${combos.length} generated decisions`, () => {
    const outs = combos.map(run)
    const confirmed = (c) => c.verdict === 'FAIL PRODUCT' && c.when === '2026-11-17'
    expect(outs.filter(({ c, by }) => by.fix.eligible && (c.cls === 'ENV' || c.cls === 'POSSIBLE PROD'))).toEqual([])
    expect(outs.filter(({ c, by }) => by.fix.eligible && (!c.spec || c.cls !== 'SCRIPT'))).toEqual([])
    expect(outs.filter(({ c, by }) => by.jira.eligible && !confirmed(c))).toEqual([])
    expect(outs.filter(({ c, by }) => by.jira.ready && !c.kinds.includes('jira'))).toEqual([])
    expect(outs.filter(({ c, by }) => by.diagnose.ready && (!c.kinds.includes('diagnose') || !confirmed(c)))).toEqual([])
    expect(outs.filter(({ by }) => Object.values(by).some((g) => g.ready && !g.eligible))).toEqual([])
    expect(outs.filter(({ c, by }) => c.cls === 'POSSIBLE PROD' && !c.verdict && !by['qa-test'].eligible)).toEqual([])
  })
})

describe('handoffLists', () => {
  it('lists the eligible caseIds per target in summary keys', () => {
    const prod = decidedCase()
    const script = decidedCase({ tcId: 'TC1001_02', cls: 'SCRIPT' })
    const confirmed = decidedCase({ tcId: 'TC1001_03', hand: handResult('FAIL PRODUCT') })
    const gates = [prod, script, confirmed].map((k) => ({ caseId: k.caseId, gates: gateFor(k, k.hand, [], PROFILE, PARAMS) }))
    expect(handoffLists(gates)).toEqual({ qaTest: [prod.caseId], fix: [script.caseId], diagnose: [confirmed.caseId], jira: [confirmed.caseId] })
  })

  it('is empty for no cases', () => {
    expect(handoffLists([])).toEqual({ qaTest: [], fix: [], diagnose: [], jira: [] })
  })
})

describe('gateFor: inputs', () => {
  it('accepts a hand result without a window date (already windowed by the caller)', () => {
    expect(entry(decidedCase(), 'diagnose', { hand: handResult('FAIL PRODUCT', { when: '2020-01-01' }), params: { handWindowDays: 3 } }).eligible).toBe(true)
  })

  it('treats a resolved actual as the error when attempts carry none', () => {
    const kase = decidedCase({ cls: 'SCRIPT', over: { attempts: [], actual: resolved('Error: x', 'console:L9') } })
    expect(entry(kase, 'fix').eligible).toBe(true)
  })
})
