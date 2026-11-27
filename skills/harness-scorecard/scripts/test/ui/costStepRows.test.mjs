// Cost by step rows (SPEC-verify-areview-cost §4.1, §4.4): per-step sums across runs, and, for a
// function with stages (Automation review: analyze · hand check · file), a stage header row with its
// subtotal followed by that stage's own step rows. Pure.
import { describe, expect, it } from 'vitest'
import { stagedStepRows, traceStepRows } from '../../lib/ui/costStepRows.mjs'

const step = (name, usd, patch = {}) => ({ name, status: 'done', wallMs: 1000, gateWaitMs: 0, tokens: usd * 1000, usd, usdSource: 'priced', shared: false, ...patch })
const run = (skill, runDir, startedAt, steps) => ({ skill, runDir, startedAt, steps })
const STAGE = { 'automation-review': 'analyze', 'automation-review-hand': 'hand check', 'automation-review-file': 'file' }
const stageOf = (skill) => STAGE[skill] ?? skill
const STAGES = ['analyze', 'hand check', 'file']

const runs = [
  run('automation-review-hand', 'automation-review/r1', '2026-11-21T03:00:00Z', [step('hand', 2), step('render', 0.5)]),
  run('automation-review', 'automation-review/r1', '2026-11-21T01:00:00Z', [step('gather', 0.1), step('judge', 1), step('render', 0.2), step('(between steps)', 0.05)]),
  run('automation-review-file', 'automation-review/r1', '2026-11-21T04:00:00Z', [step('file', 0.3)]),
  run('automation-review', 'automation-review/r2', '2026-11-22T01:00:00Z', [step('gather', 0.3), step('(shared)', 9, { shared: true })]),
]

describe('traceStepRows (no stages)', () => {
  it('one row per step name in first-seen order, oldest run first; "(between steps)" last; shared steps left out', () => {
    expect(traceStepRows(runs).map((s) => [s.name, s.runs])).toEqual([
      ['gather', 2], ['judge', 1], ['render', 1], ['hand', 1], ['file', 1], ['(between steps)', 1],
    ])
  })
  it('a record\'s "(not recorded)" step is a plain step row, after "(between steps)"', () => {
    const more = [run('defect-verify', 'defect-verify/r0', '2026-11-20T00:00:00Z', [step('(not recorded)', 4)]), ...runs]
    expect(traceStepRows(more).map((s) => [s.name, s.kind]).slice(-2)).toEqual([['(between steps)', 'between'], ['(not recorded)', 'step']])
  })
})

describe('stagedStepRows', () => {
  const rows = stagedStepRows(runs, { stageOf, stages: STAGES })

  it('a stage header row, then that stage\'s own step rows; stages in the configured order', () => {
    expect(rows.map((r) => [r.kind, r.stage, r.name])).toEqual([
      ['stage', 'analyze', 'analyze'], ['step', 'analyze', 'gather'], ['step', 'analyze', 'judge'], ['step', 'analyze', 'render'], ['between', 'analyze', '(between steps)'],
      ['stage', 'hand check', 'hand check'], ['step', 'hand check', 'hand'], ['step', 'hand check', 'render'],
      ['stage', 'file', 'file'], ['step', 'file', 'file'],
    ])
  })

  it('a step name in two stages stays two rows, each with its own stage\'s runs and sums', () => {
    const render = rows.filter((r) => r.name === 'render')
    expect(render.map((r) => [r.stage, r.usd])).toEqual([['analyze', 0.2], ['hand check', 0.5]])
  })

  it('the stage header sums its steps (never the shared ones) and counts its runs', () => {
    const analyze = rows.find((r) => r.kind === 'stage' && r.stage === 'analyze')
    expect(analyze).toMatchObject({ runs: 2, wallMs: 5000, usdSources: ['priced'] })
    expect(analyze.usd).toBeCloseTo(1.65, 12)
    expect(rows.find((r) => r.kind === 'stage' && r.stage === 'hand check')).toMatchObject({ runs: 1, usd: 2.5, tokens: 2500 })
  })

  it('a stage header with one unknown-cost record sums the known ones and counts records (k of n), never 0', () => {
    const extra = [...runs, run('automation-review', 'automation-review/r3', '2026-11-23T01:00:00Z', [step('judge', 1, { usd: null })])]
    const analyze = stagedStepRows(extra, { stageOf, stages: STAGES }).find((r) => r.kind === 'stage' && r.stage === 'analyze')
    expect(analyze.usd).toBeCloseTo(1.65, 12)
    expect(analyze.usdCoverage).toEqual({ k: 2, n: 3 })
  })

  it('a stage outside the configured list follows them; an unknown amount nulls its stage sum, never 0', () => {
    const extra = [...runs, run('other-skill', 'x/r9', '2026-11-20T00:00:00Z', [step('work', 1, { usd: null })])]
    const out = stagedStepRows(extra, { stageOf, stages: STAGES })
    expect(out.filter((r) => r.kind === 'stage').map((r) => r.stage)).toEqual(['analyze', 'hand check', 'file', 'other-skill'])
    expect(out.find((r) => r.kind === 'stage' && r.stage === 'other-skill').usd).toBeNull()
  })
})
