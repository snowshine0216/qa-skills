import { describe, expect, it } from 'vitest'
import { buildClarificationAnalysisPrompt } from '../../lib/clarification/analysisPrompt.mjs'

const FEATURE = 'WIDGET-1'
const RUN_DIR = '/tmp/qpo-clarification-prompt-run'

const FORBIDDEN = [
  'Last Updated',
  'still shows',
  'BCIN-9746',
  'BCIN-9016',
  'BI Web',
]

describe('buildClarificationAnalysisPrompt', () => {
  it('is a generic ticket-03 prompt naming evidence files by featureId', () => {
    const prompt = buildClarificationAnalysisPrompt({
      featureId: FEATURE,
      runDir: RUN_DIR,
      featureType: 'enhancement',
      legacyReference: null,
    })
    expect(prompt).toContain('observation')
    expect(prompt).toContain('remain-visible')
    expect(prompt).toContain('appear')
    expect(prompt).toContain('hide')
    expect(prompt).toContain('remain-absent')
    expect(prompt).toContain('expected_transition')
    expect(prompt).toContain('applicability')
    expect(prompt).toContain('trigger_action')
    expect(prompt).toContain('affected_property')
    expect(prompt).toContain('observable_oracle')
    expect(prompt).toMatch(/not_applicable/)
    expect(prompt).toMatch(/in-scope claim/i)
    expect(prompt).not.toMatch(/extra properties are required/i)
    expect(prompt).toContain(`jira_issue_${FEATURE}.md`)
    expect(prompt).toContain('coverage_spine.json')
    expect(prompt).toContain(FEATURE)
    expect(prompt).toMatch(/documentation_weakness|exploratory_unknown|execution_feasibility/)
  })

  it('omits product tokens', () => {
    const prompt = buildClarificationAnalysisPrompt({
      featureId: FEATURE,
      runDir: RUN_DIR,
    })
    for (const token of FORBIDDEN) {
      expect(prompt, token).not.toContain(token)
    }
  })
})
