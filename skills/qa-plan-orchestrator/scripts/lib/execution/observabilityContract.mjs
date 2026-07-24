// Task 5 (plan-constraints "Fixture observability and knowledge provenance"):
// typed observability replaces `observable: true`. A contract is
// { status, oracle_kind, required_probe, threshold, preflight_evidence_ref }
// with status verified | unverified | failed. Degenerate representatives fail
// their typed preflight (constant-valued columns, single-row ordering shapes,
// no-op axes); order assertions need >= 2 distinct values plus an observable
// order delta; P0/P1 blocks on false/unverified preflight; authorable,
// observable representative substitution is attempted BEFORE manual
// escalation — via spine/valueEquivalence.mjs's machinery, not a duplicate.
import { partitionDimension } from '../spine/valueEquivalence.mjs'

export const OBSERVABILITY_STATUSES = Object.freeze(['verified', 'unverified', 'failed'])
export const ORDER_ORACLE_KINDS = Object.freeze(['order_delta', 'ordering'])

const isOrderOracle = (obs) => ORDER_ORACLE_KINDS.includes(obs?.oracle_kind)
const thresholdOf = (obs) => obs?.threshold ?? obs?.minimum_distinct_values
const hasRef = (value) => typeof value === 'string' && value.trim().length > 0

// Pure: every violated shape rule as a message. The typed contract is the ONLY
// accepted shape — the legacy `observable: true` flag carries no status and fails.
export function collectObservabilityErrors(obs, label = 'observability') {
  if (!obs || typeof obs !== 'object') return [`${label}: typed observability contract must be an object`]
  const errors = []
  if (!OBSERVABILITY_STATUSES.includes(obs.status)) {
    errors.push(`${label}: unknown status "${obs.status}" (allowed: ${OBSERVABILITY_STATUSES.join('/')}) — \`observable: true\` is replaced by the typed contract`)
  }
  if (isOrderOracle(obs)) {
    if (obs.required_probe !== 'distinct_values') errors.push(`${label}: order oracle "${obs.oracle_kind}" requires a distinct_values probe, not "${obs.required_probe ?? 'missing'}"`)
    if (!(Number(thresholdOf(obs)) >= 2)) errors.push(`${label}: order assertions need at least 2 distinct values with an observable order delta (threshold is ${thresholdOf(obs) ?? 'missing'})`)
    if (!hasRef(obs.preflight_evidence_ref)) errors.push(`${label}: order oracle requires a preflight_evidence_ref`)
  } else if (obs.status === 'verified' && !hasRef(obs.preflight_evidence_ref)) {
    errors.push(`${label}: a verified preflight requires a preflight_evidence_ref`)
  }
  return errors
}

function degeneracyReason(obs, probe) {
  if (isOrderOracle(obs)) {
    if (Number(probe.distinct_values) < 2) return 'constant-valued column — no observable order delta (needs >= 2 distinct values)'
    if (probe.row_count !== undefined && Number(probe.row_count) < 2) return 'single-row ordering shape — an order assertion needs at least two rows'
  }
  if (probe.axis_effect === false) return 'no-op axis — the axis change produces no observable effect'
  return null
}

// Pure: apply a preflight probe result to the typed contract. A missing probe
// stays unverified — silence never verifies. Returns a NEW contract.
export function evaluatePreflight(obs, probe) {
  if (!probe || typeof probe !== 'object') return { ...obs, status: 'unverified', reason: 'no preflight probe result recorded' }
  const reason = degeneracyReason(obs, probe)
  if (reason) return { ...obs, status: 'failed', reason }
  return {
    ...obs,
    status: 'verified',
    reason: 'typed preflight satisfied',
    preflight_evidence_ref: probe.evidence_ref ?? obs.preflight_evidence_ref,
  }
}

// P0/P1 execution blocks on false/unverified preflight; P2/P3 stays visible.
export function isObservabilityBlocking(obs, priority) {
  return /^P[01]$/i.test(String(priority ?? '')) && obs?.status !== 'verified'
}

// Attempt authorable, observable representative substitution BEFORE manual
// escalation. partitionDimension already substitutes the first eligible value
// for an ineligible declared representative; only its "no authorable value"
// throw means substitution is impossible -> manual escalation. Every other
// failure (e.g. unresolved P0/P1 equivalence) propagates untouched.
export function planObservableSubstitution(dimension, decisions, evidenceInventory = null) {
  try {
    return { dimension: partitionDimension(dimension, decisions, evidenceInventory), escalation: null }
  } catch (err) {
    if (/no authorable value/i.test(err.message)) {
      return { dimension: null, escalation: { route: 'manual', reason: err.message } }
    }
    throw err
  }
}

const classOf = (value) => value?.class_id ?? value?.covered_by_class ?? value?.value

function decisionsFromPartitioned(dimension) {
  const values = (dimension?.values ?? []).filter((value) => value && typeof value === 'object' && value.role)
  if (values.length === 0) return null
  const representatives = Object.fromEntries(values
    .filter((value) => value.role === 'representative')
    .map((value) => [classOf(value), value.value]))
  const promotions = Object.fromEntries(values
    .filter((value) => value.role === 'promoted' && value.equivalence_status !== 'unverified')
    .map((value) => [value.value, {
      promotion_reasons: value.promotion_reasons,
      evidence_ids: value.evidence_ids,
      reason: value.reason,
      boundaries: value.boundaries,
    }]))
  const boundary_canaries = Object.fromEntries(values
    .filter((value) => value.role === 'promoted' && value.equivalence_status === 'unverified')
    .map((value) => [classOf(value), value.value]))
  const collapse_evidence = Object.fromEntries(values
    .filter((value) => value.role === 'collapsed' && value.equivalence_status === 'verified')
    .map((value) => [classOf(value), {
      supports: /common-oracle/i.test(value.reason ?? '') ? 'common-oracle' : 'shared-path',
      evidence_ids: value.evidence_ids,
    }]))
  return { priority: dimension.priority, representatives, promotions, boundary_canaries, collapse_evidence }
}

function substitutionMap(dimension) {
  return Object.fromEntries((dimension?.values ?? [])
    .filter((value) => value?.role === 'collapsed' && value.value !== value.collapsed_into)
    .map((value) => [value.value, value.collapsed_into]))
}

// Pure live-call-path adapter: re-run resolver decisions through the same
// substitution machinery used by finalization, then expose only declared→
// executable replacements to the contract builder. Impossible dimensions are
// retained as typed manual escalations instead of silently executing a no-op.
export function resolveObservableSubstitutions(spine, evidenceInventory = null) {
  return (spine?.dimensions ?? []).reduce((resolved, dimension) => {
    const decisions = dimension.equivalence_decisions ?? decisionsFromPartitioned(dimension)
    if (!decisions) return resolved
    const planned = planObservableSubstitution(
      dimension,
      { ...decisions, priority: decisions.priority ?? dimension.priority },
      evidenceInventory,
    )
    if (planned.escalation) {
      return { ...resolved, escalations: { ...resolved.escalations, [dimension.id]: planned.escalation } }
    }
    const replacements = substitutionMap(planned.dimension)
    return Object.keys(replacements).length === 0
      ? resolved
      : { ...resolved, substitutions: { ...resolved.substitutions, [dimension.id]: replacements } }
  }, { substitutions: {}, escalations: {} })
}
