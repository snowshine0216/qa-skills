import { describe, it, expect } from 'vitest'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { PHASES, runStepsOf, stageWindowsOf } from '../../lib/verify/runSteps.mjs'

const T = (s) => `2026-11-24T${s}.000Z`
const ms = (s) => Date.parse(T(s))
const OPUS = 'claude-opus-5-5'
const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: T(s) })
const pair = (name, open, close, end = 'close') => [stage(name, 'open', open), stage(name, end, close)]

// The 9 stages of BCIN-10936/20261124T0101Z-claude, same order and roughly the same times.
const FULL_TRACE = [
  ...pair('read-ticket', '01:01:58', '01:02:25'), ...pair('build-inclusion', '01:02:25', '01:02:56'),
  ...pair('case-list', '01:05:50', '01:05:51'), ...pair('approve-cases', '01:05:51', '01:05:52'),
  ...pair('browser-confirm', '01:05:53', '01:21:21'), ...pair('verdict', '01:21:57', '01:21:58'),
  ...pair('approve-verdict', '01:21:58', '01:38:04'), ...pair('comment', '01:38:05', '01:39:14'), ...pair('apply', '01:39:15', '01:39:19'),
]
const NOW = ms('02:00:00')

describe('PHASES', () => {
  it('names the 7 owner phases over the 9 trace stages', () => {
    expect(PHASES).toEqual({
      'read-ticket': 'Jira read', 'build-inclusion': 'Build inclusion', 'case-list': 'Case plan', 'approve-cases': 'Case plan',
      'browser-confirm': 'Case verify', verdict: 'Verdict', 'approve-verdict': 'Verdict', comment: 'Comment post', apply: 'Apply',
    })
  })
})

describe('stageWindowsOf', () => {
  it('gives each trace step its phase, status and group; batch-dispatch is never a run stage', () => {
    const trace = [...pair('batch-dispatch', '01:00:00', '01:01:00'), ...pair('read-ticket', '01:01:58', '01:02:25'),
      ...pair('approve-cases', '01:05:51', '01:05:52'), ...pair('browser-confirm', '01:05:53', '01:21:21', 'fail'), stage('comment', 'open', '01:38:05')]
    expect(stageWindowsOf({ trace, nowMs: NOW, subagentRan: false })).toEqual([
      { name: 'read-ticket', start: ms('01:01:58'), end: ms('01:02:25'), phase: 'Jira read', status: 'ok', group: 'agent' },
      { name: 'approve-cases', start: ms('01:05:51'), end: ms('01:05:52'), phase: 'Case plan', status: 'ok', group: 'gate' },
      { name: 'browser-confirm', start: ms('01:05:53'), end: ms('01:21:21'), phase: 'Case verify', status: 'failed', group: 'agent' },
      { name: 'comment', start: ms('01:38:05'), end: NOW, phase: 'Comment post', status: 'open', group: 'agent' },
    ])
  })
  it('browser-confirm is group subagent when a subagent ran in it', () => {
    const [w] = stageWindowsOf({ trace: pair('browser-confirm', '01:05:53', '01:21:21'), nowMs: NOW, subagentRan: true })
    expect(w.group).toBe('subagent')
  })
  it('a stage outside the 7 phases has no phase; a reopened stage takes its last status', () => {
    const trace = [...pair('extra', '01:00:00', '01:00:10'), ...pair('read-ticket', '01:01:00', '01:01:10', 'fail'), ...pair('read-ticket', '01:02:00', '01:02:10')]
    const windows = stageWindowsOf({ trace, nowMs: NOW, subagentRan: false })
    expect(windows[0]).not.toHaveProperty('phase')
    expect(windows.slice(1).map((w) => w.status)).toEqual(['ok', 'ok'])
  })
})

describe('runStepsOf (full 9-stage run)', () => {
  const main = [entry('01:02:00', 1000), entry('01:02:40', 2000), entry('01:04:00', 300), entry('01:05:51', 400),
    entry('01:21:57', 500), entry('01:30:00', 600), entry('01:38:30', 700), entry('01:39:16', 800)]
  const sub = [entry('01:10:00', 9000), entry('01:15:00', 9100)]
  const run = {
    main, mainActive: [{ ts: T('01:02:00'), ms: 5000 }, { ts: T('01:04:00'), ms: 7000 }],
    subagents: [{ id: 'a', usage: sub, active: [{ ts: T('01:10:00'), ms: 60000 }] }],
  }
  const steps = runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run })

  it('one step per stage in first-seen order, plus (between steps) for usage outside every stage', () => {
    expect(steps.map((s) => s.name)).toEqual(['read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'browser-confirm',
      'verdict', 'approve-verdict', 'comment', 'apply', '(between steps)'])
    expect(new Set(steps.filter((s) => s.phase).map((s) => s.phase)).size).toBe(7)
    expect(steps.at(-1)).toMatchObject({ group: 'unrecorded' })
    expect(steps.at(-1)).not.toHaveProperty('phase')
  })
  it('gates are group gate, browser-confirm holds the subagent and is group subagent', () => {
    const by = Object.fromEntries(steps.map((s) => [s.name, s]))
    expect(by['approve-cases'].group).toBe('gate')
    expect(by['approve-verdict'].group).toBe('gate')
    expect(by['browser-confirm'].group).toBe('subagent')
    expect(by['browser-confirm'].llm_cost_usd).toBeCloseTo(costSessionUsage(sub).usd, 12)
    expect(by['browser-confirm'].ai_seconds).toBe(60)
    expect(by['read-ticket'].ai_seconds).toBe(5)
    expect(by['read-ticket'].wall_seconds).toBe(27)
    expect(steps.every((s) => s.status === undefined || s.status === 'ok')).toBe(true)
  })
  it('step costs sum to the run usage cost', () => {
    const total = costSessionUsage({ main, subagents: [{ id: 'a', usage: sub }] }).usd
    expect(steps.reduce((sum, s) => sum + s.llm_cost_usd, 0)).toBeCloseTo(total, 12)
  })
  it('without active time ai_seconds is null', () => {
    const [first] = runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run: { ...run, mainActive: null, subagents: [{ id: 'a', usage: sub, active: null }] } })
    expect(first.ai_seconds).toBeNull()
  })
  it('is null for a run with no stage', () => {
    expect(runStepsOf({ trace: [], nowMs: NOW, run })).toBeNull()
  })
  it('steps carry the most-used model and effort of the run requests; browser-confirm takes its subagent\'s', () => {
    const req = (s, effort) => ({ ts: T(s), model: OPUS, effort })
    const withReq = { ...run, mainRequests: [req('01:02:00', 'high'), req('01:02:01', 'high'), req('01:02:40', 'medium')],
      subagents: [{ ...run.subagents[0], requests: [req('01:10:00', 'low')] }] }
    const by = Object.fromEntries(runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run: withReq }).map((s) => [s.name, s]))
    expect(by['read-ticket']).toMatchObject({ model: OPUS, effort: 'high' })
    expect(by['build-inclusion']).toMatchObject({ model: OPUS, effort: 'medium' })
    expect(by['browser-confirm']).toMatchObject({ model: OPUS, effort: 'low' })
    expect(by.verdict).toMatchObject({ model: OPUS, effort: 'medium' })
  })
  it('without requests the steps have no model or effort key (records before A6 stay identical)', () => {
    expect(steps.some((s) => 'effort' in s || 'model' in s)).toBe(false)
  })
})

describe('runStepsOf (cost unavailable)', () => {
  const trace = [...pair('read-ticket', '01:01:58', '01:02:25'), ...pair('approve-cases', '01:05:51', '01:05:52'),
    ...pair('browser-confirm', '01:05:53', '01:21:21', 'fail'), ...pair('read-ticket', '01:30:00', '01:30:10')]
  const steps = runStepsOf({ trace, nowMs: NOW, run: { reason: 'NO_SESSION' } })

  it('one step per stage, same names, phases, groups and statuses, no (between steps)', () => {
    expect(steps.map(({ name, phase, group, status }) => ({ name, phase, group, status }))).toEqual([
      { name: 'read-ticket', phase: 'Jira read', group: 'agent', status: 'ok' },
      { name: 'approve-cases', phase: 'Case plan', group: 'gate', status: 'ok' },
      { name: 'browser-confirm', phase: 'Case verify', group: 'agent', status: 'failed' },
    ])
  })
  it('null cost, tokens, AI and machine time; wall seconds from the stage windows (reopened stages merged)', () => {
    expect(steps.map((s) => s.wall_seconds)).toEqual([37, 1, 928])
    expect(steps.every((s) => s.llm_cost_usd === null && s.tokens === null && s.ai_seconds === null && s.machine_seconds === null)).toBe(true)
  })
  it('is null when no stage was traced', () => {
    expect(runStepsOf({ trace: [], nowMs: NOW, run: { reason: 'NO_SESSION' } })).toBeNull()
  })
})

describe('runStepsOf (subagent stage marker, P1.3)', () => {
  const main = [entry('01:02:00', 1000), entry('01:10:00', 2000)]
  const marked = [entry('01:02:40', 7000)]
  const plain = [entry('01:12:00', 9000)]
  const run = { main, mainActive: null, subagents: [
    { id: 'a', usage: marked, active: null, stage: 'build-inclusion' },
    { id: 'b', usage: plain, active: null, stage: null },
  ] }
  const by = Object.fromEntries(runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run }).map((s) => [s.name, s]))

  it('a marked subagent is priced on its stage, which becomes group subagent; an unmarked one stays on browser-confirm', () => {
    expect(by['build-inclusion'].llm_cost_usd).toBeCloseTo(costSessionUsage(marked).usd, 12)
    expect(by['build-inclusion'].group).toBe('subagent')
    expect(by['browser-confirm'].llm_cost_usd).toBeCloseTo(costSessionUsage([main[1], ...plain]).usd, 12)
    expect(by['browser-confirm'].group).toBe('subagent')
    expect(by['read-ticket'].group).toBe('agent')
  })
  it('a marker naming an untraced stage falls back to browser-confirm', () => {
    const odd = { ...run, subagents: [{ id: 'a', usage: marked, active: null, stage: 'nope' }] }
    const steps = Object.fromEntries(runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run: odd }).map((s) => [s.name, s]))
    expect(steps['browser-confirm'].group).toBe('subagent')
    expect(steps['build-inclusion'].group).toBe('agent')
  })
  it('gates stay group gate even when a subagent is marked on one', () => {
    const gate = { ...run, subagents: [{ id: 'a', usage: marked, active: null, stage: 'approve-cases' }] }
    const steps = Object.fromEntries(runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run: gate }).map((s) => [s.name, s]))
    expect(steps['approve-cases'].group).toBe('gate')
  })
})

describe('runStepsOf (model and effort in force, sparse requests)', () => {
  const SONNET = 'claude-sonnet-5'
  const at = (s, input, model) => ({ ...entry(s, input), model })
  const req = (s, effort, model = OPUS) => ({ ts: T(s), model, effort })
  const main = [at('01:02:40', 100, SONNET), at('01:02:41', 100, OPUS), at('01:02:42', 100, SONNET), entry('01:04:00', 300), entry('01:21:57', 500), entry('01:30:00', 600)]
  const sub = [at('01:10:00', 9000, SONNET)]
  const run = {
    main, mainActive: null, mainRequests: [req('01:05:50', 'high'), req('01:21:57', null), req('01:39:16', 'low')],
    subagents: [{ id: 'a', usage: sub, active: null, requests: [req('01:09:00', 'medium', SONNET)], stage: null }],
  }
  const by = Object.fromEntries(runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run }).map((s) => [s.name, s]))

  it('a step with no request in its window takes the most-used model of the entries priced on it', () => {
    expect(by['build-inclusion'].model).toBe(SONNET)
    expect(by.verdict.model).toBe(OPUS)
  })
  it('a step with no priced entry takes the model of the last main request or entry at or before its end', () => {
    expect(by['approve-cases'].model).toBe(OPUS)
    expect(by.comment.model).toBe(OPUS)
  })
  it('a step before any request or entry keeps model null; before any request, effort null', () => {
    expect(by['read-ticket']).toMatchObject({ model: null, effort: null })
    expect(by['build-inclusion'].effort).toBeNull()
  })
  it('effort is the last known effort of a request at or before the step end (main, or the step\'s own subagent)', () => {
    expect(by['approve-cases'].effort).toBe('high')
    expect(by['browser-confirm'].effort).toBe('medium')
    expect(by.verdict.effort).toBe('high')
  })
  it('a window request model still wins over the priced entries', () => {
    expect(by['browser-confirm'].model).toBe(SONNET)
  })
  it('(between steps) is filled using the run end', () => {
    expect(by['(between steps)']).toMatchObject({ model: OPUS, effort: 'low' })
  })
  it('a batch share with no main request of its own takes model and effort from the session requests in force', () => {
    const share = { ...run, mainRequests: [], sessionRequests: [req('01:01:00', 'max', SONNET)] }
    const steps = Object.fromEntries(runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run: share }).map((s) => [s.name, s]))
    expect(steps['read-ticket']).toMatchObject({ model: SONNET, effort: 'max' })
    expect(steps.verdict).toMatchObject({ model: OPUS, effort: 'max' })
    expect(steps['browser-confirm'].effort).toBe('medium')
  })
  it('a run without requests still has no model or effort key', () => {
    const steps = runStepsOf({ trace: FULL_TRACE, nowMs: NOW, run: { ...run, mainRequests: null } })
    expect(steps.some((s) => 'effort' in s || 'model' in s)).toBe(false)
  })
})
