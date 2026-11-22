// Consolidated Review Bot page (afternoon-review-*.html / reporteditor-review-*.html) → entries. Pure.
// Layouts changed over time; every one has at least one table with a "Class" or "Classification"
// header (usually first). Columns are found by header name: job (/job/), ids (/test|ids|cases/), view.
import { extractTables, htmlText, withoutNoise } from './htmlTables.mjs'
import { normalizeTriage } from './shapes/common.mjs'
import { extractTcIds } from '../shared/tcIds.mjs'
import { dateFromPath } from './classify.mjs'

const CLASS_HEADER = /^class(ification)?$/i
const NOT_A_VIEW = /summary|pattern|notes|failure|index|class|changed|jobs|cards|handoff|known|assessed/i
const EMPTY = /^[\s—–-]*$/

const triageOf = (classText) => {
  const plain = classText.replace(/\(.*?\)/g, ' ').replace(/\d+\s*items?\s*\(s\)|\d+\s*item\(s\)/gi, ' ')
  return /not\s+assessed/i.test(plain) ? 'not-assessed' : normalizeTriage(plain)
}

const jobOf = (cell) => {
  if (cell === undefined || EMPTY.test(cell)) return { job: null, build: null }
  const match = cell.match(/^([^\s#]+)\s*#\s*(\d+)/)
  return match ? { job: match[1], build: Number(match[2]) } : { job: cell.split(/\s/)[0], build: null }
}

const columns = (headers) => {
  const cls = headers.findIndex((h) => CLASS_HEADER.test(h))
  const find = (re) => headers.findIndex((h, i) => i !== cls && re.test(h))
  return { cls, job: find(/job/i), ids: find(/test|\bids?\b|cases/i), view: find(/^view$/i) }
}

const viewOf = (row, col, heading) => {
  if (col >= 0 && !EMPTY.test(row[col] ?? '')) return row[col]
  if (!heading || NOT_A_VIEW.test(heading)) return null
  return heading.split(/\s+[—–-]\s+/)[0]
}

const rowEntries = (row, cols, heading) => {
  const classText = row[cols.cls] ?? ''
  const triage = triageOf(classText)
  if (!triage) return { entries: [], warnings: [{ reason: 'UNKNOWN_TRIAGE_CLASS', value: classText || null }] }
  const { job, build } = jobOf(cols.job >= 0 ? row[cols.job] : undefined)
  const ids = cols.ids >= 0 ? extractTcIds(row[cols.ids]) : []
  const tcs = ids.length ? ids : job ? [`JOB:${job}`] : []
  const view = viewOf(row, cols.view, heading)
  return { entries: tcs.map((tc) => ({ tc, triage, view, job, build })), warnings: [] }
}

const tableEntries = (table) => {
  const cols = columns(table.headers)
  return table.rows.map((row) => rowEntries(row, cols, table.heading))
}

// First listing of a TC wins; a later listing with another class is a warning.
const dedupe = (entries) =>
  entries.reduce((acc, e) => {
    const first = acc.seen.get(e.tc)
    if (!first) return { ...acc, seen: new Map(acc.seen).set(e.tc, e), out: [...acc.out, e] }
    if (first.triage === e.triage) return acc
    return { ...acc, warnings: [...acc.warnings, { reason: 'DUPLICATE_TC_CONFLICT', value: e.tc, expected: first.triage, actual: e.triage }] }
  }, { seen: new Map(), out: [], warnings: [] })

const numberFirstPattern = (key) => new RegExp(String.raw`(\d+)\s*${key}`, 'i')
const keywordFirstPattern = (key) => new RegExp(String.raw`${key}:?\s*(\d+)`, 'i')

const jobsMatch = (text) =>
  [text.match(/(\d+)\s*(?:total\s+)?jobs?\b/i), text.match(/jobs?:?\s*(\d+)/i)].filter(Boolean).sort((a, b) => a.index - b.index)[0] ?? null

// "Overall 59 jobs Passed 41 …", "59 jobs · 40 passed …", "59jobs 35passed …", "Total jobs: 34 Passed: 19 …".
export const parseCounts = (text) => {
  const jobs = jobsMatch(text)
  if (!jobs) return null
  const window = text.slice(jobs.index, jobs.index + 300)
  const keywordFirst = /passed:\s*\d|jobs?\s+passed\s+\d/i.test(window)
  const pattern = keywordFirst ? keywordFirstPattern : numberFirstPattern
  const value = (key) => { const m = window.match(pattern(key)); return m ? Number(m[1]) : null }
  return { jobs: Number(jobs[1]), passed: value('passed'), failed: value('failed'), notAssessed: value('not\\s+assessed') }
}

const familyOf = (fileName) => (/reporteditor/i.test(fileName) ? 'ReportEditor' : 'Afternoon')

export const parseReviewHtml = (html, { fileName }) => {
  const tables = extractTables(html).filter((t) => t.headers.some((h) => CLASS_HEADER.test(h)))
  if (!tables.length) return { ok: false, reason: 'NO_CLASSIFICATION_TABLE' }
  const results = tables.flatMap(tableEntries)
  const { out, warnings: duplicates } = dedupe(results.flatMap((r) => r.entries))
  const wildcards = out.filter((e) => e.tc.endsWith('_*')).map((e) => ({ reason: 'WILDCARD_TC_ID', value: e.tc }))
  return {
    ok: true,
    date: dateFromPath(fileName),
    family: familyOf(fileName),
    counts: parseCounts(htmlText(withoutNoise(html).slice(0, 200000))),
    entries: out,
    warnings: [...results.flatMap((r) => r.warnings), ...duplicates, ...wildcards],
  }
}
