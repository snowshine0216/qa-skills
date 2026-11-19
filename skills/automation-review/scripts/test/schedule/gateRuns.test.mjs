// What the gate needs from a profile's runs (T24): when a run last reached rendered, which unfinished
// run of the current slot the scheduled session resumes, and the slot a log line serves. Pure.
// 2026-11-16 is a Monday; 13:30 Asia/Shanghai = 05:30Z.
import { describe, expect, it } from 'vitest'
import { lastRenderedAt, logSlot, openRun, runFacts } from '../../lib/schedule/gateRuns.mjs'

const TZ = 'Asia/Shanghai'
const on = { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }

const run = (folder, states) => ({
  runId: `afternoon:${folder}`, state: states.at(-1)[0], history: states.map(([state, at]) => ({ state, at })),
})
const facts = (folder, states) => runFacts(run(folder, states), `/d/afternoon/${folder}`)

describe('runFacts', () => {
  it('takes the run id, folder, state, creation time and the first time it reached rendered or later', () => {
    expect(facts('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['gathered', '2026-11-16T05:40:00Z'], ['rendered', '2026-11-16T06:10:00Z'], ['handed-off', '2026-11-16T06:11:00Z']])).toEqual({
      runId: 'afternoon:2026-11-16', runDir: '/d/afternoon/2026-11-16', state: 'handed-off', createdAt: '2026-11-16T05:31:00Z', renderedAt: '2026-11-16T06:10:00Z',
    })
  })

  it('a run that never rendered has renderedAt null', () => {
    expect(facts('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['awaiting-judgment', '2026-11-16T05:50:00Z']]).renderedAt).toBeNull()
  })
})

describe('lastRenderedAt', () => {
  it('is the latest rendered instant over the runs, or null', () => {
    const older = facts('2026-11-13', [['created', '2026-11-13T05:31:00Z'], ['rendered', '2026-11-13T06:00:00Z']])
    const newer = facts('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['awaiting-judgment', '2026-11-16T05:50:00Z']])
    expect(lastRenderedAt([newer, older])).toBe('2026-11-13T06:00:00Z')
    expect(lastRenderedAt([newer])).toBeNull()
    expect(lastRenderedAt([])).toBeNull()
  })
})

describe('openRun', () => {
  const slot = '2026-11-16T05:30:00Z'
  const waiting = facts('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['awaiting-judgment', '2026-11-16T05:50:00Z']])

  it('is the newest unfinished run created at or after the slot', () => {
    expect(openRun([waiting], slot)).toEqual(waiting)
  })

  it.each([
    ['a run created before the slot', facts('2026-11-13', [['created', '2026-11-13T05:31:00Z'], ['judged', '2026-11-13T06:00:00Z']])],
    ['a rendered run', facts('2026-11-16', [['created', '2026-11-16T05:31:00Z'], ['rendered', '2026-11-16T06:00:00Z']])],
    ['a run that never gathered (start a new one)', facts('2026-11-16', [['created', '2026-11-16T05:31:00Z']])],
  ])('skips %s', (_name, f) => {
    expect(openRun([f], slot)).toBeNull()
  })

  it('no slot → no open run', () => {
    expect(openRun([waiting], null)).toBeNull()
  })
})

describe('logSlot', () => {
  it('is the latest weekday slot at or before the instant', () => {
    expect(logSlot(on, TZ, '2026-11-17T04:00:00Z')).toBe('2026-11-16T05:30:00Z')
  })

  it('ignores enabled: a skip while disabled still names the slot it would have served', () => {
    expect(logSlot({ ...on, enabled: false }, TZ, '2026-11-16T06:00:00Z')).toBe('2026-11-16T05:30:00Z')
  })
})
