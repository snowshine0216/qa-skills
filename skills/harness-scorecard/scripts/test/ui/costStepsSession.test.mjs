// One session's cost across functions, as its records say (SPEC-records-only, T38). The backfill wrote one record
// per run (its steps) and one shared_session record per overlap of one skill's runs; each function's Cost by step
// reads only its own records, so a part is shown once, in the function that paid it, and every view adds up to
// that function's Spend. Pure: real record rows in, real values out.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { functionById, runSkillsOf } from '../../lib/metrics/functions.mjs'
import { costSteps } from '../../lib/ui/costSteps.mjs'
import { recAttempt, recStep, recordRow, sharedRow } from './recordRows.mjs'

const V1 = 'defect-verify/BCIN-1/r1'
const V2 = 'defect-verify/BCIN-2/r2'
const AR = 'automation-review/afternoon/2026-11-20'
const FX = 'qa-wdio-fix-jobs/2026-11-20-grid'
const receipts = [{ sourceId: 'taskmetrics', status: 'ok', itemsRead: 1, itemsExpected: null, quarantined: [] }]
const viewOf = (rows, fnId) => costSteps(rows, { skills: runSkillsOf(functionById(fnId)), filter: {} })
const usdOf = (view) => view.steps.reduce((sum, s) => sum + s.usd, 0)
const spendOf = (rows, fnId) => computeOne(`cost.total:${fnId}`, rows, { receipts, asOf: '2026-11-30' }).value

// The session of twoOverlaps (2 verify runs, a review run and a fix run): each verify run $1, their overlap $1,
// the review run $1, the fix run $2 with the review/fix overlap in it.
const sessionRows = () => [
  recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: V1, taskId: 'BCIN-1', steps: [recStep('read-ticket', 0.5), recStep('verdict', 0.5)] }),
  recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: V2, taskId: 'BCIN-2', steps: [recStep('read-ticket', 1)] }),
  sharedRow({ skill: 'defect-verify', runDir: V1, sessionId: 's1', usd: 1, runs: [V1, V2] }),
  recordRow({ skill: 'automation-review', taskType: 'review_run', runDir: AR, steps: [recStep('gather', 1)], attempts: [recAttempt(1, 'review', 1)] }),
  recordRow({ skill: 'qa-wdio-fix-jobs', taskType: 'wdio_fix_run', runDir: FX, steps: [recStep('agent work', 1.5), recStep('(between steps)', 0.5)] }),
]

describe('a session spanning three functions', () => {
  const rows = sessionRows()

  it('Defect verify: its two runs\' steps and its shared session part, once, add up to its Spend', () => {
    const view = viewOf(rows, 'defect-verify')
    expect(view.steps.map((s) => [s.name, s.runs, s.usd])).toEqual([['read-ticket', 2, 1.5], ['verdict', 1, 0.5], ['(not recorded)', 1, 1]])
    expect(view.steps.find((s) => s.name === '(not recorded)')).toMatchObject({ tokens: 1000 })
    expect(usdOf(view)).toBeCloseTo(3, 12)
    expect(usdOf(view)).toBeCloseTo(spendOf(rows, 'defect-verify'), 12)
  })
  it('Automation review: only its review run; the verify overlap is not its part', () => {
    const view = viewOf(rows, 'automation-review')
    expect(view.steps.map((s) => s.name)).toEqual(['gather'])
    expect(usdOf(view)).toBeCloseTo(spendOf(rows, 'automation-review'), 12)
  })
  it('no part is in two function views: the shared record shows only in Defect verify', () => {
    const shown = ['defect-verify', 'automation-review', 'automation-fix'].map((id) => viewOf(rows, id).runs.filter((r) => r.taskType === 'shared_session').length)
    expect(shown).toEqual([1, 0, 0])
    expect(usdOf(viewOf(rows, 'automation-fix'))).toBeCloseTo(spendOf(rows, 'automation-fix'), 12)
  })
})

describe('an unpriced record', () => {
  it('its steps\' USD is unknown, never 0, and the run total says so', () => {
    const rows = [recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: V1, taskId: 'BCIN-1', steps: [recStep('read-ticket', null)], costUsd: null })]
    const view = viewOf(rows, 'defect-verify')
    expect(view.steps[0]).toMatchObject({ name: 'read-ticket', usd: null, usdSources: [] })
    expect(view.runs[0].totals).toMatchObject({ usd: null, usdSource: null })
  })
})
