import { describe, it, expect } from 'vitest'
import { COVERAGE_COMPLETENESS_LENSES, isEmptyCell } from '../lib/coverageCompletenessLenses.mjs'
import { validateCoverageCompletenessLensAudit } from '../lib/coverageCompletenessLensAuditContract.mjs'

// Focused unit tests for the coverage-completeness-lens contract extracted
// from qaPlanValidators.mjs in Batch 3B (was the 93-line
// validateCoverageCompletenessLensAudit). Imported from physical home, not the facade.

describe('coverageCompletenessLenses', () => {
  it('lists exactly 9 lenses', () => {
    expect(COVERAGE_COMPLETENESS_LENSES).toHaveLength(9)
  })

  it('isEmptyCell treats none/dash/blank as empty', () => {
    expect(isEmptyCell('')).toBe(true)
    expect(isEmptyCell('none')).toBe(true)
    expect(isEmptyCell('—')).toBe(true)
    expect(isEmptyCell('has content')).toBe(false)
  })
})

function completeLensAuditRows({ overrideLensId, overrideStatus, overrideGapSummary } = {}) {
  return COVERAGE_COMPLETENESS_LENSES.map((lens) => {
    const isOverridden = overrideLensId === lens.id
    const status = isOverridden ? overrideStatus : 'n/a'
    const applicable = isOverridden ? 'yes' : 'no'
    const evidence = isOverridden ? 'evidence citing the design section' : 'not applicable to this feature'
    const gapSummary = isOverridden ? overrideGapSummary : ''
    return `| ${lens.id} | ${lens.name} | ${applicable} | ${evidence} | ${gapSummary} | ${status} |`
  }).join('\n')
}

describe('validateCoverageCompletenessLensAudit', () => {
  it('requires all 9 lens rows to be present', () => {
    const result = validateCoverageCompletenessLensAudit('## Coverage Completeness Lens Audit\n')
    expect(result.failures.some((f) => f.includes('SET_MEMBERSHIP'))).toBe(true)
  })

  it('passes a complete audit where every lens is applicable=no with evidence and status=n/a', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows()
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.ok).toBe(true)
  })

  it('requires a matching BF-LENS-<id> blocking finding when a lens fails, and demotes it to a warning over budget', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows({
      overrideLensId: 'SET_MEMBERSHIP',
      overrideStatus: 'fail',
      overrideGapSummary: 'missing scenario X',
    })
    const blocking = validateCoverageCompletenessLensAudit(content)
    expect(blocking.failures.some((f) => f.includes('BF-LENS-SET_MEMBERSHIP'))).toBe(true)

    const overBudget = validateCoverageCompletenessLensAudit(content, { overBudget: true })
    expect(overBudget.ok).toBe(true)
    expect(overBudget.warnings.some((w) => w.includes('BF-LENS-SET_MEMBERSHIP'))).toBe(true)
  })
})
