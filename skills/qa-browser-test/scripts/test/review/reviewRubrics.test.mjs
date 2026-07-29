import { describe, it, expect } from 'vitest'
import { buildRubrics, scoreReview, formatReviewPrompt, parseReviewResult, buildRewriteFeedback } from '../../lib/review/reviewRubrics.mjs'

describe('reviewRubrics', () => {
  describe('buildRubrics', () => {
    it('returns 8 rubrics', () => {
      const rubrics = buildRubrics()
      expect(rubrics).toHaveLength(8)
    })

    it('includes env_slot_specificity (multi-env enforcement)', () => {
      const rubrics = buildRubrics()
      expect(rubrics.map(r => r.id)).toContain('env_slot_specificity')
    })

    it('weights sum to 100', () => {
      const rubrics = buildRubrics()
      const total = rubrics.reduce((sum, r) => sum + r.weight, 0)
      expect(total).toBe(100)
    })

    // Task 5 (ADR 0024 decision 10): structural completeness moved to the deterministic,
    // non-waivable coverageValidator gate. The LLM reviewer no longer scores it — it
    // scores only qualitative execution/projection quality instead.
    it('does not include coverage_completeness (replaced by the deterministic gate)', () => {
      const rubrics = buildRubrics()
      expect(rubrics.map(r => r.id)).not.toContain('coverage_completeness')
    })

    it('includes iteration_execution_quality (qualitative-only)', () => {
      const rubrics = buildRubrics()
      expect(rubrics.map(r => r.id)).toContain('iteration_execution_quality')
    })

    it('includes mode_projection_quality (qualitative-only)', () => {
      const rubrics = buildRubrics()
      expect(rubrics.map(r => r.id)).toContain('mode_projection_quality')
    })

    it('each rubric has id, name, weight, description', () => {
      const rubrics = buildRubrics()
      for (const r of rubrics) {
        expect(r).toHaveProperty('id')
        expect(r).toHaveProperty('name')
        expect(r).toHaveProperty('weight')
        expect(r).toHaveProperty('description')
        expect(typeof r.weight).toBe('number')
      }
    })
  })

  describe('scoreReview', () => {
    it('computes weighted average for perfect scores', () => {
      const rubrics = buildRubrics()
      const scores = Object.fromEntries(rubrics.map((r) => [r.id, 10]))
      const result = scoreReview(scores)
      expect(result.score).toBe(10)
      expect(result.verdict).toBe('PASS')
    })

    it('returns FAIL for low scores', () => {
      const rubrics = buildRubrics()
      const scores = Object.fromEntries(rubrics.map((r) => [r.id, 3]))
      const result = scoreReview(scores)
      expect(result.score).toBe(3)
      expect(result.verdict).toBe('FAIL')
    })

    it('returns PASS at exactly 7', () => {
      const rubrics = buildRubrics()
      const scores = Object.fromEntries(rubrics.map((r) => [r.id, 7]))
      const result = scoreReview(scores)
      expect(result.score).toBe(7)
      expect(result.verdict).toBe('PASS')
    })

    it('returns FAIL at 6.9', () => {
      // All criteria at 6 (< 7) — uniform score, regardless of weight distribution.
      const rubrics = buildRubrics()
      const scores = Object.fromEntries(rubrics.map((r) => [r.id, 6]))
      const result = scoreReview(scores)
      expect(result.verdict).toBe('FAIL')
    })

    it('defaults missing criterion scores to 0', () => {
      const result = scoreReview({})
      expect(result.score).toBe(0)
      expect(result.verdict).toBe('FAIL')
    })

    it('includes per-criterion breakdown', () => {
      const rubrics = buildRubrics()
      const scores = Object.fromEntries(rubrics.map((r) => [r.id, 8]))
      const result = scoreReview(scores)
      expect(result.breakdown).toHaveLength(8)
      for (const entry of result.breakdown) {
        expect(entry).toHaveProperty('id')
        expect(entry).toHaveProperty('score')
        expect(entry).toHaveProperty('weighted')
      }
    })
  })

  describe('formatReviewPrompt', () => {
    it('includes rubric table in output', () => {
      const rubrics = buildRubrics()
      const testPlan = '# Test Plan\n\nSome content here'
      const prompt = formatReviewPrompt(rubrics, testPlan)
      expect(prompt).toContain('Iteration execution quality')
      expect(prompt).toContain('Mode projection quality')
      expect(prompt).toContain('Some content here')
      expect(prompt).toContain('PASS')
      expect(prompt).toContain('FAIL')
    })

    it('includes scoring instructions', () => {
      const rubrics = buildRubrics()
      const prompt = formatReviewPrompt(rubrics, 'plan text')
      expect(prompt).toContain('0-10')
      expect(prompt).toContain('>= 7')
    })

    it('includes prerequisite inventory when provided', () => {
      const rubrics = buildRubrics()
      const objectsToCreate = {
        standalone_files: [{ name: 'test_5values.txt', target_path: 'test-data/test_5values.txt' }],
        strategy_objects: [{ name: 'Dashboard-1', object_type: 'dashboard' }],
      }
      const prompt = formatReviewPrompt(rubrics, 'plan text', objectsToCreate)
      expect(prompt).toContain('Dependency Reference')
      expect(prompt).toContain('test_5values.txt')
      expect(prompt).toContain('Dashboard-1')
    })

    it('excludes prerequisite section when inventory is null', () => {
      const rubrics = buildRubrics()
      const prompt = formatReviewPrompt(rubrics, 'plan text', null)
      expect(prompt).not.toContain('Dependency Reference')
    })

    it('excludes prerequisite section when inventory has zero total', () => {
      const rubrics = buildRubrics()
      const objectsToCreate = { standalone_files: [], strategy_objects: [] }
      const prompt = formatReviewPrompt(rubrics, 'plan text', objectsToCreate)
      expect(prompt).not.toContain('Dependency Reference')
    })

    it('object_inventory rubric mentions prerequisites', () => {
      const rubrics = buildRubrics()
      const objectInventory = rubrics.find((r) => r.id === 'object_inventory')
      expect(objectInventory.description).toContain('prerequisites')
    })
  })

  describe('parseReviewResult', () => {
    it('extracts scores from markdown with json block', () => {
      const markdown = `# Review Result

Some preamble text.

\`\`\`json
{
  "scores": {
    "coverage_completeness": 8,
    "skip_justification": 7,
    "object_inventory": 9,
    "step_specificity": 6,
    "dependency_ordering": 8,
    "environment_accuracy": 7
  },
  "findings": {
    "coverage_completeness": "Good coverage",
    "skip_justification": "Adequate",
    "object_inventory": "Complete",
    "step_specificity": "Needs more detail",
    "dependency_ordering": "Correct",
    "environment_accuracy": "Matches"
  }
}
\`\`\`

Final thoughts here.`
      const result = parseReviewResult(markdown)
      expect(result).not.toBeNull()
      expect(result.scores.coverage_completeness).toBe(8)
      expect(result.scores.step_specificity).toBe(6)
      expect(result.findings.coverage_completeness).toBe('Good coverage')
      expect(result.rawScore).toBeGreaterThan(0)
      expect(typeof result.verdict).toBe('string')
    })

    it('extracts scores from raw JSON object without code fences', () => {
      const markdown = `Review output:
{
  "scores": {
    "coverage_completeness": 5,
    "skip_justification": 4,
    "object_inventory": 6,
    "step_specificity": 3,
    "dependency_ordering": 7,
    "environment_accuracy": 5
  },
  "findings": {
    "coverage_completeness": "Missing 3 scenarios",
    "skip_justification": "No justification given",
    "object_inventory": "Partial",
    "step_specificity": "Too vague",
    "dependency_ordering": "OK",
    "environment_accuracy": "Wrong URL"
  }
}`
      const result = parseReviewResult(markdown)
      expect(result).not.toBeNull()
      expect(result.scores.coverage_completeness).toBe(5)
      expect(result.verdict).toBe('FAIL')
    })

    it('returns null for invalid markdown without scores', () => {
      const markdown = `# Review
This is just text with no JSON scores at all.
The test plan looks good overall.`
      const result = parseReviewResult(markdown)
      expect(result).toBeNull()
    })

    it('returns null for empty input', () => {
      expect(parseReviewResult('')).toBeNull()
      expect(parseReviewResult(null)).toBeNull()
      expect(parseReviewResult(undefined)).toBeNull()
    })

    it('computes correct verdict from scores', () => {
      const markdown = `\`\`\`json
{
  "scores": {
    "iteration_execution_quality": 10,
    "mode_projection_quality": 10,
    "skip_justification": 10,
    "object_inventory": 10,
    "step_specificity": 10,
    "dependency_ordering": 10,
    "environment_accuracy": 10,
    "env_slot_specificity": 10
  },
  "findings": {}
}
\`\`\``
      const result = parseReviewResult(markdown)
      expect(result.verdict).toBe('PASS')
      expect(result.rawScore).toBe(10)
    })
  })

  describe('buildRewriteFeedback', () => {
    it('includes only failing criteria (score < 7)', () => {
      const reviewResult = {
        scores: {
          coverage_completeness: 8,
          skip_justification: 5,
          object_inventory: 9,
          step_specificity: 4,
          dependency_ordering: 8,
          environment_accuracy: 6,
        },
        findings: {
          coverage_completeness: 'Good coverage',
          skip_justification: 'Missing justifications for 3 skipped scenarios',
          object_inventory: 'Complete',
          step_specificity: 'Steps too vague, no selector hints',
          dependency_ordering: 'Correct',
          environment_accuracy: 'URL path incorrect for 2 scenarios',
        },
        rawScore: 6.5,
        verdict: 'FAIL',
      }
      const feedback = buildRewriteFeedback(reviewResult)
      expect(feedback).toContain('skip_justification')
      expect(feedback).toContain('step_specificity')
      expect(feedback).toContain('environment_accuracy')
      expect(feedback).not.toContain('coverage_completeness')
      expect(feedback).not.toContain('object_inventory')
      expect(feedback).not.toContain('dependency_ordering')
      expect(feedback).toContain('Missing justifications')
      expect(feedback).toContain('Steps too vague')
    })

    it('includes overall score in feedback', () => {
      const reviewResult = {
        scores: { coverage_completeness: 5 },
        findings: { coverage_completeness: 'Incomplete' },
        rawScore: 5.0,
        verdict: 'FAIL',
      }
      const feedback = buildRewriteFeedback(reviewResult)
      expect(feedback).toContain('5')
    })
  })
})

describe('reviewRubrics — formatReviewPrompt', () => {
  it('describes env_slot_specificity in the rubric table', () => {
    const prompt = formatReviewPrompt(buildRubrics(), 'plan', null, '')
    expect(prompt).toContain('env_slot_specificity')
    expect(prompt).toContain('Environment Pool')
  })

  it('injects preamble content at the top when provided', () => {
    const preamble = '## Preflight (do this first)\n\n1. Read `skills/strategy-test/SKILL.md`.'
    const prompt = formatReviewPrompt(buildRubrics(), 'plan', null, preamble)
    expect(prompt).toContain('Read `skills/strategy-test/SKILL.md`')
    expect(prompt).not.toContain('WIKI_INJECTED')
  })

  it('no preamble content when empty string passed', () => {
    const prompt = formatReviewPrompt(buildRubrics(), 'plan', null, '')
    expect(prompt).not.toContain('WIKI_INJECTED')
  })
})
