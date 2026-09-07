import { describe, it, expect } from 'vitest'
import { validateClosingValue, validateOtherPayload } from '../../lib/clarification/grammars.mjs'

const REFERENT = Object.freeze({ kind: 'field', locator: 'clock.label', label: 'Clock label' })

describe('validateClosingValue — expected_transition', () => {
  it('accepts enumerated relation slugs', () => {
    expect(validateClosingValue('expected_transition', { relation: 'appear' }).ok).toBe(true)
    expect(validateClosingValue('expected_transition', { relation: 'remain-visible' }).ok).toBe(true)
  })

  it('rejects unconstrained prose and non-enum slugs', () => {
    expect(validateClosingValue('expected_transition', 'still shows').ok).toBe(false)
    expect(validateClosingValue('expected_transition', { relation: 'still shows' }).ok).toBe(false)
    expect(validateClosingValue('expected_transition', { relation: 'still-shows' }).ok).toBe(false)
    expect(validateClosingValue('expected_transition', { relation: 'fade-then-hold' }).ok).toBe(false)
    expect(validateClosingValue('expected_transition', { relation: 'should work' }).ok).toBe(false)
    expect(validateClosingValue('expected_transition', { relation: 'match the reference' }).ok).toBe(false)
    expect(validateClosingValue('expected_transition', 'latest').ok).toBe(false)
  })
})

describe('validateOtherPayload — expected_transition', () => {
  it('accepts enumerated relation slugs and a new hyphenated slug', () => {
    expect(validateOtherPayload('expected_transition', { relation: 'appear' }).ok).toBe(true)
    expect(validateOtherPayload('expected_transition', { relation: 'remain-visible' }).ok).toBe(true)
    expect(validateOtherPayload('expected_transition', { relation: 'fade-then-hold' }).ok).toBe(true)
  })

  it('accepts non-empty trimmed prose as a statement', () => {
    expect(validateOtherPayload('expected_transition', 'still shows')).toEqual({
      ok: true,
      closing_value: { statement: 'still shows' },
    })
    expect(validateOtherPayload('expected_transition', '  the clock should still show  ')).toEqual({
      ok: true,
      closing_value: { statement: 'the clock should still show' },
    })
  })

  it('rejects empty prose and non-statement relation objects', () => {
    expect(validateOtherPayload('expected_transition', { relation: 'still shows' }).ok).toBe(false)
    expect(validateOtherPayload('expected_transition', { relation: 'should work' }).ok).toBe(false)
    expect(validateOtherPayload('expected_transition', { relation: 'match the reference' }).ok).toBe(false)
    expect(validateOtherPayload('expected_transition', '').ok).toBe(false)
    expect(validateOtherPayload('expected_transition', '   ').ok).toBe(false)
    expect(validateOtherPayload('expected_transition', null).ok).toBe(false)
  })
})

describe('validateClosingValue — remaining properties', () => {
  it('accepts typed payloads for core and extra properties', () => {
    expect(validateClosingValue('applicability', { decision: 'in_scope' }).ok).toBe(true)
    expect(validateClosingValue('applicability', { decision: 'not_applicable' }).ok).toBe(true)
    expect(validateClosingValue('precondition', { statement: 'Widget is open', referents: [REFERENT] }).ok).toBe(true)
    expect(validateClosingValue('trigger_action', { statement: 'Open the widget' }).ok).toBe(true)
    expect(validateClosingValue('affected_property', { name: 'clock_label', label: 'Clock label' }).ok).toBe(true)
    expect(validateClosingValue('observable_oracle', { referent: REFERENT }).ok).toBe(true)
    expect(validateClosingValue('comparison', {
      target: 'legacy-clock',
      compared_properties: ['clock_label'],
      relation: 'equal',
    }).ok).toBe(true)
    expect(validateClosingValue('provenance', { source_id: 'widget-clock', label: 'Widget clock' }).ok).toBe(true)
    expect(validateClosingValue('timing_tolerance', { magnitude: 250, unit: 'ms', relation: 'within' }).ok).toBe(true)
    expect(validateClosingValue('error_recovery', { outcome: 'toast' }).ok).toBe(true)
    expect(validateClosingValue('permissions', { role: 'editor', effect: 'allow' }).ok).toBe(true)
    expect(validateClosingValue('persistence', { across: 'reload', expectation: 'retain' }).ok).toBe(true)
    expect(validateClosingValue('route_identity', { route_id: 'overlay-compose' }).ok).toBe(true)
    expect(validateClosingValue('fixture_identity', { fixture_class: 'widget-clock' }).ok).toBe(true)
  })

  it('rejects unconstrained prose and incomplete payloads', () => {
    expect(validateClosingValue('applicability', { decision: 'maybe' }).ok).toBe(false)
    expect(validateClosingValue('precondition', { statement: 'Widget is open', referents: [] }).ok).toBe(false)
    expect(validateClosingValue('affected_property', { name: 'ClockLabel', label: 'Clock label' }).ok).toBe(false)
    expect(validateClosingValue('comparison', { target: 'legacy-clock', compared_properties: [], relation: 'equal' }).ok).toBe(false)
    expect(validateClosingValue('timing_tolerance', { magnitude: Infinity, unit: 'ms', relation: 'within' }).ok).toBe(false)
    expect(validateClosingValue('permissions', { role: 'editor', effect: 'maybe' }).ok).toBe(false)
    expect(validateClosingValue('precondition', 'should work').ok).toBe(false)
    expect(validateClosingValue('observable_oracle', 'match the reference').ok).toBe(false)
  })
})
