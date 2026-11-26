import { describe, it, expect } from 'vitest'
import { firstTimestampOf, subagentTaskOf } from '../transcript.mjs'

const user = (content, timestamp = '2026-11-26T04:00:00.000Z') => JSON.stringify({ type: 'user', timestamp, message: { role: 'user', content } })

describe('subagentTaskOf', () => {
  it('is the text of the first user message', () => {
    const lines = ['not json', JSON.stringify({ type: 'system' }), user('Judge cluster 1; write output_file judgment/c1.json'), user('later')]
    expect(subagentTaskOf(lines)).toBe('Judge cluster 1; write output_file judgment/c1.json')
  })

  it('joins the text parts of an array content', () => {
    expect(subagentTaskOf([user([{ type: 'text', text: 'a' }, { type: 'image' }, { type: 'text', text: 'b' }])])).toBe('a\n\nb')
  })

  it('is null with no user message', () => {
    expect(subagentTaskOf([JSON.stringify({ type: 'assistant' })])).toBeNull()
    expect(subagentTaskOf([])).toBeNull()
  })
})

describe('firstTimestampOf', () => {
  it('is the first valid timestamp, else null', () => {
    expect(firstTimestampOf(['{"type":"x","timestamp":"bad"}', user('a', '2026-11-26T05:00:00.000Z'), user('b', '2026-11-26T06:00:00.000Z')])).toBe('2026-11-26T05:00:00.000Z')
    expect(firstTimestampOf(['nope'])).toBeNull()
  })
})
