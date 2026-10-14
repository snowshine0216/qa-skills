import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { validatePolicyInputShape } from './policyCommitInputs.mjs'

const digest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const present = (value) => typeof value === 'string' && value.length > 0
export const invalidPolicyCommit = (message) => Object.assign(
  new Error(`POLICY_COMMIT_INVALID: ${message}`), { code: 'POLICY_COMMIT_INVALID' })

export function validatePolicyPointer(pointer) {
  const valid = pointer?.schema_version === 'qbt-execution-policy-commit/v1'
    && ['committed', 'disabled', 'disabling'].includes(pointer.status)
    && ['automatic', 'operator'].includes(pointer.publication_source)
    && digest(pointer.policy_digest) && digest(pointer.bindings_digest)
    && present(pointer.policy_path) && present(pointer.bindings_path)
  if (!valid) throw invalidPolicyCommit('unsupported or incomplete commit pointer')
  const publication = pointer.admission_publication
  if (publication !== undefined) {
    const previous = publication?.previous_control_digest === null
      ? publication.previous_policy_digest === null
      : digest(publication?.previous_control_digest)
        && digest(publication?.previous_policy_digest)
    if (publication?.schema_version !== 'qbt-exploration-admission-publication/v1'
        || !['enabled', 'disabled'].includes(publication.state)
        || !previous || !digest(publication.control_digest) || !present(publication.control_path)) {
      throw invalidPolicyCommit('unsupported admission publication authority')
    }
  }
  return pointer
}

export function validatePolicyPreparedContent(pointer, policy, bindings) {
  validatePolicyPointer(pointer)
  const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
  if (digestOf(policy) !== pointer.policy_digest || digestOf(bindings) !== pointer.bindings_digest) {
    throw invalidPolicyCommit('prepared content does not match the commit pointer')
  }
  try { validatePolicyInputShape(policy, bindings) }
  catch (error) { throw invalidPolicyCommit(error.message) }
  return { pointer, policy, bindings }
}
