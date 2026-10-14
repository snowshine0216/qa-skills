import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

const REQUIRED_SCOPE_KEYS = ['environment_build', 'surface']

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

export function validatePrerequisiteScope(scope) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) {
    throw fail('PREREQUISITE_SCOPE_INVALID', 'scope must be an object')
  }
  if (scope.not_applicable === true) return Object.freeze({ not_applicable: true })
  const identity = scope.capability_id ?? scope.fixture_id
  if (!identity || REQUIRED_SCOPE_KEYS.some((key) => !scope[key])) {
    throw fail('PREREQUISITE_SCOPE_INCOMPLETE', 'scope needs build, surface, and capability or fixture identity')
  }
  return Object.freeze(structuredClone(scope))
}

function exactSourceScenario(unit, sourceUnits) {
  const matches = sourceUnits.filter((source) => source.id === unit.source_scenario_id)
  if (!unit.source_scenario_id || matches.length !== 1) {
    throw fail('POLICY_BINDING_AUTHORITY_MISMATCH',
      `unit ${unit.id} needs one exact source_scenario_id match`)
  }
  return matches[0]
}

export function resolveV2PrerequisiteUnits(manifestUnits, sourceUnits) {
  return manifestUnits.map((unit) => {
    const source = exactSourceScenario(unit, sourceUnits)
    const inheritedDomain = !Object.hasOwn(unit, 'domain_id') && Object.hasOwn(source, 'domain_id')
      ? { domain_id: structuredClone(source.domain_id) } : {}
    const inheritedRequires = Object.hasOwn(unit, 'requires')
      ? {} : { requires: structuredClone(source.requires ?? []) }
    return { ...structuredClone(unit), ...inheritedDomain, ...inheritedRequires }
  })
}

const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const domainDiffers = (authority, binding) => {
  const authorityHasDomain = Object.hasOwn(authority, 'domain_id')
  const bindingHasDomain = Object.hasOwn(binding, 'domain_id')
  return authorityHasDomain !== bindingHasDomain
    || (authorityHasDomain && !same(authority.domain_id, binding.domain_id))
}

export function validatePrerequisiteBindings(manifest, bindings, sourceUnits = []) {
  const v2 = manifest.coverage_contract_version === 2
  const units = v2 ? resolveV2PrerequisiteUnits(manifest.execution_units ?? [], sourceUnits)
    : manifest.units ?? manifest.execution_units ?? []
  const byId = new Map(units.map((unit) => [typeof unit === 'string'
    ? unit : unit.unit_id ?? unit.id, unit]))
  for (const binding of bindings.bindings) {
    const authority = byId.get(binding.unit_id)
    if (!authority) throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `unknown unit ${binding.unit_id}`)
    if (typeof authority === 'object' && Array.isArray(authority.requires)
        && !same(authority.requires, binding.requires ?? [])) {
      throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `requirements differ for ${binding.unit_id}`)
    }
    if (v2 && domainDiffers(authority, binding)) {
      throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `domain differs for ${binding.unit_id}`)
    }
  }
  const supplied = new Set(bindings.bindings.map((binding) => binding.unit_id))
  const missing = [...byId.entries()].find(([, unit]) => (
    typeof unit === 'object' && Array.isArray(unit.requires) && !supplied.has(unit.unit_id ?? unit.id)
  ))
  if (missing) throw fail('POLICY_BINDING_AUTHORITY_MISMATCH', `missing unit ${missing[0]}`)
}

export function buildPrerequisiteBindings({ planDigest, manifestDigest, units }) {
  const bindings = units.map((unit) => ({
    unit_id: unit.id,
    ...(unit.domain_id === undefined ? {} : { domain_id: unit.domain_id }),
    requires: (unit.requires ?? []).map((requirement) => ({
      ...structuredClone(requirement), scope: validatePrerequisiteScope(requirement.scope),
    })),
  }))
  return Object.freeze({
    schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: planDigest, manifest_digest: manifestDigest, bindings,
  })
}
