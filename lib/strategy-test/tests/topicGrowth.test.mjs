// lib/strategy-test/tests/topicGrowth.test.mjs
//
// Topic-growth auto-promotion is disabled — see lib/strategy-test/topicGrowth.mjs.
// These tests assert the disabled-by-default contract.
import { describe, it, expect } from 'vitest'
import { countLines, shouldPromoteToFolder, planTopicGrowth } from '../topicGrowth.mjs'

describe('countLines', () => {
  it('counts blank lines and trailing content', () => {
    expect(countLines('a\n\nb')).toBe(3)
    expect(countLines('a\n\nb\n')).toBe(3)
    expect(countLines('')).toBe(0)
  })

  it('treats \r\n as one line separator', () => {
    expect(countLines('a\r\nb\r\n')).toBe(2)
  })
})

describe('shouldPromoteToFolder', () => {
  it('always returns false (auto-promotion disabled)', () => {
    expect(shouldPromoteToFolder({ mergedContent: 'short' })).toBe(false)
    expect(shouldPromoteToFolder({ mergedContent: 'line\n'.repeat(5000) })).toBe(false)
    expect(shouldPromoteToFolder()).toBe(false)
  })
})

describe('planTopicGrowth', () => {
  it('throws TOPIC_GROWTH_DISABLED for any input', () => {
    expect(() => planTopicGrowth({ fragment: 'domain-skills/bi-web/prompt-editor.md' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_GROWTH_DISABLED' }))
    expect(() => planTopicGrowth({ fragment: 'domain-skills/bi-web/README.md' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_GROWTH_DISABLED' }))
  })
})
