import { describe, expect, it } from 'vitest'
import { partitionCoverage } from '../../lib/analytics/coverage.mjs'
import { evaluateEvidenceGates } from '../../lib/classification/evidenceRules.mjs'
import { buildCoverageCells } from '../../lib/evidence/coverageCells.mjs'
import { buildRequirementLedger } from '../../lib/evidence/ledger.mjs'
import { METRIC_CONTEXT } from '../analytics/fixtures/coverage.mjs'
import {
  cellInput,
  completeInventory,
  CUTOFF_AT,
  EARLY_CUTOFF_AT,
  emptyInventory,
  expectedCellIdentity,
  laterAttempt,
  mappedAssertions,
  REQ_SOURCE,
  REQUIREMENT_IDS,
  rerunPassAttempt,
  sixScenarios,
  supportedAttempts,
  tenRequirements,
  unrelatedAttempt,
} from './fixtures/coverageCells.mjs'

const planCoverage = (cells) => partitionCoverage({
  ...METRIC_CONTEXT,
  requirementCells: cells.map((cell) => ({ id: cell.id, status: cell.status })),
})

const byRequirement = (cells) => Object.fromEntries(cells.map((cell) => [cell.requirementId, cell]))

describe('coverage cells', () => {
  it('independent requirement denominator survives sparse tests', () => {
    const inventory = completeInventory()
    const ledger = buildRequirementLedger({
      applicability: { status: 'applicable', selectedIdentity: { id: 'plan-17' } },
      scenarios: sixScenarios(),
      requirementInventory: inventory,
    })
    expect(ledger.requirements.map((row) => row.requirementId ?? row.id)).toEqual([...REQUIREMENT_IDS])
    expect(ledger.kind).toBe('behavioral-requirements')
    expect(ledger.requirements).toHaveLength(10)

    const { cells } = buildCoverageCells(cellInput({ requirementInventory: inventory }))
    expect(cells).toHaveLength(10)
    const partitioned = planCoverage(cells)
    expect(partitioned.behavioral.A).toBe(6)
    expect(partitioned.behavioral.G).toBe(1)
    expect(partitioned.behavioral.U).toBe(3)
    expect(partitioned.behavioral.Q).toBe(10)
    expect(partitioned.behavioral.confirmedShare).toBe(0.6)
    expect(partitioned.behavioral.resolvedShare).toBe(0.7)
    expect(partitioned.behavioral.conditionalShare).toBe(6 / 7)
    expect(partitioned.metrics.find((row) => row.metricId === 'behavioral-plan-coverage').value).toBe(0.6)

    const missingExecution = byRequirement(cells)
    expect(missingExecution.R08.executed).toBe('unknown')
    expect(missingExecution.R09.executed).toBe('unknown')
    expect(missingExecution.R10.executed).toBe('unknown')

    const empty = planCoverage(buildCoverageCells(cellInput({
      requirementInventory: emptyInventory(),
      assertions: [],
      attempts: [],
      plans: [],
    })).cells)
    expect(empty.metrics.find((row) => row.metricId === 'behavioral-plan-coverage').value).toBeNull()
    expect(empty.behavioral.reason).toBe('no-requirement-inventory')
  })

  it('scenario derived inventory is never a behavioral denominator', () => {
    const ledger = buildRequirementLedger({
      applicability: { status: 'applicable', selectedIdentity: { id: 'plan-17' } },
      scenarios: sixScenarios(),
    })
    expect(ledger.kind).toBe('known-planned-scenarios')
    expect(ledger.kind).not.toBe('behavioral-requirements')
    expect(ledger.requirements).toHaveLength(6)

    const { cells } = buildCoverageCells(cellInput({
      requirementInventory: {
        kind: 'known-planned-scenarios',
        completeness: 'unknown',
        requirements: sixScenarios(),
        requiredCellIds: [],
      },
      assertions: mappedAssertions(),
      attempts: supportedAttempts(),
    }))
    expect(cells).toEqual([])
    const partitioned = planCoverage(cells)
    expect(partitioned.behavioral.reason).toBe('no-requirement-inventory')
    expect(partitioned.metrics.find((row) => row.metricId === 'behavioral-plan-coverage').value).toBeNull()
  })

  it('coverage cells retain requirement assertion attempt and evidence identities', () => {
    const input = cellInput()
    const first = buildCoverageCells(input)
    const reordered = buildCoverageCells({
      ...input,
      assertions: [...input.assertions].reverse(),
      attempts: [...input.attempts].reverse(),
      requirementInventory: completeInventory({
        requirements: [...tenRequirements()].reverse(),
      }),
    })
    const r1 = byRequirement(first.cells).R01
    const r1Again = byRequirement(reordered.cells).R01
    const expected = expectedCellIdentity(tenRequirements()[0])
    const assertion = mappedAssertions()[0]
    const attempt = supportedAttempts()[0]
    expect(r1.id).toBe(expected.id)
    expect(r1.id).toBe(r1Again.id)
    expect(r1.requirementCellId).toBe(expected.requirementCellId)
    expect(r1.caseScopeId).toBe(expected.caseScopeId)
    expect(r1.assertionIds).toEqual([assertion.assertionRef])
    expect(r1.attemptIds).toContain(attempt.attemptRef)
    expect(r1.evidenceIds).toEqual(expect.arrayContaining([
      assertion.evidenceIds[0], attempt.evidenceIds[0],
    ]))
    const bumped = buildCoverageCells(cellInput({
      sourceIdentity: { ...REQ_SOURCE, version: '4' },
      requirementInventory: completeInventory({ version: '4' }),
    }))
    expect(byRequirement(bumped.cells).R01.id).not.toBe(r1.id)
    expect(byRequirement(bumped.cells).R01.requirementCellId).not.toBe(r1.requirementCellId)
  })

  it('unknown execution search never creates an execution gap', () => {
    const { cells } = buildCoverageCells(cellInput({
      attempts: [],
      executionSearch: {
        complete: false,
        status: 'permission-denied',
        inventoryComplete: false,
        evidenceIds: ['ev-denied'],
      },
    }))
    const r1 = byRequirement(cells).R01
    expect(r1.planned).toBe('supported')
    expect(r1.executed).toBe('unknown')
    expect(r1.executed).not.toBe('gap')
    const lookup = {
      search: { complete: false, scope: 'exact-key' },
      planned: { status: 'supported', scenarios: [{ id: 'CHK-01', checkId: 'CHK-01', exact: true }] },
      executed: { status: 'unknown', attempts: [], inventoryComplete: false },
      executionInventoryComplete: false,
      evidenceStatus: 'unknown',
      requirementInventory: completeInventory(),
    }
    const gates = evaluateEvidenceGates({
      lookup,
      proposedClass: 'missed-test',
      supportedClasses: ['missed-test', 'no-test'],
    })
    expect(gates.outcome).toBe('insufficient_evidence')
    expect(gates.testingGapSubtype).not.toBe('exact-test-not-run')
    expect(gates.primaryClass).not.toBe('process-gap')
  })

  it('later applicable passing rerun resolves earlier failure before cutoff', () => {
    const attempts = [supportedAttempts()[0], rerunPassAttempt(), unrelatedAttempt()]
    const atNoon = byRequirement(buildCoverageCells(cellInput({ attempts, cutoffAt: CUTOFF_AT })).cells).R01
    const atEarly = byRequirement(buildCoverageCells(cellInput({
      attempts, cutoffAt: EARLY_CUTOFF_AT,
    })).cells).R01
    expect(atNoon.executed).toBe('supported')
    expect(atNoon.passing).toBe('supported')
    expect(atEarly.executed).toBe('supported')
    expect(atEarly.passing).toBe('gap')
    expect(atEarly.attemptIds).toContain(laterAttempt().attemptRef)
    expect(atEarly.attemptIds).toContain(supportedAttempts()[0].attemptRef)
  })
})
