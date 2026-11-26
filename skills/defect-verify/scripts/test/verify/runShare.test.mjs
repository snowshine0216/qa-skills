import { describe, it, expect } from 'vitest'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { attemptIndexOf, partitionMain, runShareCosts, stepWindowsOf } from '../../lib/verify/runShare.mjs'

const T = (s) => `2026-11-21T${s}.000Z`
const ms = (s) => Date.parse(T(s))
const OPUS = 'claude-opus-5-5'
const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const stage = (stageName, lifecycle, s) => ({ kind: 'stage', stage: stageName, lifecycle, ts: T(s) })
const usdOf = (main, subUsage = []) => costSessionUsage({ main, subagents: subUsage.length ? [{ id: 's', usage: subUsage }] : [] }).usd

describe('stepWindowsOf', () => {
  it('turns step records into windows, an open step runs to now, batch-dispatch is not a run window', () => {
    const records = [stage('batch-dispatch', 'open', '09:59:00'), stage('batch-dispatch', 'close', '10:00:00'),
      stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00'), stage('browser-confirm', 'open', '10:20:00')]
    expect(stepWindowsOf(records, ms('11:00:00'))).toEqual([{ start: ms('10:00:00'), end: ms('10:10:00') }, { start: ms('10:20:00'), end: ms('11:00:00') }])
  })
})

describe('partitionMain', () => {
  const runs = [
    { id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:30:00') }] },
    { id: 'B', windows: [{ start: ms('10:10:00'), end: ms('10:20:00') }] },
  ]
  it('gives each entry to exactly one run: the containing window that opened last; outside every window is rest', () => {
    const entries = [entry('10:05:00', 1), entry('10:15:00', 2), entry('10:25:00', 3), entry('10:45:00', 4)]
    const { byRun, rest } = partitionMain(entries, runs)
    expect(byRun.A.map((e) => e.input)).toEqual([1, 3])
    expect(byRun.B.map((e) => e.input)).toEqual([2])
    expect(rest.map((e) => e.input)).toEqual([4])
  })
  it('does not mutate its input', () => {
    const entries = Object.freeze([Object.freeze(entry('10:05:00', 1))])
    expect(() => partitionMain(entries, runs)).not.toThrow()
  })
})

describe('attemptIndexOf', () => {
  const windows = [{ startedAt: T('10:00:00'), endedAt: T('10:30:00') }, { startedAt: T('10:30:00'), endedAt: T('11:00:00') }]
  it('finds the window, and clamps an entry before the first or after the last window', () => {
    expect(attemptIndexOf(ms('10:10:00'), windows)).toBe(0)
    expect(attemptIndexOf(ms('10:40:00'), windows)).toBe(1)
    expect(attemptIndexOf(ms('09:00:00'), windows)).toBe(0)
    expect(attemptIndexOf(ms('12:00:00'), windows)).toBe(1)
  })
})

describe('runShareCosts (a batch: one session, several run folders)', () => {
  const runs = [
    { id: 'A', windows: [{ start: ms('10:00:00'), end: ms('10:10:00') }, { start: ms('10:20:00'), end: ms('10:30:00') }] },
    { id: 'B', windows: [{ start: ms('10:10:00'), end: ms('10:20:00') }] },
    { id: 'C', windows: [] },
  ]
  const main = [entry('10:05:00', 1000), entry('10:15:00', 2000), entry('10:25:00', 3000), entry('10:45:00', 4000)]
  const subA = [entry('10:22:00', 5000)]
  const sessionFor = (self) => ({
    main: { measured: true, usage: main },
    subagents: [{ namesThisRun: self === 'A', namesOtherRun: self !== 'A', usage: subA }],
  })
  const one = [{ startedAt: T('09:00:00'), endedAt: T('11:00:00') }]

  it('a run is priced on its own step windows and its own subagent, never the whole session', () => {
    const [a] = runShareCosts({ session: sessionFor('A'), selfId: 'A', runs, windows: one })
    const [b] = runShareCosts({ session: sessionFor('B'), selfId: 'B', runs, windows: one })
    expect(a.transcriptFound).toBe(true)
    expect(a.usd).toBeCloseTo(usdOf([main[0], main[2]], subA), 12)
    expect(b.usd).toBeCloseTo(usdOf([main[1]]), 12)
    expect(a.usd + b.usd).toBeLessThan(usdOf(main, subA))
  })
  it('splits a run share over its attempt windows', () => {
    const two = [{ startedAt: T('09:00:00'), endedAt: T('10:20:00') }, { startedAt: T('10:20:00'), endedAt: T('11:00:00') }]
    const [first, second] = runShareCosts({ session: sessionFor('A'), selfId: 'A', runs, windows: two })
    expect(first.usd).toBeCloseTo(usdOf([main[0]]), 12)
    expect(second.usd).toBeCloseTo(usdOf([main[2]], subA), 12)
  })
  it('a shared session with no trace for this run is unavailable, not the whole session', () => {
    const [c] = runShareCosts({ session: sessionFor('C'), selfId: 'C', runs, windows: one })
    expect(c).toEqual({ transcriptFound: false, reason: 'SHARED_SESSION_NO_TRACE' })
  })
  it('an unmeasured session is unavailable with its reason', () => {
    const [x] = runShareCosts({ session: { main: { measured: false, reason: 'codex session' }, subagents: [] }, selfId: 'A', runs, windows: one })
    expect(x).toEqual({ transcriptFound: false, reason: 'codex session' })
  })
})
