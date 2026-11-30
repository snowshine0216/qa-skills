import { describe, expect, it } from 'vitest'
import { sessionModelOf } from '../sessionModel.mjs'

const codex = (model) => JSON.stringify({ type: 'turn_context', payload: { model, effort: 'high' } })
const claude = (model) => JSON.stringify({ type: 'assistant', message: { model, content: 'x', usage: { input_tokens: 1 } } })

describe('sessionModelOf', () => {
  it('reads the Codex turn_context model', () => {
    expect(sessionModelOf([codex('gpt-6.2-sol'), codex('gpt-6.2-sol')])).toBe('gpt-6.2-sol')
  })

  it('reads the Claude assistant message model, skipping <synthetic>', () => {
    expect(sessionModelOf([claude('<synthetic>'), claude('claude-opus-5-5')])).toBe('claude-opus-5-5')
  })

  it('picks the most-seen model, ties to the first seen', () => {
    expect(sessionModelOf([codex('gpt-5.6-sol'), codex('gpt-6.2-sol'), codex('gpt-6.2-sol')])).toBe('gpt-6.2-sol')
    expect(sessionModelOf([claude('claude-sonnet-5-5'), claude('claude-opus-5-5')])).toBe('claude-sonnet-5-5')
  })

  it('returns null for no lines, bad JSON, other types and non-model ids', () => {
    expect(sessionModelOf([])).toBe(null)
    expect(sessionModelOf(['{bad', '', null, JSON.stringify({ type: 'user', message: { model: 'x' } }), codex('has space; rm')])).toBe(null)
    expect(sessionModelOf(undefined)).toBe(null)
  })
})
