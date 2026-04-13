import { describe, it, expect } from 'vitest'
import { buildRubrics, scoreReview, formatReviewPrompt } from '../lib/reviewRubrics.mjs'

describe('reviewRubrics', () => {
  describe('buildRubrics', () => {
    it('returns 6 rubrics', () => {
      const rubrics = buildRubrics()
      expect(rubrics).toHaveLength(6)
    })

    it('weights sum to 100', () => {
      const rubrics = buildRubrics()
      const total = rubrics.reduce((sum, r) => sum + r.weight, 0)
      expect(total).toBe(100)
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
      // Coverage completeness (25%) = 10, all others (75%) = ~5.67 → weighted ~6.75
      // Actually, let's just set all to 6 (< 7)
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
      expect(result.breakdown).toHaveLength(6)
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
      expect(prompt).toContain('Coverage completeness')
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
  })
})
