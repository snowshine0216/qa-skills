import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { buildEvidenceCommentHtml } from '../../lib/comment/evidence.mjs'

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/evidence.json'), 'utf8'),
)

describe('buildEvidenceCommentHtml', () => {
  it('assembles the golden evidence shape', () => {
    const html = buildEvidenceCommentHtml(fixture)

    expect(html).toContain(
      'data-user-id="557058:b64c7bdb-467c-45c2-b768-25e219dec3cc"',
    )
    expect(html).toContain(
      'data-user-id="557058:1bb6163b-b0ba-4dfc-8892-544386c08519"',
    )
    expect(html).toContain('>@Mengya Peng</span>')
    expect(html).toContain('>@Wei (Irene) Jiang</span>')
    expect(html).toContain('data-type="panel-success"')
    expect(html).toContain('data-type="status"')
    expect(html).toContain('data-color="green"')
    expect(html).toContain('>Pass</span>')
    expect(html).toContain(
      'href="https://github.com/mstr-kiai/mojojs/pull/10173" data-card-appearance="inline"></a>',
    )
    expect(html).toContain('<p><strong>Verification results</strong></p>')
    expect(html).toContain('<strong>Environment:</strong>')
    expect(html).toContain('validation completed on')
    const body = new JSDOM(`<body>${html}</body>`).window.document.body
    const figure = body.querySelector('figure[data-type="media-single"]')
    const media = figure.firstElementChild
    const caption = figure.nextElementSibling
    expect(figure.children).toHaveLength(1)
    expect(media.dataset.id).toBe('a7c0bdd8-21e4-4eb5-89d2-b7f25cc999c3')
    expect(caption.tagName).toBe('P')
    expect(caption.textContent).toBe('Single-click Skoda — info window scoped to Skoda')
    expect(body.querySelector('figcaption')).toBeNull()
  })

  it('throws when to is missing', () => {
    const { to: _to, ...withoutTo } = fixture
    expect(() => buildEvidenceCommentHtml(withoutTo)).toThrow(/to/i)
  })

  it('renders no greeting or mention when to and cc are empty', () => {
    const html = buildEvidenceCommentHtml({ ...fixture, to: [], cc: [] })
    expect(html).not.toContain('data-type="mention"')
    expect(html).not.toMatch(/Hi\s*,/)
    expect(html.startsWith('<p>validation completed on 2026-10-28.</p>')).toBe(true)
  })

  it('keeps cc mentions without a greeting when to is empty', () => {
    const html = buildEvidenceCommentHtml({ ...fixture, to: [] })
    expect(html).not.toMatch(/Hi\s*,/)
    expect(html).toContain('>@Wei (Irene) Jiang</span>')
    expect(html).not.toContain('>@Mengya Peng</span>')
  })

  it('omits the opening paragraph when to, cc and opening are all empty', () => {
    const html = buildEvidenceCommentHtml({ ...fixture, to: [], cc: [], opening: '' })
    expect(html.startsWith('<div data-type="panel-success"')).toBe(true)
  })

  it('throws when a screenshot is missing collection', () => {
    const screenshot = fixture.screenshots[0]
    const { collection: _collection, ...withoutCollection } = screenshot
    expect(() => buildEvidenceCommentHtml({
      ...fixture,
      screenshots: [withoutCollection],
    })).toThrow(/collection/i)
  })

  it('does not wrap html or body', () => {
    const html = buildEvidenceCommentHtml(fixture)
    expect(html).not.toMatch(/<html\b/i)
    expect(html).not.toMatch(/<body\b/i)
    expect(html).not.toContain('```')
  })
})
