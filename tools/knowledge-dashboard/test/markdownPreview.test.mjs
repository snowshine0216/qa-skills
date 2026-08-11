import { describe, expect, it } from 'vitest'
import { renderPreviewContent } from '../lib/markdownPreview.mjs'

describe('renderPreviewContent', () => {
  it('renders Markdown without raw HTML or unsafe links', () => {
    const result = renderPreviewContent({
      path: 'domain/x.md',
      content: '# Safe\n<script>alert(1)</script>\n[j](javascript:alert(1))',
      preview_kind: 'text',
      truncated: false,
    })

    expect(result.rendered_format).toBe('markdown')
    expect(result.rendered_content).toContain('<h1>Safe</h1>')
    expect(result.rendered_content).not.toContain('<script>')
    expect(result.rendered_content).not.toContain('javascript:')
  })

  it('uses an exact-text fallback for non-Markdown text previews', () => {
    const result = renderPreviewContent({ path: 'domain/x.json', content: '{"safe":true}', preview_kind: 'text', truncated: false })

    expect(result).toEqual({ rendered_content: '', rendered_format: 'text', rendered_notice: null })
    expect(Object.isFrozen(result)).toBe(true)
  })

  it('uses a binary fallback when a preview has no text content', () => {
    const result = renderPreviewContent({ path: 'domain/x.png', content: null, preview_kind: 'binary', truncated: false })

    expect(result).toEqual({ rendered_content: '', rendered_format: 'binary', rendered_notice: 'Binary content is not rendered.' })
  })

  it('adds a notice when a Markdown preview is truncated', () => {
    const result = renderPreviewContent({ path: 'domain/x.md', content: '# Partial', preview_kind: 'text', truncated: true })

    expect(result.rendered_notice).toBe('Markdown preview is truncated.')
  })
})
