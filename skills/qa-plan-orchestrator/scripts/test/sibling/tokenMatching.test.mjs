import { describe, it, expect } from 'vitest'
import {
  toTokens,
  containsContiguous,
  countPhraseMatches,
  countSurfaceMatches,
  matchedPhrases,
  matchedDistinctiveOrSurfaceTokens,
  hasGenericOverlap,
} from '../../lib/sibling/tokenMatching.mjs'

describe('toTokens', () => {
  it('tokenizes text and treats null/undefined as empty', () => {
    expect(toTokens('Library Report')).toEqual(['library', 'report'])
    expect(toTokens(undefined)).toEqual([])
  })
})

describe('containsContiguous', () => {
  it('matches an exact contiguous token subsequence', () => {
    expect(containsContiguous(['a', 'b', 'c', 'd'], ['b', 'c'])).toBe(true)
  })
  it('rejects a non-contiguous match', () => {
    expect(containsContiguous(['a', 'b', 'c', 'd'], ['a', 'c'])).toBe(false)
  })
  it('returns false for an empty needle', () => {
    expect(containsContiguous(['a', 'b'], [])).toBe(false)
  })
})

describe('countPhraseMatches / countSurfaceMatches', () => {
  it('counts contiguous phrase matches in field tokens', () => {
    const fieldTokens = toTokens('library report editor')
    expect(countPhraseMatches(['library report'], fieldTokens)).toBe(1)
    expect(countPhraseMatches(['dashboard filter'], fieldTokens)).toBe(0)
  })
  it('counts surface-token matches by tokenizing the surface string itself', () => {
    const fieldTokens = toTokens('library report editor')
    expect(countSurfaceMatches(['library-report'], fieldTokens)).toBe(1)
  })
})

describe('matchedPhrases / matchedDistinctiveOrSurfaceTokens / hasGenericOverlap', () => {
  it('returns the phrases that matched across any field token list', () => {
    const fieldTokenLists = [toTokens('library report editor')]
    expect(matchedPhrases(['library report', 'dashboard filter'], fieldTokenLists)).toEqual(['library report'])
  })
  it('tags distinctive tokens "d:" and surface tokens "s:" in the returned set', () => {
    const profile = { distinctive_tokens: ['editor'], surface_tokens: ['library-report'] }
    const fieldTokenLists = [toTokens('library report editor')]
    const matched = matchedDistinctiveOrSurfaceTokens(profile, fieldTokenLists)
    expect(matched.has('d:editor')).toBe(true)
    expect(matched.has('s:library-report')).toBe(true)
  })
  it('detects generic-token overlap', () => {
    const profile = { generic_tokens: ['report'] }
    expect(hasGenericOverlap(profile, [toTokens('library report')])).toBe(true)
    expect(hasGenericOverlap(profile, [toTokens('library editor')])).toBe(false)
  })
})
