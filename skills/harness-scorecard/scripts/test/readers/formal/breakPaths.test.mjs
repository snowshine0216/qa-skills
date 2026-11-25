// The break paths of a TLC run's out/report.md: each "## <RULE> breaks" section, its step count and its numbered
// "k. <step>: <state>" lines. Pure.
import { describe, expect, it } from 'vitest'
import { parseBreakPaths } from '../../../lib/readers/formal/breakPaths.mjs'

const report = [
  '# XButtonRemoveOnBase', '',
  'TLC reached more states than the chart budget of 500.', '',
  '## REACH_RFR_WHILE_PAUSED breaks',
  'The shortest path has 2 steps:',
  '0. Report closed',
  '1. you open the editor URL: Editor paused, matches saved',
  '2. you choose Remove from Report in the menu: Editor paused, matches saved, Report Objects changed (unsaved)', '',
  '## INV_ASK breaks',
  'The shortest path has 3 steps:',
  '0. Report closed',
  '1. you open the editor URL: Editor paused, matches saved',
  '2. you resume data retrieval: Editor live, matches saved',
  '3. you close the editor or click Home: Asked: save your report?', '',
  '## Rules not checked',
  'TypeOK, INV_LIVE',
].join('\n')

describe('parseBreakPaths', () => {
  it('each broken rule with its steps: the start state, then step text → resulting state', () => {
    expect(parseBreakPaths(report)).toEqual([
      {
        name: 'REACH_RFR_WHILE_PAUSED', steps: 2, start: 'Report closed',
        path: [
          { step: 'you open the editor URL', state: 'Editor paused, matches saved' },
          { step: 'you choose Remove from Report in the menu', state: 'Editor paused, matches saved, Report Objects changed (unsaved)' },
        ],
      },
      {
        name: 'INV_ASK', steps: 3, start: 'Report closed',
        path: [
          { step: 'you open the editor URL', state: 'Editor paused, matches saved' },
          { step: 'you resume data retrieval', state: 'Editor live, matches saved' },
          // The state label may hold a colon of its own: only the first ": " splits step from state.
          { step: 'you close the editor or click Home', state: 'Asked: save your report?' },
        ],
      },
    ])
  })

  it('a section with no count or no path keeps what it has, null otherwise', () => {
    expect(parseBreakPaths('## INV_X breaks\nTLC printed no trace.\n')).toEqual([{ name: 'INV_X', steps: null, start: null, path: [] }])
    expect(parseBreakPaths('## INV_Y breaks\nIt has 1 step:\n0. A\n1. [Tick]\n')).toEqual([{ name: 'INV_Y', steps: 1, start: 'A', path: [{ step: '[Tick]', state: null }] }])
  })

  it('no report: null; a report with no break: []', () => {
    expect(parseBreakPaths(null)).toBe(null)
    expect(parseBreakPaths('# M\n\n## Rules that hold\nTypeOK\n')).toEqual([])
  })
})
