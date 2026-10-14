import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { trustedPolicyFile } from '../execution-control/policyAuthorityRead.mjs'
import { admissionControlPath, admissionFailure, admissionRecord, explorationPolicyEnabled,
  readOptionalAdmissionControl, validateAdmissionControl } from './admissionInitialization.mjs'

const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
const mismatch = () => admissionFailure('EXPLORATION_ADMISSION_POLICY_MISMATCH',
  'control does not bind the committed policy or its exact pending publication')

export async function prepareAdmissionPublication({
  runDir, policy, policyDigest, publicationSource, previousPointer,
}) {
  if (publicationSource !== 'operator') return null
  const enabled = explorationPolicyEnabled(policy)
  const existing = await readOptionalAdmissionControl(runDir)
  if (!enabled && !existing) return null
  if (existing && existing.policy_digest !== previousPointer?.policy_digest) throw mismatch()
  const control = validateAdmissionControl(admissionRecord(enabled ? 'enabled' : 'disabled',
    (existing?.epoch ?? 0) + 1, policyDigest))
  const controlDigest = digestOf(control)
  const path = join(runDir, 'exploration', 'admission-prepared', `${controlDigest}.json`)
  await writeJsonAtomic(path, control)
  return { schema_version: 'qbt-exploration-admission-publication/v1',
    state: control.state,
    previous_control_digest: existing ? digestOf(existing) : null,
    previous_policy_digest: existing?.policy_digest ?? null,
    control_digest: controlDigest, control_path: path }
}

async function preparedAdmission(runDir, pointer) {
  const publication = pointer.admission_publication
  if (!publication) throw mismatch()
  const path = publication.control_path
  if (!trustedPolicyFile(join(runDir, 'exploration', 'admission-prepared'), path)) throw mismatch()
  let control
  try { control = validateAdmissionControl(await readJson(path)) } catch { throw mismatch() }
  if (digestOf(control) !== publication.control_digest || control.state !== publication.state
      || control.policy_digest !== pointer.policy_digest) throw mismatch()
  return control
}

function previousControlMatches(publication, existing) {
  if (!existing) return publication.previous_control_digest === null
    && publication.previous_policy_digest === null
  return existing.policy_digest === publication.previous_policy_digest
    && digestOf(existing) === publication.previous_control_digest
}

export async function publishAdmissionControl(runDir, pointer) {
  const control = await preparedAdmission(runDir, pointer)
  const existing = await readOptionalAdmissionControl(runDir)
  if (!previousControlMatches(pointer.admission_publication, existing)) throw mismatch()
  await writeJsonAtomic(admissionControlPath(runDir), control)
  return control
}

export async function recoverAdmissionPublication({ runDir, committed, state, outstandingActors }) {
  const existing = await readOptionalAdmissionControl(runDir)
  if (existing?.policy_digest === committed.pointer.policy_digest) return null
  if (!committed.pointer.admission_publication && !existing) return null
  if (outstandingActors.length) throw admissionFailure('EXPLORATION_ADMISSION_NOT_QUIESCENT',
    `active/booked actors: ${outstandingActors.join(', ')}`)
  const enabled = explorationPolicyEnabled(committed.policy)
  if (state === 'enabled' && !enabled) throw admissionFailure(
    'EXPLORATION_POLICY_DISABLED', 'committed policy does not opt into exploration')
  if (committed.pointer.admission_publication?.state !== state
      || (enabled ? 'enabled' : 'disabled') !== state) throw mismatch()
  const control = await publishAdmissionControl(runDir, committed.pointer)
  return { status: 'updated', ...control }
}
