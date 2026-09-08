import { validateClosingValue } from './grammars.mjs'
import { EXTRA_PROPERTIES } from './schema.mjs'

const PAYLOAD = Object.freeze({
  comparison: (value) => (
    `${value.relation} ${value.target} on ${value.compared_properties.join(', ')}`
  ),
  provenance: (value) => value.label,
  timing_tolerance: (value) => `${value.relation} ${value.magnitude} ${value.unit}`,
  error_recovery: (value) => (
    value.recovery ? `${value.outcome} via ${value.recovery}` : value.outcome
  ),
  permissions: (value) => `${value.effect} ${value.role}`,
  persistence: (value) => `${value.expectation} across ${value.across}`,
  route_identity: (value) => value.route_id,
  fixture_identity: (value) => value.fixture_class,
})

function proseText(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed || null
  }
  if (value && typeof value === 'object' && typeof value.statement === 'string') {
    const trimmed = value.statement.trim()
    return trimmed || null
  }
  return null
}

function extraClauses(properties) {
  return EXTRA_PROPERTIES.flatMap((property) => {
    const value = properties?.[property]
    if (!value || !PAYLOAD[property]) return []
    const grammar = validateClosingValue(property, value)
    if (!grammar.ok) return []
    return [`${property}: ${PAYLOAD[property](grammar.closing_value)}`]
  })
}

function transitionText(value) {
  if (value == null) return null
  if (typeof value.relation === 'string' && value.relation) return value.relation
  return proseText(value)
}

export function renderExpected(properties = {}) {
  const label = properties.affected_property?.label
  const relation = transitionText(properties.expected_transition)
  const referent = properties.observable_oracle?.referent?.label
  if (!label || !relation || !referent) return null
  const core = `${label}: ${relation} ${referent}`
  const extras = extraClauses(properties)
  return extras.length === 0 ? core : `${core}; ${extras.join('; ')}`
}

export function renderTriggerAction(properties = {}) {
  return properties.trigger_action?.statement ?? proseText(properties.trigger_action)
}

export function renderPrecondition(properties = {}) {
  return properties.precondition?.statement ?? proseText(properties.precondition)
}
