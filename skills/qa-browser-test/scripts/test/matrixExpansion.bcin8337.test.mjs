import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'
import { expandMatrix } from '../lib/test-plan/matrixExpansion.mjs'

// NOTE: indentation corrected vs. task-2.2-brief.md's pasted snippet, which
// over-indents every line by one 4-space level (Category at level 1 instead
// of level 0). That shift pushes the whole tree down a level, landing
// "Applies to:" on the level-4 "expected" line instead of the level-3 step
// line ADR 0012 requires ("scenario's FIRST level-3 line"), and it contradicts
// this file's established convention (parseQaPlan.test.mjs MINIMAL_PLAN:
// category=0 spaces, subcategory=4, scenario=8, step=12, expected=16) — the
// same class of fixture bug already found and fixed in Task 2.1 (see
// task-2.1-report.md). Corrected here so the fixture actually exercises the
// grammar under test: with the original indentation, scenario.steps comes
// back with length 1 (verified by direct execution), not 3.
const BCIN_8337 = [
  'Advanced Sort',
  '- Core Functional Flows',
  '    - Column-axis metric sort',
  '        - Sort a metric on the column axis <P1>',
  '            - Applies to: Library-Report/authoring; Library-Report/consumption; BIWeb-Report/consumption; Workstation-Report/authoring; iOS-Dashboard/consumption; Android-Dashboard/consumption',
  '            - Open the Advanced Sort editor for the column axis',
  '                - The sort dialog lists the metric',
  '            - Choose descending and apply',
  '                - Rows reorder by the metric descending',
  '            - Reopen and confirm the sort persisted',
  '                - The descending sort is retained',
].join('\n')

describe('BCIN-8337 matrix expansion (spec §8.2a decision criterion)', () => {
  it('expands 6 surfaces into correct browser/manual units without corrupting the 3 steps', () => {
    const scenario = parseQaPlan(BCIN_8337).scenarios[0]
    expect(scenario.steps).toHaveLength(3)
    const units = expandMatrix(scenario)
    expect(units).toHaveLength(6)
    expect(units.filter(u => u.execution === 'manual').map(u => u.surface))
      .toEqual(['Workstation-Report', 'iOS-Dashboard', 'Android-Dashboard'])
    expect(units.filter(u => u.execution === 'browser')).toHaveLength(3)
  })
})
