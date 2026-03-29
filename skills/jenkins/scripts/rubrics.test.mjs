import { describe, it, expect } from 'vitest'
import {
  DEFAULT_RUBRICS,
  extractPixelCount,
  evaluateImageComparison,
  mergeRubrics,
} from './rubrics.mjs'

describe('DEFAULT_RUBRICS', () => {
  it('has imageComparison section with required fields', () => {
    expect(DEFAULT_RUBRICS.imageComparison).toHaveProperty('maxDiffPixels')
    expect(DEFAULT_RUBRICS.imageComparison).toHaveProperty('maxDriftPercent')
    expect(DEFAULT_RUBRICS.imageComparison).toHaveProperty('pixelCountPatterns')
    expect(DEFAULT_RUBRICS.imageComparison).toHaveProperty('falseAlarmKeywords')
  })

  it('defaults to 100 maxDiffPixels', () => {
    expect(DEFAULT_RUBRICS.imageComparison.maxDiffPixels).toBe(100)
  })
})

describe('extractPixelCount', () => {
  const { pixelCountPatterns } = DEFAULT_RUBRICS.imageComparison

  it('extracts count from "5 pixels differ"', () => {
    expect(extractPixelCount('FAILED: 5 pixels differ', pixelCountPatterns)).toBe(5)
  })

  it('extracts count from "1 pixel differ"', () => {
    expect(extractPixelCount('1 pixel differ', pixelCountPatterns)).toBe(1)
  })

  it('extracts count from "diff: 42 px"', () => {
    expect(extractPixelCount('diff: 42 px', pixelCountPatterns)).toBe(42)
  })

  it('extracts count from "mismatch: 200"', () => {
    expect(extractPixelCount('mismatch: 200', pixelCountPatterns)).toBe(200)
  })

  it('returns null when no pattern matches', () => {
    expect(extractPixelCount('Build failed for unknown reason', pixelCountPatterns)).toBeNull()
  })

  it('is case-insensitive for "Pixels Differ"', () => {
    expect(extractPixelCount('FAILED: 99 Pixels Differ', pixelCountPatterns)).toBe(99)
  })
})

describe('evaluateImageComparison', () => {
  it('returns false_alarm when pixel count is below threshold', () => {
    const failure = {
      testName: 'testLogin',
      consoleLines: ['FAILED: 5 pixels differ'],
      pixelCount: 5,
    }
    const result = evaluateImageComparison(failure, DEFAULT_RUBRICS)
    expect(result.verdict).toBe('false_alarm')
    expect(result.reason).toContain('5')
  })

  it('returns real_failure when pixel count exceeds threshold', () => {
    const failure = {
      testName: 'testDashboard',
      consoleLines: ['FAILED: 500 pixels differ'],
      pixelCount: 500,
    }
    const result = evaluateImageComparison(failure, DEFAULT_RUBRICS)
    expect(result.verdict).toBe('real_failure')
    expect(result.reason).toContain('500')
  })

  it('returns false_alarm for falseAlarmKeyword match', () => {
    const failure = {
      testName: 'testBtn',
      consoleLines: ['anti-aliasing difference detected'],
      pixelCount: null,
    }
    const result = evaluateImageComparison(failure, DEFAULT_RUBRICS)
    expect(result.verdict).toBe('false_alarm')
    expect(result.reason).toContain('anti-aliasing')
  })

  it('returns unknown when no pixel count and no keyword match', () => {
    const failure = {
      testName: 'testFoo',
      consoleLines: ['Something went wrong in comparison'],
      pixelCount: null,
    }
    const result = evaluateImageComparison(failure, DEFAULT_RUBRICS)
    expect(result.verdict).toBe('unknown')
  })

  it('handles exact threshold boundary: maxDiffPixels (100) → real_failure', () => {
    const failure = { testName: 't', consoleLines: [], pixelCount: 100 }
    const result = evaluateImageComparison(failure, DEFAULT_RUBRICS)
    expect(result.verdict).toBe('real_failure')
  })

  it('handles just below threshold (99) → false_alarm', () => {
    const failure = { testName: 't', consoleLines: [], pixelCount: 99 }
    const result = evaluateImageComparison(failure, DEFAULT_RUBRICS)
    expect(result.verdict).toBe('false_alarm')
  })
})

describe('mergeRubrics', () => {
  it('returns base when no overrides', () => {
    const result = mergeRubrics(DEFAULT_RUBRICS, {})
    expect(result.imageComparison.maxDiffPixels).toBe(100)
  })

  it('overrides top-level keys', () => {
    const result = mergeRubrics(DEFAULT_RUBRICS, {
      imageComparison: { ...DEFAULT_RUBRICS.imageComparison, maxDiffPixels: 50 },
    })
    expect(result.imageComparison.maxDiffPixels).toBe(50)
  })

  it('does not mutate base rubrics', () => {
    const base = { imageComparison: { maxDiffPixels: 100 } }
    mergeRubrics(base, { imageComparison: { maxDiffPixels: 200 } })
    expect(base.imageComparison.maxDiffPixels).toBe(100)
  })

  it('preserves nested fields not in overrides when spread correctly', () => {
    const override = { imageComparison: { ...DEFAULT_RUBRICS.imageComparison, maxDiffPixels: 50 } }
    const result = mergeRubrics(DEFAULT_RUBRICS, override)
    expect(result.imageComparison.pixelCountPatterns).toBeDefined()
    expect(result.imageComparison.maxDiffPixels).toBe(50)
  })
})
