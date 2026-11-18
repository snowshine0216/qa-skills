// New feature test → escapes block (SPEC-stage-3 §6). Pure: ledger rows (corrections applied on read)
// → headline counts, weekly escape recall and missed-at split, weekly counts by code once a codebook
// is signed, the confirmed escape list (a Won't Fix one stays, counted: false) and the codebook line. Every number follows the page's span
// and filters by the defect's created day, except two: candidates waiting (it matches the queue)
// and the codebook count, which tracks every confirmed escape toward a first codebook.
import { CODE_RETIRED, codeBucket, codebookStatus } from '../metrics/codebook.mjs'
import { computeOne } from '../metrics/compute.mjs'
import { ZERO_STEPS, countCodes, countedEscape, effectiveEscapeState, escapeReason, escapeRows, escapesByStepWeekly, isConfirmed, stepOf } from '../metrics/escape.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { weekStart } from '../metrics/week.mjs'
import { defectColumns } from './jiraColumns.mjs'

const COUNTED_STATES = new Set(['ai-found', 'candidate', 'confirmed'])

const day = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null)
const keyOf = (row) => row.id.slice('defect:'.length)
const stateIs = (state) => (row) => effectiveEscapeState(row) === state

const countsOf = (escapes, all) => ({
  candidates: all.filter(stateIs('candidate')).length,
  confirmed: escapes.filter(isConfirmed).length,
  customer: escapes.filter((r) => isConfirmed(r) && r.facts.escapeCustomer === true).length,
  rejected: escapes.filter(stateIs('rejected')).length,
})

const recallFor = (week, rows, options) => {
  const r = computeOne('escape.recall', rows, { ...options, extraPredicate: (row) => weekStart(row.date) === week })
  return { k: r.k, n: r.n, pending: r.pending }
}

// Weeks with any recall unit or confirmed escape, oldest first.
const weeksOf = (escapes) => [...new Set(escapes.filter((r) => COUNTED_STATES.has(effectiveEscapeState(r))).map((r) => weekStart(r.date)))].sort()

const weeklyOf = (escapes, weeks, rows, options) => {
  const byStep = new Map(escapesByStepWeekly(escapes).map((w) => [w.week, w.counts]))
  return weeks.map((week) => ({ week, recall: recallFor(week, rows, options), byStep: { ...ZERO_STEPS, ...byStep.get(week) } }))
}

// The same weeks, confirmed escapes per code (plus code-retired, not-coded); null with no codebook.
const weeklyByCodeOf = (escapes, weeks, codebook) => {
  if (!codebook) return null
  const confirmed = escapes.filter(isConfirmed)
  return weeks.map((week) => ({ week, byCode: countCodes(codebook, confirmed.filter((r) => weekStart(r.date) === week)) }))
}

const isRetired = (codebook, code) => Boolean(codebook && code) && codeBucket(codebook, code) === CODE_RETIRED

const listRow = (codebook) => (row) => ({
  key: keyOf(row), feature: row.facts.escapeFeature ?? null, created: day(row.facts.created) ?? row.date,
  missedAt: stepOf(row), code: row.facts.escapeCode ?? null, codeRetired: isRetired(codebook, row.facts.escapeCode),
  customer: row.facts.escapeCustomer === true, labelInJira: row.facts.escapeLabelInJira === true, reason: escapeReason(row),
  counted: countedEscape(row),
  status: row.facts.status ?? null, ...defectColumns(row),
})
const newestFirst = (a, b) => b.created.localeCompare(a.created) || a.key.localeCompare(b.key)

export const escapeTab = (rows, options) => {
  const all = escapeRows(rows)
  const escapes = all.filter(rowPredicate(options.filter))
  const codebook = options.codebook ?? null
  const weeks = weeksOf(escapes)
  return {
    counts: countsOf(escapes, all),
    weekly: weeklyOf(escapes, weeks, rows, options),
    weeklyByCode: weeklyByCodeOf(escapes, weeks, codebook),
    list: escapes.filter(isConfirmed).map(listRow(codebook)).sort(newestFirst),
    codebook: codebookStatus(codebook, all.filter(isConfirmed).length),
  }
}
