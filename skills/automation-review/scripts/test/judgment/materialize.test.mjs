import { describe, it, expect } from 'vitest'
import { resolved } from '../../../../../lib/qa-review/index.mjs'
import { isMaterializeMode, stubOutput } from '../../lib/judgment/materialize.mjs'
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
