import { describe, it, expect } from 'vitest'
import { resolved } from '../../../../../lib/qa-review/index.mjs'
import { isMaterializeMode, stubOutput, stubSynthOutput } from '../../lib/judgment/materialize.mjs'
import { validateSynthOutput } from '../../lib/judgment/synthValidate.mjs'
import { validateOutput } from '../../lib/judgment/validate.mjs'
import { judgeCase, judgeInput } from './judgeFixtures.mjs'

const script = judgeCase({ tcId: 'TC1', signals: ['element-not-found', 'retry-consistent'] })
const flaky = judgeCase({ tcId: 'TC2', signals: ['element-not-found', 'retry-flaky'] })
const prod = { ...judgeCase({ tcId: 'TC3', signals: ['assertion-data'] }), actions: resolved(['Open <the grid>', 'Click {{Format}}'], 'console:L20') }
const unresolvedProd = judgeCase({ tcId: 'TC4', openUrl: false })
const none = judgeCase({ tcId: 'TC5' })
const shot = judgeCase({ tcId: 'TC6', images: true })
const INPUT = judgeInput([script, flaky, prod, unresolvedProd, none, shot], {
  priors: { [script.caseId]: 'SCRIPT', [flaky.caseId]: 'SCRIPT', [prod.caseId]: 'POSSIBLE PROD', [unresolvedProd.caseId]: 'POSSIBLE PROD' },
})

describe('isMaterializeMode', () => {
  it('is true only for TEST_SPAWN_OUTPUT_MODE exactly "materialize"', () => {
    expect(isMaterializeMode({ TEST_SPAWN_OUTPUT_MODE: 'materialize' })).toBe(true)
    expect(isMaterializeMode({ TEST_SPAWN_OUTPUT_MODE: 'Materialize' })).toBe(false)
    expect(isMaterializeMode({ TEST_SPAWN_OUTPUT_MODE: 'materialize ' })).toBe(false)
    expect(isMaterializeMode({})).toBe(false)
    expect(isMaterializeMode(undefined)).toBe(false)
  })
})

describe('stubOutput (deterministic stand-in for the judge, tests only)', () => {
  const out = stubOutput(INPUT)
  const by = Object.fromEntries(out.results.map((r) => [r.caseId, r]))

  it('answers every case of the request and passes the judge output validation', () => {
    expect(out.cluster).toBe(INPUT.cluster)
    expect(out.results.map((r) => r.caseId)).toEqual(INPUT.cases.map((c) => c.caseId))
    expect(validateOutput(out, INPUT).errors).toEqual([])
  })

  it('prior SCRIPT → SCRIPT with flaky-retries when retry-flaky, else selector-changed', () => {
    expect(by[script.caseId]).toMatchObject({ class: 'SCRIPT', scriptReason: 'selector-changed', confidence: 'medium', couldBeProduct: false })
    expect(by[flaky.caseId]).toMatchObject({ class: 'SCRIPT', scriptReason: 'flaky-retries' })
  })

  it('prior POSSIBLE PROD → POSSIBLE PROD with a full STR built from the case (placeholders neutralized)', () => {
    expect(by[prod.caseId]).toMatchObject({ class: 'POSSIBLE PROD', scriptReason: null })
    expect(by[prod.caseId].prose.steps).toEqual([
      `Open ${prod.openUrl.value} as {{login}}`, '1. Open ‹the grid›', '2. Click { {Format} }', '3. Expect threshold colours shown',
    ])
    expect(by[unresolvedProd.caseId].prose.steps[0]).toBe('Open UNRESOLVED — need project.guid, object.guid as {{login}}')
  })

  it('no prior → NOT ASSESSED, saying no agent ran', () => {
    expect(by[none.caseId]).toMatchObject({ class: 'NOT ASSESSED', prose: { steps: [] } })
    expect(by[none.caseId].rationale).toMatch(/TEST_SPAWN_OUTPUT_MODE=materialize/)
  })

  it('fills visual for a case with images and leaves it null otherwise', () => {
    expect(by[shot.caseId].visual).toEqual({
      baseline: expect.stringMatching(/^Materialized test stub/), test: expect.stringMatching(/^Materialized test stub/), difference: expect.stringMatching(/^Materialized test stub/),
    })
    expect(by[none.caseId].visual).toBeNull()
  })

  it('is deterministic', () => {
    expect(stubOutput(INPUT)).toEqual(out)
  })
})

describe('stubSynthOutput (deterministic stand-in for the synthesizer, tests only)', () => {
  const entry = (n, cls, decidedBy) => ({ caseId: `r:${n}`, tcId: `TC${n}`, job: 'J', build: 1, class: cls, knownRef: null, decidedBy, signature: 'aaaa1111', group: null, rulesFired: [], note: '' })
  const SYNTH = {
    kind: 'SynthInput', runId: 'r', previous: null,
    decisions: [entry(1, 'SCRIPT', 'llm:g1'), entry(2, 'ENV', 'rule:R-ENV-NETWORK'), entry(3, 'POSSIBLE PROD', 'guardrail:G2'), entry(4, 'SCRIPT', 'llm:g2')],
  }

  it('one note per class of the judged (llm / guardrail) decisions, in contract class order, labelled as a stub', () => {
    const out = stubSynthOutput(SYNTH)
    expect(out.patternNotes).toEqual([
      { letter: 'A', text: 'Materialized test stub (no agent ran): 1 case decided POSSIBLE PROD by the judge.', caseIds: ['r:3'] },
      { letter: 'B', text: 'Materialized test stub (no agent ran): 2 cases decided SCRIPT by the judge.', caseIds: ['r:1', 'r:4'] },
    ])
    expect(out.headline).toBe('Materialized test stub: 4 decisions, 2 pattern notes; no agent ran.')
    expect(validateSynthOutput(out, new Set(SYNTH.decisions.map((d) => d.caseId)))).toEqual({ ok: true, errors: [] })
    expect(stubSynthOutput(SYNTH)).toEqual(out)
  })

  it('no judged decision → no notes', () => {
    expect(stubSynthOutput({ ...SYNTH, decisions: [entry(2, 'ENV', 'rule:R-ENV-NETWORK')] }).patternNotes).toEqual([])
  })
})
