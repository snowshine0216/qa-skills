import { describe, it, expect } from 'vitest'
import { scoreStage1, scoreStage2, buildScoreReasons } from '../../lib/sibling/stageScoring.mjs'

const WEIGHTS_STAGE1 = {
  title_phrase: 10,
  excerpt_phrase: 5,
  title_surface: 3,
  excerpt_surface: 2,
  distinctive_idf_title: 1,
  distinctive_idf_excerpt: 0.5,
  recency_divisor_months: 12,
  recency_max_bonus: 2,
}

const CONFIG = {
  weights: {
    stage1: WEIGHTS_STAGE1,
    stage2: {
      page_body_phrase: 4,
      xmind_phrase: 3,
      distinctive_idf_body: 0.5,
      distinctive_idf_xmind: 0.25,
    },
  },
}

const CATALOG_STATS = { N: 10, idf: new Map(), oldestYYMM: 202401 }

describe('scoreStage1', () => {
  it('scores title/excerpt phrase + surface + distinctive-IDF + recency contributions', () => {
    const profile = { phrases: ['library report'], surface_tokens: [], distinctive_tokens: ['editor'], generic_tokens: [] }
    const candidate = { title: 'Library Report Editor', excerpt: '', recency: 202407 }
    const result = scoreStage1(profile, candidate, CATALOG_STATS, WEIGHTS_STAGE1)
    expect(result.titlePhraseMatches).toBe(1)
    expect(result.score).toBeGreaterThan(10) // phrase weight alone already exceeds 10
  })

  it('returns 0 score for no matches at all', () => {
    const profile = { phrases: [], surface_tokens: [], distinctive_tokens: [], generic_tokens: [] }
    const candidate = { title: 'Unrelated', excerpt: 'Unrelated' }
    const result = scoreStage1(profile, candidate, CATALOG_STATS, WEIGHTS_STAGE1)
    expect(result.score).toBe(0)
  })
})

describe('scoreStage2', () => {
  it('adds page-body and xmind phrase contributions on top of stage1', () => {
    const profile = { phrases: ['library report'], surface_tokens: [], distinctive_tokens: [], generic_tokens: [] }
    const candidate = { title: 'Library Report', excerpt: '', page_body: 'library report details', xmind_texts: [], recency: null }
    const result = scoreStage2(profile, candidate, CATALOG_STATS, CONFIG)
    expect(result.stage2Score).toBeGreaterThan(result.stage1.score)
    expect(result.allFieldTokenLists).toHaveLength(4)
  })
})

describe('buildScoreReasons', () => {
  it('emits a human-readable reason per non-zero match count, in fixed order', () => {
    const reasons = buildScoreReasons({
      titlePhraseMatches: 1,
      excerptPhraseMatches: 0,
      bodyPhraseMatches: 2,
      xmindPhraseMatches: 0,
      titleSurfaceMatches: 1,
      excerptSurfaceMatches: 0,
    })
    expect(reasons).toEqual([
      '1 title phrase match(es)',
      '2 page-body phrase match(es)',
      '1 title surface match(es)',
    ])
  })

  it('returns an empty array when nothing matched', () => {
    expect(buildScoreReasons({})).toEqual([])
  })
})
