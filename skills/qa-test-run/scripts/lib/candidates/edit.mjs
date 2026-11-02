import { appendClockCell, editHumanCells, encodeCandidateCell } from './cells.mjs'
import { candidateTable, candidateClock, candidateBindingPrefix } from '../../../../../lib/qa-plans/results/candidates.mjs'
import { authoritativeInstant } from '../../../../../lib/time/instant.mjs'
const cell = value => {
  if (typeof value !== 'string' || /[\r\n]|-->/.test(value)) throw new Error('CANDIDATE_CELL_INVALID')
  return encodeCandidateCell(value)
}
function validateExisting(table, run) {
  if (table.binding && table.binding.run !== run) throw new Error('CANDIDATE_RUN_CONFLICT')
  for (const id of Object.keys(table.binding?.rows ?? {})) {
    const row = table.rows.find(row => row.id === id)
    if (!row || !candidateClock(row, table, run).proven) throw new Error('CANDIDATE_CLOCK_CONFLICT')
  }
}
function editedRow(row, changes) {
  Object.values(changes).forEach(cell)
  if (Object.keys(changes).some(key => !['verdict', 'reason', 'jira', 'severity'].includes(key))) throw new Error('CANDIDATE_IMMUTABLE_FIELD')
  const next = { ...row, ...changes }
  if (!['', 'real', 'duplicate', 'false-alarm', 'needs-info'].includes(next.verdict)) throw new Error('CANDIDATE_VERDICT_INVALID')
  if (next.verdict === 'false-alarm' && !/^(env|test-object|plan|tool|by-design)(?=$|[:\-–—\s])/.test(next.reason)) throw new Error('CANDIDATE_REASON_REQUIRED')
  return next
}
const keys = { ID: 'id', Finding: 'finding', Severity: 'severity', Verdict: 'verdict', Reason: 'reason', Jira: 'jira', 'First recorded at': 'firstRecordedAt' }
function render(row, layout) {
  const values = layout.header.map(label => cell(row[keys[label]] ?? '')).join(' | ')
  return `${layout.borders.leadingBorder ? '|' : ''} ${values} ${layout.borders.trailingBorder ? '|' : ''}`
}
function clockLayout(layout) {
  if (layout.header.includes('First recorded at')) return layout
  return { header: Object.keys(keys), borders: { leadingBorder: true, trailingBorder: true },
    headerLine: '| ID | Finding | Severity | Verdict | Reason | Jira | First recorded at |',
    separatorLine: '| --- | --- | --- | --- | --- | --- | --- |' }
}
export function editCandidate({ text, run, id, finding, severity = '', changes = {}, now }) {
  const table = candidateTable({ text }); validateExisting(table, run)
  if (!/^DC-\d+$/.test(id)) throw new Error('CANDIDATE_ID_INVALID')
  const existing = table.rows.find(row => row.id === id)
  if (!existing && table.rows.some(row => row.finding === finding)) throw new Error('CANDIDATE_FINDING_ALREADY_TRACKED')
  if (existing && existing.finding !== finding) throw new Error('CANDIDATE_FINDING_IMMUTABLE')
  if (!existing && authoritativeInstant(now) == null) throw new Error('CANDIDATE_CLOCK_INVALID')
  const base = existing ?? { id, finding, severity, verdict: '', reason: '', jira: '', firstRecordedAt: now }
  const row = editedRow(base, changes)
  const layout = clockLayout(table.layout)
  const binding = { run, rows: { ...(table.binding?.rows ?? {}), ...(!existing ? { [id]: { finding, firstRecordedAt: now } } : {}) } }
  const rows = table.rows.map(old => old.id === id ? editHumanCells(old, changes) : Object.hasOwn(old.source.columns, 'First recorded at') ? old.rawLine : appendClockCell(old.rawLine))
  const body = ['## Defect candidates', '', layout.headerLine,
    layout.separatorLine, ...rows, ...(!existing ? [render(row, layout)] : []), '', `${candidateBindingPrefix}${JSON.stringify(binding)} -->`, '']
  const next = [...table.lines.slice(0, table.start), ...body, ...table.lines.slice(table.end)].join('\n')
  const parsed = candidateTable({ text: next }); validateExisting(parsed, run)
  if (parsed.rows.length !== table.rows.length + Number(!existing)) throw new Error('CANDIDATE_TABLE_INVALID')
  return next
}
