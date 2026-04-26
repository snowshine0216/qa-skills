import { describe, expect, it } from 'vitest'
import {
  buildCloseEvent,
  buildFailEvent,
  buildOpenEvent,
  buildSkippedEvent,
  findOpenAttempt,
  isAttemptOpen,
  shouldRecordClose,
  shouldRecordOpen,
  shouldSkipStageRow,
} from '../lifecycle.mjs'

const t0 = '2026-04-26T00:00:00.000Z'
const t1 = '2026-04-26T00:05:00.000Z'

describe('cost lifecycle helpers', () => {
  it('builds open and close events with start/end compatibility', () => {
    expect(buildOpenEvent({ stage: 'phase4b', attempt: 2, timestamp: t0 })).toEqual({
      kind: 'start',
      stage: 'phase4b',
      attempt: 2,
      timestamp: t0,
      lifecycle: 'open',
    })
    expect(buildCloseEvent({ stage: 'phase4b', attempt: 2, timestamp: t1 })).toEqual({
      kind: 'end',
      stage: 'phase4b',
      attempt: 2,
      timestamp: t1,
      lifecycle: 'close',
    })
  })

  it('treats duplicate opens as idempotent while an attempt is open', () => {
    const events = [buildOpenEvent({ stage: 'phase4b', attempt: 2, timestamp: t0 })]
    expect(isAttemptOpen(events, 'phase4b', 2)).toBe(true)
    expect(shouldRecordOpen(events, 'phase4b', 2)).toBe(false)
  })

  it('finds the active open attempt for resume', () => {
    const events = [
      buildOpenEvent({ stage: 'phase4b', attempt: 1, timestamp: t0 }),
      buildCloseEvent({ stage: 'phase4b', attempt: 1, timestamp: t1 }),
      buildOpenEvent({ stage: 'phase4b', attempt: 2, timestamp: t1 }),
    ]
    expect(findOpenAttempt(events, 'phase4b')).toBe(2)
  })

  it('marks failed attempts with status metadata', () => {
    expect(buildFailEvent({
      stage: 'phase6',
      attempt: 1,
      timestamp: t1,
      error: 'validation failed',
    })).toEqual({
      kind: 'end',
      stage: 'phase6',
      attempt: 1,
      timestamp: t1,
      lifecycle: 'fail',
      status: 'error',
      error: 'validation failed',
    })
  })

  it('identifies skipped wrapper rows for aggregate filtering', () => {
    expect(shouldSkipStageRow({ status: 'skipped' })).toBe(true)
    expect(shouldSkipStageRow({ lifecycle: 'skip' })).toBe(true)
    expect(shouldSkipStageRow({ stage: 'phase4a' })).toBe(false)
  })

  it('shouldRecordClose returns true only when the attempt is open', () => {
    const events = [buildOpenEvent({ stage: 'phase4b', attempt: 1, timestamp: t0 })]
    expect(shouldRecordClose(events, 'phase4b', 1)).toBe(true)
    expect(shouldRecordClose([], 'phase4b', 1)).toBe(false)
  })

  it('builds a skipped event with status=skipped', () => {
    expect(buildSkippedEvent({ stage: 'phase3', attempt: 1, timestamp: t0 })).toEqual({
      kind: 'end',
      stage: 'phase3',
      attempt: 1,
      timestamp: t0,
      lifecycle: 'skip',
      status: 'skipped',
    })
  })
})
