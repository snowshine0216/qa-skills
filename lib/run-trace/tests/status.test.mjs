import { describe, it, expect } from 'vitest'
import {
  DEFAULT_STALENESS_MS,
  RUN_STATUSES,
  classifyRunStatus,
  isGateEvaluable,
  latestActivityTs,
} from '../status.mjs'

const HOUR = 60 * 60 * 1000
const NOW = '2026-07-27T12:00:00.000Z'
const agoMs = (ms) => new Date(Date.parse(NOW) - ms).toISOString()

describe('latestActivityTs', () => {
  it('returns the newest timestamp across trace records and cost events', () => {
    const traceRecords = [{ ts: '2026-07-24T08:46:16.060Z' }, { ts: '2026-07-24T10:39:00.000Z' }]
    const costEvents = [{ timestamp: '2026-07-24T09:00:00.000Z' }]

    expect(latestActivityTs([traceRecords, costEvents])).toBe('2026-07-24T10:39:00.000Z')
  })

  it('accepts either the trace `ts` field or the cost tracker `timestamp` field', () => {
    expect(latestActivityTs([[{ timestamp: '2026-07-24T11:00:00.000Z' }]])).toBe('2026-07-24T11:00:00.000Z')
  })

  it('ignores rows with a missing or unparsable timestamp instead of throwing', () => {
    const rows = [{ ts: 'not-a-date' }, { ts: null }, {}, { ts: '2026-07-24T08:00:00.000Z' }]

    expect(latestActivityTs([rows])).toBe('2026-07-24T08:00:00.000Z')
  })

  it('returns null when nothing carries a usable timestamp', () => {
    expect(latestActivityTs([[], [{ ts: 'nope' }]])).toBeNull()
    expect(latestActivityTs()).toBeNull()
  })
})

describe('classifyRunStatus', () => {
  it('is finalized whenever finalized_at is set, regardless of how stale the tail is', () => {
    const status = classifyRunStatus({
      finalizedAt: '2026-07-24T13:23:42.000Z',
      lastActivityAt: agoMs(400 * HOUR),
      now: NOW,
    })

    expect(status).toBe('finalized')
  })

  // Plan blind spot: the median run is ~1.6 h and PAUSES at every SPAWN_MANIFEST
  // waiting for the agent, so "no activity for a while" is the normal state of a
  // healthy run, not evidence of death.
  it('is in_progress when finalized_at is null and the tail is inside the staleness window', () => {
    const status = classifyRunStatus({ finalizedAt: null, lastActivityAt: agoMs(2 * HOUR), now: NOW })

    expect(status).toBe('in_progress')
  })

  it('is abandoned when finalized_at is null and the tail is past the staleness window', () => {
    const status = classifyRunStatus({ finalizedAt: null, lastActivityAt: agoMs(90 * 24 * HOUR), now: NOW })

    expect(status).toBe('abandoned')
  })

  it('takes the staleness window as a parameter, so a caller can widen it', () => {
    const args = { finalizedAt: null, lastActivityAt: agoMs(10 * HOUR), now: NOW }

    expect(classifyRunStatus(args)).toBe('abandoned')
    expect(classifyRunStatus({ ...args, stalenessMs: 24 * HOUR })).toBe('in_progress')
  })

  it('falls back to started_at when the run produced no trace or cost activity at all', () => {
    const fresh = classifyRunStatus({ finalizedAt: null, startedAt: agoMs(HOUR), now: NOW })
    const stale = classifyRunStatus({ finalizedAt: null, startedAt: agoMs(300 * HOUR), now: NOW })

    expect(fresh).toBe('in_progress')
    expect(stale).toBe('abandoned')
  })

  // A minted directory that never got a run.json has no timestamp of any kind.
  // Age is unbounded, not zero: calling it in_progress would park a dead run in
  // the "leave it alone, it is still working" bucket forever.
  it('is abandoned when no timestamp of any kind is known', () => {
    expect(classifyRunStatus({ finalizedAt: null, now: NOW })).toBe('abandoned')
  })

  it('treats a blank or unparsable finalized_at as not finalized', () => {
    expect(classifyRunStatus({ finalizedAt: '   ', lastActivityAt: agoMs(HOUR), now: NOW })).toBe('in_progress')
  })

  it('only ever returns a status from the closed set', () => {
    const cases = [
      { finalizedAt: NOW, now: NOW },
      { finalizedAt: null, lastActivityAt: NOW, now: NOW },
      { finalizedAt: null, now: NOW },
      { stateUnreadable: true, now: NOW },
    ]

    for (const args of cases) expect(RUN_STATUSES).toContain(classifyRunStatus(args))
  })

  // A truncated run.json used to reduce to `in_progress` — the ONE status that
  // makes the completeness gate stand down — so a run whose trace writer died
  // and whose state file was then corrupted rendered byte-identically to a run
  // that never started. Status derived from a file that could not be read is
  // not a status.
  it('is `unknown` when the state file could not be read, never in_progress', () => {
    expect(classifyRunStatus({ stateUnreadable: true, lastActivityAt: agoMs(HOUR), now: NOW })).toBe('unknown')
  })

  it('answers `unknown` before consulting any field, because every field came from that file', () => {
    expect(classifyRunStatus({ stateUnreadable: true, finalizedAt: NOW, now: NOW })).toBe('unknown')
    expect(classifyRunStatus({ stateUnreadable: true })).toBe('unknown')
  })

  it('is unaffected when the state file read fine', () => {
    expect(classifyRunStatus({ stateUnreadable: false, lastActivityAt: agoMs(HOUR), now: NOW })).toBe('in_progress')
  })

  it('defaults the staleness window to six hours', () => {
    expect(DEFAULT_STALENESS_MS).toBe(6 * HOUR)
  })
})

describe('isGateEvaluable', () => {
  // Plan decision 13: an in_progress run renders `not_yet_evaluated`, never
  // `violations` — otherwise every live run looks broken. An abandoned run is a
  // different case: it will never progress, so its gaps are real findings and
  // hiding them is exactly the failure class this plan exists to stop.
  it('is false only for in_progress', () => {
    expect(isGateEvaluable('in_progress')).toBe(false)
    expect(isGateEvaluable('finalized')).toBe(true)
    expect(isGateEvaluable('abandoned')).toBe(true)
  })

  // `unknown` is the status of a run whose state file could not be read. It has
  // to be evaluable or the fix for that blindness would reintroduce it under a
  // new name: the gate would go quiet on exactly the run that most needs a
  // verdict, and the only difference would be the word on the status pill.
  it('is true for unknown, so an unreadable run.json does not silence the gate', () => {
    expect(isGateEvaluable('unknown')).toBe(true)
  })

  it('is false for an unknown status rather than assuming it is safe to judge', () => {
    expect(isGateEvaluable('who-knows')).toBe(false)
  })
})
