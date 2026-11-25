// The arrow table of a plan's model/coverage.md (| From | Step | To | Covered by |). Pure. Parsed with qa-test-plan's
// own parseCoverage (the coverage gate's parser), as resultsTable.mjs reuses parseResults, so the two never drift.
// n is the row's place in the table (1-based, the number formal-compare/v1 uses), so a rejected row does not
// renumber the rest. A row the gate rejects and a repeated arrow are left out; the gate's problems pass as is.
import { NO_TABLE, parseCoverage } from '../../../../../qa-test-plan/scripts/lib/model/coverageTable.mjs'

const keyOf = (a) => `${a.from}\u0000${a.step}\u0000${a.to}`
const accepted = (row) => row.cases.length > 0 || row.disposition !== null

const firstOfEach = (arrows) => arrows.filter((a, i) => arrows.findIndex((b) => keyOf(b) === keyOf(a)) === i)

export const parseArrowTable = (markdown) => {
  const { rows, problems } = parseCoverage(String(markdown ?? ''))
  if (problems.includes(NO_TABLE)) return { found: false, arrows: [], problems: [] }
  const arrows = rows.map((row, i) => ({ row, n: i + 1 })).filter(({ row }) => accepted(row))
    .map(({ row, n }) => ({ n, from: row.from, step: row.step, to: row.to, cases: row.cases, notTested: row.disposition }))
  return { found: true, arrows: firstOfEach(arrows), problems }
}
