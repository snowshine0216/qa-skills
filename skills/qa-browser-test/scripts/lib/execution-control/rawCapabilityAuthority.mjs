import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
const PREPARATION_V2 = 'qbt-execution-policy-preparation/v2'
const SCOPE_KEYS = ['access_scope', 'environment_build', 'fixture_id', 'fixture_revision', 'surface']
const PROBE_KEYS = ['oracle', 'required_evidence', 'reset_recipe', 'source_evidence_refs', 'steps']
const ORACLE_KEYS = ['expected', 'fail_if', 'kind', 'target']
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && same(Object.keys(value).sort(), keys)
const strings = (value) => Array.isArray(value) && value.length > 0
  && value.every((item) => typeof item === 'string' && item.trim() !== '')
const forbidden = (value) => {
  const normalized = value.trim().toLowerCase()
  return ['unknown', 'not_applicable'].includes(normalized)
    || normalized.startsWith('opaque:') || normalized.startsWith('unverified:')
}
const admission = ({ reason, source, affectedUnitIds = null, action }) => ({
  state: 'needs_attention', reason,
  plan_digest: source?.frozen_digest ?? source?.digest ?? null,
  affected_unit_ids: affectedUnitIds,
  raw_capabilities: source?.raw_capabilities ?? [],
  next_action: action,
})
const restart = (reason, source) => admission({ reason, source, action: 'restart_with_current_plan' })
const unsupported = (source, affectedUnitIds = null) => admission({ reason: 'mapping_unsupported',
  source, affectedUnitIds, action: 'obtain_supported_mapping' })
function rawUnitMapping(source, manifest) {
  if (manifest?.coverage_contract_version !== 2) return { supported: false, affected: null }
  const scenarioIds = new Set(source.raw_capabilities.map((row) => row.source_scenario_id))
  const sourceRows = manifest.source_scenarios ?? []
  const parsedIds = (source.scenarios ?? []).map((row) => row.id)
  const manifestIds = sourceRows.map((row) => row.id)
  if (new Set(parsedIds).size !== parsedIds.length || new Set(manifestIds).size !== manifestIds.length
      || !same([...parsedIds].sort(), [...manifestIds].sort())
      || [...scenarioIds].some((id) => sourceRows.filter((row) => row.id === id).length !== 1)) {
    return { supported: false, affected: null }
  }
  const affected = (manifest.execution_units ?? [])
    .filter((unit) => scenarioIds.has(unit.source_scenario_id))
  const mappedIds = new Set(affected.map((unit) => unit.source_scenario_id))
  const unitIds = affected.map((unit) => unit.id)
  const exact = [...scenarioIds].every((id) => mappedIds.has(id))
    && unitIds.every((id) => typeof id === 'string' && id !== '')
    && new Set(unitIds).size === unitIds.length
    && affected.every((unit) => unit.kind === 'browser'
      && typeof unit.surface === 'string' && unit.surface.trim() !== '')
  return { supported: exact, affected: affected.map((unit) => unit.id).sort(), units: affected }
}
function assertScope(scope, unitId, surface) {
  if (!exactKeys(scope, SCOPE_KEYS) || Object.values(scope).some((value) => (
    typeof value !== 'string' || value.trim() === '' || forbidden(value)
  )) || scope.surface !== surface) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `invalid five-key scope for ${unitId}`)
  }
}

function assertProbe(probe, unitId) {
  if (!exactKeys(probe, PROBE_KEYS) || !strings(probe.steps) || !strings(probe.required_evidence)
      || !strings(probe.reset_recipe) || !Array.isArray(probe.source_evidence_refs)
      || probe.source_evidence_refs.length === 0) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `invalid five-key readiness probe for ${unitId}`)
  }
  const oracle = probe.oracle
  if (!exactKeys(oracle, ORACLE_KEYS) || oracle.kind !== 'browser_assertion'
      || !strings([oracle.target, oracle.expected, oracle.fail_if])
      || oracle.expected === oracle.fail_if) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `invalid browser assertion for ${unitId}`)
  }
  for (const ref of probe.source_evidence_refs) {
    if (!exactKeys(ref, ['path', 'sha256']) || typeof ref.path !== 'string' || ref.path === ''
        || !/^[a-f0-9]{64}$/.test(ref.sha256)) {
      throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `invalid source evidence reference for ${unitId}`)
    }
  }
  return probe.source_evidence_refs
}

function sourceAuthority(unit, taskScenarios) {
  const source = taskScenarios.filter((row) => row.id === unit.source_scenario_id)
  if (source.length !== 1)
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `ambiguous source for ${unit.id}`)
  const row = source[0]
  return { requires: Object.hasOwn(unit, 'requires') ? unit.requires : row.requires ?? [],
    ...(Object.hasOwn(unit, 'domain_id') ? { domain_id: unit.domain_id }
      : Object.hasOwn(row, 'domain_id') ? { domain_id: row.domain_id } : {}) }
}
function assertBindingIdentity(binding, authority, unit) {
  const hasDomain = Object.hasOwn(authority, 'domain_id')
  if (Object.hasOwn(binding, 'domain_id') !== hasDomain
      || (hasDomain && !same(binding.domain_id, authority.domain_id))) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `domain differs for ${unit.id}`)
  }
  const requirements = Array.isArray(binding.requires) ? binding.requires : []
  const base = requirements.filter((row) => !Object.hasOwn(row, 'source_capability'))
  if (!same(base, authority.requires ?? [])) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `authorized requirements differ for ${unit.id}`)
  }
  return requirements.filter((row) => Object.hasOwn(row, 'source_capability'))
}
function assertRawRequirements(rows, expected, unit) {
  const key = (row) => canonicalLeanJson({ token: row.token, op: row.op,
    ...(row.value === undefined ? {} : { value: row.value }) })
  if (rows.length !== expected.length || new Set(expected.map(key)).size !== expected.length) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `raw coverage count differs for ${unit.id}`)
  }
  const evidence = []
  for (const raw of expected) {
    const capability = { token: raw.token, op: raw.op,
      ...(raw.value === undefined ? {} : { value: raw.value }) }
    const matches = rows.filter((row) => same(row.source_capability, capability))
    if (matches.length !== 1 || typeof matches[0].prerequisite_id !== 'string'
        || matches[0].prerequisite_id.trim() === '') {
      throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `raw coverage differs for ${unit.id}`)
    }
    assertScope(matches[0].scope, unit.id, unit.surface)
    evidence.push(...assertProbe(matches[0].readiness_probe, unit.id))
  }
  return evidence
}
export function validateRawCoverage({ preparation, source, manifest, policy, bindings, task, currentRunId }) {
  const controlled = ['observe', 'enforce'].includes(policy?.mode)
  if (!preparation) {
    if (controlled && source?.state === 'available' && source.raw_capabilities.length > 0) {
      throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', 'raw source has no preparation authority')
    }
    return { required: false, evidence_refs: [] }
  }
  if (preparation.schema_version === PREPARATION_V2
      && (source?.state !== 'available' || !preparation.source_plan_sha256
        || preparation.source_plan_sha256 !== source.digest)) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', 'fresh source authority is unverifiable')
  }
  if (source?.state !== 'available' || source.raw_capabilities.length === 0) {
    return { required: false, evidence_refs: [] }
  }
  const mapping = rawUnitMapping(source, manifest)
  const runId = preparation.run_id
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  if (preparation.schema_version !== PREPARATION_V2 || !mapping.supported
      || preparation.source_plan_sha256 !== source.digest || policy.run_id !== runId
      || bindings.run_id !== runId || task?.run_id !== runId
      || (currentRunId !== undefined && currentRunId !== runId) || policy.plan_digest !== source.digest
      || bindings.plan_digest !== source.digest || policy.mode !== preparation.mode
      || policy.schema_version !== 'qbt-execution-policy/v1'
      || bindings.schema_version !== 'qbt-prerequisite-bindings/v1'
      || policy.manifest_digest !== manifestDigest || bindings.manifest_digest !== manifestDigest) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', 'raw source identity differs')
  }
  const units = manifest.execution_units ?? []
  const rows = bindings.bindings ?? []
  const byId = new Map(rows.map((row) => [row.unit_id, row]))
  if (byId.size !== rows.length || rows.length !== units.length
      || units.some((unit) => !byId.has(unit.id))) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', 'bindings must name every exact v2 unit once')
  }
  const taskScenarios = task?.scenarios ?? []
  const evidence = units.flatMap((unit) => {
    const expected = source.raw_capabilities.filter((row) => row.source_scenario_id === unit.source_scenario_id)
    const rawRows = assertBindingIdentity(byId.get(unit.id), sourceAuthority(unit, taskScenarios), unit)
    return assertRawRequirements(rawRows, expected, unit)
  })
  return { required: true, evidence_refs: evidence }
}

export function assessRawCapabilityAuthority({ preparation, source, manifest, committed,
  adoptedCoverageValid = false }) {
  if (!preparation) return ['observe', 'enforce'].includes(committed?.policy?.mode)
    && source.state === 'available' && source.raw_capabilities.length > 0 ? restart('source_unverifiable', source) : null
  if (preparation.mode === 'off') return null
  const frozenSource = { ...source, frozen_digest: preparation.source_plan_sha256 ?? null }
  if (source.state !== 'available') {
    return preparation.schema_version === PREPARATION_V2
      ? restart('source_unverifiable', frozenSource) : null
  }
  if (preparation.schema_version === PREPARATION_V2) {
    if (!preparation.source_plan_sha256) return restart('source_unverifiable', frozenSource)
    if (preparation.source_plan_sha256 !== source.digest) return restart('source_changed', frozenSource)
  }
  if (source.raw_capabilities.length === 0) return null
  if (preparation.schema_version !== PREPARATION_V2 || !preparation.source_plan_sha256) {
    return restart('source_unverifiable', frozenSource)
  }
  const mapping = rawUnitMapping(source, manifest)
  if (!mapping.supported) return unsupported(frozenSource, mapping.affected)
  if (committed?.pointer?.publication_source === 'operator' && adoptedCoverageValid) return null
  if (committed) return admission({ reason: 'binding_invalid', source: frozenSource,
    affectedUnitIds: mapping.affected, action: 'supply_typed_bindings' })
  return admission({ reason: 'bindings_unresolved', source: frozenSource,
    affectedUnitIds: mapping.affected, action: 'supply_typed_bindings' })
}

export function rawCapabilityAdmissionError(policyAdmission) {
  const code = policyAdmission.reason === 'bindings_unresolved'
    ? 'PREREQUISITE_BINDINGS_UNRESOLVED'
    : policyAdmission.reason === 'binding_invalid'
      ? 'PREREQUISITE_BINDINGS_INVALID' : 'PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED'
  const detail = policyAdmission.affected_unit_ids?.join(', ') || policyAdmission.reason
  return Object.assign(new Error(`${code}: ${detail}`), { code, policy_admission: policyAdmission })
}
