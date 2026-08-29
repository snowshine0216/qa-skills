// PURE: parse ## Automation suggestions unit and e2e halves.
import { extractTableRows, splitTableCells } from '../qaPlanGrammar/qaPlanTableGrammar.mjs'
import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs'
import { escapeRegex } from '../qaPlanGrammar/regexEscape.mjs'
import {
  AUTOMATION_HEADING,
  E2E_COLUMNS,
  E2E_HEADER_LINE,
  E2E_HEADING,
  EMPTY_E2E_SENTENCE,
  EMPTY_UNIT_SENTENCE,
  UNIT_COLUMNS,
  UNIT_HEADER_LINE,
  UNIT_HEADING,
} from './renderAutomationSuggestions.mjs'

const EMPTY_HALF = Object.freeze({
  present: false, empty: false, parseable: false, rows: [],
})

function hasHeading(planText, heading) {
  return new RegExp(`^${escapeRegex(heading)}\\s*$`, 'm').test(String(planText ?? ''))
}

function headerCells(section) {
  const line = String(section).split('\n').map((row) => row.trim()).find((row) => row.startsWith('|'))
  return line ? splitTableCells(line.replace(/^\|/, '').replace(/(?<!\\)\|$/, '')) : []
}

function sameHeader(cells, columns) {
  return cells.length === columns.length && cells.every((name, index) => name === columns[index])
}

function subheadingBody(section, heading) {
  const pattern = new RegExp(`^${escapeRegex(heading)}\\s*$`, 'm')
  const start = String(section).search(pattern)
  if (start < 0) return null
  const rest = String(section).slice(start + heading.length)
  const next = rest.search(/\n###\s+/)
  return (next >= 0 ? rest.slice(0, next) : rest).trim()
}

function parseHalf(body, columns, headerLine, emptySentence) {
  if (body === null) return { ...EMPTY_HALF }
  if (body === emptySentence) {
    return { present: true, empty: true, parseable: true, rows: [] }
  }
  const header = headerCells(body)
  if (!sameHeader(header, columns) && !body.includes(headerLine)) {
    return { present: true, empty: false, parseable: false, rows: [] }
  }
  const rows = extractTableRows(body, columns.length).map((cells) => (
    Object.fromEntries(columns.map((name, index) => [name, cells[index] ?? '']))
  ))
  if (rows.length === 0) return { present: true, empty: false, parseable: false, rows: [] }
  return { present: true, empty: false, parseable: true, rows }
}

export function parseAutomationSuggestions(planText) {
  if (!hasHeading(planText, AUTOMATION_HEADING)) {
    return { present: false, unit: { ...EMPTY_HALF }, e2e: { ...EMPTY_HALF } }
  }
  const section = getSection(planText, AUTOMATION_HEADING)
  return {
    present: true,
    unit: parseHalf(subheadingBody(section, UNIT_HEADING), UNIT_COLUMNS, UNIT_HEADER_LINE, EMPTY_UNIT_SENTENCE),
    e2e: parseHalf(subheadingBody(section, E2E_HEADING), E2E_COLUMNS, E2E_HEADER_LINE, EMPTY_E2E_SENTENCE),
  }
}
