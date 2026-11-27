// The backfill records next to the T0 snapshot (`status --json` before the backfill, design-backfill.md). Pure.
// Compared, warn level only (T0_DIFFERS; the snapshot predates later ledger rows, so the current-ledger
// reconciliation is the hard gate): plan + run + author records = cost.total:new-feature-test, fix-jobs records =
// cost.total:automation-fix, within SUM_TOLERANCE plus whatever the skills' transcript differences already explain.
// Records-only amounts (no ledger session) are not in T0 and stay out. The per-skill cost.per-run spend figures are
// shown with their state as a note: they count settled runs only. laterSessions: the sessions with a usage row
// written after the snapshot day (asOf), the likely reason for a difference.
import { SUM_TOLERANCE } from '../../../../../lib/task-metrics/schema.mjs'

export const T0_TOTALS = Object.freeze([
  Object.freeze({ metricId: 'cost.total:new-feature-test', skills: Object.freeze(['qa-test-plan', 'qa-test-run', 'qa-wdio-author']) }),
  Object.freeze({ metricId: 'cost.total:automation-fix', skills: Object.freeze(['qa-wdio-fix-jobs']) }),
])

export const T0_COLUMNS = Object.freeze({
  'qa-test-plan': 'cost.per-run:plan', 'qa-test-run': 'cost.per-run:run', 'qa-wdio-author': 'cost.per-run:author',
  'qa-wdio-fix-jobs': 'cost.per-run:fixdirect', 'defect-verify': 'cost.per-run:verify',
})

const sum = (values) => values.reduce((a, b) => a + b, 0)
const resultOf = (status, metricId) => (status?.results ?? []).find((r) => r?.metricId === metricId) ?? null
const noteOf = (result) => [result.state, (result.reasons ?? []).join(', ') || result.reason].filter(Boolean).join(': ')
const finiteOrNull = (v) => (Number.isFinite(v) ? v : null)

const columnOf = (status, metricId) => {
  const result = resultOf(status, metricId)
  if (!result) return { metricId, value: null, note: 'not in the T0 snapshot' }
  return { metricId, value: finiteOrNull(result.spendUsd), note: noteOf(result) }
}

const totalOf = (status, skillRows) => ({ metricId, skills }) => {
  const rows = skills.map((skill) => skillRows.find((r) => r.skill === skill))
  const t0 = finiteOrNull(resultOf(status, metricId)?.value)
  if (rows.some((r) => !r)) return { metricId, skills, records: null, t0, diff: null, state: 'skipped', note: 'not all of its skills are selected' }
  const records = sum(rows.map((r) => r.ledgerRecords + r.transcriptRecords))
  if (t0 === null) return { metricId, skills, records, t0, diff: null, state: 'missing', note: 'no T0 value' }
  const allowance = SUM_TOLERANCE + sum(rows.map((r) => Math.abs(r.transcriptDiff)))
  const diff = records - t0
  return { metricId, skills, records, t0, diff, state: Math.abs(diff) > allowance ? 'differs' : 'ok', note: null }
}

const checkOf = (total) => {
  if (total.state === 'differs') return [{ level: 'warn', code: 'T0_DIFFERS', metricId: total.metricId, diff: total.diff }]
  return total.state === 'missing' ? [{ level: 'warn', code: 'T0_MISSING', metricId: total.metricId }] : []
}

const writtenDay = (row) => (typeof row.writtenAt === 'string' ? row.writtenAt.slice(0, 10) : '')

// runtime:sessionId of every session with a usage row written after the snapshot day.
const laterSessionsOf = (rows, asOf) => (typeof asOf === 'string'
  ? [...new Set(rows.filter((r) => writtenDay(r) > asOf && r.facts?.sessionId).map((r) => `${r.facts.runtime ?? r.id.split(':')[1]}:${r.facts.sessionId}`))].sort()
  : [])

/** { status (T0 status --json), skillRows (reconcile().skills), rows (ledger) } → { columns, totals, checks, asOf, laterSessions }. */
export const compareT0 = ({ status, skillRows, rows = [] }) => {
  const totals = T0_TOTALS.map(totalOf(status, skillRows))
  return {
    columns: Object.fromEntries(Object.entries(T0_COLUMNS).map(([skill, metricId]) => [skill, columnOf(status, metricId)])),
    totals, checks: totals.flatMap(checkOf), asOf: status?.asOf ?? null, laterSessions: laterSessionsOf(rows, status?.asOf),
  }
}
