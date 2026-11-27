// One session of a function's Cost by step, chained from real buildRunCost rows (SPEC-verify-areview-cost
// §3 rule 3, §4.8): per function, its runs + its own shared groups + its own not-recorded usage +
// the other functions' part + rest of session = the session total. Pure: real values in and out.
import { describe, expect, it } from 'vitest'
import { functionById, runSkillsOf } from '../../lib/metrics/functions.mjs'
import { buildRunCost } from '../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../lib/readers/usage/runCostConfig.mjs'
import { costSteps } from '../../lib/ui/costSteps.mjs'
import { AR, RATES, V1, V2, entry, run, t, twoOverlaps } from '../readers/usage/runCostFixtures.mjs'

const source = { kind: 't', ref: 'x', hash: null, readAt: t(600) }
const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], subagents: [], runs: [], stepSources: {}, transcriptFound: true,
  config: RUN_COST_CONFIG, rates: RATES, now: t(600), readAt: t(600), reportedUsd: null, ...over,
})
const sessionRow = (input, facts = {}) => ({
  id: 'session-usage:claude:s1', lane: 'session-usage', date: '2026-11-20', project: null, view: null, job: null, model: null, source,
  facts: {
    runtime: 'claude', sessionId: 's1', status: 'reported', costUsd: 9, costSource: 'reported', activeMs: 1000, firstStartedAt: t(0),
    runs: input.runs.map((r) => ({ skill: r.skill, runDir: r.runDir })), attribution: { class: 'shared-skill', rowIds: [], features: [] }, ...facts,
  },
})
const ledger = (input, facts) => [sessionRow(input, facts), ...build(input).rows]
const viewOf = (rows, fnId) => costSteps(rows, { skills: runSkillsOf(functionById(fnId)), filter: {} })

describe('a session spanning three functions with two overlap groups', () => {
  const rows = ledger(twoOverlaps())

  it('Defect verify: its two runs, its own overlap, the other functions\' part and rest of session add up', () => {
    const { steps, sessions: [s] } = viewOf(rows, 'defect-verify')
    expect(steps.find((x) => x.name === '(shared)')).toMatchObject({ runs: 2, usd: 1, tokens: 1_000_000 })
    expect(s).toMatchObject({ runsSum: 2, shared: 1, sharedRuns: 2, notRecorded: 0, otherFunctions: 4, restOfSession: 1, total: 8, reconciles: true })
  })
  it('Automation review: the review and fix overlap is not its "(shared)": it is in the other functions\' part', () => {
    const { steps, sessions: [s] } = viewOf(rows, 'automation-review')
    expect(steps.some((x) => x.name === '(shared)')).toBe(false)
    expect(s).toMatchObject({ runsSum: 1, shared: 0, sharedRuns: 0, otherFunctions: 6, restOfSession: 1, total: 8, reconciles: true })
  })
  it('no shared group is a "(shared)" row in two function views: only the one wholly Defect verify\'s is shown', () => {
    const shown = ['defect-verify', 'automation-review', 'automation-fix'].map((id) => viewOf(rows, id).sessions[0].shared)
    expect(shown).toEqual([1, 0, 0])
  })
})

describe('"steps not recorded" per function', () => {
  it('a function\'s row holds only its own not-recorded runs\' usage', () => {
    const input = { runs: [run(V1, 0, 30), run(AR, 100, 130, 'automation-review')], main: [entry(5), entry(105), entry(115)], stepSources: { [V1]: {}, [AR]: {} } }
    const rows = ledger(input)
    const verify = viewOf(rows, 'defect-verify')
    expect(verify.steps).toEqual([expect.objectContaining({ name: 'steps not recorded', runs: 1, usd: 1, sessions: [expect.objectContaining({ usd: 1 })] })])
    expect(verify.sessions[0]).toMatchObject({ notRecorded: 1, otherFunctions: 2, restOfSession: 0, total: 3, reconciles: true })
  })
})

// Real data shape (Defect verify, legacy): every run of a session shares one stamp window and none has steps.
describe('core → UI: several not-recorded runs sharing one window', () => {
  const V3 = 'defect-verify/BCIN-3/r3'
  const input = { runs: [run(V1, 0, 60), run(V2, 0, 60), run(V3, 0, 60)], main: [entry(10), entry(20), entry(70)], stepSources: { [V1]: {}, [V2]: {}, [V3]: {} } }
  const out = viewOf(ledger(input), 'defect-verify')

  it('no "(shared)" row: the in-window usage is "steps not recorded", once, shared by the 3 runs', () => {
    expect(out.steps.map((s) => [s.name, s.runs, s.usd])).toEqual([['steps not recorded', 3, 2]])
  })
  it('the session adds up to its priced total', () => {
    expect(out.sessions[0]).toMatchObject({ shared: 0, notRecorded: 2, restOfSession: 1, otherFunctions: 0, total: 3, usdSource: 'priced', reconciles: true })
  })
})

describe('an unpriced model at session level', () => {
  it('the session total is unknown with the model named, not a mismatch against the reported figure', () => {
    const input = { runs: [run(V1, 0, 30)], main: [entry(5), entry(50, { model: 'x' })], stepSources: { [V1]: { traceSteps: [] } } }
    const [s] = viewOf(ledger(input), 'defect-verify').sessions
    expect(s).toMatchObject({ total: null, usdSource: null, unpricedModels: ['x'], reconciles: null, reportedUsd: 9 })
  })
})
