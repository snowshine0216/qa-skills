// PURE: parse ## Change-impact findings empty-state or eight-column table.
import { extractTableRows, splitTableCells } from '../qaPlanGrammar/qaPlanTableGrammar.mjs'
import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'
import {
  EMPTY_STATE_SENTENCE,
  FINDINGS_COLUMNS,
  FINDINGS_HEADING,
  FINDINGS_HEADER_LINE,
} from './renderFindings.mjs'

const EMPTY_RESULT = Object.freeze({
  present: false, empty: false, parseable: false, rows: [],
})

function hasHeading(planText) {
  return new RegExp(`^${FINDINGS_HEADING}\\s*$`, 'm').test(String(planText ?? ''))
}

function headerCells(section) {
  const line = String(section).split('\n').map((row) => row.trim()).find((row) => row.startsWith('|'))
  return line ? splitTableCells(line.replace(/^\|/, '').replace(/(?<!\\)\|$/, '')) : []
}

function sameHeader(cells) {
  return cells.length === FINDINGS_COLUMNS.length
    && cells.every((name, index) => name === FINDINGS_COLUMNS[index])
}

export function parseFindings(planText) {
  if (!hasHeading(planText)) return { ...EMPTY_RESULT }
  const section = getSection(planText, FINDINGS_HEADING)
  const body = section.trim()
  if (body === EMPTY_STATE_SENTENCE) {
    return { present: true, empty: true, parseable: true, rows: [] }
  }
  const header = headerCells(section)
  if (!sameHeader(header) && !body.includes(FINDINGS_HEADER_LINE)) {
    return { present: true, empty: false, parseable: false, rows: [] }
  }
  const rows = extractTableRows(section, FINDINGS_COLUMNS.length).map((cells) => (
    Object.fromEntries(FINDINGS_COLUMNS.map((name, index) => [name, cells[index] ?? '']))
  ))
  if (rows.length === 0) return { present: true, empty: false, parseable: false, rows: [] }
  return { present: true, empty: false, parseable: true, rows }
}
