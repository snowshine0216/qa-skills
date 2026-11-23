// R-DUP (SPEC-duplicates-and-login D1): a duplicate of a recent failure. Pure unit table.
import { describe, it, expect } from 'vitest'
import { attachDuplicateHand, duplicateEval, duplicateRule, duplicatesOf } from '../../lib/rules/duplicate.mjs'
import { actionsFor } from '../../lib/actions/actionsFor.mjs'
import { kase } from './fixtures.mjs'

const AS_OF = '2026-11-23'
const OPTS = { asOf: AS_OF, windowDays: 7 }
const current = { ...kase({ tcId: 'TC85654', job: 'Menubar' }), signature: 'aaaa1111' }
const RUN_A = 'reporteditor:2026-11-18'

const handProduct = { by: 'hand', verdict: 'FAIL PRODUCT', when: '2026-11-19', ref: RUN_A, knownRef: null }
const call = (over = {}) => ({
  runId: RUN_A, caseId: `${RUN_A}:${current.caseKey}`, reviewDate: '2026-11-18',
  class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'llm:Menubar#3:aaaa1111', signature: 'aaaa1111', build: 3,
  commit: '0123456789abcdef0123456789abcdef01234567', libraryVersion: 'L1', iServerVersion: 'I1',
  specChangedSince: [],
  productVersionSince: { library: { from: 'L1', to: 'L2' }, iServer: { from: 'I1', to: 'I2' } },
  settlement: handProduct, clearance: null, jira: null,
  ...over,
})
const entry = (calls, hand = []) => ({ calls, hand })
const evalOf = (calls, hand) => duplicateEval(current, entry(calls, hand), OPTS)

describe('duplicateEval: the earlier call\'s result decides (SPEC D1 table)', () => {
  it('hand FAIL PRODUCT, no key → POSSIBLE PROD, already checked; builds ignored; note per SPEC', () => {
    const out = evalOf([call()])
    expect(out.blockers).toEqual([])
    expect(out.call.runId).toBe(RUN_A)
    expect(out.decision).toEqual({
      class: 'POSSIBLE PROD', knownRef: null, ruleId: 'R-DUP',
      note: `Duplicate of ${RUN_A} (2026-11-18, POSSIBLE PROD): same signature aaaa1111, hand FAIL PRODUCT on 2026-11-19, no Jira key yet; hand repro skipped.`,
    })
  })

  it('a jira-linked outcome on the call → KNOWN with that key', () => {
    const out = evalOf([call({ jira: 'BCIN-10526' })])
    expect(out.decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-10526', ruleId: 'R-DUP' })
    expect(out.decision.note).toContain('Jira BCIN-10526 filed or linked on that call; hand repro skipped.')
  })

  it('a hand FAIL PRODUCT naming a Jira key → KNOWN with that key', () => {
    const out = evalOf([call({ settlement: { ...handProduct, knownRef: 'BCIN-9' } })])
    expect(out.decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-9' })
    expect(out.decision.note).toContain('hand FAIL PRODUCT on 2026-11-19 (BCIN-9)')
  })

  it('a KNOWN call with a ref → KNOWN with that ref', () => {
    const out = evalOf([call({ class: 'KNOWN', knownRef: 'K-0007', settlement: null, decidedBy: 'rule:R-KNOWN' })])
    expect(out.decision).toMatchObject({ class: 'KNOWN', knownRef: 'K-0007' })
    expect(out.decision.note).toContain('called KNOWN (K-0007)')
  })

  it('settled by the owner → the owner\'s class and ref', () => {
    const owner = { by: 'owner', class: 'SCRIPT', knownRef: null, answeredAt: '2026-11-20' }
    const out = evalOf([call({ settlement: owner })])
    expect(out.decision).toMatchObject({ class: 'SCRIPT', knownRef: null, ruleId: 'R-DUP' })
    expect(out.decision.note).toContain('settled by the owner on 2026-11-20')
  })

  it('a call decided by the owner → its class and ref', () => {
    const out = evalOf([call({ class: 'KNOWN', knownRef: 'BCIN-77', decidedBy: 'owner', settlement: null })])
    expect(out.decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-77' })
  })

  it('hand FAIL SCRIPT → SCRIPT', () => {
    const out = evalOf([call({ class: 'SCRIPT', settlement: { by: 'hand', verdict: 'FAIL SCRIPT', when: '2026-11-19', ref: RUN_A, knownRef: null } })])
    expect(out.decision).toMatchObject({ class: 'SCRIPT', knownRef: null })
    expect(out.decision.note).toContain('hand FAIL SCRIPT on 2026-11-19')
  })

  it('hand PASS → no decision', () => {
    const out = evalOf([call({ settlement: { by: 'hand', verdict: 'PASS', when: '2026-11-19', ref: RUN_A, knownRef: null } })])
    expect(out.decision).toBeNull()
    expect(out.blockers).toContain('earlier hand PASS decides nothing')
  })

  it.each([['BLOCKED (unresolved account)'], ['INCONCLUSIVE (page timeout)']])('hand %s on the call → no decision', (verdict) => {
    const blocked = { verdict, when: '2026-11-19', caseId: call().caseId, runId: RUN_A, source: 'hand-file', jira: null, knownRef: null, class: null }
    const out = evalOf([call({ settlement: null })], [blocked])
    expect(out.decision).toBeNull()
    expect(out.blockers).toContain('earlier hand result decides nothing')
  })

  it('no earlier call with a result → no decision', () => {
    expect(evalOf([call({ settlement: null })]).decision).toBeNull()
    expect(evalOf([]).decision).toBeNull()
    expect(duplicateEval(current, undefined, OPTS).decision).toBeNull()
  })
})

describe('duplicateEval: every blocker', () => {
  it.each([
    ['older than the window (9 days)', { reviewDate: '2026-11-14' }, 'earlier call is 9 day(s) old (max 7)'],
    ['older than the window (8 days)', { reviewDate: '2026-11-15' }, 'earlier call is 8 day(s) old (max 7)'],
    ['another signature', { signature: 'bbbb2222' }, 'earlier signature bbbb2222 differs from aaaa1111'],
    ['earlier signature null', { signature: null }, 'signature unknown'],
    ['spec changed', { specChangedSince: ['tests/wdio/specs/a.spec.js'] }, 'spec or helpers changed (1 path)'],
    ['spec change unknown', { specChangedSince: null }, 'spec change unknown'],
    ['cleared (seen passing)', { clearance: { attribution: 'test-changed-only', passRun: 'reporteditor:2026-11-20', observedAt: 'x', settles: 'correct-call' } }, 'seen passing since (clearance on that call or a later one)'],
  ])('%s blocks the duplicate', (_, over, blocker) => {
    const out = evalOf([call(over)])
    expect(out.decision).toBeNull()
    expect(out.blockers).toContain(blocker)
  })

  it('exactly 7 days old still matches', () => {
    expect(evalOf([call({ reviewDate: '2026-11-16' })]).decision?.class).toBe('POSSIBLE PROD')
  })

  it('a null current signature blocks', () => {
    const out = duplicateEval({ ...current, signature: null }, entry([call({ signature: null })]), OPTS)
    expect(out.decision).toBeNull()
    expect(out.blockers).toContain('signature unknown')
  })

  it('a clearance on a later call (without a result) blocks the earlier match', () => {
    const later = call({ runId: 'reporteditor:2026-11-21', caseId: `reporteditor:2026-11-21:${current.caseKey}`, reviewDate: '2026-11-21', settlement: null,
      clearance: { attribution: 'product-changed', passRun: 'reporteditor:2026-11-22', observedAt: 'x', settles: null } })
    expect(evalOf([later, call()]).blockers).toContain('seen passing since (clearance on that call or a later one)')
  })
})

describe('duplicateEval: which earlier call', () => {
  it('skips later calls that hold no result of their own (an R-HAND call) and matches the call that was checked', () => {
    const viaHand = call({ runId: 'reporteditor:2026-11-20', caseId: `reporteditor:2026-11-20:${current.caseKey}`, reviewDate: '2026-11-20', settlement: null, decidedBy: 'rule:R-HAND' })
    expect(evalOf([viaHand, call()]).decision?.note).toMatch(/^Duplicate of reporteditor:2026-11-18 /)
  })

  it('the latest call with a result decides, even when an older one would match', () => {
    const pass = call({ runId: 'reporteditor:2026-11-20', caseId: `reporteditor:2026-11-20:${current.caseKey}`, reviewDate: '2026-11-20',
      settlement: { by: 'hand', verdict: 'PASS', when: '2026-11-20', ref: 'x', knownRef: null } })
    expect(evalOf([pass, call()]).decision).toBeNull()
  })
})

describe('duplicateRule and duplicatesOf', () => {
  const history = { [current.caseKey]: entry([call({ jira: 'BCIN-10526' })]) }
  const params = { duplicateWindowDays: 7 }

  it('duplicateRule reads the history entry and the pack param', () => {
    expect(duplicateRule({ history, asOf: AS_OF, params })(current)).toMatchObject({ class: 'KNOWN', ruleId: 'R-DUP' })
    expect(duplicateRule({ history, asOf: AS_OF, params: { duplicateWindowDays: 3 } })(current)).toBeNull()
    expect(duplicateRule({ history: {}, asOf: AS_OF, params })(current)).toBeNull()
  })

  it('duplicatesOf lists the R-DUP-decided cases: caseId, tcId, of, ofDate, decided, jira when a Jira key', () => {
    const decided = { ...current, decision: { class: 'KNOWN', knownRef: 'BCIN-10526', decidedBy: 'rule:R-DUP' } }
    const other = { ...kase({ tcId: 'BCIN-2_01' }), decision: { class: 'SCRIPT', knownRef: null, decidedBy: 'rule:R-HAND' } }
    expect(duplicatesOf([decided, other], history, AS_OF, params)).toEqual([
      { caseId: current.caseId, tcId: 'TC85654', of: RUN_A, ofDate: '2026-11-18', decided: 'KNOWN', jira: 'BCIN-10526' },
    ])
  })

  it('duplicatesOf omits jira when there is none, and is [] when nothing is a duplicate', () => {
    const plain = { [current.caseKey]: entry([call()]) }
    const decided = { ...current, decision: { class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'rule:R-DUP' } }
    expect(duplicatesOf([decided], plain, AS_OF, params)).toEqual([
      { caseId: current.caseId, tcId: 'TC85654', of: RUN_A, ofDate: '2026-11-18', decided: 'POSSIBLE PROD' },
    ])
    expect(duplicatesOf([current], plain, AS_OF, params)).toEqual([])
  })
})

describe('duplicateEval: rule-decided calls are never the subject (review R-DUP 2)', () => {
  const at = (date, over = {}) => call({ runId: `reporteditor:${date}`, caseId: `reporteditor:${date}:${current.caseKey}`, reviewDate: date, ...over })
  const original = (date) => at(date, { settlement: { ...handProduct, when: date, knownRef: 'BCIN-1' } })

  it('an R-DUP KNOWN call (3 days old) is passed over: the 30-day-old original decides nothing', () => {
    const viaDup = at('2026-11-20', { class: 'KNOWN', knownRef: 'BCIN-1', decidedBy: 'rule:R-DUP', settlement: null })
    const out = evalOf([viaDup, original('2026-10-24')])
    expect(out.decision).toBeNull()
    expect(out.call.runId).toBe('reporteditor:2026-10-24')
  })

  it('an R-HAND KNOWN call (2 days old) is passed over: the 5-day-old original with BCIN-1 decides', () => {
    const viaHand = at('2026-11-21', { class: 'KNOWN', knownRef: 'BCIN-1', decidedBy: 'rule:R-HAND', settlement: null })
    const out = evalOf([viaHand, original('2026-11-18')])
    expect(out.decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-1', ruleId: 'R-DUP' })
    expect(out.decision.note).toMatch(/^Duplicate of reporteditor:2026-11-18 \(/)
  })

  it('an R-CARRY KNOWN call is passed over too', () => {
    const viaCarry = at('2026-11-21', { class: 'KNOWN', knownRef: 'K-0007', decidedBy: 'rule:R-CARRY', settlement: null })
    expect(evalOf([viaCarry, original('2026-11-18')]).call.runId).toBe('reporteditor:2026-11-18')
  })

  it('a rule-decided call with its own jira-linked key or its own settlement is the subject', () => {
    const linked = at('2026-11-21', { class: 'KNOWN', knownRef: 'K-0007', decidedBy: 'rule:R-HAND', settlement: null, jira: 'BCIN-55' })
    expect(evalOf([linked, original('2026-11-18')]).decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-55' })
    const settled = at('2026-11-21', { class: 'KNOWN', knownRef: 'BCIN-1', decidedBy: 'rule:R-DUP', settlement: { ...handProduct, when: '2026-11-21', knownRef: 'BCIN-2' } })
    expect(evalOf([settled, original('2026-11-18')]).decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-2' })
  })

  it('a rule-decided call with only its own inconclusive hand record is the subject and decides nothing', () => {
    const viaHand = at('2026-11-21', { class: 'KNOWN', knownRef: 'BCIN-1', decidedBy: 'rule:R-HAND', settlement: null })
    const blocked = { verdict: 'BLOCKED (login)', when: '2026-11-21', caseId: viaHand.caseId, runId: viaHand.runId, source: 'hand-file', jira: null, knownRef: null, class: null }
    expect(evalOf([viaHand, original('2026-11-18')], [blocked]).decision).toBeNull()
  })
})

describe('attachDuplicateHand: a duplicate carries the earlier hand result as `hand` (review R-DUP 1)', () => {
  const params = { duplicateWindowDays: 7 }
  const dup = (cls = 'POSSIBLE PROD') => ({ ...current, hand: null, decision: { class: cls, knownRef: null, decidedBy: 'rule:R-DUP' } })
  const attach = (kase, calls, hand = []) => attachDuplicateHand([kase], { [current.caseKey]: entry(calls, hand) }, AS_OF, params)[0]
  const record = { verdict: 'FAIL PRODUCT', when: '2026-11-19', class: 'PRODUCT', jira: null, knownRef: null, caseId: call().caseId, runId: RUN_A, source: 'hand-file' }

  it('from a hand settlement: the call\'s hand record (the shape recentHand attaches)', () => {
    expect(attach(dup(), [call()], [record]).hand).toEqual(record)
  })

  it('from a hand settlement without its record: built from the settlement', () => {
    expect(attach(dup(), [call()]).hand).toEqual({ verdict: 'FAIL PRODUCT', when: '2026-11-19', class: null, jira: null, knownRef: null, caseId: call().caseId, runId: RUN_A, source: 'hand-file' })
    const keyed = attach(dup('KNOWN'), [call({ settlement: { ...handProduct, ref: 'outcomes.jsonl', knownRef: 'BCIN-9' } })]).hand
    expect(keyed).toMatchObject({ verdict: 'FAIL PRODUCT', jira: 'BCIN-9', knownRef: null, runId: null, source: 'outcome' })
  })

  it('from an owner settlement: the call\'s own conclusive hand record (an outcome\'s `settles` counts), without settles', () => {
    const owner = { by: 'owner', class: 'POSSIBLE PROD', knownRef: null, answeredAt: '2026-11-20' }
    const person = { ...record, caseId: null, runId: null, source: 'outcome', settles: call().caseId }
    const { settles, ...shape } = person
    expect(attach(dup(), [call({ settlement: owner })], [person]).hand).toEqual(shape)
    expect(attach(dup(), [call({ settlement: owner })]).hand).toBeNull()
  })

  it('keeps every other case as it is (not R-DUP, or a hand already attached)', () => {
    const other = { ...current, hand: null, decision: { class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'rule:R-HAND' } }
    expect(attach(other, [call()], [record])).toBe(other)
    const already = { ...dup(), hand: { ...record, when: '2026-11-22' } }
    expect(attach(already, [call()], [record])).toBe(already)
  })

  it('actionsFor reads it: a duplicate of a hand FAIL PRODUCT awaits the ticket approval, not a hand check', () => {
    const kase = attach(dup(), [call()], [record])
    expect(actionsFor({ kase, hand: kase.hand }).ticket).toEqual({ state: 'awaiting-approval' })
  })
})

describe('duplicateEval: an outcome-sourced hand record settles its call by `settles` (review R-DUP 4)', () => {
  it('a person BLOCKED on the latest call (caseId null, settles = that call) is that call\'s result: no decision', () => {
    const latest = call({ runId: 'reporteditor:2026-11-21', caseId: `reporteditor:2026-11-21:${current.caseKey}`, reviewDate: '2026-11-21', settlement: null })
    const person = { verdict: 'BLOCKED (account locked)', when: '2026-11-21', caseId: null, runId: null, source: 'outcome', jira: null, knownRef: null, class: null, settles: latest.caseId }
    const out = evalOf([latest, call()], [person])
    expect(out.call.runId).toBe('reporteditor:2026-11-21')
    expect(out.decision).toBeNull()
  })
})
