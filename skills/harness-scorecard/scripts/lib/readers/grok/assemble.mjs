// Parsed ~/Work/qa-runs files → ledger rows, quarantine, warnings and day counts. Pure.
// Triage is the Review Bot first call (summary JSON, else the review page); finalTriage is the page class.
// Input files: [{ ref, kind, hash, date (resolved), parsed }], already de-duplicated by hash.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { buildFixRows } from './fixRows.mjs'
import { familyOfRef } from '../../metrics/dims.mjs'
import { mergeDayCounts, mergeReviewPages } from './reviewMerge.mjs'

const HAND_WINDOW_DAYS = 3
const days = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
const SOURCE_KIND = { summary: 'grok-summary-json', 'review-html': 'grok-review-html', 'hand-report': 'grok-hand-report' }
const source = (file, readAt) => ({ kind: SOURCE_KIND[file.kind], ref: file.ref, hash: file.hash ?? null, readAt })

const summaryRow = (file, e, readAt) => ({
  id: rowId('pipeline-tc', file.date, e.job ?? 'unknown-job', e.tc), lane: 'pipeline-tc', date: file.date,
  project: null, view: e.view ?? null, job: e.job ?? null, model: null,
  facts: { tc: e.tc, triage: e.triage, hand: null, fallbackReason: null, handTo: e.handTo, spec: e.spec, build: e.build, jiraKeys: [], known: false, inSummary: true },
  source: source(file, readAt),
})

const dated = (files, kind) => files.filter((f) => f.kind === kind && f.date && f.parsed?.ok !== false)

const allSummaryRows = (files, readAt) => dated(files, 'summary').flatMap((f) => f.parsed.entries.map((e) => summaryRow(f, e, readAt)))

// First occurrence of an id wins (files arrive sorted by ref).
const summaryRows = (files, readAt) => {
  const map = new Map()
  allSummaryRows(files, readAt).forEach((row) => { if (!map.has(row.id)) map.set(row.id, row) })
  return map
}

const duplicateWarnings = (files, readAt) => {
  const first = new Map()
  return allSummaryRows(files, readAt).flatMap((row) => {
    const earlier = first.get(row.id)
    if (!earlier) { first.set(row.id, row); return [] }
    return earlier.facts.triage === row.facts.triage ? [] : [{ ref: row.source.ref, reason: 'DUPLICATE_TC_CONFLICT', expected: earlier.facts.triage, actual: row.facts.triage }]
  })
}

const findTriage = (rows, tc, date) =>
  [...rows.values()].filter((r) => r.facts.tc === tc && r.date <= date && days(r.date, date) <= HAND_WINDOW_DAYS)
    .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null

// handAt = the day of the hand report that set the verdict (turnaround.hand-verdict).
const withVerdict = (row, v, handAt) =>
  v.verdict === 'known'
    ? { ...row, facts: { ...row.facts, known: true } }
    : { ...row, facts: { ...row.facts, hand: v.verdict, fallbackReason: v.fallbackReason, handAt, jiraKeys: [...new Set([...row.facts.jiraKeys, ...(v.jiraKeys ?? [])])] } }

const handOnlyRow = (file, v, readAt) => withVerdict({
  id: rowId('pipeline-tc', file.date, 'unknown-job', v.tc), lane: 'pipeline-tc', date: file.date, project: null, view: null, job: null, model: null,
  facts: { tc: v.tc, triage: v.verdict === 'known' ? 'known' : 'unknown', hand: null, fallbackReason: null, handTo: null, spec: null, build: null, jiraKeys: [], known: false, inSummary: false },
  source: source(file, readAt),
}, v, file.date)

const applyHands = (rows, files, readAt) =>
  [...dated(files, 'hand-report')].sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref)).reduce((acc, file) =>
    file.parsed.verdicts.reduce((map, v) => {
      // findTriage also matches earlier hand-only rows, so a second verdict for the same TC updates it.
      const target = findTriage(map, v.tc, file.date)
      const next = target ? withVerdict(target, v, file.date) : handOnlyRow(file, v, readAt)
      return new Map(map).set(next.id, next)
    }, acc), rows)

const TC_DOCS = new Set(['implement', 'push', 'owner-summary'])
const isEmptyHand = (f) => f.kind === 'hand-report' && f.date && f.parsed?.ok !== false && f.parsed.tables === 0 && !f.parsed.sections

// A "HAND" file with no verdict words at all (a plan halt, an addendum) carries no verdicts to lose.
const handNotes = (files) => files.filter((f) => isEmptyHand(f) && f.parsed.verdictWords === false).map((f) => ({ ref: f.ref, reason: 'NO_HAND_VERDICTS' }))

// Every file yields rows or quarantine entries; nothing is dropped silently.
const fileQuarantine = (f) => {
  const whole = (reason) => [{ ref: f.ref, reason, detail: null }]
  if (f.parsed?.ok === false) return whole(f.parsed.reason)
  if (!f.date) return whole('UNDATED')
  if (isEmptyHand(f) && f.parsed.verdictWords !== false) return whole('NO_VERDICT_TABLE')
  if (TC_DOCS.has(f.kind) && (f.parsed.tcs ?? []).length === 0) return whole('NO_TC_ID')
  const inner = [...(f.parsed?.quarantine ?? [])].map((q) => ({ ref: `${f.ref}#L${q.line}`, reason: q.reason, detail: q.tc ?? null }))
  const triage = (f.parsed?.warnings ?? []).filter((w) => w.reason === 'UNKNOWN_TRIAGE_CLASS').map((w) => ({ ref: f.ref, reason: w.reason, detail: w.value }))
  return [...inner, ...triage]
}

const groupOf = (f) => {
  if (f.parsed.view) return f.parsed.view
  const views = [...new Set(f.parsed.entries.map((e) => e.view).filter(Boolean))]
  if (views.length === 1) return views[0]
  return /reporteditor/i.test(f.ref) ? 'ReportEditor' : 'Afternoon'
}

const withCounts = (files, kinds) => files.filter((f) => kinds.includes(f.kind) && f.date && f.parsed?.ok !== false && f.parsed?.counts)

const dayCounts = (files) => mergeDayCounts(
  withCounts(files, ['review-html']).map((f) => ({ date: f.date, group: f.parsed.family, ...f.parsed.counts, ref: f.ref })),
  // Summary and Jenkins-view counts belong to their family (Afternoon / ReportEditor); the view stays as detail.
  withCounts(files, ['summary', 'jenkins-view']).map((f) => ({ date: f.date, group: familyOfRef(f.ref, groupOf(f)), view: groupOf(f), ...f.parsed.counts, ref: f.ref })),
)

// Parser warnings on a page (duplicate listings, wildcard ids) surface as reader warnings.
const pageWarnings = (files) => dated(files, 'review-html').flatMap((f) => (f.parsed.warnings ?? []).filter((w) => w.reason !== 'UNKNOWN_TRIAGE_CLASS').map((w) => ({ ref: f.ref, ...w })))

const byDateThenId = (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)

const mismatchWarnings = (files) =>
  dated(files, 'summary').filter((f) => Number.isInteger(f.parsed.counts?.failed) && f.parsed.entries.length).flatMap((f) => {
    const actual = new Set(f.parsed.entries.filter((e) => e.triage !== 'not-assessed').map((e) => e.job)).size
    return actual === f.parsed.counts.failed ? [] : [{ ref: f.ref, reason: 'DISTINCT_FAILED_JOBS_MISMATCH', expected: f.parsed.counts.failed, actual }]
  })

export const assembleRows = (files, readAt) => {
  const reviewed = mergeReviewPages(summaryRows(files, readAt), dated(files, 'review-html'), readAt)
  const pipeline = [...applyHands(reviewed.rows, files, readAt).values()].sort(byDateThenId)
  return {
    rows: [...pipeline, ...buildFixRows(files, pipeline, readAt)],
    quarantine: files.flatMap(fileQuarantine),
    warnings: [...mismatchWarnings(files), ...handNotes(files), ...duplicateWarnings(files, readAt), ...reviewed.warnings, ...pageWarnings(files)],
    dayCounts: dayCounts(files),
  }
}
