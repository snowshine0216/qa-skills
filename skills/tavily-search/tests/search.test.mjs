import { describe, it, expect } from 'vitest'
import { buildSearchBody, formatResults } from '../scripts/search.mjs'

describe('buildSearchBody', () => {
  it('builds correct body for general topic', () => {
    const body = buildSearchBody({ query: 'AI news', n: 5, searchDepth: 'basic', topic: 'general' })
    expect(body).toMatchObject({ query: 'AI news', max_results: 5, search_depth: 'basic', topic: 'general' })
  })

  it('includes days for news topic', () => {
    const body = buildSearchBody({ query: 'q', n: 3, searchDepth: 'basic', topic: 'news', days: 7 })
    expect(body.days).toBe(7)
  })

  it('excludes days for general topic', () => {
    const body = buildSearchBody({ query: 'q', n: 3, searchDepth: 'basic', topic: 'general', days: 7 })
    expect(body.days).toBeUndefined()
  })

  it('clamps n to max 20', () => {
    const body = buildSearchBody({ query: 'q', n: 999, searchDepth: 'basic', topic: 'general' })
    expect(body.max_results).toBeLessThanOrEqual(20)
  })
})

describe('formatResults', () => {
  it('returns empty string for empty results', () => {
    expect(formatResults({ results: [] }, 5)).toBe('')
  })

  it('limits to n results', () => {
    const results = Array.from({ length: 10 }, (_, i) => ({ title: `T${i}`, url: `u${i}`, content: 'c' }))
    const out = formatResults({ results }, 3)
    expect((out.match(/T\d/g) ?? []).length).toBe(3)
  })
})
