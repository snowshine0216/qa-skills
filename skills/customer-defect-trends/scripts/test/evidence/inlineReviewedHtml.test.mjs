import { describe, expect, it } from 'vitest'
import {
  buildReviewedHtml,
  inlineStylesheets,
  listCssUrls,
  listStylesheetHrefs,
  rewriteCssUrls,
  toFontDataUri,
} from '../../lib/evidence/inlineReviewedHtml.mjs'

const PAGE_HTML = [
  '<!doctype html>',
  '<html>',
  '<head>',
  '  <link rel="stylesheet" href="/theme.css">',
  '  <link rel="stylesheet" href="/metrics.css">',
  '  <link rel="stylesheet" href="/missing.css">',
  '</head>',
  '<body>',
  '  <script type="module" src="/app.js"></script>',
  '</body>',
  '</html>',
].join('\n')

const THEME_CSS = [
  '@font-face {',
  '  src: url("/fonts/foo.woff2") format("woff2");',
  '}',
  'body { background: url("/icons/mark.svg"); }',
].join('\n')

const FONT_BYTES = Buffer.from([0x00, 0x01, 0x02])
const FONT_DATA_URI = 'data:font/woff2;base64,AAEC'

describe('reviewed HTML inlining', () => {
  it('lists stylesheet hrefs in document order', () => {
    const hrefs = listStylesheetHrefs({ html: PAGE_HTML })
    expect(hrefs).toEqual(['/theme.css', '/metrics.css', '/missing.css'])
    expect(Object.isFrozen(hrefs)).toBe(true)
  })

  it('lists css url() targets without rewriting them', () => {
    const urls = listCssUrls({ css: THEME_CSS })
    expect(urls).toEqual(['/fonts/foo.woff2', '/icons/mark.svg'])
    expect(Object.isFrozen(urls)).toBe(true)
  })

  it('encodes woff2 bytes as a font data URI', () => {
    expect(toFontDataUri({ path: '/fonts/foo.woff2', bytes: FONT_BYTES })).toBe(FONT_DATA_URI)
    expect(toFontDataUri({ path: '/fonts/foo.woff2', bytes: new Uint8Array([0x00, 0x01, 0x02]) }))
      .toBe(FONT_DATA_URI)
  })

  it('rewrites mapped font urls and leaves other urls unchanged', () => {
    const css = THEME_CSS
    const assetsByUrl = Object.freeze({ '/fonts/foo.woff2': FONT_DATA_URI })
    expect(rewriteCssUrls({ css, assetsByUrl })).toBe([
      '@font-face {',
      `  src: url("${FONT_DATA_URI}") format("woff2");`,
      '}',
      'body { background: url("/icons/mark.svg"); }',
    ].join('\n'))
    expect(css).toBe(THEME_CSS)
    expect(assetsByUrl).toEqual({ '/fonts/foo.woff2': FONT_DATA_URI })
  })

  it('inlines known stylesheets and leaves unknown links', () => {
    const stylesByHref = Object.freeze({
      '/theme.css': 'body{color:red}',
      '/metrics.css': '.m{display:grid}',
    })
    const html = PAGE_HTML
    const inlined = inlineStylesheets({ html, stylesByHref })
    expect(inlined).toContain('<style data-inlined-from="/theme.css">body{color:red}</style>')
    expect(inlined).toContain('<style data-inlined-from="/metrics.css">.m{display:grid}</style>')
    expect(inlined).toContain('<link rel="stylesheet" href="/missing.css">')
    expect(inlined).not.toContain('<link rel="stylesheet" href="/theme.css">')
    expect(inlined).not.toContain('<link rel="stylesheet" href="/metrics.css">')
    expect(html).toBe(PAGE_HTML)
    expect(stylesByHref).toEqual({
      '/theme.css': 'body{color:red}',
      '/metrics.css': '.m{display:grid}',
    })
  })

  it('inlines CSS and embeds a mapped font as a data URI', () => {
    const html = PAGE_HTML
    const assetsByHref = {
      '/theme.css': THEME_CSS,
      '/fonts/foo.woff2': FONT_BYTES,
    }
    const reviewed = buildReviewedHtml({ html, assetsByHref })
    expect(reviewed).toContain(`<style data-inlined-from="/theme.css">`)
    expect(reviewed).toContain(`url("${FONT_DATA_URI}")`)
    expect(reviewed).not.toContain('<link rel="stylesheet" href="/theme.css">')
    expect(reviewed).not.toContain('url("/fonts/')
    expect(reviewed).toContain('<link rel="stylesheet" href="/metrics.css">')
    expect(reviewed).toContain('<script type="module" src="/app.js"></script>')
    expect(html).toBe(PAGE_HTML)
    expect(assetsByHref['/theme.css']).toBe(THEME_CSS)
  })

  it('leaves an unresolved stylesheet link in place', () => {
    const reviewed = buildReviewedHtml({
      html: PAGE_HTML,
      assetsByHref: { '/theme.css': 'body{color:navy}' },
    })
    expect(reviewed).toContain('<style data-inlined-from="/theme.css">body{color:navy}</style>')
    expect(reviewed).toContain('<link rel="stylesheet" href="/metrics.css">')
    expect(reviewed).toContain('<link rel="stylesheet" href="/missing.css">')
    expect(reviewed).not.toContain('<link rel="stylesheet" href="/theme.css">')
  })
})
