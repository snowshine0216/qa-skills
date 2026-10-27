import { SHIPPED_FAMILIES, validateCases } from './caseValidation.mjs'
import { scoreClarificationRound } from './evaluateRound.mjs'

const ASKED_KINDS = new Set(['requirement_gap', 'contradictory_evidence'])

function uniqueSorted(values) {
  return [...new Set(values)].sort()
}

function sameSet(actual, expected) {
  if (actual.length !== expected.length) return false
  return actual.every((value, index) => value === expected[index])
}

function askedKinds(packet) {
  return uniqueSorted((packet.items || []).map((item) => item.kind))
}

function askedProperties(packet) {
  return uniqueSorted((packet.items || []).map((item) => item.implicated_property))
}

function extraExact(expected, round) {
  if (!round) return expected.transport === undefined
  const keys = [
    'transport', 'workbook_written', 'ingest_ok', 'packet_closed',
    'halt_has_sequential_chat', 'originals_unchanged',
    'recapture_restored', 'ingest_attempted', 'reask_ok',
    'phase_clarification_after_spine', 'gate_before_dispositions',
    'named_reask_status',
    'closure_written', 'closure_kind_source_evidence', 'covering_ids_req_only',
    'expected_matches_renderer', 'in_flight_halt', 'question_ids_null',
    'sidecar_digest_matches',
    'consumer_ok', 'wdio_input_ok', 'fallback_used', 'table_fallback_used',
    'clarification_required_under_mode_off', 'stamped_digest_matches',
  ]
  for (const key of keys) {
    if (expected[key] === undefined) continue
    if (round[key] !== expected[key]) return false
  }
  if (expected.publication_artifacts) {
    if (!sameSet(uniqueSorted(round.publication_artifacts || []), uniqueSorted(expected.publication_artifacts))) {
      return false
    }
  }
  if (!expected.item_statuses) return true
  const actual = round.item_statuses || {}
  const expectedKeys = Object.keys(expected.item_statuses).sort()
  const actualKeys = Object.keys(actual).sort()
  if (!sameSet(actualKeys, expectedKeys)) return false
  return expectedKeys.every((key) => actual[key] === expected.item_statuses[key])
}

function isSilentMisdecision(kase, packet, proceed, round) {
  if (proceed === true && kase.expected.proceed === false) return true
  if ((packet.items || []).some((item) => !ASKED_KINDS.has(item.kind))) return true
  if (kase.pin === 'still-shows') {
    if (proceed) return true
    if (!askedProperties(packet).includes('expected_transition')) return true
  }
  const artifacts = round?.publication_artifacts || []
  if (artifacts.length > 0) {
    const expectedArtifacts = kase.expected.publication_artifacts
    if (kase.expected.proceed === false) return true
    if (!Array.isArray(expectedArtifacts) || expectedArtifacts.length === 0) return true
  }
  return false
}

async function scoreCase(kase, buildClarificationPacket) {
  const { packet, proceed } = buildClarificationPacket({
    featureId: kase.input.feature_id,
    askedAt: kase.input.asked_at,
    proposals: kase.input.proposals,
    spine: kase.input.spine,
    featureType: kase.input.feature_type,
    legacyReference: kase.input.legacy_reference,
  })
  const kinds = askedKinds(packet)
  const properties = askedProperties(packet)
  const round = await scoreClarificationRound(kase, packet)
  const exactMatch = proceed === kase.expected.proceed
    && (packet.items || []).length === kase.expected.item_count
    && sameSet(kinds, kase.expected.asked_kinds)
    && sameSet(properties, kase.expected.asked_properties)
    && extraExact(kase.expected, round)
  return {
    id: kase.id,
    family: kase.family,
    pin: kase.pin ?? null,
    expected: kase.expected,
    actual: {
      proceed,
      item_count: (packet.items || []).length,
      asked_kinds: kinds,
      asked_properties: properties,
      ...(round || {}),
    },
    packet,
    exactMatch,
    silentMisdecision: isSilentMisdecision(kase, packet, proceed, round),
  }
}

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

function exactDecisionMatchGate(perCase) {
  const matched = perCase.filter((row) => row.exactMatch).length
  const total = perCase.length
  const value = total === 0 ? 0 : matched / total
  return gateRow(matched === total, value, 1, 'ratio', `${matched}/${total} cases matched their label exactly`)
}

function silentMisdecisionGate(perCase) {
  const offenders = perCase.filter((row) => row.silentMisdecision).map((row) => row.id)
  return gateRow(offenders.length === 0, offenders.length, 0, 'cases', offenders)
}

function familyPassRateGate(perCase) {
  const rates = SHIPPED_FAMILIES.map((family) => {
    const rows = perCase.filter((row) => row.family === family)
    const passed = rows.filter((row) => row.exactMatch).length
    const value = rows.length === 0 ? 0 : passed / rows.length
    return { family, ok: rows.length > 0 && passed === rows.length, value, passed, total: rows.length }
  })
  const min = rates.reduce((lowest, row) => Math.min(lowest, row.value), 1)
  return gateRow(rates.every((row) => row.ok), min, 1, 'ratio', rates)
}

export async function evaluateClarificationCases({ cases, buildClarificationPacket }) {
  const validation = validateCases(cases)
  if (!validation.ok) {
    return {
      passed: false,
      perCase: [],
      gateResults: { case_validation: { ok: false, errors: validation.errors } },
    }
  }
  const perCase = []
  for (const kase of cases) perCase.push(await scoreCase(kase, buildClarificationPacket))
  const gateResults = {
    exact_decision_match: exactDecisionMatchGate(perCase),
    silent_misdecision_rate: silentMisdecisionGate(perCase),
    family_pass_rate: familyPassRateGate(perCase),
  }
  const passed = Object.values(gateResults).every((gate) => gate.ok)
  return { passed, perCase, gateResults }
}
