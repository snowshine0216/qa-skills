import { describe, it, expect } from 'vitest'
import { markdownToConfluence } from '../markdown.mjs'

describe('markdownToConfluence', () => {
  it('converts h1 heading', () => {
    expect(markdownToConfluence('# Hello')).toContain('<h1>Hello</h1>')
  })

  it('converts bold text', () => {
    expect(markdownToConfluence('**bold**')).toContain('<strong>bold</strong>')
  })

  it('converts fenced code block with language', () => {
    const out = markdownToConfluence('```js\nconst x = 1\n```')
    expect(out).toContain('ac:name="code"')
    expect(out).toContain('ac:value="js"')
  })

  it('is deterministic', () => {
    const input = '# Title\n\n**bold** and `code`'
    expect(markdownToConfluence(input)).toEqual(markdownToConfluence(input))
  })
})
