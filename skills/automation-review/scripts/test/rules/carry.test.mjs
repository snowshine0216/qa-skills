import { describe, it, expect } from 'vitest'
import { carryEval, carryRule } from '../../lib/rules/carry.mjs'
import { kase } from './fixtures.mjs'

const AS_OF = '2026-11-18'
const OPTS = { asOf: AS_OF, maxDays: 14 }
const current = { ...kase({ tcId: 'BCIN-1_01', job: 'J' }), signature: 'aaaa1111' }
const SAME = { from: '11.6.1200.01281', to: '11.6.1200.01281' }

const call = (over = {}) => ({
  runId: 'reporteditor:2026-11-10', caseId: 'reporteditor:2026-11-10:wdio-jenkins:J:BCIN-1_01', reviewDate: '2026-11-10',
  class: 'SCRIPT', knownRef: null, decidedBy: 'llm:J#3:aaaa1111', signature: 'aaaa1111', build: 3,
  commit: '0123456789abcdef0123456789abcdef01234567', libraryVersion: SAME.from, iServerVersion: '11.6.1200.0104',
  specChangedSince: [],
  productVersionSince: { library: SAME, iServer: { from: '11.6.1200.0104', to: '11.6.1200.0104' } },
  settlement: { by: 'hand', verdict: 'FAIL SCRIPT', when: '2026-11-11', ref: 'reporteditor:2026-11-10' },
  ...over,
})
const entry = (calls) => ({ calls })

describe('carryEval: every condition must hold', () => {
  it('carries a hand-settled earlier class (rule:R-CARRY), note names the earlier run and why', () => {
    const out = carryEval(current, entry([call()]), OPTS)
    expect(out.blockers).toEqual([])
    expect(out.decision).toEqual({
      class: 'SCRIPT', knownRef: null, ruleId: 'R-CARRY', decidedBy: undefined,
      note: 'Carried from reporteditor:2026-11-10 (2026-11-10, SCRIPT): same signature aaaa1111, settled by hand FAIL SCRIPT on 2026-11-11; spec and helpers unchanged since 01234567; Library 11.6.1200.01281 and iServer 11.6.1200.0104 unchanged; 8 day(s) old.',
    })
  })

  it('an owner-settled call carries the owner\'s class with decidedBy owner', () => {
    const owner = { by: 'owner', class: 'KNOWN', knownRef: 'BCIN-77', answeredAt: '2026-11-12' }
    const out = carryEval(current, entry([call({ class: 'POSSIBLE PROD', settlement: owner })]), OPTS)
    expect(out.decision).toMatchObject({ class: 'KNOWN', knownRef: 'BCIN-77', decidedBy: 'owner', ruleId: 'R-CARRY' })
    expect(out.decision.note).toContain('settled by the owner on 2026-11-12')
  })

  it('FAIL PRODUCT confirms POSSIBLE PROD; PASS confirms SCRIPT', () => {
    const prod = call({ class: 'POSSIBLE PROD', settlement: { by: 'hand', verdict: 'FAIL PRODUCT', when: '2026-11-11', ref: 'x' } })
    expect(carryEval(current, entry([prod]), OPTS).decision?.class).toBe('POSSIBLE PROD')
    const pass = call({ settlement: { by: 'hand', verdict: 'PASS', when: '2026-11-11', ref: 'x' } })
    expect(carryEval(current, entry([pass]), OPTS).decision?.class).toBe('SCRIPT')
  })

  it.each([
    ['signature differs', { signature: 'bbbb2222' }, 'no earlier settled call with signature aaaa1111'],
    ['not settled', { settlement: null }, 'no earlier settled call with signature aaaa1111'],
    ['inconclusive hand verdict', { settlement: { by: 'hand', verdict: 'INCONCLUSIVE (fixture)', when: '2026-11-11', ref: 'x' } }, 'hand verdict INCONCLUSIVE (fixture) is not conclusive'],
    ['hand verdict disagrees with the class', { class: 'POSSIBLE PROD' }, 'hand verdict FAIL SCRIPT does not confirm POSSIBLE PROD'],
    ['Library build changed', { productVersionSince: { library: { from: '11.6.1200.01270', to: SAME.to }, iServer: { from: 'a', to: 'a' } } }, 'Library build changed or unknown'],
    ['iServer build changed', { productVersionSince: { library: SAME, iServer: { from: 'a', to: 'b' } } }, 'iServer build changed or unknown'],
    ['Library build unknown', { productVersionSince: { library: { from: null, to: SAME.to }, iServer: { from: 'a', to: 'a' } } }, 'Library build changed or unknown'],
    ['product versions missing', { productVersionSince: null }, 'Library build changed or unknown'],
    ['spec changed', { specChangedSince: ['tests/wdio/specs/a.spec.js'] }, 'spec or helpers changed (1 path)'],
    ['spec change unknown (null)', { specChangedSince: null }, 'spec change unknown'],
    ['older than carryForwardMaxDays', { reviewDate: '2026-11-03' }, 'earlier call is 15 day(s) old (max 14)'],
  ])('%s blocks the carry', (_, over, blocker) => {
    const out = carryEval(current, entry([call(over)]), OPTS)
    expect(out.decision).toBeNull()
    expect(out.blockers).toContain(blocker)
  })

  it('exactly carryForwardMaxDays old still carries', () => {
    expect(carryEval(current, entry([call({ reviewDate: '2026-11-04' })]), OPTS).decision?.class).toBe('SCRIPT')
  })

  it('picks the latest settled call with the same signature', () => {
    const older = call({ runId: 'reporteditor:2026-11-08', reviewDate: '2026-11-08', class: 'SCRIPT' })
    const newerUnsettled = call({ runId: 'reporteditor:2026-11-12', reviewDate: '2026-11-12', settlement: null, class: 'POSSIBLE PROD' })
    expect(carryEval(current, entry([newerUnsettled, older]), OPTS).decision?.note).toMatch(/^Carried from reporteditor:2026-11-08/)
  })

  it('no history entry or no calls → no carry', () => {
    expect(carryEval(current, undefined, OPTS).decision).toBeNull()
    expect(carryEval(current, entry([]), OPTS).decision).toBeNull()
  })
})

describe('carryRule: the injected decide built-in', () => {
  it('reads the case\'s history entry and the pack param', () => {
    const fn = carryRule({ history: { [current.caseKey]: entry([call()]) }, asOf: AS_OF, params: { carryForwardMaxDays: 14 } })
    expect(fn(current)).toMatchObject({ class: 'SCRIPT', ruleId: 'R-CARRY' })
    expect(carryRule({ history: {}, asOf: AS_OF, params: { carryForwardMaxDays: 14 } })(current)).toBeNull()
  })
})
