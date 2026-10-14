import { describe, it, expect } from 'vitest'
import {
  CANONICAL_TOP_LAYERS,
  STANDARD_QA_CHECKLIST_SECTIONS,
  ALLOWED_TOP_LAYERS,
  STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS,
  CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS,
} from '../../lib/layeringContracts/canonicalLayeringConstants.mjs'

// Focused unit tests for the canonical-layering constants extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('canonicalLayeringConstants', () => {
  it('lists all 11 canonical top layers, with X-Func right after Core Functional Flows', () => {
    expect(CANONICAL_TOP_LAYERS).toHaveLength(11)
    expect(CANONICAL_TOP_LAYERS.indexOf('X-Func')).toBe(CANONICAL_TOP_LAYERS.indexOf('Core Functional Flows') + 1)
    expect(CANONICAL_TOP_LAYERS).toContain('EndToEnd')
    expect(CANONICAL_TOP_LAYERS).toContain('Out of Scope / Assumptions')
  })

  it('ALLOWED_TOP_LAYERS is the union of canonical layers and standard checklist sections', () => {
    for (const layer of CANONICAL_TOP_LAYERS) expect(ALLOWED_TOP_LAYERS).toContain(layer)
    for (const section of STANDARD_QA_CHECKLIST_SECTIONS) expect(ALLOWED_TOP_LAYERS).toContain(section)
    expect(ALLOWED_TOP_LAYERS).toContain('UI Responsive')
  })

  it('Platform requires the Workstation sub-item', () => {
    expect(STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS.Platform).toEqual(['Workstation'])
  })

  it('Upgrade accepts any sub-item (null)', () => {
    expect(STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS.Upgrade).toBeNull()
  })

  it('UI Responsive requires Mobile and Tablet views', () => {
    expect(CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS['UI Responsive']).toEqual(['Mobile View', 'Tablet View'])
  })
})
