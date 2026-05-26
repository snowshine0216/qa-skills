import { describe, it, expect } from 'vitest'
import { buildPlanComparisonReport } from '../lib/buildPlanComparisonReport.mjs'

const META = { labelA: 'BCED-4819', labelB: 'copy-group-plan', generatedAt: '2026-05-26T00:00:00.000Z' }

describe('buildPlanComparisonReport', () => {
  it('renders an empty report with all sections', () => {
    const out = buildPlanComparisonReport({}, META)
    expect(out).toContain('# Plan Comparison Report')
    expect(out).toContain('Plan A (under test)')
    expect(out).toContain('BCED-4819')
    expect(out).toContain('copy-group-plan')
    expect(out).toContain('## Missing scenarios')
    expect(out).toContain('## Partially-covered scenarios')
    expect(out).toContain('## Already-covered')
    expect(out).toContain('## Skipped in reference')
    // empty state
    expect((out.match(/_None\._/g) || []).length).toBeGreaterThanOrEqual(4)
  })

  it('renders a missing scenario with steps + ID + section', () => {
    const raw = {
      missing_scenarios: [{
        scenario_id: 'selector_copy_mode_gate',
        title: 'Selector context-menu gating by mode',
        section_in_reference: 'Selector Copy > Context Menu Display',
        verdict: 'missing',
        description: 'Right-click in presentation mode should hide copy items.',
        recommended_test_steps: ['open in presentation mode', 'right-click a selector', 'assert no Duplicate/Copy items'],
        feature_specificity: 'potentially_generalizable',
        rationale_for_generalizability: 'mode-gated context menus apply to any authoring surface',
      }],
    }
    const out = buildPlanComparisonReport(raw, META)
    expect(out).toContain('Selector context-menu gating by mode')
    expect(out).toContain('`selector_copy_mode_gate`')
    expect(out).toContain('Selector Copy > Context Menu Display')
    expect(out).toContain('1. open in presentation mode')
    expect(out).toContain('3. assert no Duplicate/Copy items')
    expect(out).toContain('## Potentially generalizable patterns')
    expect(out).toContain('mode-gated context menus')
  })

  it('renders a partially-covered scenario with the delta', () => {
    const raw = {
      missing_scenarios: [{
        scenario_id: 'date_selector_format',
        title: 'Date selector format preserved on copy',
        section_in_reference: 'Selector Types Coverage > Date Selector',
        verdict: 'partially_covered',
        if_partially_covered: {
          existing_coverage_in_plan_a: 'Plan A copies date selector but does not assert format.',
          what_is_missing: 'assertion on date format string after copy',
        },
        description: 'Cover the format/range preservation explicitly.',
        recommended_test_steps: ['copy date selector', 'verify format equals source'],
        feature_specificity: 'feature_specific',
      }],
    }
    const out = buildPlanComparisonReport(raw, META)
    expect(out).toContain('Partially-covered scenarios (verdict = partially_covered)')
    expect(out).toContain('**Existing coverage in plan A:** Plan A copies date selector')
    expect(out).toContain('**What is missing:** assertion on date format string')
  })

  it('renders already_covered and skipped_in_reference tables', () => {
    const raw = {
      already_covered: [
        { scenario_in_reference: 'Move To Hidden', plan_a_section: 'Selector Subtypes', evidence_snippet: 'Move To remains hidden when selector exists' },
      ],
      skipped_in_reference: [
        { scenario_in_reference: 'Mobile copy', reason_to_skip: 'Library Mobile out of feature B scope' },
      ],
    }
    const out = buildPlanComparisonReport(raw, META)
    expect(out).toMatch(/\| Reference section \| Plan A section \| Evidence \|/)
    expect(out).toContain('Move To Hidden')
    expect(out).toContain('Selector Subtypes')
    expect(out).toMatch(/\| Reference section \| Reason to skip \|/)
    expect(out).toContain('Library Mobile out of feature B scope')
  })

  it('escapes pipes and newlines inside table cells', () => {
    const raw = {
      already_covered: [
        { scenario_in_reference: 'A | B', plan_a_section: 'X\nY', evidence_snippet: 'quote' },
      ],
    }
    const out = buildPlanComparisonReport(raw, META)
    expect(out).toContain('A \\| B')
    expect(out).toContain('X Y')
  })
})
