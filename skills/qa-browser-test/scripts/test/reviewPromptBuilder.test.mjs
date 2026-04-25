import { describe, it, expect } from 'vitest'
import { buildReviewPrompt } from '../lib/reviewPromptBuilder.mjs'

describe('buildReviewPrompt — strategy-test preamble', () => {
  it('embeds the preamble at the top of the prompt', () => {
    const out = buildReviewPrompt({
      testPlanText: '# Test progress\n## Scenarios\n### scenario-01 — X (P1)',
      objectsToCreate: { standalone_files: [], strategy_objects: [] },
      strategyTestRunDir: '/runs/abc',
    })
    expect(out).toContain('Skill({skill:"strategy-test"})')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildReviewPrompt({ testPlanText: 'x' })).toThrow(/strategyTestRunDir/)
  })
})
