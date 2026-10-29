import { createHash } from 'node:crypto'
import { MISSING_IDENTITY, RESERVED_CHOICE_IDS } from './clarificationSchema.mjs'

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]),
    )
  }
  return value
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value))
}

export function digest8(value) {
  return createHash('sha256').update(canonicalJson(value)).digest('hex').slice(0, 8)
}

function normalizeCoordinate(entry) {
  if (!entry || typeof entry !== 'object') return null
  if (entry.kind === 'platform') return { kind: 'platform', token: entry.token, mode: entry.mode }
  if (entry.kind === 'dimension') return { kind: 'dimension', id: entry.id, value: entry.value }
  if (entry.kind === 'interaction') return { kind: 'interaction', name: entry.name }
  if (entry.kind === 'spine_pending') return { kind: 'spine_pending', obligation_id: entry.obligation_id }
  return null
}

export function sortCoordinates(coordinates) {
  return (coordinates || [])
    .map(normalizeCoordinate)
    .filter(Boolean)
    .sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
}

export function triggerIdentity(implicatedProperty, triggerRefHashes) {
  const unique = [...new Set((triggerRefHashes || []).filter((hash) => typeof hash === 'string'))].sort()
  if (implicatedProperty === 'trigger_action' && unique.length === 0) return MISSING_IDENTITY
  return unique
}

export function affectedPropertyIdentity(implicatedProperty, affectedProperty) {
  if (implicatedProperty === 'affected_property') return MISSING_IDENTITY
  return affectedProperty ?? null
}

export function claimKeyFor({ coverage_coordinates, trigger, affected_property } = {}) {
  const payload = {
    affected_property,
    coverage_coordinates: sortCoordinates(coverage_coordinates),
    trigger: Array.isArray(trigger) ? [...new Set(trigger)].sort() : trigger,
  }
  return `trc_${digest8(payload)}`
}

export function questionIdFor({ feature_id, claim_key, implicated_property } = {}) {
  return `clq_${digest8({ claim_key, feature_id, implicated_property })}`
}

export function choiceIdFor({ implicated_property, closing_value, reservedId } = {}) {
  if (reservedId && RESERVED_CHOICE_IDS.includes(reservedId)) return reservedId
  return `ch_${digest8({ closing_value, implicated_property })}`
}

export function evidenceBindingKey({ source_kind, locator, sha256 } = {}) {
  return canonicalJson({ locator, sha256, source_kind })
}

export function identityFromProposal(proposal, featureId) {
  const coverage_coordinates = sortCoordinates(proposal?.coverage_coordinates)
  const trigger = triggerIdentity(proposal?.implicated_property, proposal?.trigger_ref_hashes)
  const affected_property = affectedPropertyIdentity(
    proposal?.implicated_property,
    proposal?.affected_property,
  )
  const claim_key = claimKeyFor({ coverage_coordinates, trigger, affected_property })
  const question_id = questionIdFor({
    feature_id: featureId,
    claim_key,
    implicated_property: proposal?.implicated_property,
  })
  return { claim_key, question_id, coverage_coordinates, trigger, affected_property }
}
