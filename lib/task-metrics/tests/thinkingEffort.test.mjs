import { describe, it, expect } from 'vitest'
import { THINKING_EFFORT, joinEfforts, thinkingEffortOf, withThinkingEffort } from '../thinkingEffort.mjs'

const claude = (params) => JSON.stringify({ type: 'api-request', sessionId: 's', timestamp: '2026-11-27T10:00:00.000Z', params: { model: 'claude-opus-5-5', ...params } })
const codex = (payload) => JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-6.2-sol', ...payload } })
const assistant = JSON.stringify({ type: 'assistant', message: { content: 'effort high' } })

describe('thinkingEffortOf', () => {
  it('reads a Claude Code api-request effort, at params.effort or params.output_config.effort', () => {
    expect(thinkingEffortOf([assistant, claude({ effort: 'high' }), claude({ effort: 'high' })])).toBe('high')
    expect(thinkingEffortOf([claude({ output_config: { effort: 'low' } })])).toBe('low')
  })

  it('reads a Codex turn_context effort, else the collaboration mode reasoning effort', () => {
    expect(thinkingEffortOf([codex({ effort: 'xhigh', collaboration_mode: { settings: { reasoning_effort: 'low' } } })])).toBe('xhigh')
    expect(thinkingEffortOf([codex({ effort: null, collaboration_mode: { settings: { reasoning_effort: 'medium' } } })])).toBe('medium')
  })

  it('joins the distinct levels in first-seen order across Claude and Codex lines', () => {
    const lines = [claude({ effort: 'high' }), codex({ effort: 'xhigh' }), claude({ output_config: { effort: 'high' } }), codex({ effort: 'low' })]
    expect(thinkingEffortOf(lines)).toBe('high/xhigh/low')
  })

  it('skips bad JSON, null values, non-levels, blob lines and other types, returning only the level', () => {
    const lines = [
      '{not json', '', claude({ effort: null }), claude({ effort: 'High' }), claude({ effort: 'a' }), claude({ effort: 'high; rm -rf' }),
      claude({ effort: 7 }), JSON.stringify({ type: 'api-request-blob', params: { effort: 'max' } }),
      JSON.stringify({ type: 'assistant', params: { effort: 'max' } }), codex({ effort: 'toolongvalue' }), null, 42,
    ]
    expect(thinkingEffortOf(lines)).toBe(null)
    expect(thinkingEffortOf([...lines, claude({ effort: 'medium' })])).toBe('medium')
  })

  it('gives null for no lines or no effort', () => {
    expect(thinkingEffortOf([])).toBe(null)
    expect(thinkingEffortOf([assistant])).toBe(null)
    expect(thinkingEffortOf(undefined)).toBe(null)
  })
})

describe('joinEfforts', () => {
  it('merges effort strings into the distinct levels in first-seen order, null when none', () => {
    expect(joinEfforts(['high', null, 'high/xhigh', 'low'])).toBe('high/xhigh/low')
    expect(joinEfforts([null, undefined])).toBe(null)
    expect(joinEfforts([])).toBe(null)
  })
})

describe('THINKING_EFFORT', () => {
  it('matches one level or levels joined by /', () => {
    expect(['high', 'high/xhigh', 'xhigh/low/medium'].every((v) => THINKING_EFFORT.test(v))).toBe(true)
    expect(['', 'High', 'h', 'high/', '/high', 'high//low', 'high xhigh', 'abcdefghijk'].some((v) => THINKING_EFFORT.test(v))).toBe(false)
  })
})

describe('withThinkingEffort', () => {
  const attempt = Object.freeze({ n: 1, kind: 'session' })

  it('returns a new attempt with thinking_effort when the effort is known', () => {
    expect(withThinkingEffort(attempt, 'high/xhigh')).toEqual({ n: 1, kind: 'session', thinking_effort: 'high/xhigh' })
  })

  it('returns the attempt unchanged, with no key, when the effort is unknown or not a level', () => {
    expect(withThinkingEffort(attempt, null)).toBe(attempt)
    expect(withThinkingEffort(attempt, undefined)).toBe(attempt)
    expect(withThinkingEffort(attempt, 'High')).toBe(attempt)
  })
})
