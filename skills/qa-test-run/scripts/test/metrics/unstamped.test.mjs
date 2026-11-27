// unstamped.mjs: agent activity outside every stamped session window.
import { describe, expect, it } from 'vitest'
import { unstampedAttempt, unstampedCount } from '../../lib/metrics/unstamped.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const sessions = [{ startedAt: T('10:00:00'), endedAt: T('10:30:00') }, { startedAt: T('12:00:00'), endedAt: T('12:10:00') }]

describe('unstampedCount', () => {
  it('counts window edges as inside', () => {
    expect(unstampedCount(sessions, [T('10:00:00'), T('10:30:00'), T('12:10:00')])).toBe(0)
  })

  it('counts each timestamp no window holds', () => {
    expect(unstampedCount(sessions, [T('09:59:59'), T('11:00:00'), T('12:05:00')])).toBe(2)
  })

  it('counts every timestamp when there is no session, and 0 for missing activity', () => {
    expect(unstampedCount([], [T('10:00:00'), T('11:00:00')])).toBe(2)
    expect(unstampedCount(sessions, undefined)).toBe(0)
  })
})

describe('unstampedAttempt', () => {
  it('is null with no usable activity', () => {
    expect(unstampedAttempt([], 'paused')).toBeNull()
    expect(unstampedAttempt(['nope', null], 'paused')).toBeNull()
  })

  it('spans the earliest to the latest activity and does not mutate it', () => {
    const activity = Object.freeze([T('09:30:00'), T('09:00:00')])
    expect(unstampedAttempt(activity, 'paused')).toMatchObject({ started_at: T('09:00:00'), ended_at: T('09:30:00'), elapsed_seconds: 1800, outcome: 'paused' })
  })
})
