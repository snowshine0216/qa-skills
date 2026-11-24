// Cross-parser contract: the scorecard reads the Results table with qa-test-plan's own parseResults (the gate's
// parser), so every row the gate accepts is placed, every row it rejects is left out, and both report the same
// problems. Case variants, backticks and "None: ..." included.
import { describe, expect, it } from 'vitest'
import { parseResults } from '../../../../../qa-test-plan/scripts/lib/formal/resultsTable.mjs'
import { parseResultsTable } from '../../../lib/readers/formal/resultsTable.mjs'

const md = [
  '# Coverage', '', '## Results', '',
  '| result | kind | went to |', '|---|---|---|',
  '| `INV_F2` | Rule-break | `Q2` |',
  '| REACH_X | REACH | TC-03, Align 1 |',
  '| No deadlock | deadlock | None: TLC found no deadlock |',
  '| Threshold objects | base-gap | `BG-4` |',
  '| INV_F9 | guess | Q1 |',
  '| INV_F3 | rule-break | somewhere |',
  '',
].join('\n')

describe('scorecard Results table = qa-test-plan parseResults', () => {
  const gate = parseResults(md)
  const card = parseResultsTable(md)

  it('finds the table under a lower-case header and reports the gate problems verbatim', () => {
    expect(card.found).toBe(true)
    expect(card.problems).toEqual(gate.problems)
    expect(card.problems).toHaveLength(2)
  })

  it('keeps exactly the rows the gate accepts, with the gate result and kind', () => {
    const accepted = gate.rows.filter((r) => !gate.problems.some((p) => p.startsWith(`coverage.md Results line ${r.line}:`)))
    expect(card.rows.map((r) => [r.result, r.kind])).toEqual(accepted.map((r) => [r.result, r.kind]))
    expect(card.rows.map((r) => r.result)).toEqual(['INV_F2', 'REACH_X', 'No deadlock', 'Threshold objects'])
  })

  it('maps each accepted row to its placements; "None: ..." is none and not placed', () => {
    expect(card.rows.map((r) => [r.kind, r.wentTo, r.placements, r.placed])).toEqual([
      ['rule-break', 'Q2', ['question'], true],
      ['reach', 'TC-03, Align 1', ['case', 'alignment'], true],
      ['deadlock', 'none: TLC found no deadlock', ['none'], false],
      ['base-gap', 'BG-4', ['backlog'], true],
    ])
  })

  it('numbers rows by their place in the table, so a bad row does not shift the others', () => {
    expect(card.rows.map((r) => r.n)).toEqual([1, 2, 3, 4])
    const shifted = parseResultsTable(md.replace('| `INV_F2` | Rule-break | `Q2` |', '| `INV_F2` | bogus | `Q2` |'))
    expect(shifted.rows.map((r) => [r.n, r.result])).toEqual([[2, 'REACH_X'], [3, 'No deadlock'], [4, 'Threshold objects']])
  })

  it('no Results table: found false, no problem', () => {
    expect(parseResultsTable('| From | Step | To | Covered by |\n|---|---|---|---|\n')).toEqual({ found: false, rows: [], problems: [] })
  })
})
