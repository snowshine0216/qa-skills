import { describe, it, expect } from 'vitest'
import { decide } from '../../lib/rules/decide.mjs'
import { loadPack } from '../../lib/rules/pack.mjs'
import { handRule } from '../../lib/rules/hand.mjs'
import { carryRule } from '../../lib/rules/carry.mjs'
import { knownRule } from '../../lib/rules/known.mjs'
import { duplicateRule } from '../../lib/rules/duplicate.mjs'
import { loadRegistry } from '../../lib/rules/knownRegistry.mjs'
import { entry, registry } from './knownFixtures.mjs'
import { validateDecision } from '../../../../../lib/qa-review/index.mjs'
import { SIGNALS, envRule, jobCase, kase, naRule, pack, priorRule } from './fixtures.mjs'

const AT = '2026-11-18T05:00:00Z'
const load = (rules) => {
  const loaded = loadPack(JSON.stringify(pack(rules)), { signalIds: SIGNALS })
  if (!loaded.ok) throw new Error(loaded.errors.join('; '))
  return loaded
}
const RULES = [
  naRule('R-NA-CONSOLE', { unresolvedAny: ['console'] }, 'Console unreadable: {unresolved.console}.'),
  envRule('R-ENV-TRIGGER', { signalsAny: ['trigger-failed', 'npm-install-failed'] }, 'Pipeline failure: {signal.evidence}.'),
  envRule('R-ENV-NETWORK', { signalsAny: ['network'], retry: ['consistent'] }, 'Base URL unreachable on every attempt.'),
  priorRule('R-SEL-INVALID', { signalsAny: ['invalid-selector'] }, 'SCRIPT'),
  priorRule('R-FLAKY', { retry: ['flaky'] }, 'SCRIPT'),
  priorRule('R-DATA-STABLE', { signalsAny: ['assertion-data'], retry: ['consistent'] }, 'POSSIBLE PROD'),
]
const LOADED = load(RULES)
const run = (cases, opts = {}) => decide(cases, LOADED, { decidedAt: AT, ...opts })
const decisionOf = (out, tc) => out.decided.find((d) => d.caseId.endsWith(`:${tc}`))
const pendingOf = (out, tc) => out.pending.find((p) => p.caseId.endsWith(`:${tc}`))

describe('decide: terminal rules', () => {
  it('an env rule decides ENV with decidedBy, versions.pack, rule prose and empty steps', () => {
    const out = run([kase({ tcId: 'BCIN-1_01', signals: ['network', 'retry-consistent'] })])
    const d = decisionOf(out, 'BCIN-1_01')
    expect(d.decision).toMatchObject({ class: 'ENV', decidedBy: 'rule:R-ENV-NETWORK', rulesFired: ['R-ENV-NETWORK'], prior: null, knownRef: null, decidedAt: AT })
    expect(d.decision.versions).toEqual({ pack: LOADED.sha, judge: null, synth: null, model: null })
    expect(validateDecision(d.decision).errors).toEqual([])
    expect(d.prose).toEqual({ notes: 'Base URL unreachable on every attempt.', steps: [], expect: '', actual: '', authoredBy: 'rule:R-ENV-NETWORK' })
    expect(out.pending).toEqual([])
  })

  it('fills the note from the case (signal evidence of the matched signal)', () => {
    const out = run([kase({ tcId: 'BCIN-1_02', signals: ['assertion-data', 'npm-install-failed'] })])
    expect(decisionOf(out, 'BCIN-1_02').prose.notes).toBe('Pipeline failure: console:L2.')
  })

  it('a job-level case decided by an env rule is ENV (contract allows NOT ASSESSED or ENV)', () => {
    const out = run([jobCase('P', 'MultiJob parent: failed children none; trigger failure at console:L9', { signals: ['trigger-failed'] })])
    const d = decisionOf(out, 'P#job')
    expect(d.decision).toMatchObject({ class: 'ENV', decidedBy: 'rule:R-ENV-TRIGGER', rulesFired: ['R-ENV-TRIGGER'] })
    expect(d.prose.notes).toBe('Pipeline failure: console:L1.')
  })

  it('a note that cannot be filled skips the rule and records an error', () => {
    const noteRules = load([envRule('R-ENV-X', { signalsAny: ['network'] }, 'children {children}')])
    const out = decide([kase({ signals: ['network'] })], noteRules, { decidedAt: AT })
    expect(out.decided).toEqual([])
    expect(out.pending).toHaveLength(1)
    expect(out.errors).toEqual([expect.stringMatching(/R-ENV-X.*note variable \{children\} has no value/)])
  })
})

describe('decide: evaluation order', () => {
  it('not-assessed (1) beats env (5)', () => {
    const c = jobCase('U', 'console unreadable: exit 10', { evidence: [], signals: ['trigger-failed'] })
    expect(decisionOf(run([c]), 'U#job').decision.decidedBy).toBe('rule:R-NA-CONSOLE')
  })

  it('a known built-in (2) beats env (5); hand (3) and carry (4) come before env too', () => {
    const c = kase({ tcId: 'BCIN-1_03', signals: ['network', 'retry-consistent'] })
    const known = () => ({ class: 'KNOWN', knownRef: 'K-0001', ruleId: 'R-KNOWN', note: 'won\'t fix' })
    const d = decisionOf(run([c], { builtins: { known } }), 'BCIN-1_03').decision
    expect(d).toMatchObject({ class: 'KNOWN', knownRef: 'K-0001', decidedBy: 'rule:R-KNOWN' })
    const calls = []
    const spy = (name) => () => { calls.push(name); return null }
    run([c], { builtins: { known: spy('known'), hand: spy('hand'), carry: spy('carry') } })
    expect(calls).toEqual(['known', 'hand', 'carry'])
  })

  it('the duplicate built-in (R-DUP) runs after carry and before env', () => {
    const c = kase({ tcId: 'BCIN-1_03', signals: ['network', 'retry-consistent'] })
    const calls = []
    const spy = (name) => () => { calls.push(name); return null }
    run([c], { builtins: { known: spy('known'), hand: spy('hand'), carry: spy('carry'), duplicate: spy('duplicate') } })
    expect(calls).toEqual(['known', 'hand', 'carry', 'duplicate'])
    const duplicate = () => ({ class: 'SCRIPT', knownRef: null, ruleId: 'R-DUP', note: 'dup' })
    expect(decisionOf(run([c], { builtins: { duplicate } }), 'BCIN-1_03').decision.decidedBy).toBe('rule:R-DUP')
  })

  it('a not-assessed match never reaches the built-ins', () => {
    const calls = []
    const c = jobCase('U', 'console unreadable: exit 10', { evidence: [] })
    run([c], { builtins: { known: () => { calls.push('known'); return null } } })
    expect(calls).toEqual([])
  })

  it('env (5) beats priors (6)', () => {
    const c = kase({ tcId: 'BCIN-1_04', signals: ['network', 'invalid-selector', 'retry-consistent'] })
    const out = run([c])
    expect(decisionOf(out, 'BCIN-1_04').decision.class).toBe('ENV')
    expect(out.pending).toEqual([])
  })
})

describe('decide: priors', () => {
  it('one prior → pending with that prior and the rule id', () => {
    const out = run([kase({ tcId: 'BCIN-1_05', signals: ['invalid-selector', 'retry-single'] })])
    expect(pendingOf(out, 'BCIN-1_05')).toEqual({ caseId: expect.any(String), prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID'] })
  })

  it('agreeing priors keep the prior and list both ids', () => {
    const out = run([kase({ tcId: 'BCIN-1_06', signals: ['invalid-selector', 'retry-flaky'] })])
    expect(pendingOf(out, 'BCIN-1_06')).toMatchObject({ prior: 'SCRIPT', rulesFired: ['R-SEL-INVALID', 'R-FLAKY'] })
  })

  it('disagreeing priors → prior null with both ids', () => {
    const out = run([kase({ tcId: 'BCIN-1_07', signals: ['invalid-selector', 'assertion-data', 'retry-consistent'] })])
    expect(pendingOf(out, 'BCIN-1_07')).toMatchObject({ prior: null, rulesFired: ['R-SEL-INVALID', 'R-DATA-STABLE'] })
  })

  it('no rule → pending with prior null and no rules', () => {
    expect(pendingOf(run([kase({ tcId: 'BCIN-1_08', signals: ['element-not-found', 'retry-consistent'] })]), 'BCIN-1_08'))
      .toMatchObject({ prior: null, rulesFired: [] })
  })
})

describe('decide: determinism and purity', () => {
  const cases = [
    kase({ tcId: 'BCIN-2_01', signals: ['network', 'retry-consistent'] }),
    kase({ tcId: 'BCIN-2_02', signals: ['invalid-selector', 'retry-single'] }),
    kase({ tcId: 'BCIN-2_03', signals: ['assertion-data', 'retry-consistent'] }),
    jobCase('U', 'console unreadable: exit 10', { evidence: [] }),
    kase({ tcId: 'BCIN-2_04', signals: ['retry-flaky', 'assertion-data'] }),
  ]

  it('a shuffled case list gives the same decisions per caseId', () => {
    const base = run(cases)
    const rotations = cases.map((_, i) => [...cases.slice(i), ...cases.slice(0, i)])
    for (const order of [...rotations, cases.toReversed()]) expect(run(order)).toEqual(base)
  })

  it('does not mutate the cases', () => {
    const before = JSON.stringify(cases)
    run(cases)
    expect(JSON.stringify(cases)).toBe(before)
  })
})

describe('decide: the real hand (3) and carry (4) built-ins', () => {
  const c = { ...kase({ tcId: 'BCIN-3_01', job: 'J', signals: ['network', 'retry-consistent'] }), signature: 'aaaa1111' }
  const failProduct = { verdict: 'FAIL PRODUCT', when: '2026-11-17', class: 'PRODUCT', jira: null, knownRef: null, caseId: null, runId: null, source: 'outcome' }
  const settledCall = {
    runId: 'reporteditor:2026-11-10', caseId: `reporteditor:2026-11-10:${c.caseKey}`, reviewDate: '2026-11-10', class: 'SCRIPT', knownRef: null,
    decidedBy: 'rule:R-X', signature: 'aaaa1111', build: 1, commit: '0123456789abcdef0123456789abcdef01234567', libraryVersion: 'L', iServerVersion: 'I',
    specChangedSince: [], productVersionSince: { library: { from: 'L', to: 'L' }, iServer: { from: 'I', to: 'I' } },
    settlement: { by: 'hand', verdict: 'FAIL SCRIPT', when: '2026-11-11', ref: 'reporteditor:2026-11-10' },
  }
  const builtinsFor = (entry, extra = {}) => {
    const ctx = { history: { [c.caseKey]: entry }, asOf: '2026-11-18', params: LOADED.pack.params }
    return { hand: handRule(ctx), carry: carryRule(ctx), ...extra }
  }

  it('the known built-in (2) still wins over a recent hand result (3)', () => {
    const known = () => ({ class: 'KNOWN', knownRef: 'K-0001', ruleId: 'R-KNOWN', note: 'known' })
    const d = decisionOf(run([c], { builtins: builtinsFor({ hand: [failProduct], calls: [] }, { known }) }), 'BCIN-3_01').decision
    expect(d).toMatchObject({ class: 'KNOWN', decidedBy: 'rule:R-KNOWN' })
  })

  it('a recent FAIL PRODUCT without a key decides POSSIBLE PROD by R-HAND, handTo null, before carry and env', () => {
    const d = decisionOf(run([c], { builtins: builtinsFor({ hand: [failProduct], calls: [settledCall] }) }), 'BCIN-3_01')
    expect(d.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: 'rule:R-HAND', rulesFired: ['R-HAND'], handTo: null, couldBeProduct: true })
    expect(validateDecision(d.decision).errors).toEqual([])
  })

  it('carry (4) decides when hand has nothing, before env (5)', () => {
    const d = decisionOf(run([c], { builtins: builtinsFor({ hand: [], calls: [settledCall] }) }), 'BCIN-3_01')
    expect(d.decision).toMatchObject({ class: 'SCRIPT', decidedBy: 'rule:R-CARRY', rulesFired: ['R-CARRY'] })
    expect(d.prose.notes).toMatch(/^Carried from reporteditor:2026-11-10/)
  })

  it('an owner-settled carry is decidedBy owner with rulesFired R-CARRY (contract-valid)', () => {
    const owner = { ...settledCall, settlement: { by: 'owner', class: 'SCRIPT', knownRef: null, answeredAt: '2026-11-12' } }
    const d = decisionOf(run([c], { builtins: builtinsFor({ hand: [], calls: [owner] }) }), 'BCIN-3_01').decision
    expect(d).toMatchObject({ decidedBy: 'owner', rulesFired: ['R-CARRY'] })
    expect(validateDecision(d).errors).toEqual([])
  })
})

describe('decide: the real known built-in (2) before hand (3), carry (4) and env (5)', () => {
  const c = { ...kase({ tcId: 'BCIN-7840_10', job: 'LibraryWeb_Report_UICheck', signals: ['network', 'retry-consistent'] }), signature: '3fa1c2d9' }
  const failProduct = { verdict: 'FAIL PRODUCT', when: '2026-11-17', class: 'PRODUCT', jira: 'BCIN-9', knownRef: null, caseId: null, runId: null, source: 'outcome' }
  const settledCall = {
    runId: 'reporteditor:2026-11-10', caseId: `reporteditor:2026-11-10:${c.caseKey}`, reviewDate: '2026-11-10', class: 'SCRIPT', knownRef: null,
    decidedBy: 'rule:R-X', signature: '3fa1c2d9', build: 1, commit: '0123456789abcdef0123456789abcdef01234567', libraryVersion: 'L', iServerVersion: 'I',
    specChangedSince: [], productVersionSince: { library: { from: 'L', to: 'L' }, iServer: { from: 'I', to: 'I' } },
    settlement: { by: 'hand', verdict: 'FAIL SCRIPT', when: '2026-11-11', ref: 'reporteditor:2026-11-10' },
  }
  const builtins = (entries, hand = [failProduct]) => {
    const ctx = { history: { [c.caseKey]: { hand, calls: [settledCall] } }, asOf: '2026-11-18', params: LOADED.pack.params }
    const loaded = loadRegistry(JSON.stringify(registry(entries)))
    return { known: knownRule({ loaded, asOf: '2026-11-18' }), hand: handRule(ctx), carry: carryRule(ctx) }
  }
  const decisionFor = (entries, hand) => decisionOf(run([c], { builtins: builtins(entries, hand) }), 'BCIN-7840_10')

  it('an active matching entry decides KNOWN (K id) over hand, carry and env', () => {
    const d = decisionFor([entry()])
    expect(d.decision).toMatchObject({ class: 'KNOWN', knownRef: 'K-0001', decidedBy: 'rule:R-KNOWN', rulesFired: ['R-KNOWN'] })
    expect(d.prose.notes).toMatch(/^Error-presentation difference .*\(registry K-0001, wont-fix\)\.$/)
    expect(validateDecision(d.decision).errors).toEqual([])
  })

  it('without a known match: hand (3), then carry (4), then env (5)', () => {
    const proposed = [entry({ status: 'proposed' })]
    expect(decisionFor(proposed).decision.decidedBy).toBe('rule:R-HAND')
    expect(decisionFor([entry({ reviewBy: '2026-11-17' })]).decision.decidedBy).toBe('rule:R-HAND')
    expect(decisionFor(proposed, []).decision.decidedBy).toBe('rule:R-CARRY')
    const bare = decide([c], LOADED, { decidedAt: AT, builtins: { known: knownRule({ loaded: null, asOf: '2026-11-18' }) } })
    expect(decisionOf(bare, 'BCIN-7840_10').decision.decidedBy).toBe('rule:R-ENV-NETWORK')
  })
})

describe('decide: the real duplicate built-in (R-DUP) after hand and carry', () => {
  const c = { ...kase({ tcId: 'TC85654', job: 'Menubar', signals: ['network', 'retry-consistent'] }), signature: 'aaaa1111' }
  const RUN_A = 'reporteditor:2026-11-18'
  const checked = {
    runId: RUN_A, caseId: `${RUN_A}:${c.caseKey}`, reviewDate: '2026-11-18', class: 'POSSIBLE PROD', knownRef: null, decidedBy: 'llm:x',
    signature: 'aaaa1111', build: 1, commit: '0123456789abcdef0123456789abcdef01234567', libraryVersion: 'L1', iServerVersion: 'I1',
    specChangedSince: [], productVersionSince: { library: { from: 'L1', to: 'L2' }, iServer: { from: 'I1', to: 'I2' } },
    settlement: { by: 'hand', verdict: 'FAIL PRODUCT', when: '2026-11-18', ref: RUN_A, knownRef: null }, clearance: null, jira: null,
  }
  const failProduct = { verdict: 'FAIL PRODUCT', when: '2026-11-21', class: 'PRODUCT', jira: null, knownRef: null, caseId: null, runId: null, source: 'outcome' }
  const builtinsAt = (asOf, entry) => {
    const ctx = { history: { [c.caseKey]: entry }, asOf, params: { ...LOADED.pack.params, duplicateWindowDays: 7 } }
    return { hand: handRule(ctx), carry: carryRule(ctx), duplicate: duplicateRule(ctx) }
  }
  const decisionAt = (asOf, entry) => decisionOf(run([c], { builtins: builtinsAt(asOf, entry) }), 'TC85654')

  it('5 days after a FAIL PRODUCT hand check (outside R-HAND, builds changed for R-CARRY): R-DUP decides POSSIBLE PROD, handTo null, before env', () => {
    const d = decisionAt('2026-11-23', { hand: [], calls: [checked] })
    expect(d.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: 'rule:R-DUP', rulesFired: ['R-DUP'], handTo: null, couldBeProduct: true })
    expect(d.prose.notes).toBe(`Duplicate of ${RUN_A} (2026-11-18, POSSIBLE PROD): same signature aaaa1111, hand FAIL PRODUCT on 2026-11-18, no Jira key yet; hand repro skipped.`)
    expect(d.prose.authoredBy).toBe('rule:R-DUP')
    expect(validateDecision(d.decision).errors).toEqual([])
  })

  it('R-HAND wins when its window holds a hand result', () => {
    expect(decisionAt('2026-11-23', { hand: [failProduct], calls: [checked] }).decision.decidedBy).toBe('rule:R-HAND')
  })

  it('R-CARRY wins when its conditions hold (builds unchanged)', () => {
    const same = { ...checked, productVersionSince: { library: { from: 'L1', to: 'L1' }, iServer: { from: 'I1', to: 'I1' } } }
    expect(decisionAt('2026-11-23', { hand: [], calls: [same] }).decision.decidedBy).toBe('rule:R-CARRY')
  })

  it('outside duplicateWindowDays the case goes on (env here)', () => {
    expect(decisionAt('2026-11-26', { hand: [], calls: [checked] }).decision.decidedBy).toBe('rule:R-ENV-NETWORK')
  })
})
