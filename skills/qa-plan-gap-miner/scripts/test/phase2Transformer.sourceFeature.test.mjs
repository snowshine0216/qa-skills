import { describe, expect, it } from 'vitest'
import { applyGapFindings } from '../lib/phase2Transformer.mjs'

// The XF articles already on disk name their mining defects only in a
// free-text `source_evidence` line, so a backtest has to text-scan them to
// tell which lessons came from the feature under test. New articles get a
// STRUCTURED field as well, so the scan is a compatibility measure rather than
// the permanent design.
const NOW = '2026-07-31T00:00:00.000Z'

const finding = (patternId) => ({
  pattern_id: patternId,
  verdict: 'new',
  defect_keys: ['BCIN-9138'],
  if_new: {
    frontmatter: { pattern_id: patternId, title: 'A pattern', applies_when: 'x', skip_if: 'y' },
    body: '## What this pattern is\n\nSomething.',
  },
})

describe('source_feature provenance', () => {
  it('stamps the mined feature onto a new article', () => {
    const plan = applyGapFindings(
      { feature_key: 'BCIN-8194', gaps_found: [finding('xf_thing')], non_gaps: [] },
      { patternIds: [], statuses: {} },
      NOW,
      'run-1'
    )
    expect(plan.errors).toEqual([])
    expect(plan.writes[0].content).toContain('source_feature: BCIN-8194')
  })

  it('stamps a mutating rewrite too — the rewritten file replaces the old one wholesale', () => {
    const mutating = {
      pattern_id: 'xf_thing',
      verdict: 'reinforce_mutating',
      defect_keys: ['BCIN-9165'],
      if_reinforce_mutating: {
        superseded_article_path: 'knowledge/cross_functional/xf_thing.md',
        full_frontmatter_and_body: {
          frontmatter: { pattern_id: 'xf_thing', title: 'A pattern', applies_when: 'x', skip_if: 'y' },
          body: '## What this pattern is\n\nSomething sharper.',
        },
      },
    }
    const plan = applyGapFindings(
      { feature_key: 'BCIN-8194', gaps_found: [mutating], non_gaps: [] },
      { patternIds: ['xf_thing'], statuses: {} },
      NOW,
      'run-1'
    )
    expect(plan.writes[0].content).toContain('source_feature: BCIN-8194')
  })

  it('omits the field rather than writing an empty one when no feature key is known', () => {
    const plan = applyGapFindings(
      { gaps_found: [finding('xf_thing')], non_gaps: [] },
      { patternIds: [], statuses: {} },
      NOW,
      'run-1'
    )
    expect(plan.writes[0].content).not.toContain('source_feature:')
  })
})
