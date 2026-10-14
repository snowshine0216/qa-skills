import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { trustedPolicyFile } from '../execution-control/policyAuthorityRead.mjs'

const SCHEMA = 'qbt-exploration-admission-control/v1'
export const ADMISSION_STATES = Object.freeze(['enabled', 'draining', 'disabled'])
const DIGEST_RE = /^[a-f0-9]{64}$/
export const admissionFailure = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
export const admissionControlPath = (runDir) => join(runDir, 'exploration', 'admission_control.json')
export const admissionRecord = (state, epoch, policyDigest) => ({
  schema_version: SCHEMA, state, epoch, policy_digest: policyDigest,
})

export function explorationPolicyEnabled(policy) {
  const value = policy?.budgets?.exploration
  if (value === undefined || value === 0) return false
  if (value !== 1) throw admissionFailure('EXPLORATION_POLICY_INVALID',
    'budgets.exploration must be 0, 1, or absent')
  return policy.mode === 'enforce'
}

export function validateAdmissionControl(control) {
  const valid = control?.schema_version === SCHEMA && ADMISSION_STATES.includes(control.state)
    && Number.isSafeInteger(control.epoch) && control.epoch > 0
    && typeof control.policy_digest === 'string' && DIGEST_RE.test(control.policy_digest)
  if (!valid) throw admissionFailure('EXPLORATION_ADMISSION_INVALID', 'admission control shape is unsupported')
  return control
}

export async function readOptionalAdmissionControl(runDir) {
  const path = admissionControlPath(runDir)
  const trust = trustedPolicyFile(join(runDir, 'exploration'), path)
  if (trust === null) return null
  if (!trust) throw admissionFailure('EXPLORATION_ADMISSION_INVALID', 'control is not a confined regular file')
  try { return validateAdmissionControl(await readJson(path)) }
  catch (error) {
    if (error.code === 'EXPLORATION_ADMISSION_INVALID') throw error
    throw admissionFailure('EXPLORATION_ADMISSION_INVALID', error.message)
  }
}

export async function initializeCommittedExplorationAdmission({
  runDir, policy, policyDigest, publicationSource,
}) {
  if (publicationSource !== 'operator' || !explorationPolicyEnabled(policy)) return null
  const existing = await readOptionalAdmissionControl(runDir)
  if (existing) {
    if (existing.policy_digest !== policyDigest) throw admissionFailure(
      'EXPLORATION_ADMISSION_INVALID', 'existing admission control differs from committed policy')
    return existing
  }
  const control = admissionRecord('enabled', 1, policyDigest)
  await writeJsonAtomic(admissionControlPath(runDir), control)
  return control
}
