import { describe, it, expect } from 'vitest'
import { validateSubcategoryCohesion } from '../../lib/layeringContracts/subcategoryCohesionContract.mjs'
import { validateStandardQaChecklist } from '../../lib/reviewContracts/standardQaChecklistContract.mjs'

// Focused unit tests for the subcategory-cohesion and standard-QA-checklist
// contracts extracted from qaPlanValidators.mjs in Batch 3B. Imported from
// physical home, not the facade.

describe('validateSubcategoryCohesion', () => {
  it('flags a Phase 4a subcategory split across multiple Phase 4b top layers', () => {
    const phase4a = '- Shared Subcategory\n'
    const phase4b = [
      '- EndToEnd',
      '    * Shared Subcategory',
      '- Regression / Known Risks',
      '    * Shared Subcategory',
    ].join('\n')
    const result = validateSubcategoryCohesion(phase4a, phase4b)
    expect(result.ok).toBe(false)
    expect(result.splitSubcategories).toContain('Shared Subcategory')
  })

  it('passes when a subcategory stays under one top layer', () => {
    const phase4a = '- Only Subcategory\n'
    const phase4b = '- EndToEnd\n    * Only Subcategory\n'
    expect(validateSubcategoryCohesion(phase4a, phase4b).ok).toBe(true)
  })
})

describe('validateStandardQaChecklist', () => {
  it('is a no-op for non_user_facing features', () => {
    const result = validateStandardQaChecklist('', { featureClassification: 'non_user_facing' })
    expect(result.ok).toBe(true)
  })

  it('requires the Platform section for user_facing features', () => {
    const result = validateStandardQaChecklist('', { featureClassification: 'user_facing' })
    expect(result.missingSections).toContain('Platform')
    expect(result.failures).toContain('Standard QA checklist section "Platform" is missing from the plan.')
  })

  it('requires the Workstation sub-item under Platform', () => {
    const content = '- Platform\n    * Something Else\n'
    const result = validateStandardQaChecklist(content, { featureClassification: 'user_facing' })
    expect(result.failures).toContain('Standard QA checklist section "Platform" is missing required sub-item "Workstation".')
  })

  it('requires UI Responsive only when hasUi is true', () => {
    const withoutUi = validateStandardQaChecklist('', { featureClassification: 'user_facing', hasUi: false })
    expect(withoutUi.missingSections).not.toContain('UI Responsive')
    const withUi = validateStandardQaChecklist('', { featureClassification: 'user_facing', hasUi: true })
    expect(withUi.missingSections).toContain('UI Responsive')
    expect(withUi.failures).toContain('Standard QA checklist section "UI Responsive" is missing from the plan (feature has UI).')
  })
})
