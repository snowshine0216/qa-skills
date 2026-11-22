// HAND-REPORT / REPORT / HAND-*.md → normalized per-TC hand verdicts. Pure.
// A verdict table has an id column (IDs / Ticket / Case) and a result column (Result / Hand /
// Verdict); a class column (Class / Classification / Product vs script / Regression vs …) refines
// a bare FAIL. A table with ids and only a class column ("| TC | Class |") reads the class as the
// verdict. Every data row becomes verdicts, one quarantine entry, or an explicit skip ("out of
// scope"), never nothing. Section-style reports (handSections.mjs) add TCs no table covers.
import { markdownTables } from './markdownTables.mjs'
import { extractTcIds } from '../shared/tcIds.mjs'
import { classVerdict, fallbackReason, normalizeVerdict } from '../areview/verdicts.mjs'
import { extractJiraKeys } from '../shared/jiraKeys.mjs'
import { hasVerdictWords, sectionVerdicts } from './handSections.mjs'

const firstIndex = (header, patterns) => patterns.map((p) => header.findIndex((h) => p.test(h))).find((i) => i >= 0) ?? -1
const NOT_CHECKED = /out of scope|not checked|not run/i

const columnsOf = (header) => {
  const result = firstIndex(header, [/^result\b/, /^hand\b/, /^verdict\b/])
  const classCol = header.findIndex((h, i) => i !== result && /class|product vs script|regression vs|^verdict\b/.test(h))
  return {
    ids: header.map((h, i) => (/(^|\W)(ids?|ticket|case|tc)(\W|$)/.test(h) ? i : -1)).filter((i) => i >= 0),
    result,
    classCol,
    classOnly: result < 0 && classCol >= 0,
    notes: header.findIndex((h) => /notes|what you saw/.test(h)),
  }
}

const isVerdictTable = (cols) => cols.ids.length > 0 && (cols.result >= 0 || cols.classOnly)

const verdictOfRow = (cell, cols) => {
  if (!cols.classOnly) return { normalized: normalizeVerdict(cell(cols.result), cell(cols.classCol)), text: cell(cols.result) }
  const text = cell(cols.classCol)
  return NOT_CHECKED.test(text) ? { skip: true } : { normalized: classVerdict(text), text }
}

const rowOutcome = (row, cols) => {
  const cell = (i) => (i >= 0 ? row.cells[i] ?? '' : '')
  const { skip, normalized, text } = verdictOfRow(cell, cols)
  if (skip) return { skipped: row.line }
  const tcs = [...new Set(cols.ids.flatMap((i) => extractTcIds(cell(i))))]
  if (tcs.length === 0) return { quarantine: { line: row.line, reason: 'NO_TC_ID', text: row.cells.join(' | ').slice(0, 200) } }
  if (!normalized.ok) return { quarantine: { line: row.line, reason: normalized.reason, tc: tcs[0], text: text.slice(0, 200) } }
  const reason = normalized.verdict === 'fallback' ? fallbackReason(text, cell(cols.notes)) : null
  const jiraKeys = extractJiraKeys(row.cells.join(' '))
  return { verdicts: tcs.map((tc) => ({ tc, verdict: normalized.verdict, fallbackReason: reason, line: row.line, jiraKeys })) }
}

const dateOf = (text) =>
  (text.match(/\*\*When:\*\*\s*(\d{4}-\d{2}-\d{2})/) ?? text.match(/^#.*?(\d{4}-\d{2}-\d{2})/m) ?? [])[1] ?? null

export const parseHandReport = (text) => {
  const tables = markdownTables(text).map((t) => ({ ...t, cols: columnsOf(t.header) })).filter((t) => isVerdictTable(t.cols))
  const outcomes = tables.flatMap((t) => t.rows.map((row) => rowOutcome(row, t.cols)))
  const fromTables = outcomes.flatMap((o) => o.verdicts ?? [])
  const covered = new Set([...fromTables.map((v) => v.tc), ...outcomes.filter((o) => o.quarantine?.tc).map((o) => o.quarantine.tc)])
  const fromSections = sectionVerdicts(text).filter((v) => !covered.has(v.tc))
  return {
    date: tables.length || fromSections.length ? dateOf(String(text)) : null,
    tables: tables.length,
    sections: fromSections.length,
    verdictWords: hasVerdictWords(text),
    rows: outcomes.length,
    verdicts: [...fromTables, ...fromSections],
    quarantine: outcomes.filter((o) => o.quarantine).map((o) => o.quarantine),
  }
}
