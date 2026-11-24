// Plan text the formal reader reads (SPEC-formal-records §4, SPEC-plan-stage-trace §5): the Results
// table of model/coverage.md, the open questions and alignment rows for the side by side, and the
// owner's gate time from the stage trace. Pure.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseResultsTable } from '../../../lib/readers/formal/resultsTable.mjs'
import { alignmentRows, caseCount, ownerTime, questionCount } from '../../../lib/readers/formal/planText.mjs'
import { FIXTURES } from './fixtureRoot.mjs'

const text = (rel) => readFileSync(join(FIXTURES, 'out', 'qa-test-plan', rel), 'utf8')

describe('parseResultsTable', () => {
  it('reads | Result | Kind | Went to | and classifies where each result went', () => {
    const { found, rows, problems } = parseResultsTable(text('BCIN-6386-formal/model/coverage.md'))
    expect(found).toBe(true)
    expect(problems).toEqual([])
    expect(rows.map((r) => [r.n, r.kind, r.wentTo, r.placements, r.placed])).toEqual([
      [1, 'rule-break', 'Q4', ['question'], true],
      [2, 'reach', 'TC-07', ['case'], true],
      [3, 'reach', 'Align 6', ['alignment'], true],
      [4, 'base-rule', 'BG-10', ['backlog'], true],
      [5, 'base-gap', 'BG-16', ['backlog'], true],
      [6, 'deadlock', 'none: TLC found no deadlock', ['none'], false],
    ])
    expect(rows[0].result).toBe('INV_XRemovesOnlyFromGrid broken when the setting changes mid-edit (7 steps)')
  })

  it('several targets in one cell; a bad kind or target is a problem and the row is left out', () => {
    const md = '| Result | Kind | Went to |\n|---|---|---|\n| a | reach | Q1, TC-02 |\n| b | guess | Q2 |\n| c | reach | somewhere |\n'
    const { rows, problems } = parseResultsTable(md)
    expect(rows.map((r) => [r.result, r.placements])).toEqual([['a', ['question', 'case']]])
    expect(problems).toEqual(['coverage.md Results line 4: kind "guess" is not rule-break, reach, deadlock, base-rule or base-gap', 'coverage.md Results line 5: "somewhere" is not Qn, Align n, TC-n, BG-n or "none: <reason>"'])
  })

  it('no Results table: found false', () => {
    expect(parseResultsTable('| From | Step | To | Covered by |\n|---|---|---|---|\n')).toEqual({ found: false, rows: [], problems: [] })
  })
})

describe('plan counts for the side by side', () => {
  it('distinct Qn ids across the plan and the briefing', () => {
    expect(questionCount([text('BCIN-6386/test-plan.md'), text('BCIN-6386/briefing.md')])).toBe(3)
    expect(questionCount([text('BCIN-6386-formal/test-plan.md'), text('BCIN-6386-formal/briefing.md')])).toBe(5)
    expect(questionCount([null, null])).toBe(null)
  })

  it('rows of the briefing "Align with developers" table; no briefing or no table is null', () => {
    expect(alignmentRows(text('BCIN-6386/briefing.md'))).toBe(3)
    expect(alignmentRows(text('BCIN-6386-formal/briefing.md'))).toBe(6)
    expect(alignmentRows(null)).toBe(null)
    expect(alignmentRows('# briefing\n\nNo table.\n')).toBe(null)
  })

  it('cases of the frozen draft, null when not frozen', () => {
    expect(caseCount(JSON.parse(text('BCIN-6386-formal/draft.frozen.json')))).toBe(34)
    expect(caseCount(null)).toBe(null)
    expect(caseCount({ caseIds: 'x' })).toBe(null)
  })
})

describe('ownerTime', () => {
  const trace = text('BCIN-6386-formal/trace.jsonl').trim().split('\n').map((l) => JSON.parse(l))

  it('gate wall time of owner-review windows and the minutes the owner reported', () => {
    expect(ownerTime(trace)).toEqual({ gateWallMs: 70 * 60_000, ownerMinutes: 25, gates: 1 })
  })

  it('no owner-review window: unknown, not zero; an open gate counts no time', () => {
    expect(ownerTime(trace.filter((r) => r.stage !== 'owner-review'))).toEqual({ gateWallMs: null, ownerMinutes: null, gates: 0 })
    const open = [{ kind: 'stage', stage: 'owner-review', lifecycle: 'open', ts: '2026-11-24T11:30:00.000Z' }]
    expect(ownerTime(open)).toEqual({ gateWallMs: null, ownerMinutes: null, gates: 0 })
  })

  it('a gate closed with no minutes keeps its wall time and leaves the minutes unknown', () => {
    const gate = [
      { kind: 'stage', stage: 'owner-review', lifecycle: 'open', ts: '2026-11-24T11:30:00.000Z' },
      { kind: 'stage', stage: 'owner-review', lifecycle: 'close', ts: '2026-11-24T11:40:00.000Z', reason: null },
    ]
    expect(ownerTime(gate)).toEqual({ gateWallMs: 600_000, ownerMinutes: null, gates: 1 })
  })
})
