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

describe('markdownToAdf emphasis', () => {
  it('an underscore inside a word is text, not emphasis (snake_case, run-folder paths)', () => {
    const path = 'hand/reporteditor_2026-11-18_wdio-jenkins_Menubar_TC85654/REPRO.md'
    expect(buildParagraphNode(`Evidence: ${path}, report_editor`).content).toEqual([{ type: 'text', text: `Evidence: ${path}, report_editor` }])
  })

  it('_word_ and *word* between non-word characters are still emphasis', () => {
    expect(buildParagraphNode('a _b_ c').content).toEqual([{ type: 'text', text: 'a ' }, { type: 'text', text: 'b', marks: [{ type: 'em' }] }, { type: 'text', text: ' c' }])
    expect(buildParagraphNode('x*y*z').content[1]).toEqual({ type: 'text', text: 'y', marks: [{ type: 'em' }] })
  })
})

describe('markdownToAdf lists', () => {
  const types = (doc) => doc.content.map((node) => node.type)
  const itemTexts = (list) => list.content.map((item) => adfToText({ type: 'doc', content: item.content }))

  it('groups consecutive numbered lines into one ordered list', () => {
    const doc = markdownToAdf('1. Open\n2. Share\n3. Subscribe')
    expect(types(doc)).toEqual(['orderedList'])
    expect(doc.content[0].attrs).toEqual({ order: 1 })
    expect(itemTexts(doc.content[0])).toEqual(['Open', 'Share', 'Subscribe'])
  })

  it('groups consecutive bullet lines into one bullet list', () => {
    const doc = markdownToAdf('- Expected: Snapshot\n- Actual: Email')
    expect(types(doc)).toEqual(['bulletList'])
    expect(doc.content[0].content).toHaveLength(2)
  })

  it('keeps one list across blank lines between items', () => {
    const doc = markdownToAdf('1. Open\n\n2. Share')
    expect(types(doc)).toEqual(['orderedList'])
    expect(doc.content[0].content).toHaveLength(2)
  })

  it('starts a new list after a paragraph or heading', () => {
    const doc = markdownToAdf('1. Open\n\nText\n\n1. Again\n\n## H\n\n- a\n- b')
    expect(types(doc)).toEqual(['orderedList', 'paragraph', 'orderedList', 'heading', 'bulletList'])
  })

  it('does not merge an ordered list into a preceding bullet list', () => {
    const doc = markdownToAdf('- a\n1. b')
    expect(types(doc)).toEqual(['bulletList', 'orderedList'])
  })

  it('keeps the first number of an ordered list as its start', () => {
    const doc = markdownToAdf('3. Third\n4. Fourth')
    expect(doc.content[0].attrs).toEqual({ order: 3 })
    expect(doc.content[0].content).toHaveLength(2)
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
