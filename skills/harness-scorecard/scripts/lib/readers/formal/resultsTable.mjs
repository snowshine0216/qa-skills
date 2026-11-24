// The "Results" table of a plan's model/coverage.md (SPEC-formal-records §4): | Result | Kind | Went to |.
// Pure. Kind is rule-break, reach, deadlock, base-rule or base-gap; Went to is Qn, Align n, TC-n, BG-n
// or "none: <reason>" (several targets may share a cell, comma-separated). A row that breaks the rules
// is a problem and is left out; it is never guessed into a placement.
import { tableRows } from './markdownTable.mjs'

const HEADER = ['Result', 'Kind', 'Went to']
export const RESULT_KINDS = Object.freeze(['rule-break', 'reach', 'deadlock', 'base-rule', 'base-gap'])

// Where a result went: a question, an alignment row, a case or a base backlog row.
const TARGETS = [
  [/^Q\d+$/, 'question'],
  [/^Align \d+$/, 'alignment'],
  [/^TC-\d+$/, 'case'],
  [/^BG-\d+$/, 'backlog'],
]

const placementOf = (target) => TARGETS.find(([re]) => re.test(target))?.[1] ?? null

// "none: <reason>" is one target whatever it says; anything else splits on commas.
const placementsOf = (wentTo) => {
  if (/^none:\s*\S/.test(wentTo)) return ['none']
  const parts = wentTo.split(',').map((s) => s.trim()).filter(Boolean)
  const kinds = parts.map(placementOf)
  return parts.length && kinds.every(Boolean) ? [...new Set(kinds)] : null
}

const rowOf = (cells, n) => {
  const [result, kind, wentTo] = cells
  if (cells.length !== HEADER.length) return { problem: `result ${n}: ${cells.length} cells, not ${HEADER.length}` }
  if (!RESULT_KINDS.includes(kind)) return { problem: `result ${n}: kind "${kind}" is not ${RESULT_KINDS.slice(0, -1).join(', ')} or ${RESULT_KINDS.at(-1)}` }
  const placements = placementsOf(wentTo)
  if (!placements) return { problem: `result ${n}: went to "${wentTo}" is not Qn, Align n, TC-n, BG-n or none: <reason>` }
  return { row: { n, result, kind, wentTo, placements, placed: !placements.includes('none') } }
}

export const parseResultsTable = (markdown) => {
  const body = tableRows(markdown, HEADER)
  if (!body) return { found: false, rows: [], problems: [] }
  const read = body.map((cells, i) => rowOf(cells, i + 1))
  return { found: true, rows: read.map((r) => r.row).filter(Boolean), problems: read.map((r) => r.problem).filter(Boolean) }
}
