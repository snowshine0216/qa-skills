// Pure value-equivalence partitioning of supplied decisions and frozen evidence.
// P0/P1 unresolved claims block; P2/P3 retain a representative plus boundary canary.
import { COLLAPSE_SUPPORTS, collapseMechanismErrors, hasGroundedCollapseMechanism } from './collapseMechanism.mjs'

export const VALUE_ROLES = Object.freeze(['representative', 'promoted', 'collapsed'])
export const PROMOTION_REASON_CODES = Object.freeze(['R1', 'R2', 'R3', 'R4'])
export { COLLAPSE_SUPPORTS }
const isIdToken = (id) => typeof id === 'string' && id.length > 0 && !/\s/.test(id)
const isArtifactReference = (id) => typeof id === 'string' && id.indexOf('#') > 0 && !/\s/.test(id.slice(0, id.indexOf('#'))) && id.slice(id.indexOf('#') + 1).trim().length > 0
const isEvidenceReference = (id) => isIdToken(id) || isArtifactReference(id)
// Set/Map/array/function/has-object accepted; null still requires id-shaped tokens.
function evidenceResolver(inventory) {
  if (inventory == null) return isEvidenceReference
  if (typeof inventory === 'function') {
    const resolves = (id) => isEvidenceReference(id) && Boolean(inventory(id))
    if (typeof inventory.mechanismMatches === 'function') {
      resolves.mechanismMatches = (mechanism) => inventory.mechanismMatches(mechanism)
    }
    return resolves
  }
  if (inventory instanceof Map) {
    const resolves = (id) => isEvidenceReference(id) && inventory.has(id)
    resolves.mechanismMatches = ({ evidence_id, locator, quote }) => {
      const content = String(inventory.get(evidence_id) ?? '')
      return content.includes(locator) && content.includes(quote)
    }
    return resolves
  }
  if (Array.isArray(inventory)) {
    const set = new Set(inventory)
    return (id) => isEvidenceReference(id) && set.has(id)
  }
  if (typeof inventory.has === 'function') return (id) => isEvidenceReference(id) && inventory.has(id)
  return isEvidenceReference
}

const idsResolve = (ids, resolves) => Array.isArray(ids) && ids.length > 0 && ids.every((id) => resolves(id))

const classOf = (v) => v?.class_id ?? v?.value
const isAuthorable = (v) => v.authorable === true || v.feasibility?.status === 'verified'
const hasVerifiedObservability = (v) => v.observability?.status === 'verified'
const isEligibleRepresentative = (v) => isAuthorable(v) && hasVerifiedObservability(v)

function assertGroundedPromotion(value, promo, resolves) {
  const reasons = promo?.promotion_reasons ?? []
  if (reasons.length === 0 || !reasons.every((code) => PROMOTION_REASON_CODES.includes(code))) {
    throw new Error(`promoted value "${value}" needs at least one valid promotion reason code (${PROMOTION_REASON_CODES.join('/')})`)
  }
  if (!idsResolve(promo.evidence_refs ?? promo.evidence_ids ?? [], resolves)) {
    throw new Error(`promoted value "${value}" needs promotion evidence references that resolve against the frozen inventory — free-text citations are rejected`)
  }
}

// Pure per-class plan with representative substitution, proof, and P2/P3 canary.
function classPlan({ classId, members, decisions, resolves, sampling, dimensionId }) {
  const candidates = members.filter((v) => !decisions.promotions?.[v.value])
  if (candidates.length === 0) return { representative: null, evidence: null, resolved: true, trivial: true, canary: null, declared: null }
  const declared = decisions.representatives?.[classId] ?? null
  const declaredValue = candidates.find((v) => v.value === declared)
  const eligible = candidates.filter(isEligibleRepresentative)
  if (eligible.length === 0) {
    throw new Error(`class "${classId}" of dimension "${dimensionId}" has no authorable value with verified typed observability to serve as representative — substitution impossible`)
  }
  const representative = declaredValue && isEligibleRepresentative(declaredValue) ? declaredValue : eligible[0]
  const remaining = candidates.filter((v) => v !== representative)
  const trivial = remaining.length === 0
  const evidence = decisions.collapse_evidence?.[classId] ?? null
  const idsGrounded = evidence && COLLAPSE_SUPPORTS.includes(evidence.supports) && idsResolve(evidence.evidence_ids, resolves)
  const resolved = trivial || Boolean(idsGrounded && hasGroundedCollapseMechanism(evidence, resolves))
  if (!resolved && !sampling) {
    if (idsGrounded && !hasGroundedCollapseMechanism(evidence, resolves)) {
      throw new Error(`class "${classId}" of dimension "${dimensionId}" needs a structured collapse mechanism with matching kind, evidence_id, locator, and quote`)
    }
    throw new Error(`unresolved equivalence for class "${classId}" of dimension "${dimensionId}" — P0/P1 blocks finalization until shared-path/common-oracle evidence, promotion, or explicit reprioritization`)
  }
  const canaryName = decisions.boundary_canaries?.[classId]
  const canary = !resolved && remaining.find((v) => v.value === canaryName) ? canaryName : null
  return { representative: representative.value, evidence, resolved, trivial, canary, declared }
}

function shapeValue(v, plan, decisions) {
  const base = { ...v, promotion_reasons: [], collapsed_into: null, covered_by_class: null, boundaries: v.boundaries ?? [] }
  const promo = decisions.promotions?.[v.value]
  if (promo) {
    return { ...base, role: 'promoted', reason: promo.reason ?? 'promoted by resolver decision', evidence_ids: [...(promo.evidence_refs ?? promo.evidence_ids ?? [])], equivalence_status: 'verified', promotion_reasons: [...promo.promotion_reasons], boundaries: [...(promo.boundaries ?? base.boundaries)] }
  }
  if (plan.canary === v.value) {
    return { ...base, role: 'promoted', reason: 'boundary canary — unresolved P2/P3 equivalence executes one representative plus one applicable boundary canary', evidence_ids: [], equivalence_status: 'unverified', promotion_reasons: ['R2'] }
  }
  if (plan.representative === v.value) {
    const reason = plan.declared === v.value
      ? `declared representative for class "${classOf(v)}"`
      : `substituted authorable, observable representative for class "${classOf(v)}"${plan.declared ? ` (declared "${plan.declared}" was not eligible)` : ''}`
    const evidenceIds = plan.trivial ? (v.evidence_ids ?? []) : (plan.evidence?.evidence_ids ?? [])
    return { ...base, role: 'representative', reason, evidence_ids: [...evidenceIds], equivalence_status: plan.resolved ? 'verified' : 'unverified' }
  }
  return {
    ...base,
    role: 'collapsed',
    reason: plan.resolved ? `${plan.evidence.supports} equivalence with "${plan.representative}"` : 'unverified equivalence claim — sampled via representative + boundary canary (P2/P3)',
    evidence_ids: plan.resolved ? [...plan.evidence.evidence_ids] : [],
    equivalence_status: plan.resolved ? 'verified' : 'unverified',
    collapsed_into: plan.representative,
    covered_by_class: classOf(v),
    ...(plan.resolved ? {
      collapse_supports: plan.evidence.supports,
      collapse_mechanism: { ...plan.evidence.mechanism },
    } : {}),
  }
}

// Pure: transform ONLY the supplied decisions into per-value role metadata.
// `evidenceInventory` (or decisions.evidence_inventory) is the frozen-inventory
// lookup injected at the pure boundary.
export function partitionDimension(dimension, decisions, evidenceInventory = null) {
  const values = Array.isArray(dimension?.values) ? dimension.values : []
  if (values.length === 0) throw new Error(`dimension "${dimension?.id}" has no values to partition`)
  const d = decisions ?? {}
  const resolves = evidenceResolver(evidenceInventory ?? d.evidence_inventory ?? null)
  const sampling = /^P[23]$/i.test(String(d.priority ?? '')) // anything else blocks (fail-closed)
  for (const [value, promo] of Object.entries(d.promotions ?? {})) {
    if (!values.some((v) => v.value === value)) throw new Error(`promotion names unknown value "${value}" of dimension "${dimension.id}"`)
    assertGroundedPromotion(value, promo, resolves)
  }
  const classIds = [...new Set(values.map(classOf))]
  const plans = new Map(classIds.map((classId) => [classId, classPlan({
    classId, members: values.filter((v) => classOf(v) === classId), decisions: d, resolves, sampling, dimensionId: dimension.id,
  })]))
  const partitioned = values.map((v) => shapeValue(v, plans.get(classOf(v)), d))
  const unverified = [...plans.values()].some((plan) => !plan.resolved)
  return { ...dimension, values: partitioned, equivalence_status: unverified ? 'unverified' : 'verified' }
}

// Pure: metadata errors for ONE dimensions[].values[] entry. Legacy string values
// and role-less object values are valid (tolerant schema extension); role-carrying
// entries must be fully grounded. Reused by spineShapeValidator.mjs.
export function collectValueMetadataErrors(entry, label = 'value') {
  if (typeof entry === 'string') return []
  if (!entry || typeof entry !== 'object') return [`${label}: values[] entry must be a string or an object`]
  if (typeof entry.value !== 'string' || entry.value.trim() === '') return [`${label}: values[] object entry is missing its "value" string`]
  if (entry.role === undefined) return []
  if (!VALUE_ROLES.includes(entry.role)) return [`${label} "${entry.value}": unknown role "${entry.role}" (allowed: ${VALUE_ROLES.join('/')})`]
  if (entry.role === 'promoted') return promotedErrors(entry, label)
  if (entry.role === 'collapsed') return collapsedErrors(entry, label)
  return representativeErrors(entry, label)
}

function promotedErrors(entry, label) {
  const reasons = entry.promotion_reasons ?? []
  if (reasons.length === 0 || !reasons.every((code) => PROMOTION_REASON_CODES.includes(code))) {
    return [`${label} "${entry.value}": promoted value needs at least one valid promotion reason code (${PROMOTION_REASON_CODES.join('/')})`]
  }
  const evidence = entry.evidence_ids ?? entry.evidence_refs ?? []
  if (entry.equivalence_status !== 'unverified' && !(evidence.length > 0 && evidence.every(isIdToken))) {
    return [`${label} "${entry.value}": promoted value needs resolvable promotion evidence references — free-text citations are rejected`]
  }
  return []
}

function collapsedErrors(entry, label) {
  if (typeof entry.collapsed_into !== 'string' || entry.collapsed_into.trim() === '') {
    return [`${label} "${entry.value}": collapsed value must name its representative in collapsed_into`]
  }
  const evidence = entry.evidence_ids ?? []
  if (entry.equivalence_status !== 'unverified' && !(evidence.length > 0 && evidence.every(isIdToken))) {
    return [`${label} "${entry.value}": collapsed value carries no resolvable collapse evidence (evidence_ids) — free-text citations cannot prove collapse`]
  }
  if (entry.equivalence_status !== 'unverified') {
    return collapseMechanismErrors(entry, evidence, label)
  }
  return []
}

function representativeErrors(entry, label) {
  if (!hasVerifiedObservability(entry)) {
    return [`${label} "${entry.value}": representative must be observable — typed observability status is "${entry.observability?.status ?? 'missing'}", not "verified"`]
  }
  if (entry.authorable === false || (entry.feasibility?.status !== undefined && entry.feasibility.status !== 'verified')) {
    return [`${label} "${entry.value}": representative must be authorable with verified feasibility`]
  }
  return []
}

// Pure: throw on the first metadata violation; { ok: true } otherwise.
export function validateDimension(dimension) {
  for (const entry of Array.isArray(dimension?.values) ? dimension.values : []) {
    const [firstError] = collectValueMetadataErrors(entry, `dimension "${dimension?.id ?? '(missing id)'}" value`)
    if (firstError) throw new Error(firstError)
  }
  return { ok: true }
}

// Pure: the values a plan may actually execute — representatives and promoted
// values (plus legacy string values). Collapsed values are equivalence CLAIMS
// carried on the representative scenario's `Iterates:` line, never units.
export function executableValues(dimension) {
  return (Array.isArray(dimension?.values) ? dimension.values : [])
    .filter((v) => typeof v === 'string' || v?.role !== 'collapsed')
    .map((v) => (typeof v === 'string' ? v : v.value))
}
