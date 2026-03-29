import { describe, it, expect } from 'vitest'
import { buildJenkinsAnalysisCard } from './jenkins-analysis.mjs'

const baseOverview = {
  imagesAnalyzed: 10,
  realRegressions: 0,
  flakes: 3,
  needsReview: 2,
}

describe('buildJenkinsAnalysisCard', () => {
  it('uses red header when there are regressions', () => {
    const overview = { ...baseOverview, realRegressions: 2 }
    const card = buildJenkinsAnalysisCard({ overview, view: 'nightly' })
    expect(card.header.template).toBe('red')
  })

  it('uses green header when there are zero regressions', () => {
    const card = buildJenkinsAnalysisCard({ overview: baseOverview, view: 'nightly' })
    expect(card.header.template).toBe('green')
  })

  it('includes overview stats in fields', () => {
    const card = buildJenkinsAnalysisCard({ overview: baseOverview, ci: 'prod-ci', view: 'nightly' })
    const text = JSON.stringify(card.elements)
    expect(text).toContain('**CI:** prod-ci')
    expect(text).toContain('**View:** nightly')
    expect(text).toContain('**Images Analyzed:** 10')
    expect(text).toContain('**Flakes:** 3')
    expect(text).toContain('**Needs Review:** 2')
  })

  it('includes top 3 human review items', () => {
    const topReviewItems = [
      { testName: 'testA', reasoning: 'reason A' },
      { testName: 'testB', reasoning: 'reason B' },
      { testName: 'testC', reasoning: 'reason C' },
      { testName: 'testD', reasoning: 'reason D' },
    ]
    const card = buildJenkinsAnalysisCard({ overview: baseOverview, topReviewItems, view: 'v' })
    const text = JSON.stringify(card.elements)
    expect(text).toContain('testA')
    expect(text).toContain('testB')
    expect(text).toContain('testC')
    expect(text).not.toContain('testD')
  })

  it('handles missing optional fields with defaults', () => {
    const card = buildJenkinsAnalysisCard({ overview: {} })
    const text = JSON.stringify(card.elements)
    expect(text).toContain('**CI:** unknown')
    expect(text).toContain('**Images Analyzed:** 0')
    expect(text).toContain('**Real Regressions:** 0')
    expect(card.header.template).toBe('green')
  })
})
