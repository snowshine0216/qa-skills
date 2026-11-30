// clipUsage.mjs: one session's usage clipped to a task's window (SPEC-plan-run-metrics M2/M3). Pure.
import { describe, expect, it } from 'vitest'
import { clipSessionUsage, sessionWindowOf, sessionsInOrder } from '../clipUsage.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const entry = (s, input) => ({ ts: T(s), model: 'claude-opus-5-5', input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const interval = (s, ms) => ({ ts: T(s), ms })

// readSessionUsage shape: subagents and active.subagents are index-aligned.
const read = {
  transcriptFound: true,
  main: [entry('08:59:00', 1), entry('09:10:00', 2), entry('10:30:00', 3)],
  subagents: [
    { id: 'a', agentType: null, task: 'Lane 1: QA_LANE_1', usage: [entry('09:20:00', 10), entry('10:40:00', 20)] },
    { id: 'b', agentType: null, task: 'other run lane QA_LANE_2', usage: [entry('10:45:00', 30)] },
  ],
  active: {
    main: [interval('09:10:00', 1000), interval('10:30:00', 2000)],
    subagents: [[interval('09:20:00', 500), interval('10:40:00', 700)], [interval('10:45:00', 900)]],
  },
}

describe('clipSessionUsage', () => {
  const clipped = clipSessionUsage({ read, from: T('09:00:00'), to: T('10:00:00') })

  it('keeps only main entries and intervals inside the window', () => {
    expect(clipped.main).toEqual([entry('09:10:00', 2)])
    expect(clipped.active).toEqual([interval('09:10:00', 1000)])
  })

  it('clips each subagent to the window and drops a subagent with no usage left', () => {
    expect(clipped.subagents).toEqual([
      { task: 'Lane 1: QA_LANE_1', usage: [entry('09:20:00', 10)], active: [interval('09:20:00', 500)] },
    ])
  })

  it('includes both window bounds', () => {
    const edge = clipSessionUsage({ read, from: T('09:10:00'), to: T('10:30:00') })
    expect(edge.main.map((e) => e.input)).toEqual([2, 3])
  })

  it('splits a session that worked two runs by stamp window, never evenly', () => {
    const later = clipSessionUsage({ read, from: T('10:00:00'), to: T('11:00:00') })
    expect(later.main).toEqual([entry('10:30:00', 3)])
    expect(later.subagents.map((s) => s.usage.map((e) => e.input))).toEqual([[20], [30]])
    expect(later.subagents[1].active).toEqual([interval('10:45:00', 900)])
  })

  it('gives null active lists when the transcript has none', () => {
    const noActive = clipSessionUsage({ read: { ...read, active: undefined }, from: T('09:00:00'), to: T('10:00:00') })
    expect(noActive.active).toBeNull()
    expect(noActive.subagents[0].active).toBeNull()
  })

  it('carries the session model when the read has one, and no key when it has none', () => {
    expect(clipSessionUsage({ read: { ...read, sessionModel: 'gpt-6.2-sol' }, from: T('09:00:00'), to: T('10:00:00') }).sessionModel).toBe('gpt-6.2-sol')
    expect('sessionModel' in clipped).toBe(false)
  })

  it('carries the session thinking effort when the read has one, and no key when it has none', () => {
    expect(clipSessionUsage({ read: { ...read, thinkingEffort: 'high/xhigh' }, from: T('09:00:00'), to: T('10:00:00') }).thinkingEffort).toBe('high/xhigh')
    expect('thinkingEffort' in clipped).toBe(false)
    expect('thinkingEffort' in clipSessionUsage({ read: { ...read, thinkingEffort: null }, from: T('09:00:00'), to: T('10:00:00') })).toBe(false)
  })

  it('does not mutate its input', () => {
    const before = JSON.stringify(read)
    clipSessionUsage({ read, from: T('09:00:00'), to: T('10:00:00') })
    expect(JSON.stringify(read)).toBe(before)
  })
})

describe('sessionWindowOf', () => {
  it('is the stamp window', () => {
    expect(sessionWindowOf({ startedAt: T('09:00:00'), endedAt: T('09:30:00') }, T('12:00:00')))
      .toEqual({ startedAt: T('09:00:00'), endedAt: T('09:30:00') })
  })

  it('ends now while the session has no end stamp', () => {
    expect(sessionWindowOf({ startedAt: T('09:00:00'), endedAt: null }, T('12:00:00')))
      .toEqual({ startedAt: T('09:00:00'), endedAt: T('12:00:00') })
  })
})

describe('sessionsInOrder', () => {
  it('sorts stamps by start time and drops a stamp with no start', () => {
    const stamps = [
      { sessionId: 'b', startedAt: T('11:00:00') },
      { sessionId: 'x', startedAt: null },
      { sessionId: 'a', startedAt: T('09:00:00') },
    ]
    expect(sessionsInOrder(stamps).map((s) => s.sessionId)).toEqual(['a', 'b'])
    expect(stamps.map((s) => s.sessionId)).toEqual(['b', 'x', 'a'])
  })
})
