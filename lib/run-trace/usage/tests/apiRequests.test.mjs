import { describe, it, expect } from 'vitest'
import { mostUsed, parseApiRequests } from '../apiRequests.mjs'

// Shape copied from a real Claude Code transcript (2026-11-27); prompt-bearing keys are stand-ins.
// effort: undefined (passed explicitly) leaves output_config out.
const request = ({ ts, model = 'claude-opus-5-5', ...rest }) => {
  const effort = 'effort' in rest ? rest.effort : 'high'
  return JSON.stringify({
    type: 'api-request', id: 'r', sessionId: 's', timestamp: ts, requestDigest: 'secret digest', tail: 'secret prompt text',
    params: { model, max_tokens: 64000, thinking: { type: 'adaptive' }, ...(effort === undefined ? {} : { output_config: { effort } }) },
  })
}

describe('parseApiRequests', () => {
  it('keeps ts, model and effort per api-request line, nothing else', () => {
    const lines = [request({ ts: '2026-11-27T08:40:20.509Z' }), request({ ts: '2026-11-27T08:40:30.162Z', effort: 'medium' })]
    expect(parseApiRequests(lines)).toEqual([
      { ts: '2026-11-27T08:40:20.509Z', model: 'claude-opus-5-5', effort: 'high' },
      { ts: '2026-11-27T08:40:30.162Z', model: 'claude-opus-5-5', effort: 'medium' },
    ])
    expect(JSON.stringify(parseApiRequests(lines))).not.toMatch(/secret/)
  })
  it('an absent or non-slug effort is null; a non-model-id model is null', () => {
    const [a, b, c] = parseApiRequests([
      request({ ts: '2026-11-27T08:00:00.000Z', effort: undefined }),
      request({ ts: '2026-11-27T08:00:01.000Z', effort: 'a secret note' }),
      request({ ts: '2026-11-27T08:00:02.000Z', model: 'a secret note' }),
    ])
    expect(a.effort).toBeNull()
    expect(b.effort).toBeNull()
    expect(c).toEqual({ ts: '2026-11-27T08:00:02.000Z', model: null, effort: 'high' })
  })
  it('skips other line types, bad JSON, and lines without a timestamp or params', () => {
    const lines = ['{bad', JSON.stringify({ type: 'assistant', timestamp: 'x', message: {} }),
      JSON.stringify({ type: 'api-request', params: { model: 'm' } }), JSON.stringify({ type: 'api-request', timestamp: '2026-11-27T08:00:00.000Z' })]
    expect(parseApiRequests(lines)).toEqual([])
  })
})

describe('mostUsed', () => {
  it('is the most frequent non-null value', () => {
    expect(mostUsed(['high', 'medium', 'high', null, null, null])).toBe('high')
  })
  it('a tie goes to the value seen first', () => {
    expect(mostUsed(['medium', 'high', 'high', 'medium'])).toBe('medium')
  })
  it('is null when nothing is known', () => {
    expect(mostUsed([])).toBeNull()
    expect(mostUsed([null, undefined])).toBeNull()
  })
})
