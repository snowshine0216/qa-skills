// "Summary by classification" table: one row per card, contract class order, the
// Class cell row-spanned across consecutive rows with the same cell text. Pure.
// The columns are the scorecard bot contract (its parser finds them by header).
import { CLASS_ORDER } from '../../../../../lib/qa-review/index.mjs'
import { badge, classCellText } from './badge.mjs'
import { cardLink, esc, hostSet, link } from './escape.mjs'

export const SUMMARY_HEADERS = Object.freeze(['Class', 'Job', 'Test IDs', 'Hand check', 'Notes'])

const cardNumber = (card) => Number(card.id.slice(1))

export const summaryRows = (cards) =>
  cards
    .toSorted((a, b) => CLASS_ORDER[a.class] - CLASS_ORDER[b.class] || cardNumber(a) - cardNumber(b))
    .map((card) => ({ cell: classCellText(card.class, card.knownRef), card }))

// Rows sharing a cell with the row before them get no Class cell.
const spans = (rows) =>
  rows.map((row, i) => {
    if (i > 0 && rows[i - 1].cell === row.cell) return 0
    const next = rows.slice(i).findIndex((r) => r.cell !== row.cell)
    return next < 0 ? rows.length - i : next
  })

const testIds = (card) => (card.jobLevel ? '—' : card.cases.map((c) => c.tcId).join(', '))

const classTd = (card, span) => {
  if (span === 0) return ''
  const attr = span > 1 ? ` rowspan="${span}"` : ''
  return `<td${attr}>${badge(card.class, card.knownRef)}</td>`
}

const rowHtml = (card, span) => {
  const job = link(card.build.url, `${card.job} #${card.build.number}`, hostSet([card.build.url]))
  const notes = `${esc(card.note)} ${cardLink(card.id)}`.trim()
  // Hand check stays empty until the hand-check re-render (L8) adds `hand` facts.
  return `<tr>${classTd(card, span)}<td>${job}</td><td>${esc(testIds(card))}</td><td></td><td>${notes}</td></tr>`
}

export const renderSummaryTable = (cards) => {
  const rows = summaryRows(cards)
  const counts = spans(rows)
  const head = `<tr>${SUMMARY_HEADERS.map((h) => `<th>${h}</th>`).join('')}</tr>`
  return ['<div class="sumwrap"><table class="sum">', head, ...rows.map((r, i) => rowHtml(r.card, counts[i])), '</table></div>'].join('\n')
}
