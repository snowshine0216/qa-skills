import { describe, it, expect } from 'vitest'
import { jobLevelTcId, validateCase } from '../../../../../lib/qa-review/index.mjs'
import { applyJudgment } from '../../lib/judgment/apply.mjs'
import { validateOutput } from '../../lib/judgment/validate.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'
import { CLUSTER, judgeCase, judgeInput, judgeOutput, judgeResult } from './judgeFixtures.mjs'

const AT = '2026-11-18T06:00:00Z'
const A = judgeCase({ tcId: 'TC1001_01' })
const B = judgeCase({ tcId: 'TC1001_02' })
const C = judgeCase({ tcId: 'TC2002' })

const checked = (cases, output, cluster = CLUSTER) => {
  const input = judgeInput(cases, { cluster })
  return { request: { cluster }, input, output, validation: output ? validateOutput(output, input) : { ok: false, errors: ['output: missing'], cases: {} } }
}

describe('applyJudgment', () => {
  it('decides every case of a valid request through guard + assembly and every case of an invalid one by G4', () => {
    const good = checked([A, B], judgeOutput([judgeResult(A), judgeResult(B, { class: 'SCRIPT', scriptReason: 'flaky-retries' })]))
    const bad = checked([C], judgeOutput([{ ...judgeResult(C), class: 'BUG' }], 'Other#1:none:cccc3333'), 'Other#1:none:cccc3333')
    const out = applyJudgment({ cases: [A, B, C], checked: [good, bad], decidedAt: AT })
    expect(out.errors).toEqual([])
    const by = Object.fromEntries(out.cases.map((k) => [k.tcId, k]))
    expect(by.TC1001_01.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: `llm:${CLUSTER}` })
    expect(by.TC1001_02.decision).toMatchObject({ class: 'SCRIPT', handTo: 'fix' })
    expect(by.TC2002.decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'guardrail:G4', guardrails: [{ from: 'NOT ASSESSED' }] })
    expect(by.TC2002.prose.notes).toBe(`judge output invalid: ${bad.validation.cases[C.caseId].errors[0]}`)
    expect(out.cases.every((k) => validateCase(k).ok)).toBe(true)
    expect(out.stats).toEqual({ requests: 2, valid: 1, invalid: 1, cases: 3, byClass: { 'POSSIBLE PROD': 1, SCRIPT: 1, 'NOT ASSESSED': 1 }, guardrails: { G4: 1 }, decidedBy: { llm: 2, guardrail: 1 } })
  })

  it('after the repair round only the case whose own result failed is G4, quoting its own error', () => {
    const output = judgeOutput([
      judgeResult(A, { class: 'SCRIPT', scriptReason: 'flaky-retries' }),
      judgeResult(B, { confidence: 'sure' }),
      judgeResult(C, { class: 'ENV' }),
    ])
    const req = checked([A, B, C], output)
    expect(req.validation.ok).toBe(false)
    const out = applyJudgment({ cases: [A, B, C], checked: [req], decidedAt: AT })
    const by = Object.fromEntries(out.cases.map((k) => [k.tcId, k]))
    expect(by.TC1001_01.decision).toMatchObject({ class: 'SCRIPT', decidedBy: `llm:${CLUSTER}` })
    expect(by.TC2002.decision).toMatchObject({ class: 'ENV', decidedBy: `llm:${CLUSTER}` })
    expect(by.TC1001_02.decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'guardrail:G4' })
    expect(by.TC1001_02.prose.notes).toBe(`judge output invalid: ${req.validation.cases[B.caseId].errors[0]}`)
    expect(out.cases.every((k) => validateCase(k).ok)).toBe(true)
  })

  it('a judged POSSIBLE PROD that ends G4 keeps couldBeProduct', () => {
    const req = checked([A, B], judgeOutput([judgeResult(A, { rationale: '' }), judgeResult(B, { class: 'SCRIPT', scriptReason: 'flaky-retries' })]))
    const out = applyJudgment({ cases: [A, B], checked: [req], decidedAt: AT })
    const by = Object.fromEntries(out.cases.map((k) => [k.tcId, k]))
    expect(by.TC1001_01.decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'guardrail:G4', couldBeProduct: true, guardrails: [{ from: 'POSSIBLE PROD' }] })
    expect(by.TC1001_02.decision).toMatchObject({ class: 'SCRIPT' })
  })

  it('a missing case answer after the repair round is G4 for that case only', () => {
    const req = checked([A, B], judgeOutput([judgeResult(A)]))
    const out = applyJudgment({ cases: [A, B], checked: [req], decidedAt: AT })
    const by = Object.fromEntries(out.cases.map((k) => [k.tcId, k]))
    expect(by.TC1001_01.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: `llm:${CLUSTER}` })
    expect(by.TC1001_02.decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'guardrail:G4' })
  })

  it('a judge KNOWN validates and guardrail G5 turns it into POSSIBLE PROD with the registry note', () => {
    const req = checked([A], judgeOutput([judgeResult(A, { class: 'KNOWN', suggestKnown: { ref: 'K-0007', reason: 'same failure' } })]))
    expect(req.validation.ok).toBe(true)
    const [kase] = applyJudgment({ cases: [A], checked: [req], decidedAt: AT }).cases
    expect(kase.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: 'guardrail:G5', guardrails: [{ id: 'G5', from: 'KNOWN', to: 'POSSIBLE PROD' }] })
    expect(kase.prose.notes).toMatch(/possibly KNOWN \(K-0007\): add to registry\?$/)
    expect(validateCase(kase).ok).toBe(true)
  })

  it('a missing output is G4 with its error', () => {
    const out = applyJudgment({ cases: [A], checked: [checked([A], null)], decidedAt: AT })
    expect(out.cases[0].prose.notes).toBe('judge output invalid: output: missing')
  })

  it('a decision the contract rejects falls back to G4 and is reported', () => {
    const job = makeCase({ job: 'Cluster_WDIO', n: 12, tcId: jobLevelTcId('Cluster_WDIO'), signature: 'e0e0e0e0' })
    const req = checked([job], judgeOutput([judgeResult(job, { class: 'SCRIPT', scriptReason: 'selector-changed' })]))
    const out = applyJudgment({ cases: [job], checked: [req], decidedAt: AT })
    expect(out.cases[0].decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'guardrail:G4' })
    expect(out.cases[0].prose.notes).toMatch(/^judge output invalid: decision rejected by the contract: decision\.class: a job-level case must be NOT ASSESSED or ENV/)
    expect(out.errors).toEqual([expect.stringMatching(/^judge: decision on .*Cluster_WDIO#job rejected/)])
    expect(validateCase(out.cases[0]).ok).toBe(true)
  })

  it('a request case with no case file is reported, not invented', () => {
    const out = applyJudgment({ cases: [], checked: [checked([A], judgeOutput([judgeResult(A)]))], decidedAt: AT })
    expect(out.cases).toEqual([])
    expect(out.errors).toEqual([`judge: no case file for ${A.caseId}`])
  })
})
