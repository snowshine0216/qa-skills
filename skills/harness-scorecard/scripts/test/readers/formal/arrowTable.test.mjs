// The arrow table of a plan's model/coverage.md (| From | Step | To | Covered by |), read with qa-test-plan's own
// parseCoverage (the coverage gate's parser) so the two never drift. Pure. n is the row number in coverage.md order,
// the number formal-compare/v1 uses.
import { describe, expect, it } from 'vitest'
import { parseArrowTable } from '../../../lib/readers/formal/arrowTable.mjs'

const md = [
  '# Coverage', '',
  '| From | Step | To | Covered by |', '|---|---|---|---|',
  '| Editor live, matches saved | you click x on a chip | Editor live, matches saved, grid changed (unsaved) | TC-13 |',
  '| Editor live, matches saved | you click Clear all | Editor live, matches saved, Report Objects changed (unsaved) | TC-10, `TC-12` |',
  '| Editor paused, matches saved | you undo or redo | Editor paused, unsaved change | Not tested: today\'s behavior (AC5, P10) |',
  '| Editor paused, matches saved | you save | Editor paused, matches saved | somewhere |',
  '| Editor live, matches saved | you click x on a chip | Editor live, matches saved, grid changed (unsaved) | TC-14 |',
  '', '## Results', '',
].join('\n')

describe('parseArrowTable', () => {
  const table = parseArrowTable(md)

  it('every arrow with its case ids or its "Not tested" reason, numbered in coverage.md order', () => {
    expect(table.found).toBe(true)
    expect(table.arrows).toEqual([
      { n: 1, from: 'Editor live, matches saved', step: 'you click x on a chip', to: 'Editor live, matches saved, grid changed (unsaved)', cases: ['TC-13'], notTested: null },
      { n: 2, from: 'Editor live, matches saved', step: 'you click Clear all', to: 'Editor live, matches saved, Report Objects changed (unsaved)', cases: ['TC-10', 'TC-12'], notTested: null },
      { n: 3, from: 'Editor paused, matches saved', step: 'you undo or redo', to: 'Editor paused, unsaved change', cases: [], notTested: 'today\'s behavior (AC5, P10)' },
    ])
  })

  it('a row the gate rejects and a repeated arrow are left out; the gate problems are reported as is', () => {
    expect(table.problems).toEqual([
      'coverage.md line 8: "somewhere" is neither TC-n nor "Not tested: <reason>"',
      'coverage.md line 9 repeats the arrow on line 5',
    ])
  })

  it('no arrow table: not found, nothing guessed', () => {
    expect(parseArrowTable('| Result | Kind | Went to |\n|---|---|---|\n')).toEqual({ found: false, arrows: [], problems: [] })
    expect(parseArrowTable(null)).toEqual({ found: false, arrows: [], problems: [] })
  })
})
