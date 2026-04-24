// lib/strategy-test/tests/topicGrowth.test.mjs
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
  it('returns false for small files', () => {
    const small = 'abc\n'.repeat(50)
    expect(shouldPromoteToFolder({ mergedContent: small })).toBe(false)
  })

  it('returns true when the merged content has >= 200 lines', () => {
    const big = 'line\n'.repeat(200)
    expect(shouldPromoteToFolder({ mergedContent: big })).toBe(true)
  })
})

describe('planTopicGrowth', () => {
  it('produces the folder layout plan for a flat topic', () => {
    expect(planTopicGrowth({ fragment: 'domain-skills/bi-web/prompt-editor.md' })).toEqual({
      sourceFragment: 'domain-skills/bi-web/prompt-editor.md',
      newFolderFragment: 'domain-skills/bi-web/prompt-editor/',
      newReadmeFragment: 'domain-skills/bi-web/prompt-editor/README.md',
      removeSource: true,
    })
  })

  it('rejects a README.md target', () => {
    expect(() => planTopicGrowth({ fragment: 'domain-skills/bi-web/README.md' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_GROWTH_INVALID' }))
  })

  it('rejects a folder-style path', () => {
    expect(() => planTopicGrowth({ fragment: 'domain-skills/bi-web/' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_GROWTH_INVALID' }))
  })
})
