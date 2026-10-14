import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const SCHEMA = 'qbt-exploration-admission-control/v1'
const STATES = new Set(['enabled', 'draining', 'disabled'])
const DIGEST_RE = /^[a-f0-9]{64}$/
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const controlPath = (runDir) => join(runDir, 'exploration', 'admission_control.json')

function policyEnabled(policy) {
  const value = policy?.budgets?.exploration
  if (value === undefined || value === 0) return false
  if (value !== 1) throw fail('EXPLORATION_POLICY_INVALID',
    'budgets.exploration must be 0, 1, or absent')
  return policy.mode === 'enforce'
}

function validControl(control, policyDigest) {
  return control?.schema_version === SCHEMA && STATES.has(control.state)
    && Number.isSafeInteger(control.epoch) && control.epoch > 0
    && DIGEST_RE.test(control.policy_digest ?? '') && control.policy_digest === policyDigest
}

export async function initializeCommittedExplorationAdmission({
  runDir, policy, policyDigest, publicationSource,
}) {
  if (publicationSource !== 'operator' || !policyEnabled(policy)) return null
  let existing
  try { existing = await readJson(controlPath(runDir), null) } catch (error) {
    throw fail('EXPLORATION_ADMISSION_INVALID', error.message)
  }
  if (existing) {
    if (!validControl(existing, policyDigest)) throw fail(
      'EXPLORATION_ADMISSION_INVALID', 'existing admission control differs from committed policy')
    return existing
  }
  const control = { schema_version: SCHEMA, state: 'enabled', epoch: 1,
    policy_digest: policyDigest }
  await writeJsonAtomic(controlPath(runDir), control)
  return control
}
