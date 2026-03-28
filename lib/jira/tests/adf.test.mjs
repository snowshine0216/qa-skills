import { describe, it, expect } from 'vitest'
import {
  markdownToAdf, buildCommentPayload, normalizeMentions,
  buildMentionNode, buildParagraphNode, adfToText,
} from '../adf.mjs'

describe('markdownToAdf', () => {
  it('returns doc with empty content for empty string', () => {
    const doc = markdownToAdf('')
    expect(doc).toMatchObject({ version: 1, type: 'doc', content: [] })
  })

  it('wraps plain text in paragraph', () => {
    const doc = markdownToAdf('hello')
    expect(doc.content[0].type).toBe('paragraph')
  })

  it('converts heading to heading node', () => {
    const doc = markdownToAdf('# Hello')
    expect(doc.content[0]).toMatchObject({ type: 'heading', attrs: { level: 1 } })
  })
})

describe('buildMentionNode', () => {
  it('returns mention node with id and text', () => {
    expect(buildMentionNode('abc123', 'Alice')).toEqual({
      type: 'mention',
      attrs: { id: 'abc123', text: '@Alice' },
    })
  })
})

describe('normalizeMentions', () => {
  it('defaults missing text to @id', () => {
    expect(normalizeMentions([{ id: 'abc' }])).toEqual([{ id: 'abc', text: '@abc' }])
  })
})

describe('buildCommentPayload', () => {
  it('returns ADF doc with no mention when mentions is empty', () => {
    const doc = buildCommentPayload({ text: 'hi', mentions: [] })
    expect(doc.type).toBe('doc')
  })

  it('includes mention node when mention provided', () => {
    const doc = buildCommentPayload({ text: 'ping you', mentions: [{ id: 'u1', text: 'User' }] })
    const paragraph = doc.content.find(n => n.type === 'paragraph')
    const mention = paragraph?.content?.find(n => n.type === 'mention')
    expect(mention?.attrs?.id).toBe('u1')
  })
})

describe('adfToText', () => {
  it('returns empty string for null/undefined', () => {
    expect(adfToText(null)).toBe('')
    expect(adfToText(undefined)).toBe('')
  })

  it('extracts text from a simple paragraph doc', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello world' }] }] }
    expect(adfToText(doc)).toBe('hello world')
  })

  it('joins multiple paragraphs with newlines', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'first' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'second' }] },
      ],
    }
    expect(adfToText(doc)).toContain('first')
    expect(adfToText(doc)).toContain('second')
  })

  it('extracts text from heading nodes', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'My Heading' }] }],
    }
    expect(adfToText(doc)).toContain('My Heading')
  })

  it('handles text node with no text gracefully', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text' }] }] }
    expect(() => adfToText(doc)).not.toThrow()
  })

  it('handles non-doc ADF node (e.g. inline text)', () => {
    const node = { type: 'text', text: 'inline' }
    expect(adfToText(node)).toBe('inline')
  })
})
