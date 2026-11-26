// "Summary by classification" table: one row per card, contract class order, the
// Class cell row-spanned across consecutive rows with the same cell text. Pure.
// Not-built / disabled / no-completed-build jobs (no case, no card) follow the NOT
// ASSESSED cards as rows of their own: job linked to the job page, Notes = the reason.
// The columns keep the headers of the old scorecard bot contract; no Grok parser reads them any more.
import { CLASS_ORDER } from '../../../../../lib/qa-review/index.mjs'
import { actionCellHtml } from './actions.mjs'
import { badge, classCellText } from './badge.mjs'
import { caseIndex, jobBucket } from './counts.mjs'
import { cardLink, esc, hostSet, link } from './escape.mjs'

// SPEC-actions F3: Action (the case indicators, render/actions.mjs) after Hand check.
export const SUMMARY_HEADERS = Object.freeze(['Class', 'Job', 'Test IDs', 'Hand check', 'Action', 'Notes'])
const NOT_ASSESSED = 'NOT ASSESSED'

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

const classTd = (cls, knownRef, span) => {
  if (span === 0) return ''
  const attr = span > 1 ? ` rowspan="${span}"` : ''
  return `<td${attr}>${badge(cls, knownRef)}</td>`
}

// Who gave a verdict later than the run's own check (actions/personVerdict.mjs): a person, or a later run's hand check.
const byText = (hand) => {
  if (hand.by === 'person') return ' (reported by a person)'
  return hand.by === 'hand' && hand.run ? ` (hand check of ${hand.run})` : ''
}
const handText = (hand) => `${hand.when} ${hand.verdict}${byText(hand)}`
// This run's hand check (handCheck, re-render after hand-resume) wins over the decide-time result.
const handOf = (kase) => [kase.handCheck, kase.hand].find((h) => h?.verdict && h?.when) ?? null

// `YYYY-MM-DD <verdict>` of the attached hand result (R-HAND window or this run's hand check);
// a multi-TC card names the TC before each result. Empty when no case has one.
export const handCell = (card) => {
  const withHand = card.cases.filter(handOf)
  if (withHand.length === 0) return ''
  if (card.cases.length === 1) return handText(handOf(withHand[0]))
  return withHand.map((c) => `${c.tcId}: ${handText(handOf(c))}`).join('; ')
}

const cardRowHtml = (card, span) => {
  const job = link(card.build.url, `${card.job} #${card.build.number}`, hostSet([card.build.url]))
  const notes = `${esc(card.note)} ${cardLink(card.id)}`.trim()
  return `<tr>${classTd(card.class, card.knownRef, span)}<td>${job}</td><td>${esc(testIds(card))}</td><td>${esc(handCell(card))}</td><td>${actionCellHtml(card)}</td><td>${notes}</td></tr>`
}

const jobRowHtml = (job, span) =>
  `<tr>${classTd(NOT_ASSESSED, null, span)}<td>${link(job.url, job.job, hostSet([job.url]))}</td><td>—</td><td></td><td></td><td>${esc(job.notAssessedReason)}</td></tr>`

/** Jobs counted not assessed for want of a completed build (a reason, no case, no card). */
export const notAssessedJobs = (jobs, cards, cases) => {
  const carded = new Set(cards.map((c) => c.job))
  const index = caseIndex(cases)
  return jobs.filter((j) => j.notAssessedReason && !carded.has(j.job) && jobBucket(j, index) === 'notAssessed')
}

// NOT ASSESSED is the last class in contract order, so job rows close the table.
export const renderSummaryTable = (cards, jobs = []) => {
  const rows = [...summaryRows(cards), ...jobs.map((job) => ({ cell: NOT_ASSESSED, job }))]
  const counts = spans(rows)
  const head = `<tr>${SUMMARY_HEADERS.map((h) => `<th>${h}</th>`).join('')}</tr>`
  const html = rows.map((r, i) => (r.card ? cardRowHtml(r.card, counts[i]) : jobRowHtml(r.job, counts[i])))
  return ['<div class="sumwrap"><table class="sum">', head, ...html, '</table></div>'].join('\n')
}
