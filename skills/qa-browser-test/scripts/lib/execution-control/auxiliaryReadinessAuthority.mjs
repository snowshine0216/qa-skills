import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readCommittedExecutionPolicy, validatePolicyAuthority } from './policyRepository.mjs'

const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const invalid = (detail) => fail('AUXILIARY_READINESS_AUTHORITY_INVALID', detail)

export async function readReadinessAuthority(runDir, manifest) {
  if (manifest.subtype !== 'readiness') return null
  const committed = await readCommittedExecutionPolicy(runDir)
  if (!committed) return null
  await validatePolicyAuthority(runDir, committed, manifest.run_id, false)
  const parents = manifest.parent_planned_ids.map((id) => (
    committed.bindings.bindings.find((binding) => binding.unit_id === id)))
  if (!parents.length || parents.some((parent) => !parent)) throw invalid('parent bindings are absent')
  const matches = parents.map((parent) => (parent.requires ?? []).filter((requirement) => (
    requirement.readiness_probe && same(requirement.scope, manifest.scope)
    && (requirement.reset_epoch ?? 'initial') === manifest.reset_epoch)))
  const requirements = matches.flat(), first = requirements[0]
  if (!first || matches.some((entries) => entries.length !== 1)
      || requirements.some((requirement) => requirement.prerequisite_id !== first.prerequisite_id
        || !same(requirement.readiness_probe, manifest.body))) {
    throw invalid('frozen probe must match one approved prerequisite for every parent')
  }
  return { requirement: first, policyFingerprint: committed.policy.manifest_digest }
}

export async function assertPassedAuxiliaryAuthority(runDir, manifest, result) {
  await readReadinessAuthority(runDir, manifest)
  if (!['readiness', 'reprobe'].includes(manifest.subtype) || result.outcome !== 'passed') return
  if (result.source_fingerprint === manifest.source_fingerprint
      && same(result.oracle, manifest.body.oracle)) return
  throw fail(manifest.subtype === 'reprobe' ? 'AUXILIARY_REPROBE_AUTHORITY_INVALID'
    : 'AUXILIARY_READINESS_AUTHORITY_INVALID', 'pass must match frozen fingerprint and approved oracle')
}
