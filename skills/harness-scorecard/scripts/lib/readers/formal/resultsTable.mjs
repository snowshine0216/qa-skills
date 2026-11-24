// The "Results" table of a plan's model/coverage.md (SPEC-formal-records §4): | Result | Kind | Went to |.
// Pure. Parsed with qa-test-plan's own parseResults (the coverage gate's parser), as base.mjs reuses the registry
// and backlog parsers, so the two never drift; this module only maps the gate's rows to placements. A row the gate
// rejects (bad kind or target) is left out, never guessed into a placement; the gate's problems are reported as is.
import { KINDS, NO_RESULTS_TABLE, parseResults } from '../../../../../qa-test-plan/scripts/lib/formal/resultsTable.mjs'

export const RESULT_KINDS = KINDS

// Where a result went: a question, an alignment row, a case or a base backlog row.
const TARGETS = [
  [/^Q\d+$/, 'question'],
  [/^Align \d+$/, 'alignment'],
  [/^TC-\d+$/, 'case'],
  [/^BG-\d+$/, 'backlog'],
]

const placementOf = (target) => TARGETS.find(([re]) => re.test(target))?.[1] ?? null

const accepted = (row) => KINDS.includes(row.kind) && (row.none !== null || (row.wentTo.length > 0 && row.wentTo.every(placementOf)))

// n: the row's place in the table (1-based), so a rejected row does not renumber the rest.
const rowOf = (row, n) => {
  const none = row.none !== null
  return {
    n, result: row.result, kind: row.kind,
    wentTo: none ? `none: ${row.none}` : row.wentTo.join(', '),
    placements: none ? ['none'] : [...new Set(row.wentTo.map(placementOf))],
    placed: !none,
  }
}

export const parseResultsTable = (markdown) => {
  const { rows, problems } = parseResults(String(markdown ?? ''))
  if (problems.includes(NO_RESULTS_TABLE)) return { found: false, rows: [], problems: [] }
  const mapped = rows.map((row, i) => (accepted(row) ? rowOf(row, i + 1) : null))
  return { found: true, rows: mapped.filter(Boolean), problems }
}
