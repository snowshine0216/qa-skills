import {
  APPLICABILITY_DECISIONS,
  COMPARISON_RELATIONS,
  EXPECTED_TRANSITION_RELATIONS,
  PERMISSIONS_EFFECTS,
  PERSISTENCE_ACROSS,
  PERSISTENCE_EXPECTATION,
  TIMING_RELATIONS,
  TIMING_UNITS,
} from './schema.mjs'

const NAME_SLUG = /^[a-z][a-z0-9_]*$/
const RELATION_SLUG = /^[a-z][a-z0-9-]*$/
const KIND_SLUG = /^[a-z][a-z0-9_-]*$/

const fail = () => ({ ok: false })
const ok = (closing_value) => ({ ok: true, closing_value })

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0

function validateReferent(ref) {
  if (!isPlainObject(ref)) return false
  return isNonEmptyString(ref.kind) && isNonEmptyString(ref.locator) && isNonEmptyString(ref.label)
}

function validateSlugReferent(ref) {
  return validateReferent(ref) && KIND_SLUG.test(ref.kind)
}

function validateReferents(referents, { required, slugKind = false } = {}) {
  if (referents == null) return !required
  if (!Array.isArray(referents)) return false
  if (required && referents.length === 0) return false
  const check = slugKind ? validateSlugReferent : validateReferent
  return referents.every(check)
}

function applicability(value) {
  if (!isPlainObject(value) || !APPLICABILITY_DECISIONS.includes(value.decision)) return fail()
  return ok({ decision: value.decision })
}

function precondition(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.statement)) return fail()
  if (!validateReferents(value.referents, { required: true })) return fail()
  return ok({ statement: value.statement, referents: value.referents.map((ref) => ({ ...ref })) })
}

function triggerAction(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.statement)) return fail()
  if (!validateReferents(value.referents, { required: false })) return fail()
  const closing_value = { statement: value.statement }
  if (value.referents) closing_value.referents = value.referents.map((ref) => ({ ...ref }))
  return ok(closing_value)
}

function affectedProperty(value) {
  if (!isPlainObject(value) || !NAME_SLUG.test(value.name || '') || !isNonEmptyString(value.label)) return fail()
  return ok({ name: value.name, label: value.label })
}

function relationValue(value, accept) {
  if (!isPlainObject(value) || typeof value.relation !== 'string') return fail()
  if (!accept(value.relation)) return fail()
  return ok({ relation: value.relation })
}

function expectedTransition(value) {
  return relationValue(value, (relation) => EXPECTED_TRANSITION_RELATIONS.includes(relation))
}

function expectedTransitionOther(value) {
  return relationValue(value, (relation) => (
    EXPECTED_TRANSITION_RELATIONS.includes(relation) || RELATION_SLUG.test(relation)
  ))
}

function observableOracle(value) {
  if (!isPlainObject(value) || !validateSlugReferent(value.referent)) return fail()
  const { kind, locator, label } = value.referent
  return ok({ referent: { kind, locator, label } })
}

function comparison(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.target)) return fail()
  if (!Array.isArray(value.compared_properties) || value.compared_properties.length === 0) return fail()
  if (!value.compared_properties.every(isNonEmptyString)) return fail()
  if (!COMPARISON_RELATIONS.includes(value.relation)) return fail()
  return ok({
    target: value.target,
    compared_properties: [...value.compared_properties],
    relation: value.relation,
  })
}

function provenance(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.source_id) || !isNonEmptyString(value.label)) return fail()
  return ok({ source_id: value.source_id, label: value.label })
}

function timingTolerance(value) {
  if (!isPlainObject(value)) return fail()
  if (!Number.isFinite(value.magnitude)) return fail()
  if (!TIMING_UNITS.includes(value.unit) || !TIMING_RELATIONS.includes(value.relation)) return fail()
  return ok({ magnitude: value.magnitude, unit: value.unit, relation: value.relation })
}

function errorRecovery(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.outcome)) return fail()
  const closing_value = { outcome: value.outcome }
  if (value.recovery != null) {
    if (!isNonEmptyString(value.recovery)) return fail()
    closing_value.recovery = value.recovery
  }
  return ok(closing_value)
}

function permissions(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.role) || !PERMISSIONS_EFFECTS.includes(value.effect)) {
    return fail()
  }
  return ok({ role: value.role, effect: value.effect })
}

function persistence(value) {
  if (!isPlainObject(value)) return fail()
  if (!PERSISTENCE_ACROSS.includes(value.across) || !PERSISTENCE_EXPECTATION.includes(value.expectation)) {
    return fail()
  }
  return ok({ across: value.across, expectation: value.expectation })
}

function routeIdentity(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.route_id)) return fail()
  return ok({ route_id: value.route_id })
}

function fixtureIdentity(value) {
  if (!isPlainObject(value) || !isNonEmptyString(value.fixture_class)) return fail()
  return ok({ fixture_class: value.fixture_class })
}

const VALIDATORS = Object.freeze({
  applicability,
  precondition,
  trigger_action: triggerAction,
  affected_property: affectedProperty,
  expected_transition: expectedTransition,
  observable_oracle: observableOracle,
  comparison,
  provenance,
  timing_tolerance: timingTolerance,
  error_recovery: errorRecovery,
  permissions,
  persistence,
  route_identity: routeIdentity,
  fixture_identity: fixtureIdentity,
})

export function validateClosingValue(implicatedProperty, value) {
  const validator = VALIDATORS[implicatedProperty]
  if (!validator) return fail()
  return validator(value)
}

function otherStatement(value) {
  if (!isPlainObject(value) || typeof value.statement !== 'string') return fail()
  const trimmed = value.statement.trim()
  return trimmed ? ok({ statement: trimmed }) : fail()
}

export function validateOtherPayload(implicatedProperty, value) {
  if (!allowsOtherChoice(implicatedProperty) || value == null) return fail()
  if (typeof value === 'string' || typeof value === 'number') {
    const trimmed = String(value).trim()
    return trimmed ? ok({ statement: trimmed }) : fail()
  }
  const structured = implicatedProperty === 'expected_transition'
    ? expectedTransitionOther(value)
    : validateClosingValue(implicatedProperty, value)
  if (structured.ok) return structured
  return otherStatement(value)
}

export function allowsOtherChoice(implicatedProperty) {
  return implicatedProperty !== 'applicability' && Boolean(VALIDATORS[implicatedProperty])
}

export function isEnumeratedProperty(implicatedProperty) {
  return implicatedProperty === 'applicability' || implicatedProperty === 'expected_transition'
}
