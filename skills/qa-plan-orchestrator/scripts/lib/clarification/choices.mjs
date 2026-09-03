import {
  APPLICABILITY_DECISIONS,
  EXPECTED_TRANSITION_RELATIONS,
  RESERVED_CHOICE_IDS,
} from './schema.mjs'
import { canonicalJson, choiceIdFor } from './identity.mjs'
import { allowsOtherChoice, isEnumeratedProperty, validateClosingValue } from './grammars.mjs'

const RESERVED_LABELS = Object.freeze({
  unknown: 'Unknown',
  other: 'Other',
  reject_question: 'Reject question',
})

export function impactFor(implicatedProperty, closingValue) {
  if (implicatedProperty === 'applicability' && closingValue?.decision === 'not_applicable') {
    return 'not_applicable'
  }
  return 'executable'
}

function uniqueValues(values) {
  const seen = new Set()
  const out = []
  for (const value of values || []) {
    const key = canonicalJson(value)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}

function labelFor(implicatedProperty, closingValue) {
  if (implicatedProperty === 'applicability') return closingValue.decision
  if (implicatedProperty === 'expected_transition') return closingValue.relation
  if (closingValue.statement) return closingValue.statement
  if (closingValue.label) return closingValue.label
  if (closingValue.name) return closingValue.name
  if (closingValue.role) return closingValue.role
  if (closingValue.target) return closingValue.target
  if (closingValue.outcome) return closingValue.outcome
  if (closingValue.source_id) return closingValue.source_id
  if (closingValue.route_id) return closingValue.route_id
  if (closingValue.fixture_class) return closingValue.fixture_class
  if (closingValue.across) return closingValue.across
  if (Number.isFinite(closingValue.magnitude)) return String(closingValue.magnitude)
  return canonicalJson(closingValue)
}

function valueChoice(implicatedProperty, closingValue) {
  return {
    choice_id: choiceIdFor({ implicated_property: implicatedProperty, closing_value: closingValue }),
    label: labelFor(implicatedProperty, closingValue),
    closing_value: closingValue,
    impact: impactFor(implicatedProperty, closingValue),
    impact_note: null,
  }
}

function reservedChoice(id) {
  return {
    choice_id: id,
    label: RESERVED_LABELS[id],
    closing_value: null,
    impact: null,
    impact_note: null,
  }
}

function enumeratedChoices(implicatedProperty) {
  if (implicatedProperty === 'applicability') {
    return APPLICABILITY_DECISIONS.map((decision) => valueChoice('applicability', { decision }))
  }
  if (implicatedProperty === 'expected_transition') {
    return EXPECTED_TRANSITION_RELATIONS.map((relation) => (
      valueChoice('expected_transition', { relation })
    ))
  }
  return []
}

function citedChoices(implicatedProperty, citedClosingValues) {
  if (isEnumeratedProperty(implicatedProperty)) return []
  const valid = []
  for (const value of citedClosingValues || []) {
    const grammar = validateClosingValue(implicatedProperty, value)
    if (grammar.ok) valid.push(grammar.closing_value)
  }
  return uniqueValues(valid).map((value) => valueChoice(implicatedProperty, value))
}

export function buildChoices({ implicatedProperty, citedClosingValues = [] } = {}) {
  const other = allowsOtherChoice(implicatedProperty) ? [reservedChoice('other')] : []
  const reserved = RESERVED_CHOICE_IDS
    .filter((id) => id !== 'other')
    .map(reservedChoice)
  return [
    ...enumeratedChoices(implicatedProperty),
    ...citedChoices(implicatedProperty, citedClosingValues),
    ...other,
    ...reserved,
  ]
}

const OMITTED_RECOMMENDATION = 'Validator default: recommendation omitted.'

export function resolveRecommendation(proposedId, proposedRationale, choices) {
  const ids = new Set((choices || []).map((choice) => choice.choice_id))
  const rationale = typeof proposedRationale === 'string' && proposedRationale.trim()
    ? proposedRationale
    : OMITTED_RECOMMENDATION
  if (proposedId && ids.has(proposedId)) {
    return { recommended_choice_id: proposedId, recommendation_rationale: rationale }
  }
  return {
    recommended_choice_id: 'unknown',
    recommendation_rationale: OMITTED_RECOMMENDATION,
  }
}
