// haltGapsOf: each phase_halt step → one owner-wait gap, from the halt ts to the resume.
import { describe, expect, it } from 'vitest'
import { haltGapsOf, haltReasonOf } from '../../lib/metrics/halts.mjs'
import { T, ciJobHaltText, halt, planHaltText, sessionA, sessionsB, traceA, traceB } from './fixtures.mjs'

describe('haltReasonOf', () => {
  it('reads the HALT_REASON token of a structured halt', () => {
    expect(haltReasonOf(planHaltText)).toBe('plan-unconfirmed')
    expect(haltReasonOf(ciJobHaltText)).toBe('ci-job-unconfirmed')
  })

  it('is null for text that is not a structured halt', () => {
    expect(haltReasonOf('something went wrong')).toBeNull()
    expect(haltReasonOf(null)).toBeNull()
  })
})

describe('haltGapsOf', () => {
  it('ends a gap at the next session start, and leaves the last halt open', () => {
    expect(haltGapsOf(traceB, sessionsB)).toEqual([
      { reason: 'plan-unconfirmed', stage: 'plan', start: T('09:15:02'), end: T('13:00:00') },
      { reason: 'ci-job-unconfirmed', stage: 'ci_job', start: T('13:40:02'), end: null },
    ])
  })

  it('ends a gap answered in the same session at the first non-io trace record after the halt', () => {
    expect(haltGapsOf(traceA, [sessionA])).toEqual([
      { reason: 'plan-unconfirmed', stage: 'plan', start: T('10:05:03'), end: T('10:15:03') },
    ])
  })

  it('names a halt without a structured reason after its stage', () => {
    const [gap] = haltGapsOf([halt('bind', '10:00:00', 'free text')], [])
    expect(gap).toEqual({ reason: 'bind-halt', stage: 'bind', start: T('10:00:00'), end: null })
  })

  it('has no gap without a trace', () => {
    expect(haltGapsOf(null, sessionsB)).toEqual([])
  })
})
