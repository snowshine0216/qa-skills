import { describe, it, expect } from 'vitest'
import { estimateTokensFromText } from '../tokenEstimator.mjs'

describe('estimateTokensFromText', () => {
  it('returns zeros for empty input', () => {
    expect(estimateTokensFromText('')).toEqual({
      input: 0, output: 0, cache_read: 0, cache_creation: 0,
    })
  })

  it('default role="output" populates only output tokens', () => {
    expect(estimateTokensFromText('abcd')).toEqual({
      input: 0, output: 1, cache_read: 0, cache_creation: 0,
    })
  })

  it('role="input" populates only input tokens', () => {
    expect(estimateTokensFromText('abcd', { role: 'input' })).toEqual({
      input: 1, output: 0, cache_read: 0, cache_creation: 0,
    })
  })

  it('rounds chars/4 to the nearest integer', () => {
    // 10 chars ÷ 4 = 2.5 → rounds to 3
    expect(estimateTokensFromText('abcdefghij').output).toBe(3)
  })

  it('tolerates non-string input', () => {
    expect(estimateTokensFromText(null).output).toBe(0)
    expect(estimateTokensFromText(undefined).output).toBe(0)
  })

  it('handles unicode by counting JS string length (best-effort)', () => {
    // 4 CJK chars → 4 JS chars → 1 token
    expect(estimateTokensFromText('你好世界').output).toBe(1)
  })
})
