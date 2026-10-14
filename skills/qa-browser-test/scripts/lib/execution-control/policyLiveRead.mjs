import { isAbsolute, join } from 'node:path'
import { validatePolicyInputShape } from './policyCommitInputs.mjs'
import { validatePolicyPointer } from './policyCommitAuthority.mjs'
import { trustedPolicyFile } from './policyAuthorityRead.mjs'
import { validatePrerequisiteBindings } from './prerequisites.mjs'
import { validateRawPolicyAuthoritySync } from './rawCapabilitySource.mjs'

const pointerSource = 'context/execution_policy_commit.json'
const invalidPointer = () => ({ source: pointerSource, kind: 'invalid_policy_commit' })

function resolvePrepared(runDir, candidate) {
  const path = typeof candidate === 'string'
    ? (isAbsolute(candidate) ? candidate : join(runDir, candidate)) : null
  const root = join(runDir, 'context', 'execution-policy-prepared')
  return path && trustedPolicyFile(root, path) === path ? path : null
}

function matchingDigests(pointer, policy, bindings) {
  try {
    validatePolicyPointer(pointer)
    return policy.meta.digest === pointer.policy_digest && bindings.meta.digest === pointer.bindings_digest
  } catch { return false }
}

function typedAuthority(runDir, manifest, task, runId, pointer, policy, bindings) {
  let inputsValid = false
  try {
    validatePolicyInputShape(policy.value, bindings.value)
    inputsValid = policy.value.run_id === runId
    const raw = inputsValid && pointer?.publication_source === 'operator'
      && validateRawPolicyAuthoritySync(runDir, { manifest, policy: policy.value,
        bindings: bindings.value, task, currentRunId: runId })
    if (inputsValid && !raw) validatePrerequisiteBindings(manifest, bindings.value, task?.scenarios ?? [])
    return { inputsValid, typed: inputsValid }
  } catch { return { inputsValid, typed: false } }
}

export function readLivePolicy(runDir, manifest, task, runId, { readSource, sourceMeta }) {
  const path = join(runDir, pointerSource)
  const trust = trustedPolicyFile(join(runDir, 'context'), path)
  const pointer = trust === false ? { value: null, error: invalidPointer(),
    meta: sourceMeta(pointerSource, 'invalid_path') } : readSource(runDir, path)
  if (pointer.meta.state === 'missing' || pointer.error) {
    const state = pointer.error ? 'unavailable' : 'legacy'
    return { mode: state, state, sources: [['policy_pointer', pointer]], errors: [pointer.error].filter(Boolean) }
  }
  const policyPath = resolvePrepared(runDir, pointer.value?.policy_path)
  const bindingsPath = resolvePrepared(runDir, pointer.value?.bindings_path)
  const policy = readSource(runDir, policyPath ?? join(runDir, '__invalid_policy__'), { required: true })
  const bindings = readSource(runDir, bindingsPath ?? join(runDir, '__invalid_bindings__'), { required: true })
  const authority = typedAuthority(runDir, manifest, task, runId, pointer.value, policy, bindings)
  const structural = Boolean(policyPath && bindingsPath)
    && matchingDigests(pointer.value, policy, bindings) && authority.inputsValid
  const valid = structural && authority.typed
  const disabled = ['disabled', 'disabling'].includes(pointer.value?.status)
  const committed = { pointer: pointer.value, policy: policy.value, bindings: bindings.value }
  return {
    mode: valid ? (disabled ? 'off' : policy.value.mode) : 'unavailable',
    state: valid ? pointer.value.status : 'unavailable', committed: valid ? committed : null,
    admissionCommitted: structural && pointer.value?.publication_source === 'operator' ? committed : null,
    sources: [['policy_pointer', pointer], ['policy', policy], ['bindings', bindings]],
    errors: [policy.error, bindings.error, valid ? null : invalidPointer()].filter(Boolean),
  }
}
