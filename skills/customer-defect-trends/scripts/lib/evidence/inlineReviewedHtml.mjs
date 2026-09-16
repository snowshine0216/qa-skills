function cssUrlPattern() {
  return /url\(\s*(['"]?)([^'")]+)\1\s*\)/g
}

function linkTagPattern() {
  return /<link\b[^>]*>/gi
}

function readStylesheetHref(tag) {
  if (!/\brel\s*=\s*(["']?)stylesheet\1/i.test(tag)) return null
  const href = /\bhref\s*=\s*(["'])([^"']*)\1/i.exec(tag)
  return href ? href[2] : null
}

export function listStylesheetHrefs({ html }) {
  const hrefs = [...String(html).matchAll(linkTagPattern())]
    .map((match) => readStylesheetHref(match[0]))
    .filter((href) => href != null)
  return Object.freeze(hrefs)
}

export function listCssUrls({ css }) {
  return Object.freeze([...String(css).matchAll(cssUrlPattern())].map((match) => match[2]))
}

export function toFontDataUri({ path, bytes }) {
  return `data:font/woff2;base64,${Buffer.from(bytes).toString('base64')}`
}

export function rewriteCssUrls({ css, assetsByUrl }) {
  return String(css).replace(cssUrlPattern(), (full, quote, url) => {
    const mapped = assetsByUrl[url]
    if (mapped == null) return full
    return `url(${quote}${mapped}${quote})`
  })
}

function inlineStylesheetTag({ tag, stylesByHref }) {
  const href = readStylesheetHref(tag)
  if (href == null) return tag
  const css = stylesByHref[href]
  if (typeof css !== 'string') return tag
  return `<style data-inlined-from="${href}">${css}</style>`
}

export function inlineStylesheets({ html, stylesByHref }) {
  return String(html).replace(linkTagPattern(), (tag) => inlineStylesheetTag({ tag, stylesByHref }))
}

function isWoff2FontUrl(url) {
  return url.startsWith('/fonts/') && url.endsWith('.woff2')
}

function isByteSource(value) {
  return value instanceof Uint8Array
}

function fontDataUriEntry({ url, assetsByHref }) {
  if (!isWoff2FontUrl(url)) return []
  const bytes = assetsByHref[url]
  if (!isByteSource(bytes)) return []
  return [[url, toFontDataUri({ path: url, bytes })]]
}

function rewriteFontUrls({ css, assetsByHref }) {
  const assetsByUrl = Object.fromEntries(
    listCssUrls({ css }).flatMap((url) => fontDataUriEntry({ url, assetsByHref })),
  )
  return rewriteCssUrls({ css, assetsByUrl })
}

function inlinedCssEntry({ href, assetsByHref }) {
  const css = assetsByHref[href]
  if (typeof css !== 'string') return []
  return [[href, rewriteFontUrls({ css, assetsByHref })]]
}

export function buildReviewedHtml({ html, assetsByHref }) {
  const stylesByHref = Object.fromEntries(
    listStylesheetHrefs({ html }).flatMap((href) => inlinedCssEntry({ href, assetsByHref })),
  )
  return inlineStylesheets({ html, stylesByHref })
}
