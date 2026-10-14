export const POLICY_SCHEMA = 'qbt-execution-policy/v1'
const BINDINGS_SCHEMA = 'qbt-prerequisite-bindings/v1'
const MODES = Object.freeze(['off', 'observe', 'enforce'])
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
export function validatePolicyInputShape(policy, bindings) {
  if (![undefined, 0, 1].includes(policy?.budgets?.exploration))
    throw fail('EXPLORATION_POLICY_INVALID', 'budgets.exploration must be 0, 1, or absent')
  if (policy?.schema_version !== POLICY_SCHEMA || !MODES.includes(policy?.mode)) throw fail('POLICY_INPUT_INVALID', `expected ${POLICY_SCHEMA} with a supported mode`)
  if (bindings?.schema_version !== BINDINGS_SCHEMA || !Array.isArray(bindings?.bindings)) throw fail('POLICY_INPUT_INVALID', `expected ${BINDINGS_SCHEMA} with bindings`)
  const present = (value) => typeof value === 'string' && value.length > 0
  const object = (value) => value && typeof value === 'object' && !Array.isArray(value)
  if ((policy.run_id !== undefined && !present(policy.run_id))
      || (policy.budgets !== undefined && !object(policy.budgets))
      || !present(policy.plan_digest) || !present(policy.manifest_digest)
      || bindings.bindings.some((row) => !object(row) || !present(row.unit_id)
        || (row.requires !== undefined && !Array.isArray(row.requires)))) {
    throw fail('POLICY_INPUT_INVALID', 'policy and bindings fields have unsupported types')
  }
  if (!policy.plan_digest || policy.plan_digest !== bindings.plan_digest
      || !policy.manifest_digest || policy.manifest_digest !== bindings.manifest_digest) {
    throw fail('POLICY_DIGEST_MISMATCH', 'policy and prerequisite bindings name different authorities')
  }
  return { policy, bindings }
}
