import { describe, it, expect } from 'vitest'
import { appendCrossCutBullets } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const DRAFT = `# Plan

## Core Functional Flows
- Core Layer
    * P1 Scenario One — does X
        - acceptance: foo
    * P1 Scenario Two — does Y
        - acceptance: bar
    * P3 Scenario Three — does Z
        - acceptance: baz
`

describe('appendCrossCutBullets — AC-TRANSFORM-8', () => {
  it('appends anchored bullet after matching scenario titles', () => {
    const verdicts = [{
      pattern_id: 'xf_console_clean',
      verdict: 'APPLIED',
      target_category: 'cross-cut AC',
      cross_cut_attachments: [
        { scenario_match_pattern: 'Scenario One', anchor_target: 'xf-xf_console_clean' },
        { scenario_match_pattern: 'Scenario Two', anchor_target: 'xf-xf_console_clean' },
      ],
    }]
    const out = appendCrossCutBullets(DRAFT, verdicts)
    expect(out).toMatch(/Scenario One[^\n]*\n[\s]*\* \[XF-xf_console_clean applies\]\(#xf-xf_console_clean\)/)
    expect(out).toMatch(/Scenario Two[^\n]*\n[\s]*\* \[XF-xf_console_clean applies\]\(#xf-xf_console_clean\)/)
  })

  it('does NOT append to unmatched scenarios', () => {
    const verdicts = [{
      pattern_id: 'xf_console_clean',
      verdict: 'APPLIED',
      target_category: 'cross-cut AC',
      cross_cut_attachments: [
        { scenario_match_pattern: 'Scenario One', anchor_target: 'xf-xf_console_clean' },
      ],
    }]
    const out = appendCrossCutBullets(DRAFT, verdicts)
    // Scenario Three (unmatched) should have NO XF bullet
    const threeContext = out.slice(out.indexOf('Scenario Three'))
    expect(threeContext.slice(0, 200)).not.toContain('xf_console_clean applies')
  })

  it('skips non-cross-cut verdicts', () => {
    const verdicts = [{
      pattern_id: 'xf_other', verdict: 'APPLIED',
      target_category: 'Regression / Known Risks',
      cross_cut_attachments: null,
    }]
    expect(appendCrossCutBullets(DRAFT, verdicts)).toBe(DRAFT)
  })

  it('skips non-APPLIED cross-cut verdicts', () => {
    const verdicts = [{
      pattern_id: 'xf_x', verdict: 'SKIPPED',
      target_category: 'cross-cut AC',
      cross_cut_attachments: [{ scenario_match_pattern: 'Scenario One', anchor_target: 'xf-xf_x' }],
    }]
    expect(appendCrossCutBullets(DRAFT, verdicts)).toBe(DRAFT)
  })
})
