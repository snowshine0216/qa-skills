import { describe, it, expect } from 'vitest'
import { buildReviewPrompt } from '../lib/reviewPromptBuilder.mjs'

describe('buildReviewPrompt', () => {
  it('includes the rubrics and the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildReviewPrompt({ testPlanText: 'plan', scenarioResults: [], rubrics: ['coverage'] })
    expect(prompt).toMatch(/coverage/)
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
  })
})
