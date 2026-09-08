import { ALL_PROPERTIES, MISSING_IDENTITY } from './schema.mjs'
import { claimKeyFor } from './identity.mjs'
import { keepProposals } from './filter.mjs'
import { mergeByQuestionIdentity } from './merge.mjs'
import { classifyGroup } from './evidence.mjs'
import { validateClosingValue } from './grammars.mjs'
import { evidenceBindingSha256 } from './closure.mjs'

export const EXECUTABLE_CORE = Object.freeze([
  'trigger_action', 'affected_property', 'expected_transition', 'observable_oracle',
])
const CLOSED = new Set(['accepted', 'vacated'])

function decisionList(decisions) {
  if (!decisions) return {}
  return Array.isArray(decisions) ? Object.fromEntries(decisions.map((row) => [row.question_id, row])) : decisions
}

function selectedClosingValue(decision) {
  if (decision?.closing_value) return decision.closing_value
  const choice = (decision?.choices || []).find((row) => row.choice_id === decision.selected_choice_id)
  if (choice?.closing_value) return choice.closing_value
  return decision?.selected_choice_id === 'other' ? decision.other_payload : null
}

function usableDeclared(value) {
  if (typeof value !== 'string' || value.length === 0 || value === MISSING_IDENTITY) return null
  return value
}

function affectedFromGroup(group, closingValue) {
  if (group.implicated_property !== 'affected_property') return group.affected_property
  return closingValue?.name
    ?? usableDeclared(group.declared_affected_property)
    ?? (group.affected_property === MISSING_IDENTITY ? null : group.affected_property)
}

function resolvedIdentity(group, closingValue) {
  const trigger = group.trigger === MISSING_IDENTITY ? [] : group.trigger
  return {
    trigger_ref_hashes: Array.isArray(trigger) ? [...trigger] : [],
    affected_property: affectedFromGroup(group, closingValue) ?? null,
  }
}

function resolvedClaimKey(group, closingValue) {
  const identity = resolvedIdentity(group, closingValue)
  return claimKeyFor({
    coverage_coordinates: group.coverage_coordinates,
    trigger: identity.trigger_ref_hashes,
    affected_property: identity.affected_property,
  })
}

function typedValue(implicatedProperty, value) {
  const grammar = validateClosingValue(implicatedProperty, value)
  return grammar.ok ? grammar.closing_value : value
}

function propertyRow(group, decisions) {
  const classification = classifyGroup(group)
  const decision = decisionList(decisions)[group.question_id]
  const binding = evidenceBindingSha256(classification.evidenceRefs)
  const base = {
    implicated_property: group.implicated_property,
    evidence_binding_sha256: binding,
    coverage_coordinates: group.coverage_coordinates,
  }
  if (decision?.status === 'vacated') {
    return { ...base, question_id: group.question_id, closure_kind: 'vacated', closing_value: null, unresolved: false }
  }
  if (decision?.status === 'accepted') {
    return {
      ...base,
      question_id: group.question_id,
      closure_kind: 'clarification_decision',
      closing_value: typedValue(group.implicated_property, selectedClosingValue(decision)),
      unresolved: false,
    }
  }
  if (decision && !CLOSED.has(decision.status)) {
    return { ...base, question_id: group.question_id, closure_kind: null, closing_value: null, unresolved: true }
  }
  if (classification.kind === 'closed') {
    return {
      ...base,
      question_id: null,
      closure_kind: 'source_evidence',
      closing_value: classification.closingValues[0].closing_value,
      unresolved: false,
    }
  }
  return { ...base, question_id: group.question_id, closure_kind: null, closing_value: null, unresolved: true }
}

function vacateSiblings(properties) {
  const notApplicable = properties.some((row) => (
    row.implicated_property === 'applicability' && row.closing_value?.decision === 'not_applicable'
  ))
  if (!notApplicable) return properties
  return properties.map((row) => (
    row.implicated_property === 'applicability'
      ? row
      : {
        ...row,
        closure_kind: 'vacated',
        closing_value: null,
        question_id: row.closure_kind === 'source_evidence' ? null : row.question_id,
        unresolved: false,
      }
  ))
}

function coveringKindFor(properties) {
  const applicability = properties.find((row) => row.implicated_property === 'applicability')
  if (applicability?.closing_value?.decision === 'not_applicable') return 'out_of_scope'
  if (properties.every((row) => row.closure_kind === 'vacated')) return 'out_of_scope'
  return 'executable'
}

function claimUnresolved(properties, coveringKind) {
  if (properties.some((row) => row.unresolved)) return true
  if (coveringKind === 'out_of_scope') return false
  return EXECUTABLE_CORE.some((property) => (
    !properties.some((row) => row.implicated_property === property && row.closure_kind && row.closure_kind !== 'vacated')
  ))
}

function toClaim(claimKey, rows, identity) {
  const properties = vacateSiblings(rows).sort((a, b) => (
    ALL_PROPERTIES.indexOf(a.implicated_property) - ALL_PROPERTIES.indexOf(b.implicated_property)
  ))
  const covering_kind = coveringKindFor(properties)
  return {
    claim_key: claimKey,
    coverage_coordinates: properties[0]?.coverage_coordinates || [],
    trigger_ref_hashes: [...(identity?.trigger_ref_hashes || [])],
    affected_property: identity?.affected_property ?? null,
    covering_kind,
    unresolved: claimUnresolved(properties, covering_kind),
    unconfirmed: rows.some((row) => row.spine_row_status === 'unconfirmed'),
    properties: properties.map((row) => ({
      implicated_property: row.implicated_property,
      question_id: row.question_id,
      closure_kind: row.closure_kind,
      closing_value: row.closing_value,
      evidence_binding_sha256: row.evidence_binding_sha256,
    })),
  }
}

export function claimsFromProposals(proposals, decisions = {}, featureId, context = {}) {
  const groups = mergeByQuestionIdentity(keepProposals(proposals, context), featureId)
  const byKey = new Map()
  for (const group of groups) {
    const row = { ...propertyRow(group, decisions), spine_row_status: group.spine_row_status }
    const identity = resolvedIdentity(group, row.closing_value)
    const key = resolvedClaimKey(group, row.closing_value)
    const current = byKey.get(key) || { rows: [], identity }
    byKey.set(key, { rows: [...current.rows, row], identity: current.identity })
  }
  return [...byKey.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([claimKey, grouped]) => toClaim(claimKey, grouped.rows, grouped.identity))
}

export function closingProperties(claim) {
  return Object.fromEntries(
    (claim?.properties || [])
      .filter((row) => row.closing_value != null)
      .map((row) => [row.implicated_property, row.closing_value]),
  )
}
