const STATUS_COLORS = new Set(['neutral', 'purple', 'blue', 'red', 'yellow', 'green'])
const PANEL_TYPES = new Set(['info', 'note', 'warning', 'success', 'error'])
const PANEL_ALIASES = { tip: 'info' }
const SMART_LINK_APPEARANCES = new Set(['inline', 'block', 'embed'])
const BLOCK_TAG = /^\s*<(p|div|table|figure|ul|ol|h[1-6]|blockquote|pre|section)\b/i
const HEX_24 = /^[a-f0-9]{24}$/i
const FILE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const COLON_UUID = /^\d+:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FIGURE_PLACEHOLDERS = new Set(['collection', 'media_id', 'file_id'])

export function htmlEscape(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function isMentionAccountId(id) {
  if (typeof id !== 'string' || id.length === 0) return false
  return HEX_24.test(id) || COLON_UUID.test(id)
}

export function mentionHtml({ id, name }) {
  if (!isMentionAccountId(id)) throw new Error('mention id is missing or invalid')
  const display = String(name ?? '')
  const prefixed = display.startsWith('@') ? display : `@${display}`
  if (prefixed === '@') throw new Error('mention name is empty')
  return `<span data-type="mention" data-user-id="${htmlEscape(id)}">${htmlEscape(prefixed)}</span>`
}

export function statusHtml({ text, color, style = 'bold' }) {
  if (!STATUS_COLORS.has(color)) throw new Error(`unknown status color: ${color}`)
  return `<span data-type="status" data-color="${htmlEscape(color)}" data-status-style="${htmlEscape(style)}">${htmlEscape(text)}</span>`
}

export function panelHtml({ type, innerHtml }) {
  const resolved = PANEL_ALIASES[type] ?? type
  if (!PANEL_TYPES.has(resolved)) throw new Error(`unknown panel type: ${type}`)
  const body = BLOCK_TAG.test(innerHtml ?? '') ? innerHtml : `<p>${innerHtml ?? ''}</p>`
  return `<div data-type="panel-${resolved}">${body}</div>`
}

export function smartLinkHtml({ href, appearance = 'inline' }) {
  if (!/^https?:\/\//i.test(href ?? '')) throw new Error('smart link href must be http(s)')
  if (!SMART_LINK_APPEARANCES.has(appearance)) {
    throw new Error(`unknown smart link appearance: ${appearance}`)
  }
  return `<a href="${htmlEscape(href)}" data-card-appearance="${appearance}"></a>`
}

function tableCellHtml(cell) {
  if (cell && typeof cell === 'object' && Object.hasOwn(cell, 'html')) {
    throw new Error('table cells may not include raw html')
  }
  if (cell == null || typeof cell === 'string' || typeof cell === 'number') {
    return htmlEscape(cell ?? '')
  }
  if (cell.status) return statusHtml(cell.status)
  if (cell.mention) return mentionHtml(cell.mention)
  if (cell.code !== undefined) return `<code>${htmlEscape(cell.code)}</code>`
  if (cell.href) return smartLinkHtml({ href: cell.href, appearance: cell.appearance })
  throw new Error('unknown table cell shape')
}

export function tableHtml({ headers, rows }) {
  const head = `<thead><tr>${(headers ?? []).map((header) => `<th>${htmlEscape(header)}</th>`).join('')}</tr></thead>`
  const body = `<tbody>${(rows ?? []).map(tableRowHtml).join('')}</tbody>`
  return `<table>${head}${body}</table>`
}

function tableRowHtml(row) {
  return `<tr>${(row ?? []).map((cell) => `<td>${tableCellHtml(cell)}</td>`).join('')}</tr>`
}

function normalizeFigureId(id) {
  const trimmed = String(id ?? '').trim()
  if (!trimmed) throw new Error('figure requires id')
  if (!FILE_UUID.test(trimmed)) throw new Error('figure id must be a UUID')
  return trimmed
}

function normalizeFigureCollection(collection) {
  const trimmed = String(collection ?? '').trim()
  if (!trimmed) throw new Error('figure requires collection')
  if (FIGURE_PLACEHOLDERS.has(trimmed.toLowerCase())) {
    throw new Error('figure collection is a placeholder')
  }
  return trimmed
}

export function figureHtml({
  id,
  collection,
  alt,
  caption,
  width = 60,
  layout = 'center',
}) {
  const mediaId = normalizeFigureId(id)
  const mediaCollection = normalizeFigureCollection(collection)
  const captionHtml = caption == null ? '' : `<figcaption>${htmlEscape(caption)}</figcaption>`
  return [
    `<figure data-type="media-single" data-layout="${htmlEscape(layout)}" data-width="${htmlEscape(String(width))}" data-width-type="percentage">`,
    `<div data-type="media" data-media-type="file" data-id="${htmlEscape(mediaId)}" data-collection="${htmlEscape(mediaCollection)}" data-alt="${htmlEscape(alt ?? '')}"></div>`,
    captionHtml,
    '</figure>',
  ].join('')
}
