// The trace stages of one wdio_fix_run round, the plan-review gate among them.
import { describe, expect, it } from 'vitest'
import { gateSecondsIn, lastStageFailed, roundStageWindows } from '../../lib/metrics/stageWindows.mjs'
import { T, stage, verb } from './fixtures.mjs'

const ms = (hms) => Date.parse(T(hms))
const draft = { start: null, end: T('10:00:00') }
const approved = { start: T('10:00:00'), end: null }
const approvals = [{ approvedAt: T('10:00:00') }]
const NOW = T('12:00:00')

describe('roundStageWindows', () => {
  it('keeps the stages inside the round with their status; the gate is group gate', () => {
    const trace = [...verb('09:50:00', '10:00:00', 'plan-review'), ...verb('10:10:00', '10:15:00', 'validate', 'fail')]
    expect(roundStageWindows({ traceRecords: trace, round: draft, approvals, recordedAt: NOW })).toEqual([
      { name: 'plan-review', start: ms('09:50:00'), end: ms('10:00:00'), group: 'gate', status: 'ok' },
    ])
    expect(roundStageWindows({ traceRecords: trace, round: approved, approvals, recordedAt: NOW })).toEqual([
      { name: 'validate', start: ms('10:10:00'), end: ms('10:15:00'), group: 'agent', status: 'failed' },
    ])
  })

  it('ends a still-open plan-review at the next approval, as ok, inside the round it opened in', () => {
    const trace = [stage('09:50:00', 'plan-review', 'open')]
    expect(roundStageWindows({ traceRecords: trace, round: draft, approvals, recordedAt: NOW })).toEqual([
      { name: 'plan-review', start: ms('09:50:00'), end: ms('10:00:00'), group: 'gate', status: 'ok' },
    ])
    expect(roundStageWindows({ traceRecords: trace, round: approved, approvals, recordedAt: NOW })).toEqual([])
  })

  it('clips a plan-review closed just after the approval to the approval', () => {
    const trace = verb('09:50:00', '10:00:02', 'plan-review')
    expect(roundStageWindows({ traceRecords: trace, round: draft, approvals, recordedAt: NOW })[0].end).toBe(ms('10:00:00'))
    expect(roundStageWindows({ traceRecords: trace, round: approved, approvals, recordedAt: NOW })).toEqual([])
  })

  it('leaves a plan-review with no approval open until the record time', () => {
    const open = { start: null, end: null }
    expect(roundStageWindows({ traceRecords: [stage('09:50:00', 'plan-review', 'open')], round: open, approvals: [], recordedAt: NOW }))
      .toEqual([{ name: 'plan-review', start: ms('09:50:00'), end: ms('12:00:00'), group: 'gate', status: 'open' }])
  })

  it('clips a stage that spans an approval to each round', () => {
    const trace = verb('09:58:00', '10:02:00', 'scan')
    expect(roundStageWindows({ traceRecords: trace, round: draft, approvals, recordedAt: NOW })[0]).toMatchObject({ start: ms('09:58:00'), end: ms('10:00:00') })
    expect(roundStageWindows({ traceRecords: trace, round: approved, approvals, recordedAt: NOW })[0]).toMatchObject({ start: ms('10:00:00'), end: ms('10:02:00') })
  })
})

describe('gateSecondsIn and lastStageFailed', () => {
  const windows = [
    { name: 'plan-review', start: ms('09:50:00'), end: ms('10:00:00'), group: 'gate', status: 'ok' },
    { name: 'validate', start: ms('10:10:00'), end: ms('10:15:00'), group: 'agent', status: 'failed' },
    { name: 'validate', start: ms('10:20:00'), end: ms('10:25:00'), group: 'agent', status: 'ok' },
  ]

  it('sums closed gate seconds; null with no gate; an open gate counts 0', () => {
    expect(gateSecondsIn(windows)).toBe(600)
    expect(gateSecondsIn(windows.slice(1))).toBeNull()
    expect(gateSecondsIn([{ ...windows[0], status: 'open' }])).toBe(0)
  })

  it('reads the status of the last non-gate stage', () => {
    expect(lastStageFailed(windows)).toBe(false)
    expect(lastStageFailed(windows.slice(0, 2))).toBe(true)
    expect(lastStageFailed(windows.slice(0, 1))).toBe(false)
  })
})
