// Cost by step (SPEC-records-only, T38): the function's task-metric records (the ones its Spend sums) split into
// their recorded steps. A record with no steps, or a backfilled one, shows the '(not recorded)' step it carries.
// Pure: real record rows (readers/taskmetrics/rows.mjs) in, real values out.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { FUNCTION_TASK_SOURCES, taskShares, taskTotals } from '../../lib/metrics/taskCost.mjs'
import { costSteps } from '../../lib/ui/costSteps.mjs'
import { recAttempt, recStep, recordRow, sharedRow } from './recordRows.mjs'

const SKILLS = new Set(['defect-verify'])
const dir = (key, n = 1) => `defect-verify/${key}/2026112${n}T0100Z-claude`
const verify = (key, steps, opts = {}) => recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: dir(key, opts.n), taskId: key, steps, context: { jira_key: key }, ...opts })
const view = (rows, filter = {}) => costSteps(rows, { skills: SKILLS, filter })

describe('costSteps: one recorded run', () => {
  const steps = [recStep('read-ticket', 0.2), recStep('build-inclusion', 0.5), recStep('approve-cases', 0, { group: 'gate', ai: 0, wall: 60 }), recStep('(between steps)', 0.3, { wall: null })]
  const out = view([verify('BCIN-1', steps)])

  it('lists each step with runs, tokens, USD, its sources and time; "(between steps)" after the trace steps', () => {
    expect(out.steps.map((s) => [s.name, s.runs, s.usd, s.tokens])).toEqual([
      ['read-ticket', 1, 0.2, 200], ['build-inclusion', 1, 0.5, 500], ['approve-cases', 1, 0, 0], ['(between steps)', 1, 0.3, 300],
    ])
    expect(out.steps[2]).toMatchObject({ wallMs: 60000, gateWaitMs: 60000, usdSources: ['transcript'] })
  })
  it('carries AI time (aiMs) apart from wall time on steps, step rows and run totals', () => {
    const out2 = view([verify('BCIN-2', [recStep('verdict', 0.1, { ai: 2, wall: 9 })], { n: 2 })])
    expect(out2.steps[0]).toMatchObject({ name: 'verdict', aiMs: 2000, wallMs: 9000 })
    expect(out2.runs[0].steps[0]).toMatchObject({ aiMs: 2000, wallMs: 9000 })
    expect(out2.runs[0].totals).toMatchObject({ aiMs: 2000, wallMs: 600_000 })
  })
  it('the run carries its key, record, source and totals; there are no sessions to reconcile', () => {
    expect(out.runs).toEqual([expect.objectContaining({ runDir: dir('BCIN-1'), key: 'BCIN-1', sessionId: null, runtime: null, stepsFrom: 'trace', taskType: 'defect_verification', record: `${dir('BCIN-1')}/metrics/BCIN-1.json` })])
    expect(out.runs[0].totals).toMatchObject({ usd: 1, usdSource: 'transcript', tokens: 1000 })
    expect(out.sessions).toEqual([])
    expect(out.rateAsOf).toBeNull()
  })
})

describe('costSteps: the run carries its record attempts (SPEC-nft-tab-layout L5)', () => {
  it('each attempt with its kind, model and thinking effort (null = not recorded)', () => {
    const attempts = [{ ...recAttempt(1, 'session', 0.5), thinking_effort: 'high' }, recAttempt(2, 'session', 0.5)]
    const out = view([verify('BCIN-3', [recStep('read-ticket', 1)], { attempts })])
    expect(out.runs[0].attempts.map((a) => [a.n, a.kind, a.model, a.thinkingEffort])).toEqual([[1, 'session', 'claude-opus-5-5', 'high'], [2, 'session', 'claude-opus-5-5', null]])
  })
})

describe('costSteps: step order and sums across records', () => {
  const a = [recStep('read-ticket', 0.1), recStep('build-inclusion', 0.2), recStep('comment', 0.1)]
  const b = [recStep('read-ticket', 0.3), recStep('case-list', 0.1), recStep('build-inclusion', 0.4)]
  const rows = [verify('BCIN-1', a, { startedAt: '2026-11-21T01:00:00Z' }), verify('BCIN-2', b, { n: 2, startedAt: '2026-11-22T01:00:00Z' })]
  const out = view(rows)

  it('step order is first-seen order in the records, oldest run first', () => {
    expect(out.steps.map((s) => s.name)).toEqual(['read-ticket', 'build-inclusion', 'comment', 'case-list'])
  })
  it('a step in two runs adds both; runs are listed newest first', () => {
    expect(out.steps[0]).toMatchObject({ runs: 2, tokens: 400, wallMs: 120_000 })
    expect(out.steps[0].usd).toBeCloseTo(0.4, 12)
    expect(out.runs.map((r) => r.key)).toEqual(['BCIN-2', 'BCIN-1'])
  })
  it('the steps add up to the function\'s Spend over the same records', () => {
    const spend = computeOne('cost.total:defect-verify', rows, { receipts: [{ sourceId: 'taskmetrics', status: 'ok', itemsRead: 2, itemsExpected: null, quarantined: [] }], asOf: '2026-11-30' })
    expect(out.steps.reduce((sum, s) => sum + s.usd, 0)).toBeCloseTo(spend.value, 12)
  })
  // T43B (owner decision 4): like Spend, a row sums the known USD and says how many of its records it covers.
  it('an unknown step USD adds nothing, never 0: the row is the known sum with k of n records reported', () => {
    const more = [...rows, verify('BCIN-3', [recStep('read-ticket', null)], { n: 3, costUsd: null })]
    const row = view(more).steps[0]
    expect(row.usd).toBeCloseTo(0.4, 12)
    expect(row.usdCoverage).toEqual({ k: 2, n: 3 })
  })
  it('a row whose records all have unknown USD stays unknown, never 0', () => {
    const unknown = verify('BCIN-3', [recStep('read-ticket', null)], { n: 3, costUsd: null })
    expect(view([unknown]).steps[0]).toMatchObject({ usd: null, usdCoverage: { k: 0, n: 1 } })
  })
})

describe('costSteps: backfilled records with no step split', () => {
  const legacy = ['BCED-1', 'BCED-2', 'BCED-3'].map((k) => dir(k))
  const linked = legacy.map((d, i) => verify(`BCED-${i + 1}`, [recStep('(not recorded)', 0, { tokens: 0, ai: null, wall: null })], { source: 'backfill' }))
  const rows = [...linked, sharedRow({ skill: 'defect-verify', runDir: legacy[0], sessionId: 'old', usd: 7.96, runs: legacy })]
  const out = view(rows)

  it('a "(not recorded)" row holds the shared session cost once, over the runs it paid', () => {
    expect(out.steps).toEqual([expect.objectContaining({ name: '(not recorded)', kind: 'step', runs: 3, usd: 7.96, usdSources: ['backfill'] })])
  })
  it('each record is a run that reads not recorded, the shared one with its session', () => {
    expect(out.runs.map((r) => [r.key, r.taskType, r.stepsFrom, r.totals.usd])).toEqual([
      ['BCED-1', 'defect_verification', 'none', 0], ['BCED-1', 'shared_session', 'none', 7.96], ['BCED-2', 'defect_verification', 'none', 0], ['BCED-3', 'defect_verification', 'none', 0],
    ])
    expect(out.runs[1]).toMatchObject({ sessionId: 'old', runtime: 'claude', reason: 'STEPS_NOT_RECORDED' })
  })
  it('a record with no steps at all reads its whole cost as "(not recorded)"', () => {
    const bare = view([verify('BCED-9', null, { costUsd: 2 })])
    expect(bare.runs.map((r) => [r.key, r.stepsFrom])).toEqual([['BCED-9', 'none']])
    expect(bare.steps).toEqual([expect.objectContaining({ name: '(not recorded)', runs: 1, usd: 2 })])
  })
})

describe('costSteps: one shared session behind 7 recorded runs', () => {
  const dirs = [1, 2, 3, 4, 5, 6, 7].map((n) => dir(`BCIN-${n}`))
  const own = [recStep('read-ticket', 0.2), recStep('comment', 0.3)]
  const rows = [...dirs.map((d, i) => verify(`BCIN-${i + 1}`, own, { startedAt: `2026-11-21T0${i + 1}:00:00Z` })), sharedRow({ skill: 'defect-verify', runDir: dirs[0], sessionId: 's7', usd: 0.7, runs: dirs })]
  const out = view(rows)

  it('the shared usage is one "(not recorded)" row, counted once, not once per run', () => {
    expect(out.steps.find((s) => s.name === '(not recorded)')).toMatchObject({ runs: 1, usd: 0.7, tokens: 700 })
    expect(out.steps.find((s) => s.name === 'read-ticket')).toMatchObject({ runs: 7, tokens: 1400 })
    expect(out.steps.map((s) => s.name)).toEqual(['read-ticket', 'comment', '(not recorded)'])
  })
})

describe('costSteps: filters and scope', () => {
  const rows = [
    verify('BCIN-1', [recStep('read-ticket', 0.2)], { startedAt: '2026-11-20T01:00:00Z' }),
    verify('BCIN-2', [recStep('comment', 0.3)], { n: 2, startedAt: '2026-11-22T01:00:00Z', context: { jira_key: 'BCIN-2', pipeline: 'grid' } }),
    recordRow({ skill: 'qa-test-run', taskType: 'test_run', runDir: 'qa-test-run/BCIN-3/runs/r1', steps: [recStep('verdict', 0.4)] }),
  ]
  const names = (filter) => view(rows, filter).steps.map((s) => s.name)

  it('the date range keeps only the records inside it', () => {
    expect(names({ from: '2026-11-19', to: '2026-11-21' })).toEqual(['read-ticket'])
  })
  it('a dimension filter applies to the records as on the Spend', () => {
    expect(names({ pipeline: 'grid' })).toEqual(['comment'])
  })
  it('another function\'s records are not this function\'s steps', () => {
    expect(names({})).toEqual(['read-ticket', 'comment'])
  })
  it('nothing in span → empty lists', () => {
    expect(view(rows, { from: '2026-12-01' })).toEqual({ steps: [], runs: [], sessions: [], rateAsOf: null, models: [] })
  })
})

describe('costSteps: stages (Automation review: analyze · hand check · file)', () => {
  const RUN = 'automation-review/libraryhome/2026-11-21'
  const STAGE = { 'automation-review': 'analyze', 'automation-review-hand': 'hand check', 'automation-review-file': 'file' }
  const opts = { skills: new Set(Object.keys(STAGE)), filter: {}, stageOf: (skill) => STAGE[skill], stages: ['analyze', 'hand check', 'file'] }
  const reviewRun = recordRow({
    skill: 'automation-review', taskType: 'review_run', runDir: RUN, taskId: 'review_run:lib', steps: [recStep('gather', 0.2), recStep('judge', 1), recStep('render', 0.1)],
    attempts: [recAttempt(1, 'review', 1.3, { startedAt: '2026-11-21T01:00:00Z' })],
  })
  const triage = recordRow({
    skill: 'automation-review', taskType: 'failure_triage', runDir: RUN, taskId: 'TC1',
    attempts: [recAttempt(1, 'judge', 0.4), recAttempt(2, 'hand', 1.2), recAttempt(3, 'file', 0.1)],
  })
  const out = costSteps([reviewRun, triage], opts)

  it('a record paid by one stage keeps its steps; a record split across stages reads each stage\'s part as not recorded', () => {
    expect(out.steps.map((s) => [s.kind, s.stage, s.name])).toEqual([
      ['stage', 'analyze', 'analyze'], ['step', 'analyze', 'gather'], ['step', 'analyze', 'judge'], ['step', 'analyze', 'render'], ['step', 'analyze', '(not recorded)'],
      ['stage', 'hand check', 'hand check'], ['step', 'hand check', '(not recorded)'],
      ['stage', 'file', 'file'], ['step', 'file', '(not recorded)'],
    ])
    expect(out.steps.find((s) => s.kind === 'stage' && s.stage === 'analyze').usd).toBeCloseTo(1.7, 12)
    expect(out.steps.find((s) => s.kind === 'stage' && s.stage === 'hand check').usd).toBeCloseTo(1.2, 12)
  })
  it('each stage part is a run with its stage and its own run key', () => {
    const ref = triage.source.ref
    expect(out.runs.filter((r) => r.record === ref).map((r) => [r.stage, r.runKey])).toEqual([
      ['analyze', ref], ['file', `${ref}#automation-review-file`], ['hand check', `${ref}#automation-review-hand`],
    ])
  })
  it('without stageOf the rows stay flat and runs carry no stage', () => {
    const flat = costSteps([reviewRun, triage], { skills: opts.skills, filter: {} })
    expect(flat.steps.some((s) => s.kind === 'stage')).toBe(false)
    expect(flat.runs[0].stage).toBeNull()
  })
})

// Review finding 1: a record split across the analyze · hand · file descriptors is one record on the Spend, known only
// when every paying attempt is; Cost by step follows the same rule, so its known sum and k of n equal the Spend's.
describe('costSteps: Automation review follows Spend per record', () => {
  const RUN = 'automation-review/libraryhome/2026-11-21'
  const STAGE = { 'automation-review': 'analyze', 'automation-review-hand': 'hand check', 'automation-review-file': 'file' }
  const skills = new Set(Object.keys(STAGE))
  const triage = (taskId, attempts) => recordRow({ skill: 'automation-review', taskType: 'failure_triage', runDir: RUN, taskId, attempts })
  const rows = [triage('A', [recAttempt(1, 'analyze', 1), recAttempt(2, 'hand', null)]), triage('B', [recAttempt(1, 'analyze', 2)])]
  const spend = taskTotals(FUNCTION_TASK_SOURCES['automation-review'].flatMap((s) => taskShares(s, rows)))
  const known = (steps) => steps.reduce((sum, s) => sum + (s.usd ?? 0), 0)

  it('flat: the steps\' known sum and coverage are the Spend\'s (a record with one unknown part is unknown)', () => {
    const out = costSteps(rows, { skills })
    expect([spend.costUsd, spend.costCoverage]).toEqual([2, { k: 1, n: 2 }])
    expect(known(out.steps.filter((s) => s.kind !== 'stage'))).toBe(spend.costUsd)
    expect(out.steps).toEqual([expect.objectContaining({ name: '(not recorded)', usd: 2, usdCoverage: { k: 1, n: 2 } })])
  })
  it('staged: the record\'s known analyze part is not counted while its hand part is unknown', () => {
    const out = costSteps(rows, { skills, stageOf: (skill) => STAGE[skill], stages: ['analyze', 'hand check', 'file'] })
    const stage = (name) => out.steps.find((s) => s.kind === 'stage' && s.stage === name)
    expect(stage('analyze')).toMatchObject({ usd: 2, usdCoverage: { k: 1, n: 2 } })
    expect(stage('hand check')).toMatchObject({ usd: null, usdCoverage: { k: 0, n: 1 } })
    expect(known(out.steps.filter((s) => s.kind === 'stage'))).toBe(spend.costUsd)
  })
})

// SPEC defect-verify-auto-mode C6: each step row's model and effort, and (byTicket) one row per Jira key.
describe('costSteps: model, effort and tickets per step', () => {
  const a = [recStep('read-ticket', 0.1, { model: 'claude-opus-5-5', effort: 'high' }), recStep('verdict', 0.2)]
  const b = [recStep('read-ticket', 0.3, { model: 'claude-opus-5-5', effort: 'medium' })]
  const rows = [
    verify('BCIN-1', a, { startedAt: '2026-11-21T01:00:00Z', context: { jira_key: 'BCIN-1', effort: 'high' } }),
    verify('BCIN-2', b, { n: 2, startedAt: '2026-11-22T01:00:00Z' }),
    verify('BCIN-1', [recStep('read-ticket', 0.4)], { n: 3, startedAt: '2026-11-23T01:00:00Z' }),
  ]
  const out = costSteps(rows, { skills: SKILLS, byTicket: true })
  const step = (name) => out.steps.find((s) => s.name === name)

  it('a step row lists its distinct models and efforts; a step with none falls back to the record\'s', () => {
    expect(step('read-ticket')).toMatchObject({ models: ['claude-opus-5-5'], efforts: ['high', 'medium'] })
    expect(step('verdict')).toMatchObject({ models: ['claude-opus-5-5'], efforts: ['high'] })
  })

  it('byTicket: one row per Jira key with runs, tokens, USD, AI and wall time, model and effort', () => {
    expect(step('read-ticket').tickets.map((t) => [t.key, t.runs, t.tokens, t.efforts])).toEqual([
      ['BCIN-1', 2, 500, ['high']], ['BCIN-2', 1, 300, ['medium']],
    ])
    expect(step('read-ticket').tickets[0]).toMatchObject({ usd: expect.closeTo(0.5, 12), aiMs: 120_000, wallMs: 120_000, models: ['claude-opus-5-5'] })
  })

  it('without byTicket, step rows carry no tickets', () => {
    expect(view(rows).steps[0].tickets).toBe(undefined)
  })
})

// SPEC defect-verify-auto-mode C2: the efforts each model ran at, from the steps (the record's when a step names none).
describe('costSteps: model efforts', () => {
  it('one entry per model with its distinct efforts, by model; a model with no effort has []', () => {
    const rows = [
      verify('BCIN-1', [recStep('read-ticket', 0.1, { model: 'claude-opus-5-5', effort: 'high' }), recStep('verdict', 0.1, { model: 'gpt-6.2-sol' })]),
      verify('BCIN-2', [recStep('read-ticket', 0.1, { effort: 'medium' })], { n: 2 }),
    ]
    expect(view(rows).models).toEqual([
      { model: 'claude-opus-5-5', efforts: ['high', 'medium'] }, { model: 'gpt-6.2-sol', efforts: [] },
    ])
    expect(view([]).models).toEqual([])
  })
})
