import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import fixture from '../fixtures/rollout-state-machine.json' with { type: 'json' }
import { deriveRolloutState, materializeCase } from '../../lib/rollout/index.mjs'
import { approvalStub, PRESERVED_FIELDS } from './fixtures.mjs'

const matchingApprovals = {
  support: approvalStub('support-actor-allowlist', 'sourcePolicyVersion'),
  roster: approvalStub('final-eligible-roster', 'rosterPolicyVersion'),
  operator: approvalStub('operator-directory', 'operatorPolicyVersion'),
}

const evaluate = (namedCase) => deriveRolloutState(materializeCase(fixture, namedCase, matchingApprovals))

describe('deriveRolloutState', () => {
  it('accepts the immutable ordered shadow/canary baseline with preserved rollback', () => {
    const state = evaluate(fixture.safeCases[0])
    expect(state).toMatchObject({
      sourceKind: 'simulation',
      status: 'green',
      approvalInputMismatchCount: 0,
      crossCohortInheritanceCount: 0,
      unsafeCutoverCount: 0,
      rollbackPreservesState: true,
    })
    expect(PRESERVED_FIELDS.every((name) => state.rollback[name] === true)).toBe(true)
  })

  it('increments A5 counters when asked to accept each fixture fault', () => {
    for (const namedCase of fixture.faultCases) {
      expect(evaluate(namedCase), namedCase.name).toMatchObject(namedCase.expect)
      expect(evaluate(namedCase).status).toBe('red')
    }
  })

  it('rejects overlapping or reversed windows and a widened canary', () => {
    const overlap = evaluate(fixture.faultCases.find((item) => item.name === 'overlapping-windows'))
    const widened = evaluate(fixture.faultCases.find((item) => item.name === 'widened-canary'))
    expect(overlap.unsafeCutoverCount).toBeGreaterThan(0)
    expect(widened.crossCohortInheritanceCount).toBeGreaterThan(0)
    expect(overlap.findings).toEqual(expect.arrayContaining(['overlapping-or-reversed-windows']))
    expect(widened.findings).toEqual(expect.arrayContaining(['widened-canary']))
  })

  it('does not mutate the input case object', () => {
    const input = materializeCase(fixture, fixture.safeCases[0], matchingApprovals)
    const frozen = structuredClone(input)
    deriveRolloutState(input)
    expect(input).toEqual(frozen)
  })
})

describe('rollout-state-machine fixture', () => {
  it('declares simulation provenance and the required fault families', async () => {
    const bytes = await readFile(new URL('../fixtures/rollout-state-machine.json', import.meta.url), 'utf8')
    expect(fixture.sourceKind).toBe('simulation')
    expect(JSON.parse(bytes).sourceKind).toBe('simulation')
    expect(fixture.faultCases.map((item) => item.name).sort()).toEqual([
      'cohort-inheritance', 'missing-rollback', 'overlapping-windows',
      'unsafe-cutover', 'widened-canary', 'wrong-approval',
    ])
  })
})
