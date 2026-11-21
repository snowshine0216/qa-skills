import { describe, it, expect } from 'vitest'
import { stepsFromTrace } from '../../lib/cost/traceSteps.mjs'

const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const rec = (stage, lifecycle, hhmmss, over = {}) => ({ kind: 'stage', stage, lifecycle, ts: T(hhmmss), ...over })

describe('stepsFromTrace', () => {
  it('pairs an open with the next close of the same stage', () => {
    const steps = stepsFromTrace([rec('read-ticket', 'open', '10:00:00'), rec('read-ticket', 'close', '10:01:00')])
    expect(steps).toEqual([{ name: 'read-ticket', openedAt: T('10:00:00'), closedAt: T('10:01:00'), status: 'ok' }])
  })

  it('maps fail and skip to failed and skipped', () => {
    const steps = stepsFromTrace([
      rec('verdict', 'open', '10:00:00'), rec('verdict', 'fail', '10:01:00'),
      rec('comment', 'open', '10:02:00'), rec('comment', 'skip', '10:03:00'),
    ])
    expect(steps.map((s) => [s.name, s.status])).toEqual([['verdict', 'failed'], ['comment', 'skipped']])
  })

  it('leaves an unclosed step open with closedAt null', () => {
    const steps = stepsFromTrace([rec('browser-confirm', 'open', '10:00:00')])
    expect(steps).toEqual([{ name: 'browser-confirm', openedAt: T('10:00:00'), closedAt: null, status: 'open' }])
  })

  it('interleaved stages close their own window', () => {
    const steps = stepsFromTrace([
      rec('batch-dispatch', 'open', '10:00:00'),
      rec('approve-cases', 'open', '10:01:00'),
      rec('approve-cases', 'close', '10:02:00'),
      rec('batch-dispatch', 'close', '10:03:00'),
    ])
    expect(steps.map((s) => [s.name, s.openedAt, s.closedAt])).toEqual([
      ['batch-dispatch', T('10:00:00'), T('10:03:00')],
      ['approve-cases', T('10:01:00'), T('10:02:00')],
    ])
  })

  it('a re-opened step makes a second window', () => {
    const steps = stepsFromTrace([
      rec('case-list', 'open', '10:00:00'), rec('case-list', 'close', '10:01:00'),
      rec('case-list', 'open', '10:05:00'), rec('case-list', 'close', '10:06:00'),
    ])
    expect(steps.map((s) => [s.openedAt, s.closedAt])).toEqual([
      [T('10:00:00'), T('10:01:00')],
      [T('10:05:00'), T('10:06:00')],
    ])
  })

  it('ignores a close with no open, a repeated open, and non-stage records', () => {
    const steps = stepsFromTrace([
      rec('apply', 'close', '09:59:00'),
      { kind: 'step', stage: 'apply', ts: T('09:59:30') },
      rec('apply', 'open', '10:00:00'),
      rec('apply', 'open', '10:00:30'),
      rec('apply', 'close', '10:01:00'),
      null,
    ])
    expect(steps).toEqual([{ name: 'apply', openedAt: T('10:00:00'), closedAt: T('10:01:00'), status: 'ok' }])
  })

  it('does not mutate its input', () => {
    const input = Object.freeze([Object.freeze(rec('verdict', 'open', '10:00:00')), Object.freeze(rec('verdict', 'close', '10:01:00'))])
    expect(() => stepsFromTrace(input)).not.toThrow()
  })
})
