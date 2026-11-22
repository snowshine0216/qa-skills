// Cost by step (SPEC-verify-areview-cost §4.1, §4.8, §3 rule 3): the function's sessions split into
// run steps, a "(shared)" row taken once per session, a "steps not recorded" row for runs with no
// step records, and a per-session reconciliation. Pure: real ledger rows in, real values out.
import { describe, expect, it } from 'vitest'
import { costSteps } from '../../lib/ui/costSteps.mjs'

const SKILLS = new Set(['defect-verify'])
const source = { kind: 't', ref: 'x', hash: null, readAt: '2026-11-22T00:00:00Z' }
const tok = (n) => ({ input: n, output: 0, cacheRead: 0, cacheCreation: 0 })
const ZERO = { tokens: tok(0), usd: 0 }
const part = (usd, n = usd * 1000) => ({ tokens: tok(n), usd })

const sessionRow = (id, runDirs, facts = {}, date = '2026-11-21') => ({
  id: `session-usage:claude:${id}`, lane: 'session-usage', date, project: null, view: null, job: null, model: null, source,
  facts: {
    runtime: 'claude', sessionId: id, status: 'reported', costUsd: 10, costSource: 'reported', activeMs: 1000,
    runs: runDirs.map((runDir) => ({ skill: 'defect-verify', runDir })), attribution: { class: 'shared-skill', rowIds: [], features: [] }, ...facts,
  },
})

const summary = (patch = {}) => ({
  pricedTotal: part(1), restOfSession: ZERO, shared: { ...ZERO, runs: [] }, notRecorded: { ...ZERO, runs: [] }, rateAsOf: '2026-08-26', ...patch,
})

const step = (name, usd, patch = {}) => ({ name, status: 'done', wallMs: 1000, gateWaitMs: 0, tokens: tok(usd * 1000), byModel: {}, usd, usdSource: 'priced', ...patch })
const totalsOf = (steps, patch = {}) => {
  const own = steps.filter((s) => !s.shared)
  return { wallMs: own.reduce((a, s) => a + s.wallMs, 0), gateWaitMs: 0, tokens: tok(own.reduce((a, s) => a + s.tokens.input, 0)), usd: own.reduce((a, s) => a + s.usd, 0), usdSource: 'priced', unpricedModels: [], ...patch }
}

const runRow = (sessionId, runDir, { steps = [], stepsFrom = 'trace', start = '2026-11-21T01:00:00Z', session = summary(), totals, reason } = {}) => ({
  id: `run-cost:claude:${sessionId}:${runDir}`, lane: 'run-cost', date: '2026-11-21', project: null, view: null, job: null, model: null, source,
  facts: {
    skill: 'defect-verify', runDir, sessionId, window: { start, end: null }, stepsFrom,
    steps, totals: stepsFrom === 'none' ? null : totals ?? totalsOf(steps), ...(reason ? { reason } : {}), sharedWith: [], session,
  },
})

const dir = (key, n = 1) => `defect-verify/${key}/2026112${n}T0100Z-claude`

describe('costSteps: one recorded run', () => {
  const steps = [step('read-ticket', 0.2), step('build-inclusion', 0.5), step('approve-cases', 0, { wallMs: 0, gateWaitMs: 60000 }), step('(between steps)', 0.3, { status: 'between', wallMs: 0 })]
  const rows = [sessionRow('s1', [dir('BCIN-1')], { costUsd: 1 }), runRow('s1', dir('BCIN-1'), { steps, totals: totalsOf(steps, { usd: 1, usdSource: 'reported', pricedUsd: 1 }), session: summary() })]
  const out = costSteps(rows, { skills: SKILLS, filter: {} })

  it('lists each step with runs, tokens, USD, its sources and time; "(between steps)" after the trace steps', () => {
    expect(out.steps.map((s) => [s.name, s.runs, s.usd, s.tokens])).toEqual([
      ['read-ticket', 1, 0.2, 200], ['build-inclusion', 1, 0.5, 500], ['approve-cases', 1, 0, 0], ['(between steps)', 1, 0.3, 300],
    ])
    expect(out.steps[2]).toMatchObject({ wallMs: 0, gateWaitMs: 60000, usdSources: ['priced'] })
  })
  it('carries AI time (aiMs) apart from wall time on steps, step rows and run totals', () => {
    const timed = [step('verdict', 0.1, { wallMs: 9000, aiMs: 2000 })]
    const out2 = costSteps([sessionRow('s2', [dir('BCIN-2')]), runRow('s2', dir('BCIN-2'), { steps: timed, totals: totalsOf(timed, { aiMs: 2000 }) })], { skills: SKILLS, filter: {} })
    expect(out2.steps[0]).toMatchObject({ name: 'verdict', aiMs: 2000, wallMs: 9000 })
    expect(out2.runs[0].steps[0]).toMatchObject({ aiMs: 2000, wallMs: 9000 })
    expect(out2.runs[0].totals).toMatchObject({ aiMs: 2000, wallMs: 9000 })
  })
  it('the run carries its key, session, source and totals; its session reconciles at the reported total', () => {
    expect(out.runs).toEqual([expect.objectContaining({ runDir: dir('BCIN-1'), key: 'BCIN-1', sessionId: 's1', runtime: 'claude', stepsFrom: 'trace' })])
    expect(out.runs[0].totals).toMatchObject({ usd: 1, usdSource: 'reported', tokens: 1000 })
    expect(out.sessions).toEqual([expect.objectContaining({ sessionId: 's1', total: 1, usdSource: 'reported', runsSum: 1, reconciles: true })])
    expect(out.rateAsOf).toBe('2026-08-26')
  })
})

describe('costSteps: step order and sums across sessions', () => {
  const a = [step('read-ticket', 0.1), step('build-inclusion', 0.2), step('comment', 0.1)]
  const b = [step('read-ticket', 0.3), step('case-list', 0.1), step('build-inclusion', 0.4)]
  const rows = [
    sessionRow('s1', [dir('BCIN-1')]), runRow('s1', dir('BCIN-1'), { steps: a, start: '2026-11-21T01:00:00Z', session: summary({ pricedTotal: part(0.4) }) }),
    sessionRow('s2', [dir('BCIN-2', 2)], {}, '2026-11-22'), runRow('s2', dir('BCIN-2', 2), { steps: b, start: '2026-11-22T01:00:00Z', session: summary({ pricedTotal: part(0.8) }) }),
  ]
  const out = costSteps(rows, { skills: SKILLS, filter: {} })

  it('step order is first-seen order in the traces, oldest run first', () => {
    expect(out.steps.map((s) => s.name)).toEqual(['read-ticket', 'build-inclusion', 'comment', 'case-list'])
  })
  it('a step in two runs adds both; runs are listed newest first', () => {
    expect(out.steps[0]).toMatchObject({ runs: 2, tokens: 400, wallMs: 2000 })
    expect(out.steps[0].usd).toBeCloseTo(0.4, 12)
    expect(out.runs.map((r) => r.key)).toEqual(['BCIN-2', 'BCIN-1'])
  })
  it('a priced session reconciles to its priced total', () => {
    expect(out.sessions.map((s) => [s.sessionId, s.usdSource, s.reconciles])).toEqual([['s2', 'priced', true], ['s1', 'priced', true]])
    expect(out.sessions[0].reportedUsd).toBe(10)
  })
  it('an unpriced step makes its USD unknown, never 0', () => {
    const unpriced = [step('read-ticket', 0.1, { usd: null, usdSource: null })]
    const more = [...rows, sessionRow('s3', [dir('BCIN-3', 3)]), runRow('s3', dir('BCIN-3', 3), { steps: unpriced, totals: totalsOf([step('x', 0)], { usd: null, usdSource: null }) })]
    expect(costSteps(more, { skills: SKILLS, filter: {} }).steps[0].usd).toBeNull()
  })
})

describe('costSteps: legacy runs with no step records', () => {
  const legacy = ['BCED-1', 'BCED-2', 'BCED-3'].map((k) => dir(k))
  const noTranscript = summary({ pricedTotal: { tokens: null, usd: null }, restOfSession: { tokens: null, usd: null }, shared: { tokens: null, usd: null, runs: [] }, notRecorded: { tokens: null, usd: null, runs: legacy } })
  const rows = [sessionRow('old', legacy, { costUsd: 7.96 }), ...legacy.map((d) => runRow('old', d, { stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED', session: noTranscript }))]
  const out = costSteps(rows, { skills: SKILLS, filter: {} })

  it('a "steps not recorded" row shows the session cost once with how many runs share it', () => {
    expect(out.steps).toEqual([expect.objectContaining({ name: 'steps not recorded', kind: 'not-recorded', runs: 3, usd: 7.96, usdSources: ['reported'], sessions: [{ runtime: 'claude', sessionId: 'old', runs: 3, usd: 7.96, usdSource: 'reported' }] })])
  })
  it('each legacy run reads not recorded; the whole session is the not-recorded part and reconciles', () => {
    expect(out.runs.map((r) => [r.key, r.stepsFrom, r.totals])).toEqual([['BCED-1', 'none', null], ['BCED-2', 'none', null], ['BCED-3', 'none', null]])
    expect(out.sessions[0]).toMatchObject({ total: 7.96, usdSource: 'reported', runsSum: 0, notRecorded: 7.96, shared: null, restOfSession: null, wholeSessionUnsplit: true, reconciles: true })
  })
  it('a member session with no run-cost rows at all is not recorded too', () => {
    const bare = costSteps([sessionRow('bare', [dir('BCED-9')], { costUsd: 2 })], { skills: SKILLS, filter: {} })
    expect(bare.runs.map((r) => [r.key, r.stepsFrom])).toEqual([['BCED-9', 'none']])
    expect(bare.steps[0]).toMatchObject({ name: 'steps not recorded', runs: 1, usd: 2 })
  })
})

describe('costSteps: one session shared by 7 runs', () => {
  const dirs = [1, 2, 3, 4, 5, 6, 7].map((n) => dir(`BCIN-${n}`))
  const session = summary({ pricedTotal: part(4.5), shared: { ...part(0.7), runs: dirs }, restOfSession: part(0.3), notRecorded: { ...ZERO, runs: [] } })
  const own = (i) => [step('read-ticket', 0.2), step('comment', 0.3), step('(shared)', 0.7, { status: 'shared', shared: true })]
  const rows = [sessionRow('s7', dirs, { costUsd: 7.96 }), ...dirs.map((d, i) => runRow('s7', d, { steps: own(i), start: `2026-11-21T0${i + 1}:00:00Z`, session }))]
  const out = costSteps(rows, { skills: SKILLS, filter: {} })

  it('the shared usage is one row, counted once for the session, not once per run', () => {
    const shared = out.steps.find((s) => s.name === '(shared)')
    expect(shared).toMatchObject({ kind: 'shared', runs: 7, usd: 0.7, tokens: 700 })
    expect(out.steps.find((s) => s.name === 'read-ticket')).toMatchObject({ runs: 7, tokens: 1400 })
  })
  it('Σ runs + shared + rest of session + not recorded = the priced session total', () => {
    const [s] = out.sessions
    expect(s).toMatchObject({ sessionId: 's7', runs: 7, usdSource: 'priced', total: 4.5, shared: 0.7, restOfSession: 0.3, notRecorded: 0, reportedUsd: 7.96, reconciles: true })
    expect(s.runsSum).toBeCloseTo(3.5, 12)
  })
})

describe('costSteps: filters and scope', () => {
  const rows = [
    sessionRow('in', [dir('BCIN-1')], { attribution: { class: 'single', rowIds: [], features: ['BCIN-100'] } }, '2026-11-20'),
    runRow('in', dir('BCIN-1'), { steps: [step('read-ticket', 0.2)], session: summary({ pricedTotal: part(0.2) }) }),
    sessionRow('late', [dir('BCIN-2')], { attribution: { class: 'single', rowIds: [], features: ['BCIN-200'] } }, '2026-11-22'),
    runRow('late', dir('BCIN-2'), { steps: [step('comment', 0.3)], session: summary({ pricedTotal: part(0.3) }) }),
    sessionRow('cross', [dir('BCIN-3')], { runs: [{ skill: 'defect-verify', runDir: dir('BCIN-3') }, { skill: 'qa-test-run', runDir: 'qa-test-run/BCIN-3/runs/r1' }] }),
    runRow('cross', dir('BCIN-3'), { steps: [step('verdict', 0.4)], session: summary({ pricedTotal: part(0.4) }) }),
  ]
  const names = (filter) => costSteps(rows, { skills: SKILLS, filter }).steps.map((s) => s.name)

  it('the date range keeps only the sessions inside it, with their runs', () => {
    expect(names({ from: '2026-11-19', to: '2026-11-21' })).toEqual(['read-ticket'])
  })
  it('the feature filter keeps the sessions that paid for that feature', () => {
    expect(names({ feature: 'BCIN-200' })).toEqual(['comment'])
  })
  it('a session shared with another function and no readable transcript is not split here (the Spend lists it as shared)', () => {
    expect(names({})).toEqual(['read-ticket', 'comment'])
  })
  it('a session shared with another function whose transcript was read shows this function\'s runs (the Spend pays them)', () => {
    const read = rows.map((r) => (r.id === 'run-cost:claude:cross:' + dir('BCIN-3') ? { ...r, facts: { ...r.facts, session: { ...r.facts.session, transcriptFound: true } } } : r))
    expect(costSteps(read, { skills: SKILLS, filter: {} }).steps.map((s) => s.name)).toEqual(['read-ticket', 'comment', 'verdict'])
  })
  it('nothing in span → empty lists', () => {
    expect(costSteps(rows, { skills: SKILLS, filter: { from: '2026-12-01' } })).toEqual({ steps: [], runs: [], sessions: [], rateAsOf: null })
  })
})

describe('costSteps: stages (Automation review: analyze · hand check · file)', () => {
  const RUN = 'automation-review/20261121T0100Z-lib'
  const STAGE = { 'automation-review': 'analyze', 'automation-review-hand': 'hand check', 'automation-review-file': 'file' }
  const view = { skills: new Set(Object.keys(STAGE)), filter: {}, stageOf: (skill) => STAGE[skill], stages: ['analyze', 'hand check', 'file'] }
  const stamped = (skill) => ({ skill, runDir: RUN })
  const staged = (skill, runKey, steps, start) => {
    const row = runRow('ar1', runKey, { steps, start, session: summary({ pricedTotal: part(2.6), transcriptFound: true }) })
    return { ...row, id: `run-cost:claude:ar1:${runKey}`, facts: { ...row.facts, skill, runDir: RUN, runKey } }
  }
  const rows = [
    sessionRow('ar1', [], { runs: Object.keys(STAGE).map(stamped) }),
    staged('automation-review', RUN, [step('gather', 0.2), step('judge', 1), step('render', 0.1)], '2026-11-21T01:00:00Z'),
    staged('automation-review-hand', `${RUN}#hand`, [step('hand', 1), step('render', 0.2)], '2026-11-21T02:00:00Z'),
    staged('automation-review-file', `${RUN}#file`, [step('file', 0.1)], '2026-11-21T03:00:00Z'),
  ]
  const out = costSteps(rows, view)

  it('steps are grouped into stage header rows, each followed by its own steps', () => {
    expect(out.steps.map((s) => [s.kind, s.stage, s.name])).toEqual([
      ['stage', 'analyze', 'analyze'], ['step', 'analyze', 'gather'], ['step', 'analyze', 'judge'], ['step', 'analyze', 'render'],
      ['stage', 'hand check', 'hand check'], ['step', 'hand check', 'hand'], ['step', 'hand check', 'render'],
      ['stage', 'file', 'file'], ['step', 'file', 'file'],
    ])
    expect(out.steps.find((s) => s.kind === 'stage' && s.stage === 'hand check').usd).toBeCloseTo(1.2, 12)
  })
  it('each run carries its stage and its own run key (stages share one run folder)', () => {
    expect(out.runs.map((r) => [r.stage, r.runKey])).toEqual([['file', `${RUN}#file`], ['hand check', `${RUN}#hand`], ['analyze', RUN]])
  })
  it('without stageOf the rows stay flat and runs carry no stage', () => {
    const flat = costSteps(rows, { skills: view.skills, filter: {} })
    expect(flat.steps.some((s) => s.kind === 'stage')).toBe(false)
    expect(flat.runs[0].stage).toBeNull()
  })
})

// Real data (RTT verify, 2026-11-22): every run of a legacy session shares one stamp window, so the
// whole in-window cost is "shared" usage of runs that have no steps at all. It belongs in "steps not
// recorded" (once per session, shared by its runs); "(shared)" is only overlap between recorded runs.
describe('costSteps: a legacy session of 7 runs sharing one stamp window', () => {
  const dirs = [1, 2, 3, 4, 5, 6, 7].map((n) => dir(`BCED-${n}`))
  const session = summary({ transcriptFound: true, pricedTotal: part(49.52), shared: { ...part(48.52), runs: dirs }, restOfSession: part(1), notRecorded: { ...ZERO, runs: dirs } })
  const rows = [sessionRow('legacy', dirs, { costUsd: 49.52 }), ...dirs.map((d, i) => runRow('legacy', d, { stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED', start: `2026-11-21T0${i + 1}:00:00Z`, session }))]
  const out = costSteps(rows, { skills: SKILLS, filter: {} })

  it('no "(shared)" row: the in-window cost is the session\'s "steps not recorded", shared by its 7 runs', () => {
    expect(out.steps.map((s) => s.name)).toEqual(['steps not recorded'])
    expect(out.steps[0]).toMatchObject({ runs: 7, usd: 48.52, tokens: 48520, usdSources: ['priced'], sessions: [{ runtime: 'claude', sessionId: 'legacy', runs: 7, usd: 48.52, usdSource: 'priced' }] })
  })
  it('the session parts move with it and still add up to the priced total', () => {
    expect(out.sessions[0]).toMatchObject({ shared: 0, sharedRuns: 0, notRecorded: 48.52, notRecordedTokens: 48520, restOfSession: 1, total: 49.52, reconciles: true })
  })
  it('shared usage of runs that do have steps stays "(shared)"', () => {
    const mixed = summary({ pricedTotal: part(1), shared: { ...part(0.5), runs: [dirs[0], dirs[1]] }, restOfSession: part(0.5), notRecorded: { ...ZERO, runs: [dirs[1]] } })
    const two = [sessionRow('mix', [dirs[0], dirs[1]]), runRow('mix', dirs[0], { steps: [step('(shared)', 0.5, { shared: true })], totals: totalsOf([]), session: mixed }), runRow('mix', dirs[1], { stepsFrom: 'none', session: mixed })]
    expect(costSteps(two, { skills: SKILLS, filter: {} }).steps.find((s) => s.name === '(shared)')).toMatchObject({ usd: 0.5 })
  })
})

