import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '../markdownRenderer.mjs'

describe('safe deterministic Markdown rendering', () => {
  it('renders headings, tables, fences, and nested lists', () => {
    const source = '# Plan\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = 1\n```\n\n- outer\n  - inner\n'
    const html = renderMarkdown(source)
    expect(html).toContain('<h1>Plan</h1>')
    expect(html).toContain('<table>')
    expect(html).toContain('<code class="language-js">')
    expect(html.match(/<ul>/g)).toHaveLength(2)
    expect(renderMarkdown(source)).toBe(html)
  })

  it('escapes raw HTML and never creates script or event-handler nodes', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n<img src=x onerror=alert(2)>')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;script&gt;')
  })

  it.each(['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd'])
  ('leaves a blocked %s destination inert', (destination) => {
    const html = renderMarkdown(`[unsafe](${destination})`)
    expect(html).not.toContain('href=')
    expect(html).not.toContain('<a ')
  })

  it('keeps relative artifact links clickable without enabling linkification', () => {
    const html = renderMarkdown('[evidence](context/evidence.md)\n\nhttps://example.invalid/plain')
    expect(html).toContain('href="context/evidence.md"')
    expect(html).not.toContain('href="https://example.invalid/plain"')
  })

  it('treats a malformed table as readable text without throwing', () => {
    expect(() => renderMarkdown('| missing | delimiter\n| row |')).not.toThrow()
    expect(renderMarkdown('| missing | delimiter\n| row |')).toContain('missing')
  })
})
