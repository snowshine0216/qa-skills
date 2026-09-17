import { describe, expect, it } from 'vitest'
import { buildAttemptLedger, buildRequirementLedger } from '../../lib/evidence/ledger.mjs'
import { completeInventory, sixScenarios } from './fixtures/coverageCells.mjs'

describe('S4 historical ledgers', () => {
  it('keeps applicable requirements and attempt acquisition outcomes immutable and separately addressable', () => {
    const requirements = buildRequirementLedger({
      applicability: { status: 'applicable', selectedIdentity: { id: 'plan-17', digest: 'p1' } },
      scenarios: [{ id: 'plan-17:1', title: 'login' }],
    })
    const attempts = buildAttemptLedger({
      execution: { status: 'supported', attempts: [{ id: 'run-1', scenarioId: 'plan-17:1', result: 'failed' }], rejected: [{ id: 'run-2', reason: 'postdates-cutoff' }] },
    })
    expect(requirements).toEqual({
      status: 'applicable', planIdentity: { id: 'plan-17', digest: 'p1' },
      kind: 'known-planned-scenarios', completeness: 'unknown',
      requirements: [{ id: 'plan-17:1', title: 'login' }],
    })
    expect(attempts).toEqual({
      status: 'supported', attempts: [{ id: 'run-1', scenarioId: 'plan-17:1', result: 'failed' }],
      rejected: [{ id: 'run-2', reason: 'postdates-cutoff' }],
    })
    expect(Object.isFrozen(requirements)).toBe(true)
    expect(Object.isFrozen(requirements.requirements)).toBe(true)
    expect(Object.isFrozen(attempts.attempts[0])).toBe(true)
  })

  it('defensively copies and freezes nested ledger evidence', () => {
    const selectedIdentity = { id: 'plan-17', revisions: ['r1'] }
    const scenarios = [{ id: 'plan-17:1', evidence: { checkIds: ['check-1'] } }]
    const execution = {
      status: 'supported',
      attempts: [{ id: 'run-1', artifact: { digest: 'artifact-1' }, observations: ['visible'] }],
      rejected: [{ id: 'run-2', detail: { reason: 'postdates-cutoff' } }],
    }

    const requirements = buildRequirementLedger({
      applicability: { status: 'applicable', selectedIdentity },
      scenarios,
    })
    const attempts = buildAttemptLedger({ execution })

    selectedIdentity.revisions.push('r2')
    scenarios[0].evidence.checkIds.push('check-2')
    execution.attempts[0].artifact.digest = 'changed'
    execution.attempts[0].observations.push('changed')
    execution.rejected[0].detail.reason = 'changed'

    expect(requirements.planIdentity.revisions).toEqual(['r1'])
    expect(requirements.requirements[0].evidence.checkIds).toEqual(['check-1'])
    expect(attempts.attempts[0]).toMatchObject({
      artifact: { digest: 'artifact-1' },
      observations: ['visible'],
    })
    expect(attempts.rejected[0].detail.reason).toBe('postdates-cutoff')
    expect(Object.isFrozen(requirements.requirements[0].evidence.checkIds)).toBe(true)
    expect(Object.isFrozen(attempts.attempts[0].artifact)).toBe(true)
  })

  it('independent requirement ledger preserves source completeness and freezes cells', () => {
    const inventory = completeInventory({
      completeness: 'partial',
      requirements: completeInventory().requirements.slice(0, 2).map((row) => ({
        ...row,
        evidenceIds: [...row.evidenceIds],
      })),
    })
    const nested = {
      status: 'applicable',
      selectedIdentity: { id: 'plan-17', revisions: ['r1'] },
    }
    const ledger = buildRequirementLedger({
      applicability: nested,
      scenarios: [{ id: 'C1', title: 'copied-scenario' }, ...sixScenarios()],
      requirementInventory: inventory,
    })
    nested.selectedIdentity.revisions.push('r2')
    inventory.requirements[0].evidenceIds.push('mutated')
    expect(ledger.requirements.map((row) => row.requirementId)).toEqual(['R01', 'R02'])
    expect(ledger.requirements.map((row) => row.id)).not.toContain('C1')
    expect(ledger.completeness).toBe('partial')
    expect(ledger.kind).toBe('behavioral-requirements')
    expect(ledger.requirements[0].evidenceIds).toEqual(completeInventory().requirements[0].evidenceIds)
    expect(Object.isFrozen(ledger)).toBe(true)
    expect(Object.isFrozen(ledger.requirements[0])).toBe(true)
  })
})
