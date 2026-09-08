import { describe, expect, it } from 'vitest'
import { renderExpected, renderPrecondition, renderTriggerAction } from '../../lib/clarification/expectedProjection.mjs'
import { REFERENT } from './fixtures.mjs'

const CORE_EXPECTED = 'Clock label: appear Clock label'

function coreProperties(extras = {}) {
  return {
    affected_property: { name: 'clock_label', label: 'Clock label' },
    expected_transition: { relation: 'appear' },
    observable_oracle: { referent: { ...REFERENT } },
    trigger_action: { statement: 'Open the widget' },
    precondition: { statement: 'Widget is open', referents: [{ ...REFERENT }] },
    ...extras,
  }
}

describe('renderExpected', () => {
  it('renders the core expected line from closed affected, relation, and referent', () => {
    expect(renderExpected(coreProperties())).toBe(CORE_EXPECTED)
  })

  it('returns null when a non-executable covering is missing core fields', () => {
    expect(renderExpected({ applicability: { decision: 'not_applicable' } })).toBeNull()
  })

  it('appends implicated extras in EXTRA_PROPERTIES order with pinned payloads', () => {
    const expected = renderExpected(coreProperties({
      fixture_identity: { fixture_class: 'clock_widget' },
      comparison: {
        relation: 'equal',
        target: 'legacy clock',
        compared_properties: ['label', 'format'],
      },
      provenance: { source_id: 'src_1', label: 'Jira AC' },
      timing_tolerance: { relation: 'within', magnitude: 500, unit: 'ms' },
      error_recovery: { outcome: 'show error', recovery: 'retry' },
      permissions: { effect: 'allow', role: 'editor' },
      persistence: { expectation: 'retain', across: 'reload' },
      route_identity: { route_id: 'route_clock' },
    }))
    expect(expected).toBe([
      CORE_EXPECTED,
      'comparison: equal legacy clock on label, format',
      'provenance: Jira AC',
      'timing_tolerance: within 500 ms',
      'error_recovery: show error via retry',
      'permissions: allow editor',
      'persistence: retain across reload',
      'route_identity: route_clock',
      'fixture_identity: clock_widget',
    ].join('; '))
  })

  it('omits via when error_recovery has no recovery', () => {
    expect(renderExpected(coreProperties({
      error_recovery: { outcome: 'show error' },
    }))).toBe(`${CORE_EXPECTED}; error_recovery: show error`)
  })

  it('renders Other prose as the expected relation without throwing on extras', () => {
    expect(renderExpected(coreProperties({
      expected_transition: { statement: 'the clock should still show' },
    }))).toBe('Clock label: the clock should still show Clock label')
    expect(renderExpected(coreProperties({
      expected_transition: 'the clock should still show',
    }))).toBe('Clock label: the clock should still show Clock label')
    expect(renderExpected(coreProperties({
      comparison: { statement: 'match the saved Public Filters folder' },
    }))).toBe(CORE_EXPECTED)
    expect(renderExpected(coreProperties({
      comparison: 'match the saved Public Filters folder',
    }))).toBe(CORE_EXPECTED)
  })

  it('drops untyped comparison other_payload from the covering expected line', () => {
    const otherPayload = "can't understand this question, what does it main?"
    const expected = renderExpected({
      affected_property: { name: 'save_filter_as', label: 'Save Filter As' },
      expected_transition: { relation: 'appear' },
      observable_oracle: { referent: { kind: 'field', locator: 'filter.standalone', label: 'standalone filter' } },
      comparison: { statement: otherPayload },
    })
    expect(expected).toBe('Save Filter As: appear standalone filter')
    expect(expected).not.toContain(otherPayload)
    expect(expected).not.toContain('comparison:')
    expect(renderExpected(coreProperties({ comparison: otherPayload }))).toBe(CORE_EXPECTED)
    expect(renderExpected(coreProperties({ comparison: { statement: otherPayload } }))).toBe(CORE_EXPECTED)
  })
})

describe('covering action projections', () => {
  it('renders trigger action and precondition statements', () => {
    const properties = coreProperties()
    expect(renderTriggerAction(properties)).toBe('Open the widget')
    expect(renderPrecondition(properties)).toBe('Widget is open')
  })
})
