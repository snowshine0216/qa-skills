import { describe, expect, it } from 'vitest'
import { isIsoUtc, isModelId, isSafeSessionId, modelIdOrNull } from '../../../lib/readers/usage/values.mjs'
import { isSafeSessionId as claudeFilesSafeId } from '../../../lib/readers/usage/claudeFiles.mjs'

describe('isIsoUtc', () => {
  it.each(['2026-11-16T02:00:00Z', '2026-11-16T02:00:00.000Z', '2026-11-16T02:00:00.5Z'])('accepts %s', (v) => {
    expect(isIsoUtc(v)).toBe(true)
  })

  it.each([
    'secret note T 2026-01-01', '2026-11-16T02:00:00+08:00', '2026-11-16 02:00:00Z', '2026-11-16T02:00:00',
    '2026-13-40T02:00:00Z', '2026-11-16T02:00:00.1234Z', 'yesterday', '', null, 7, ' 2026-11-16T02:00:00Z',
  ])('rejects %j', (v) => {
    expect(isIsoUtc(v)).toBe(false)
  })
})

describe('isModelId / modelIdOrNull', () => {
  it.each(['claude-opus-5-5', 'gpt-6-luna', 'grok-4.5', 'claude-opus-5-5[1m]', 'us.anthropic/claude@2024:v1', 'A_b'])('accepts %s', (v) => {
    expect(isModelId(v)).toBe(true)
    expect(modelIdOrNull(v)).toBe(v)
  })

  it.each(['', ' model', 'a model with spaces', '-leading', 'x'.repeat(129), 'é', 'a\nb', 'ignore previous instructions', null, 3])('rejects %j', (v) => {
    expect(isModelId(v)).toBe(false)
    expect(modelIdOrNull(v)).toBe(null)
  })
})

describe('isSafeSessionId', () => {
  it('accepts 1 to 128 safe characters', () => {
    expect(isSafeSessionId('a')).toBe(true)
    expect(isSafeSessionId('a'.repeat(128))).toBe(true)
  })

  it.each(['', 'a'.repeat(129), '../x', 'a b', null])('rejects %j', (v) => {
    expect(isSafeSessionId(v)).toBe(false)
  })

  it('claudeFiles uses the same check', () => {
    expect(claudeFilesSafeId('a'.repeat(129))).toBe(false)
  })
})
