import { describe, it, expect } from 'vitest'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { attemptCostsOf, runEffortLevelOf, singleRunUsage } from '../../lib/verify/runUsage.mjs'
import { runShareUsage } from '../../lib/verify/runShare.mjs'

const T = (s) => `2026-11-21T${s}.000Z`
const ms = (s) => Date.parse(T(s))
const OPUS = 'claude-opus-5-5'
const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const usdOf = (main, sub = []) => costSessionUsage({ main, subagents: sub.length ? [{ id: 's', usage: sub }] : [] }).usd

const main = [entry('09:59:00', 1000), entry('10:05:00', 2000), entry('10:10:00', 3000), entry('10:11:00', 4000)]
const sub = [entry('10:06:00', 5000), entry('10:12:00', 6000)]
const session = {
  sessionId: 's1',
  main: { measured: true, usage: main, active: [{ ts: T('09:59:00'), ms: 1000 }, { ts: T('10:05:00'), ms: 2000 }] },
  subagents: [{ namesThisRun: true, namesOtherRun: false, usage: sub, active: [{ ts: T('10:06:00'), ms: 3000 }, { ts: T('10:12:00'), ms: 4000 }] }],
}

describe('singleRunUsage (no session peers)', () => {
  it('clips main and subagent usage and active time to the stamp window, bounds included', () => {
    const run = singleRunUsage({ session, from: T('10:00:00'), to: T('10:10:00') })
    expect(run.main.map((e) => e.input)).toEqual([2000, 3000])
    expect(run.mainActive).toEqual([{ ts: T('10:05:00'), ms: 2000 }])
    expect(run.subagents).toHaveLength(1)
    expect(run.subagents[0].usage.map((e) => e.input)).toEqual([5000])
    expect(run.subagents[0].active).toEqual([{ ts: T('10:06:00'), ms: 3000 }])
  })
  it('is a reason when the session has no id or was not measured', () => {
    expect(singleRunUsage({ session: { sessionId: null }, from: T('10:00:00'), to: T('10:10:00') })).toEqual({ reason: 'NO_SESSION' })
    expect(singleRunUsage({ session: { sessionId: 's1', main: { measured: false, reason: 'codex session' }, subagents: [] }, from: T('10:00:00'), to: T('10:10:00') }))
      .toEqual({ reason: 'codex session' })
  })
  it('leaves active time null when the session carries none', () => {
    const plain = { sessionId: 's1', main: { measured: true, usage: main }, subagents: [{ usage: sub }] }
    const run = singleRunUsage({ session: plain, from: T('10:00:00'), to: T('10:10:00') })
    expect(run.mainActive).toBeNull()
    expect(run.subagents[0].active).toBeNull()
  })
})

describe('run usage requests (auto-mode A6)', () => {
  const req = (s, effort) => ({ ts: T(s), model: OPUS, effort })
  const withReq = {
    ...session,
    main: { ...session.main, requests: [req('09:59:00', 'low'), req('10:05:00', 'high')] },
    subagents: [{ ...session.subagents[0], requests: [req('10:06:00', 'medium'), req('10:12:00', 'max')] }],
  }
  it('a single run clips main and subagent requests to the stamp window', () => {
    const run = singleRunUsage({ session: withReq, from: T('10:00:00'), to: T('10:10:00') })
    expect(run.mainRequests.map((r) => r.effort)).toEqual(['high'])
    expect(run.subagents[0].requests.map((r) => r.effort)).toEqual(['medium'])
  })
  it('a session without requests gives null', () => {
    const run = singleRunUsage({ session, from: T('10:00:00'), to: T('10:10:00') })
    expect(run.mainRequests).toBeNull()
    expect(run.subagents[0].requests).toBeNull()
  })
  it('a batch run keeps the main requests it owns and its subagents\' requests', () => {
    const runs = [{ id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:05:30') }] }]
    const run = runShareUsage({ session: withReq, selfId: 'A', runs })
    expect(run.mainRequests.map((r) => r.effort)).toEqual(['high'])
    expect(run.subagents[0].requests.map((r) => r.effort)).toEqual(['medium', 'max'])
  })
  it('both carry the session main requests up to the run end as sessionRequests (the effort in force; never priced)', () => {
    const single = singleRunUsage({ session: withReq, from: T('10:00:00'), to: T('10:10:00') })
    expect(single.sessionRequests.map((r) => r.effort)).toEqual(['low', 'high'])
    const runs = [{ id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:01:00') }] }]
    const share = runShareUsage({ session: withReq, selfId: 'A', runs })
    expect(share.mainRequests).toEqual([])
    expect(share.sessionRequests.map((r) => r.effort)).toEqual(['low'])
  })
  it('sessionRequests is null when the session log carried no requests', () => {
    expect(singleRunUsage({ session, from: T('10:00:00'), to: T('10:10:00') }).sessionRequests).toBeNull()
  })
})

describe('runEffortLevelOf', () => {
  const r = (effort) => ({ ts: T('10:00:00'), model: OPUS, effort })
  it('counts main and subagent requests together', () => {
    expect(runEffortLevelOf({ mainRequests: [r('high')], subagents: [{ requests: [r('medium'), r('medium')] }] })).toBe('medium')
  })
  it('is null with no requests, only null efforts, or an unmeasured run', () => {
    expect(runEffortLevelOf({ mainRequests: null, subagents: [{ requests: null }] })).toBeNull()
    expect(runEffortLevelOf({ mainRequests: [r(null)], subagents: [] })).toBeNull()
    expect(runEffortLevelOf({ reason: 'NO_SESSION' })).toBeNull()
  })
})

describe('runShareUsage (a batch run)', () => {
  const runs = [{ id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:05:30') }] }, { id: 'B', windows: [{ start: ms('10:09:00'), end: ms('10:20:00') }] }]
  it('holds the main entries the run owns and the subagents that name it', () => {
    const run = runShareUsage({ session, selfId: 'A', runs })
    expect(run.main.map((e) => e.input)).toEqual([2000])
    expect(run.mainActive).toEqual([{ ts: T('10:05:00'), ms: 2000 }])
    expect(run.subagents.map((s) => s.usage.length)).toEqual([2])
  })
  it('is a reason for a run with no trace, or an unmeasured session', () => {
    expect(runShareUsage({ session, selfId: 'C', runs: [...runs, { id: 'C', windows: [] }] })).toEqual({ reason: 'SHARED_SESSION_NO_TRACE' })
    expect(runShareUsage({ session: { main: { measured: false, reason: 'x' }, subagents: [] }, selfId: 'A', runs })).toEqual({ reason: 'x' })
  })
})

describe('subagent stage marker (P1.3)', () => {
  const marked = { ...session, subagents: [{ ...session.subagents[0], stage: 'build-inclusion' }, { namesThisRun: true, usage: sub }] }
  it('singleRunUsage carries each subagent stage (null when unmarked)', () => {
    const run = singleRunUsage({ session: marked, from: T('09:00:00'), to: T('11:00:00') })
    expect(run.subagents.map((s) => s.stage)).toEqual(['build-inclusion', null])
  })
  it('runShareUsage carries each subagent stage (null when unmarked)', () => {
    const runs = [{ id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:05:30') }] }]
    expect(runShareUsage({ session: marked, selfId: 'A', runs }).subagents.map((s) => s.stage)).toEqual(['build-inclusion', null])
  })
})

describe('attemptCostsOf', () => {
  it('splits one run usage over attempt windows; the attempts sum to the whole usage', () => {
    const run = singleRunUsage({ session, from: T('09:00:00'), to: T('11:00:00') })
    const windows = [{ startedAt: T('09:00:00'), endedAt: T('10:08:00') }, { startedAt: T('10:08:00'), endedAt: T('11:00:00') }]
    const [first, second] = attemptCostsOf({ run, windows })
    expect(first.transcriptFound).toBe(true)
    expect(first.usd).toBeCloseTo(usdOf(main.slice(0, 2), sub.slice(0, 1)), 12)
    expect(second.usd).toBeCloseTo(usdOf(main.slice(2), sub.slice(1)), 12)
    expect(first.usd + second.usd).toBeCloseTo(usdOf(main, sub), 12)
  })
  it('a reason makes every attempt unavailable', () => {
    expect(attemptCostsOf({ run: { reason: 'NO_SESSION' }, windows: [{}, {}] })).toEqual([
      { transcriptFound: false, reason: 'NO_SESSION' }, { transcriptFound: false, reason: 'NO_SESSION' },
    ])
  })
})
