import { describe, it, expect } from 'vitest'
import { COVERAGE_COMPLETENESS_LENSES, isEmptyCell } from '../../lib/coveragePreservation/coverageCompletenessLenses.mjs'
import { validateCoverageCompletenessLensAudit } from '../../lib/coveragePreservation/coverageCompletenessLensAuditContract.mjs'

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
  it('requires all 9 lens rows to be present, verbatim per missing lens', () => {
    const result = validateCoverageCompletenessLensAudit('## Coverage Completeness Lens Audit\n')
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit is missing required row for lens SET_MEMBERSHIP (Set-membership completeness). All 9 lenses must be assessed — see references/coverage-completeness-lenses.md.'
    )
  })

  it('passes a complete audit where every lens is applicable=no with evidence and status=n/a', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows()
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.ok).toBe(true)
  })

  it('flags an unknown lens_id verbatim', () => {
    const content = '## Coverage Completeness Lens Audit\n| BOGUS_LENS | Bogus | yes | evidence | | pass |'
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures.some((f) => f.startsWith(
      'Coverage Completeness Lens Audit has unknown lens_id "BOGUS_LENS". Allowed lens ids: '
    ))).toBe(true)
  })

  it('flags an invalid applicable value verbatim', () => {
    // Base rows have every lens at applicable=no/status=n/a — swap just the
    // applicable cell on SET_MEMBERSHIP's row to an invalid value, keeping
    // its (non-empty) evidence cell so this is the ONLY failure it produces.
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows().replace(
      '| SET_MEMBERSHIP | Set-membership completeness | no | not applicable to this feature |  | n/a |',
      '| SET_MEMBERSHIP | Set-membership completeness | maybe | not applicable to this feature |  | n/a |'
    )
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP has invalid applicable value "maybe". Allowed: yes, no.'
    )
  })

  it('flags an invalid status value verbatim', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows({
      overrideLensId: 'SET_MEMBERSHIP',
      overrideStatus: 'bogus-status',
      overrideGapSummary: '',
    })
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP has invalid status "bogus-status". Allowed: pass, fail, n/a.'
    )
  })

  it('requires a non-empty evidence cell when applicable=yes', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows({
      overrideLensId: 'SET_MEMBERSHIP',
      overrideStatus: 'pass',
      overrideGapSummary: '',
    }).replace(
      '| SET_MEMBERSHIP | Set-membership completeness | yes | evidence citing the design section |  | pass |',
      '| SET_MEMBERSHIP | Set-membership completeness | yes |  |  | pass |'
    )
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP marked applicable=yes requires a non-empty evidence cell citing the design / coverage-ledger / context artifact section that established the lens applies.'
    )
  })

  it('requires a non-empty evidence cell when applicable=no', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows().replace(
      '| SET_MEMBERSHIP | Set-membership completeness | no | not applicable to this feature |  | n/a |',
      '| SET_MEMBERSHIP | Set-membership completeness | no |  |  | n/a |'
    )
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP marked applicable=no requires a non-empty evidence cell explaining why the lens does not apply to this feature.'
    )
  })

  it('requires status=n/a when applicable=no', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows().replace(
      '| SET_MEMBERSHIP | Set-membership completeness | no | not applicable to this feature |  | n/a |',
      '| SET_MEMBERSHIP | Set-membership completeness | no | not applicable to this feature |  | pass |'
    )
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP marked applicable=no must have status=n/a (got "pass").'
    )
  })

  it('requires a non-empty gap_summary when status=fail', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows({
      overrideLensId: 'SET_MEMBERSHIP',
      overrideStatus: 'fail',
      overrideGapSummary: '',
    })
    const result = validateCoverageCompletenessLensAudit(content)
    expect(result.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP has status=fail but empty gap_summary. List the specific missing scenarios so the refactor pass can add them.'
    )
  })

  it('requires a matching BF-LENS-<id> blocking finding when a lens fails, and demotes it to a warning over budget', () => {
    const content = '## Coverage Completeness Lens Audit\n' + completeLensAuditRows({
      overrideLensId: 'SET_MEMBERSHIP',
      overrideStatus: 'fail',
      overrideGapSummary: 'missing scenario X',
    })
    const blocking = validateCoverageCompletenessLensAudit(content)
    expect(blocking.failures).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP has status=fail but no matching `BF-LENS-SET_MEMBERSHIP` row in `## Blocking Findings`. Add the Blocking Finding + a matching Rewrite Request so the refactor pass adds the missing scenarios before `accept`.'
    )

    const overBudget = validateCoverageCompletenessLensAudit(content, { overBudget: true })
    expect(overBudget.ok).toBe(true)
    expect(overBudget.warnings).toContain(
      'Coverage Completeness Lens Audit row for SET_MEMBERSHIP has status=fail but no matching `BF-LENS-SET_MEMBERSHIP` row in `## Blocking Findings`. Add the Blocking Finding + a matching Rewrite Request so the refactor pass adds the missing scenarios before `accept`. (advisory — priority budget reached, spec §3: lens gaps past budget are advice, not a forced add-scenario finding)'
    )
  })
})
