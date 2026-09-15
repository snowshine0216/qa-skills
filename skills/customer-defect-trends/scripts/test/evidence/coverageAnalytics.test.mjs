import { describe, expect, it } from 'vitest'
import { buildValidationMatrix } from '../../lib/analytics/matrix.mjs'
import { partitionCoverage } from '../../lib/analytics/coverage.mjs'
import { buildCoverageAnalyticsInput } from '../../lib/evidence/coverageAnalytics.mjs'
import { buildCoverageCells } from '../../lib/evidence/coverageCells.mjs'
import { METRIC_CONTEXT } from '../analytics/fixtures/coverage.mjs'
import {
  cellInput,
  CONTEXT,
  CUTOFF_AT,
  EARLY_CUTOFF_AT,
  emptyInventory,
  mappedAssertions,
  PRODUCT,
  REQ_SOURCE,
  SOURCE_RELEASE,
  supportedAttempts,
  tenCellEvidenceScopeId,
  unrelatedAttempt,
} from './fixtures/coverageCells.mjs'

const byMetric = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))

function testEvidenceFrom(input = cellInput()) {
  const built = buildCoverageCells(input)
  return {
    schemaVersion: 'customer-defect-trends-test-evidence/v1',
    requirementInventory: input.requirementInventory,
    plans: input.plans,
    ...built,
    cutoffAt: input.cutoffAt,
    caseKey: input.caseKey,
    product: input.product,
    context: input.context,
    sourceRelease: input.sourceRelease,
    executionSearch: input.executionSearch,
  }
}

describe('buildCoverageAnalyticsInput', () => {
  it('coverage adapter preserves compound references and scoped release denominator', () => {
    const input = cellInput()
    const evidence = testEvidenceFrom(input)
    const adapted = buildCoverageAnalyticsInput({
      testEvidence: evidence,
      scope: {
        sourceRelease: SOURCE_RELEASE,
        product: PRODUCT,
        configuration: CONTEXT.configuration,
        cutoffAt: CUTOFF_AT,
        inventoryIdentity: REQ_SOURCE,
      },
      sourceIdentity: REQ_SOURCE,
    })
    expect(adapted.coverageScopes).toHaveLength(1)
    expect(adapted.coverage).toEqual(adapted.coverageScopes[0].coverage)
    expect(adapted.coverageScopes[0].evidenceScopeId).toBe(tenCellEvidenceScopeId())
    expect(adapted.coverage.requirementCells).toHaveLength(10)
    const r1 = evidence.cells.find((cell) => cell.requirementId === 'R01')
    const check = adapted.coverage.executedChecks.find((row) => row.scenarioId === r1.id)
    expect(check.id).toBe(supportedAttempts()[0].attemptRef)
    expect(check.assertionRef).toBe(mappedAssertions()[0].assertionRef)
    expect(check.applicable).toBe(true)
    const matrixRow = adapted.matrixCells.find((row) => row.cellId === r1.id)
    expect(matrixRow.changeId).toMatch(/^[a-f0-9]{64}$/)
    expect(matrixRow.testedArtifact).toBeNull()
    expect(matrixRow.deliveredArtifact).toBeNull()
    expect(Object.keys(adapted)).toEqual(expect.arrayContaining([
      'coverage', 'coverageScopes', 'aggregateCoverageStatus', 'matrixCells', 'sourceDigests',
    ]))
  })

  it('ten cells survive analytics bundle and matrix readers with original rerun evidence', () => {
    const evidence = testEvidenceFrom(cellInput({
      attempts: [...supportedAttempts(), unrelatedAttempt()],
    }))
    const adapted = buildCoverageAnalyticsInput({
      testEvidence: evidence,
      scope: {
        sourceRelease: SOURCE_RELEASE,
        product: PRODUCT,
        configuration: CONTEXT.configuration,
        cutoffAt: CUTOFF_AT,
        inventoryIdentity: REQ_SOURCE,
      },
      sourceIdentity: REQ_SOURCE,
    })
    const partitioned = partitionCoverage({
      ...METRIC_CONTEXT,
      ...adapted.coverage,
    })
    expect(partitioned.behavioral.Q).toBe(10)
    expect(partitioned.behavioral.confirmedShare).toBe(0.6)
    expect(byMetric(partitioned.metrics)['behavioral-plan-coverage'].value).toBe(0.6)
    expect(adapted.coverage.requirementCells.map((cell) => cell.id).sort()).toEqual(
      evidence.cells.map((cell) => cell.id).sort(),
    )
    const r1 = evidence.cells.find((cell) => cell.requirementId === 'R01')
    expect(byMetric(partitioned.metrics)['applicable-pass-coverage'].numerator.ids).not.toContain(r1.id)
    const matrix = buildValidationMatrix({
      cells: adapted.matrixCells,
      snapshotId: METRIC_CONTEXT.snapshotId,
      sourceDigests: adapted.sourceDigests,
    })
    expect(matrix.cells).toHaveLength(10)
  })

  it('multiple incompatible evidence scopes preserve groups and withhold aggregate coverage', () => {
    const first = testEvidenceFrom(cellInput({ cutoffAt: CUTOFF_AT }))
    const second = testEvidenceFrom(cellInput({
      cutoffAt: EARLY_CUTOFF_AT,
      product: { ...PRODUCT, version: '25.08' },
    }))
    const adapted = buildCoverageAnalyticsInput({
      testEvidence: {
        schemaVersion: 'customer-defect-trends-test-evidence/v1',
        groups: [
          { testEvidence: first, caseKey: 'BCIN-9446', cutoffAt: CUTOFF_AT, product: PRODUCT },
          {
            testEvidence: second, caseKey: 'BCIN-9122', cutoffAt: EARLY_CUTOFF_AT,
            product: { ...PRODUCT, version: '25.08' },
          },
        ],
      },
      sourceIdentity: REQ_SOURCE,
    })
    expect(adapted.coverage).toBeNull()
    expect(adapted.aggregateCoverageStatus).toBe('multiple-incompatible-scopes')
    expect(adapted.coverageScopes).toHaveLength(2)
    expect(adapted.coverageScopes[0].evidenceScopeId).not.toBe(adapted.coverageScopes[1].evidenceScopeId)
    expect(adapted.matrixCells).toHaveLength(20)
    const empty = buildCoverageAnalyticsInput({
      testEvidence: testEvidenceFrom(cellInput({
        requirementInventory: emptyInventory(),
        assertions: [],
        attempts: [],
        plans: [],
      })),
      sourceIdentity: REQ_SOURCE,
    })
    expect(empty.coverage).toBeNull()
    expect(empty.aggregateCoverageStatus).toBe('no-requirement-inventory')
  })
})
