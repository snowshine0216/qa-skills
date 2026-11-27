// T24: RTT verify is renamed Defect verify; the old id rtt-verify is an alias wherever an id comes from outside. Pure.
import { describe, expect, it } from 'vitest'
import { FUNCTIONS, canonicalFunctionId, canonicalMetricId, functionById } from '../../lib/metrics/functions.mjs'

describe('Defect verify', () => {
  it('is the function defect-verify, named Defect verify', () => {
    expect(functionById('defect-verify')).toMatchObject({ id: 'defect-verify', name: 'Defect verify', skills: ['verify'] })
    expect(FUNCTIONS.map((f) => f.id)).not.toContain('rtt-verify')
  })
})

describe('the rtt-verify alias', () => {
  it('canonicalFunctionId maps the old id to defect-verify and leaves every other id as given', () => {
    expect(canonicalFunctionId('rtt-verify')).toBe('defect-verify')
    expect(canonicalFunctionId('defect-verify')).toBe('defect-verify')
    expect(canonicalFunctionId('automation-fix')).toBe('automation-fix')
    expect(canonicalFunctionId('nope')).toBe('nope')
  })

  it('functionById finds Defect verify by its old id', () => {
    expect(functionById('rtt-verify')).toBe(functionById('defect-verify'))
  })

  it('canonicalMetricId maps the function totals of the old id; verify.* and other ids are unchanged', () => {
    expect(canonicalMetricId('cost.total:rtt-verify')).toBe('cost.total:defect-verify')
    expect(canonicalMetricId('time.active-total:rtt-verify')).toBe('time.active-total:defect-verify')
    expect(canonicalMetricId('cost.total:defect-verify')).toBe('cost.total:defect-verify')
    expect(canonicalMetricId('verify.precision')).toBe('verify.precision')
    expect(canonicalMetricId('cost.per-run:verify')).toBe('cost.per-run:verify')
    expect(canonicalMetricId('cost.per-run:rtt-verify')).toBe('cost.per-run:rtt-verify')
  })
})
