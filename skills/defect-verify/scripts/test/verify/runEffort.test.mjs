import { describe, it, expect } from 'vitest'
import { batchEffortOf, readRunEffort, runEffortOf } from '../../lib/verify/runEffort.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const at = T('10:00:00')
const entry = (activity, minutes, round = null) => ({ schema: 'qa-human-effort/v1', at, skill: 'defect-verify', activity, minutes, round, note: null })
const pair = (name, open, close) => [{ kind: 'stage', stage: name, lifecycle: 'open', ts: T(open) }, { kind: 'stage', stage: name, lifecycle: 'close', ts: T(close) }]
const TRACE = [
  ...pair('case-list', '10:05:00', '10:05:10'), ...pair('approve-cases', '10:05:10', '10:06:00'),
  ...pair('approve-verdict', '10:21:10', '10:38:00'), ...pair('comment', '10:38:00', '10:39:00'),
]

describe('runEffortOf', () => {
  it('sums this run folder\'s entries, keys them per activity, and adds the gate clock', () => {
    const effort = runEffortOf({ entries: [entry('approve-cases', 4), entry('approve-verdict', 6)], trace: TRACE })
    expect(effort).toEqual({
      minutes: 10,
      context: { human_minutes_approve_cases: 4, human_minutes_approve_verdict: 6, gate_wall_seconds: 50 + 1010 },
    })
  })
  it('leaves the batch round to the verify_batch record', () => {
    const effort = runEffortOf({ entries: [entry('approve-cases', 5, 'batch'), entry('approve-verdict', 3)], trace: [] })
    expect(effort).toEqual({ minutes: 3, context: { human_minutes_approve_verdict: 3, gate_wall_seconds: 0 } })
  })
  it('no entries means 0 minutes and no human_minutes_* keys', () => {
    expect(runEffortOf({ entries: [], trace: TRACE })).toEqual({ minutes: 0, context: { gate_wall_seconds: 1060 } })
  })
})

describe('batchEffortOf', () => {
  it('holds only the batch round', () => {
    expect(batchEffortOf([entry('approve-cases', 5, 'batch'), entry('approve-verdict', 3)]))
      .toEqual({ minutes: 5, context: { human_minutes_approve_cases: 5 } })
  })
})

describe('readRunEffort', () => {
  it('passes the reader\'s entries through with no warning', () => {
    const entries = [entry('approve-cases', 4)]
    expect(readRunEffort('/r', { readEffort: () => ({ entries, errors: [] }) })).toEqual({ entries, warning: '' })
  })
  it('a bad line is one warning line; the good entries still count', () => {
    const entries = [entry('approve-cases', 4)]
    const read = readRunEffort('/r', { readEffort: () => ({ entries, errors: ['line 2: not JSON'] }) })
    expect(read).toEqual({ entries, warning: 'defect-verify warning: human-effort.jsonl line 2: not JSON\n' })
  })
  it('an unreadable log is no entries and a warning, never a throw', () => {
    const read = readRunEffort('/r', { readEffort: () => { throw new Error('EACCES') } })
    expect(read).toEqual({ entries: [], warning: 'defect-verify warning: human effort not read: EACCES\n' })
  })
  it('no reader is no entries', () => {
    expect(readRunEffort('/r', {})).toEqual({ entries: [], warning: '' })
  })
})
