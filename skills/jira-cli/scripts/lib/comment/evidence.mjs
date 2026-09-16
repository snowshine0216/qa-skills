import {
  figureHtml,
  htmlEscape,
  mentionHtml,
  panelHtml,
  smartLinkHtml,
  statusHtml,
  tableHtml,
} from './html.mjs'
import { assertSafeCommentText } from './secrets.mjs'

function greetingHtml({ to, cc, opening }) {
  const toHtml = to.map((person) => mentionHtml(person)).join(' ')
  const ccList = cc ?? []
  const ccHtml = ccList.length === 0
    ? ''
    : ` cc ${ccList.map((person) => mentionHtml(person)).join(' ')}`
  return `<p>Hi ${toHtml}, ${htmlEscape(opening ?? '')}${ccHtml}</p>`
}

function verdictPanelHtml(verdict) {
  if (!verdict) throw new Error('verdict is required')
  const inner = `<p><strong>Result:</strong> ${statusHtml(verdict.status)} ${htmlEscape(verdict.summary ?? '')}</p>`
  return panelHtml({ type: verdict.tone, innerHtml: inner })
}

function renderPart(part) {
  if (part.type === 'text') return htmlEscape(part.text ?? '')
  if (part.type === 'strong') return `<strong>${htmlEscape(part.text ?? '')}</strong>`
  if (part.type === 'code') return `<code>${htmlEscape(part.text ?? '')}</code>`
  if (part.type === 'smartLink') {
    return smartLinkHtml({ href: part.href, appearance: part.appearance })
  }
  if (part.type === 'mention') return mentionHtml(part)
  if (part.type === 'status') return statusHtml(part)
  if (part.type === 'br') return '<br>'
  throw new Error(`unknown context part type: ${part.type}`)
}

function renderParagraph(parts) {
  return `<p>${(parts ?? []).map(renderPart).join('')}</p>`
}

function renderTableSection({ heading, headers, rows }) {
  return [
    `<p><strong>${htmlEscape(heading ?? '')}</strong></p>`,
    tableHtml({ headers, rows }),
  ]
}

function partScanTexts(part) {
  if (part.type === 'text' || part.type === 'strong' || part.type === 'code') {
    return [part.text]
  }
  return []
}

function collectScanTexts({ opening, verdict, contextParagraphs, screenshots, html }) {
  const contextTexts = (contextParagraphs ?? []).flatMap((parts) =>
    (parts ?? []).flatMap(partScanTexts),
  )
  return [
    opening,
    verdict?.summary,
    ...(screenshots ?? []).map((shot) => shot.caption),
    ...contextTexts,
    html,
  ].filter((value) => typeof value === 'string')
}

export function buildEvidenceCommentHtml({
  to,
  cc = [],
  opening,
  verdict,
  contextParagraphs = [],
  tables = [],
  screenshots = [],
}) {
  if (!Array.isArray(to) || to.length === 0) {
    throw new Error('to must contain at least one mention')
  }
  if (!verdict) throw new Error('verdict is required')
  const html = [
    greetingHtml({ to, cc, opening }),
    verdictPanelHtml(verdict),
    ...contextParagraphs.map(renderParagraph),
    ...tables.flatMap(renderTableSection),
    ...screenshots.map(figureHtml),
  ].join('')
  for (const text of collectScanTexts({
    opening, verdict, contextParagraphs, screenshots, html,
  })) {
    assertSafeCommentText(text)
  }
  return html
}
