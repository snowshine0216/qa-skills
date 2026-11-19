import { describe, it, expect } from 'vitest'
import { validateCase, validateDecision } from '../../../../../lib/qa-review/index.mjs'
import { assembleInvalid, assembleJudged } from '../../lib/judgment/assemble.mjs'
import { CLUSTER, VERSIONS, judgeCase, judgeResult } from './judgeFixtures.mjs'

const AT = '2026-11-18T06:00:00Z'
const kase = judgeCase({ signals: ['element-not-found', 'assertion-data', 'retry-consistent'] })
const PENDING = { prior: 'POSSIBLE PROD', rulesFired: ['R-DATA-STABLE'] }
const judged = (over = {}, ctx = {}) =>
  assembleJudged({ kase, result: judgeResult(kase, over), cluster: CLUSTER, pending: PENDING, versions: VERSIONS, imageRoles: [], decidedAt: AT, ...ctx })
const valid = (out) => {
  const next = { ...kase, decision: out.decision, prose: out.prose }
  return { decision: validateDecision(out.decision).errors, kase: validateCase(next).errors }
}

describe('assembleJudged', () => {
  it('a POSSIBLE PROD call: llm:<cluster>, versions from the frozen input, rulesFired from rules.json, handTo qa-test', () => {
    const out = judged()
    expect(out.decision).toEqual({
      class: 'POSSIBLE PROD', knownRef: null, decidedBy: `llm:${CLUSTER}`, prior: 'POSSIBLE PROD', rulesFired: ['R-DATA-STABLE'],
      llm: { class: 'POSSIBLE PROD', confidence: 'high', rationale: judgeResult(kase).rationale, productCorrect: null, scriptReason: null },
      guardrails: [], handTo: 'qa-test', couldBeProduct: true, doubt: null,
      versions: { pack: VERSIONS.pack, judge: VERSIONS.judge, synth: null, model: VERSIONS.model }, decidedAt: AT,
    })
    expect(out.prose).toEqual({ ...judgeResult(kase).prose, authoredBy: `llm:${CLUSTER}` })
    expect(out.prose.steps[0]).toBe(`Open ${kase.openUrl.value} as {{login}}`)
    expect(valid(out)).toEqual({ decision: [], kase: [] })
  })

  it('a SCRIPT call with a reason hands to fix and keeps couldBeProduct from the POSSIBLE PROD prior', () => {
    const out = judged({ class: 'SCRIPT', scriptReason: 'selector-changed' })
    expect(out.decision).toMatchObject({ class: 'SCRIPT', decidedBy: `llm:${CLUSTER}`, handTo: 'fix', couldBeProduct: true, guardrails: [] })
    expect(out.decision.llm.scriptReason).toBe('selector-changed')
    expect(valid(out)).toEqual({ decision: [], kase: [] })
  })

  it('ENV and NOT ASSESSED hand to nobody', () => {
    expect(judged({ class: 'ENV' }, { pending: { prior: null, rulesFired: [] } }).decision).toMatchObject({ handTo: null, couldBeProduct: false, prior: null, rulesFired: [] })
    expect(judged({ class: 'NOT ASSESSED' }).decision.handTo).toBeNull()
  })

  it('a guardrail decides: decidedBy guardrail:<id>, the move recorded, doubt from the guard and the rationale', () => {
    const out = judged({ class: 'SCRIPT', scriptReason: null })
    expect(out.decision).toMatchObject({ class: 'POSSIBLE PROD', decidedBy: 'guardrail:G3', handTo: 'qa-test', couldBeProduct: true })
    expect(out.decision.guardrails).toEqual([{ id: 'G3', from: 'SCRIPT', to: 'POSSIBLE PROD', reason: expect.stringMatching(/^SCRIPT on element-not-found/) }])
    expect(out.decision.doubt).toBe(`G3: ${out.decision.guardrails[0].reason} — ${judgeResult(kase).rationale}`)
    expect(out.decision.llm.class).toBe('SCRIPT')
    expect(valid(out)).toEqual({ decision: [], kase: [] })
  })

  it('low confidence on a POSSIBLE PROD call fires nothing but records the rationale as doubt', () => {
    const out = judged({ confidence: 'low' })
    expect(out.decision).toMatchObject({ decidedBy: `llm:${CLUSTER}`, guardrails: [], doubt: judgeResult(kase).rationale })
  })

  it('the last guardrail names decidedBy when several fire (G5 then G1)', () => {
    const out = judged({ class: 'KNOWN', alternative: 'IMAGE', productCorrect: true, suggestKnown: { ref: 'K-0007', reason: 'same' } })
    expect(out.decision.decidedBy).toBe('guardrail:G1')
    expect(out.decision.guardrails.map((g) => g.id)).toEqual(['G5', 'G1'])
    expect(out.decision.llm.class).toBe('KNOWN')
    expect(out.prose.notes).toBe(`${judgeResult(kase).prose.notes}\npossibly KNOWN (K-0007): add to registry?`)
    expect(valid(out)).toEqual({ decision: [], kase: [] })
  })

  it('an IMAGE call with all three images and productCorrect true stays IMAGE', () => {
    const shot = judgeCase({ images: true })
    const out = assembleJudged({ kase: shot, result: judgeResult(shot, { class: 'IMAGE', productCorrect: true, visual: { baseline: 'b', test: 't', difference: 'd' } }),
      cluster: CLUSTER, pending: { prior: null, rulesFired: [] }, versions: VERSIONS, imageRoles: ['baseline', 'test', 'diff'], decidedAt: AT })
    expect(out.decision).toMatchObject({ class: 'IMAGE', handTo: null, couldBeProduct: false, llm: { productCorrect: true } })
  })
})

describe('assembleInvalid (G4)', () => {
  it('NOT ASSESSED by guardrail:G4 with the first error as the note', () => {
    const out = assembleInvalid({ kase, cluster: CLUSTER, pending: PENDING, versions: VERSIONS, error: 'results: must be an array', judgeClass: null, decidedAt: AT })
    expect(out.decision).toMatchObject({
      class: 'NOT ASSESSED', decidedBy: 'guardrail:G4', prior: 'POSSIBLE PROD', rulesFired: ['R-DATA-STABLE'], llm: null, handTo: null, couldBeProduct: true,
      guardrails: [{ id: 'G4', from: 'POSSIBLE PROD', to: 'NOT ASSESSED', reason: 'judge output invalid: results: must be an array' }],
      versions: { pack: VERSIONS.pack, judge: VERSIONS.judge, synth: null, model: VERSIONS.model },
    })
    expect(out.prose).toEqual({ notes: 'judge output invalid: results: must be an array', steps: [], expect: '', actual: '', authoredBy: 'rule:G4' })
    expect(valid(out)).toEqual({ decision: [], kase: [] })
  })
})
