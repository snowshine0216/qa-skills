import { describe, expect, it } from 'vitest'
import { RCA_LABELS, RCA_MIX_CAPTION, rcaLabel } from '../../lib/overlay/rcaLabels.mjs'

describe('rcaLabel', () => {
  it('maps stored tokens to display labels without renaming them', () => {
    expect(rcaLabel('missed-test')).toBe('Missed existing test')
    expect(rcaLabel('no-test')).toBe('No coverage')
    expect(rcaLabel('spec-gap')).toBe('Spec gap')
    expect(rcaLabel('environment-bound')).toBe('Environment bound')
    expect(rcaLabel('unsupported')).toBe('Unsupported')
    expect(rcaLabel('upgrade-path')).toBe('Upgrade path')
    expect(rcaLabel('process-gap')).toBe('Process gap')
    expect(RCA_LABELS['missed-test']).toBe('Missed existing test')
    expect(RCA_LABELS['no-test']).toBe('No coverage')
    expect(rcaLabel('unknown-token')).toBe('unknown-token')
  })

  it('states the extend-versus-add split', () => {
    expect(RCA_MIX_CAPTION).toBe(
      'Missed existing test = a suite existed and this case was not in it (extend or fix). No coverage = no suite existed (add a test).',
    )
  })
})
