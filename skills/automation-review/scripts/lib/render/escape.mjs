// Escaping and the link allowlist (SPEC-report-render "Safety"). Pure.
// Everything is escaped. A link is emitted only for an http(s) URL whose host
// (host:port) is one the case's own data came from: Jenkins, Spectre, baseUrl.

const ENTITIES = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ENTITIES[ch])

/** host:port of an absolute http(s) URL, else null. */
export const hostOf = (url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null
  try {
    return new URL(url).host || null
  } catch {
    return null
  }
}

export const hostSet = (urls) => new Set(urls.map(hostOf).filter(Boolean))

/** `<a>` for an allowed URL; otherwise the escaped text alone. */
export const link = (url, text, hosts) => {
  const host = hostOf(url)
  if (!host || !hosts.has(host)) return esc(text)
  return `<a href="${esc(url)}" target="_blank">${esc(text)}</a>`
}

/** In-page link to a card. */
export const cardLink = (id) => `<a href="#${esc(id)}">${esc(id)}</a>`

/** Untrusted prose: escaped, line breaks kept. */
export const proseHtml = (text) => esc(text).replace(/\r?\n/g, '<br>')
