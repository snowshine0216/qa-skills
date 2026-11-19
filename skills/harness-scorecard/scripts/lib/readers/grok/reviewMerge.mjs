// Merge consolidated review pages (HTML) with summary-JSON rows. Pure.
// facts.triage = the Review Bot's first call: summary JSON when it lists the TC, else the page.
// facts.finalTriage = the page's class (it may include hand-check flips), else the JSON class.
// A summary-JSON row keeps its id, job, build and spec; a TC only on the page gets its own row.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

const keyOf = (date, tc) => `${date}|${tc}`

const pageRow = (file, e, readAt) => ({
  id: rowId('pipeline-tc', file.date, e.job ?? 'unknown-job', e.tc), lane: 'pipeline-tc', date: file.date,
  project: null, view: e.view ?? null, job: e.job ?? null, model: null,
  facts: {
    tc: e.tc, triage: e.triage, finalTriage: e.triage, hand: null, fallbackReason: null, handTo: null, spec: null, build: e.build ?? null,
    jiraKeys: [], known: false, inSummary: true, triageFrom: 'review-html',
  },
  source: { kind: 'grok-review-html', ref: file.ref, hash: file.hash ?? null, readAt },
})

// First listing of (date, tc) across pages wins (pages arrive sorted by ref).
const pageEntries = (pages) => {
  const map = new Map()
  pages.forEach((file) => file.parsed.entries.forEach((e) => { if (!map.has(keyOf(file.date, e.tc))) map.set(keyOf(file.date, e.tc), { file, e }) }))
  return map
}

// The JSON class is the Review Bot's first call and stays `triage` (what review metrics score).
// Some pages fold hand-check results back in ("hand flips"), so the page class is `finalTriage`.
const overlay = (row, hit) => {
  const finalTriage = hit ? hit.e.triage : row.facts.triage
  const warning = !hit || row.facts.triage === hit.e.triage ? null
    : { ref: hit.file.ref, reason: 'TRIAGE_REVISED_ON_PAGE', detail: row.facts.tc, expected: row.facts.triage, actual: hit.e.triage }
  return { row: { ...row, facts: { ...row.facts, finalTriage, triageFrom: 'summary-json' } }, warning }
}

// summaryRows: Map id → row (from summary JSON). pages: parsed review-html files with a date.
// → { rows: Map id → row, warnings }
export const mergeReviewPages = (summaryRows, pages, readAt) => {
  const entries = pageEntries([...pages].sort((a, b) => a.ref.localeCompare(b.ref)))
  const overlaid = [...summaryRows.values()].map((row) => overlay(row, entries.get(keyOf(row.date, row.facts.tc))))
  const covered = new Set([...summaryRows.values()].map((r) => keyOf(r.date, r.facts.tc)))
  const extra = [...entries.entries()].filter(([key]) => !covered.has(key)).map(([, hit]) => pageRow(hit.file, hit.e, readAt))
  const rows = new Map()
  ;[...overlaid.map((o) => o.row), ...extra].forEach((row) => { if (!rows.has(row.id)) rows.set(row.id, row) })
  return { rows, warnings: overlaid.map((o) => o.warning).filter(Boolean) }
}

export const familyOfRef = (ref, group = '') => (/reporteditor/i.test(`${ref} ${group}`) ? 'ReportEditor' : 'Afternoon')

// Day counts: a page's counts replace summary / Jenkins-view counts of the same date and family.
export const mergeDayCounts = (pageCounts, otherCounts) => {
  const covered = new Set(pageCounts.map((d) => `${d.date}|${d.group}`))
  return [...pageCounts, ...otherCounts.filter((d) => !covered.has(`${d.date}|${familyOfRef(d.ref, d.group)}`))]
    .sort((a, b) => a.date.localeCompare(b.date) || a.group.localeCompare(b.group) || a.ref.localeCompare(b.ref))
}
