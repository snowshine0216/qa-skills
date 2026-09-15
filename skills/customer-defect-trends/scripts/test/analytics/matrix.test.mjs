import { describe, expect, it } from 'vitest'
import { MATRIX_SCHEMA_VERSION } from '../../lib/analytics/schema.mjs'
import {
  buildValidationMatrix,
  classifyMatrixCell,
  MATRIX_OUTCOMES,
} from '../../lib/analytics/matrix.mjs'
import { invalidateAbsence } from '../../lib/delivery/digest.mjs'
import {
  BUILD,
  DELIVERED,
  identityCell,
  inventoryCell,
  newlyIndexedPlan,
  SEARCH_SCOPE,
  SNAPSHOT_ID,
  SOURCE_DIGESTS,
} from './fixtures/matrix.mjs'

const snapshotOf = (value) => JSON.parse(JSON.stringify(value))

describe('MATRIX_OUTCOMES', () => {
  it('freezes the contract outcome list', () => {
    expect(Object.isFrozen(MATRIX_OUTCOMES)).toBe(true)
    expect(MATRIX_OUTCOMES).toEqual([
      'scenario_gap',
      'coverage_absent',
      'execution_gap',
      'unvalidated_change',
      'artifact_gap',
      'environment_gap',
      'data_gap',
      'upgrade_gap',
      'applicable_equivalent',
      'signal_handling_gap',
      'assertion_effectiveness_unknown',
      'applicable',
      'unknown',
    ])
    expect(() => {
      MATRIX_OUTCOMES.push('invented')
    }).toThrow()
  })
})

describe('classifyMatrixCell QNT-06', () => {
  it('QNT-06 post-test relevant diff is unvalidated_change; incomplete execution inventory is unknown; equivalent backport keeps evidenceDigest; absent identity is unknown', () => {
    const unvalidatedInput = identityCell({ relevantDiff: { relevant: true, similarPatch: true } })
    const unvalidated = classifyMatrixCell(unvalidatedInput)
    expect(unvalidated.outcome).toBe('unvalidated_change')
    expect(unvalidated.reason).toBe('relevant-post-test-diff')
    expect(unvalidatedInput.relevantDiff.similarPatch).toBe(true)

    const incomplete = classifyMatrixCell(identityCell({
      relevantDiff: { relevant: true },
      executionInventoryComplete: false,
    }))
    expect(incomplete.outcome).toBe('unknown')
    expect(incomplete.reason).toBe('execution-inventory-incomplete')

    const backportInput = identityCell({
      relevantDiff: { relevant: true },
      equivalence: Object.freeze({
        equivalent: true,
        kind: 'backport',
        evidenceDigest: 'sha256:eq-1',
      }),
    })
    const backport = classifyMatrixCell(backportInput)
    expect(backport.outcome).toBe('applicable_equivalent')
    expect(backport.reason).toBe('backport')
    expect(backport.evidenceDigest).toBe('sha256:eq-1')

    const absent = classifyMatrixCell(identityCell({
      testedArtifact: null,
      relevantDiff: { relevant: true },
    }))
    expect(absent.outcome).toBe('unknown')
    expect(absent.reason).toBe('absent-identity')
  })

  it('QNT-06 a plan hash or similarPatch without equivalence.equivalent is not applicable', () => {
    const similar = classifyMatrixCell(identityCell({
      relevantDiff: { similarPatch: true },
      manifest: Object.freeze({ plan_sha256: 'plan-aaa' }),
      planned: true,
      executed: true,
    }))
    expect(similar.outcome).not.toBe('applicable')
    expect(similar.outcome).not.toBe('applicable_equivalent')

    const planHashOnly = classifyMatrixCell(identityCell({
      manifest: Object.freeze({
        coverage_contract_version: 3,
        plan_sha256: 'plan-aaa',
        feature_id: 'feat-1',
      }),
      deliveredArtifact: Object.freeze({ ...DELIVERED, plan_sha256: 'plan-aaa' }),
      planned: true,
      executed: true,
    }))
    expect(planHashOnly.outcome).not.toBe('applicable')
  })

  it('mismatchKind environment/data/upgrade wins over similarPatch', () => {
    expect(classifyMatrixCell(identityCell({
      mismatchKind: 'environment',
      relevantDiff: { similarPatch: true },
      planned: true,
      executed: true,
    })).outcome).toBe('environment_gap')
    expect(classifyMatrixCell(identityCell({
      mismatchKind: 'data',
      equivalence: Object.freeze({ similarPatch: true }),
    })).outcome).toBe('data_gap')
    expect(classifyMatrixCell(identityCell({
      mismatchKind: 'upgrade',
      manifest: Object.freeze({ plan_sha256: 'plan-aaa' }),
    })).outcome).toBe('upgrade_gap')
  })

  it('signal handling and unknown assertion effectiveness classify after revalidation', () => {
    expect(classifyMatrixCell(identityCell({
      testedArtifact: BUILD,
      deliveredArtifact: BUILD,
      signalUnhandled: true,
      planned: true,
      executed: true,
    })).outcome).toBe('signal_handling_gap')
    expect(classifyMatrixCell(identityCell({
      testedArtifact: BUILD,
      deliveredArtifact: BUILD,
      executed: true,
      assertionEffectivenessKnown: false,
    })).outcome).toBe('assertion_effectiveness_unknown')
  })

  it('absence outcomes require a complete inventory and never follow from exhausted search', () => {
    expect(classifyMatrixCell(inventoryCell({
      planned: true,
      executed: false,
    })).outcome).toBe('execution_gap')
    expect(classifyMatrixCell(inventoryCell({
      scenarioInInventory: false,
    })).outcome).toBe('scenario_gap')
    expect(classifyMatrixCell(inventoryCell({
      scenarioInInventory: true,
      covered: false,
    })).outcome).toBe('coverage_absent')
    expect(classifyMatrixCell(inventoryCell({
      inventoryComplete: false,
      scenarioInInventory: false,
      covered: false,
      planned: true,
      executed: false,
    })).outcome).toBe('unknown')
    expect(classifyMatrixCell(inventoryCell({
      searchExhausted: true,
      scenarioInInventory: false,
      covered: false,
      planned: true,
      executed: false,
    })).outcome).toBe('unknown')
    expect(classifyMatrixCell(inventoryCell({
      testedArtifact: BUILD,
      deliveredArtifact: BUILD,
      planned: true,
      executed: true,
      scenarioInInventory: true,
      covered: true,
    })).outcome).toBe('applicable')
  })

  it('matrix unknown product identity remains unknown with executed flag', () => {
    const result = classifyMatrixCell({
      changeId: 'chg-executed',
      cellId: 'cell-executed',
      planned: true,
      executed: true,
      covered: true,
      scenarioInInventory: true,
      inventoryComplete: true,
      executionInventoryComplete: true,
    })
    expect(result.outcome).toBe('unknown')
    expect(result.identityMissing).toBe(true)
    expect(result.reason).toBe('absent-identity')
    expect(result.outcome).not.toBe('applicable')
  })
})

describe('buildValidationMatrix QNT-12', () => {
  it('QNT-12 cell.link has snapshotId, sourceDigest, contentDigest; newly indexed evidence invalidates absence', () => {
    const cells = Object.freeze([
      identityCell({
        cellId: 'cell-unvalidated',
        relevantDiff: Object.freeze({ relevant: true }),
      }),
    ])
    const matrix = buildValidationMatrix({
      cells,
      snapshotId: SNAPSHOT_ID,
      sourceDigests: SOURCE_DIGESTS,
    })
    expect(matrix.schemaVersion).toBe(MATRIX_SCHEMA_VERSION)
    expect(matrix.snapshotId).toBe(SNAPSHOT_ID)
    expect(matrix.cells).toHaveLength(1)
    expect(matrix.cells[0].link.snapshotId).toBe(SNAPSHOT_ID)
    expect(matrix.cells[0].link.sourceDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(matrix.cells[0].link.contentDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(matrix.cells[0].link).toHaveProperty('locator')

    const previousAbsence = Object.freeze({
      status: 'no-evidence',
      searchScope: SEARCH_SCOPE,
    })
    const invalidated = invalidateAbsence({
      previousAbsence,
      newlyIndexedEvidence: [newlyIndexedPlan()],
    })
    expect(invalidated.status).toBe('invalidated')
    expect(invalidated.status).not.toBe('no-evidence')
    expect(previousAbsence.status).toBe('no-evidence')
  })

  it('publishes change-level shares so a 20-scenario change cannot dominate, plus revalidation completeness', () => {
    const big = Array.from({ length: 20 }, (_, index) => inventoryCell({
      changeId: 'chg-big',
      cellId: `big-${index + 1}`,
      scenarioInInventory: false,
    }))
    const small = [inventoryCell({
      changeId: 'chg-small',
      cellId: 'small-1',
      scenarioInInventory: false,
    })]
    const revalidated = identityCell({
      changeId: 'chg-reval',
      cellId: 'reval-1',
      testedArtifact: BUILD,
      deliveredArtifact: BUILD,
      relevantDiff: Object.freeze({ relevant: true }),
      equivalence: Object.freeze({
        equivalent: true,
        kind: 'backport',
        evidenceDigest: 'sha256:eq-2',
      }),
    })
    const unvalidated = identityCell({
      changeId: 'chg-late',
      cellId: 'late-1',
      relevantDiff: Object.freeze({ relevant: true }),
    })
    const missingIdentity = identityCell({
      changeId: 'chg-missing',
      cellId: 'missing-1',
      testedArtifact: null,
      relevantDiff: Object.freeze({ relevant: true }),
    })
    const cells = Object.freeze([...big, ...small, revalidated, unvalidated, missingIdentity])
    const before = snapshotOf(cells)
    const matrix = buildValidationMatrix({
      cells,
      snapshotId: SNAPSHOT_ID,
      sourceDigests: SOURCE_DIGESTS,
    })
    expect(matrix.countsByOutcome.scenario_gap).toBe(21)
    expect(matrix.changeShares['chg-big']).toMatchObject({ gapCount: 20, cellCount: 20, share: 1 })
    expect(matrix.changeShares['chg-small']).toMatchObject({ gapCount: 1, cellCount: 1, share: 1 })
    expect(matrix.changeShares['chg-big'].share).not.toBe(20 / 21)
    expect(matrix.unknownCount).toBe(1)
    expect(matrix.eligibleCount).toBe(cells.length - 1)
    expect(matrix.revalidationMetric.metricId).toBe('change-revalidation-completeness')
    expect(matrix.revalidationMetric.status).toBe('computed')
    expect(matrix.revalidationMetric.value).toBe(1 / 2)
    expect(matrix.revalidationMetric.missingness.ids).toEqual(['chg-missing'])
    expect(matrix.revalidationMetric.numerator.ids).toEqual(['chg-reval'])
    expect(matrix.revalidationMetric.denominator.ids).toEqual(['chg-late', 'chg-reval'])
    expect(cells).toEqual(before)
  })
})
