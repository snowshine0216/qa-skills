import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { auxiliaryIdentity,
  auxiliaryProposalDigest } from '../execution-control/auxiliaryIdentity.mjs'
import { validateAuxiliaryBrowserAuthority } from '../execution-control/auxiliaryUsage.mjs'
import { validateCharter } from './charters.mjs'
import { readActionBudget } from './actionBudget.mjs'

const DIGEST_RE = /^[a-f0-9]{64}$/
const ENVELOPE_KEYS = ['schema_version', 'run_id', 'subtype', 'scope', 'reset_epoch',
  'parent_planned_ids', 'body', 'budgets', 'lease_requirements']
const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
const present = (value) => typeof value === 'string' && value.length > 0
const stringList = (value) => Array.isArray(value) && value.length > 0 && value.every(present)

const envelopeOf = (manifest) => Object.fromEntries(ENVELOPE_KEYS
  .filter((key) => Object.hasOwn(manifest ?? {}, key)).map((key) => [key, manifest[key]]))

function auxiliaryAuthority(manifest, auxId, generation) {
  const envelope = envelopeOf(manifest)
  const proposalDigest = auxiliaryProposalDigest(envelope)
  const expectedId = auxiliaryIdentity({ ...envelope, proposal_digest: proposalDigest })
  const frozen = { ...envelope, proposal_digest: proposalDigest, aux_id: expectedId }
  const body = manifest?.body
  const valid = manifest?.schema_version === 'qbt-auxiliary/v1'
    && manifest.subtype === 'exploration' && present(manifest.run_id)
    && manifest.scope && typeof manifest.scope === 'object'
    && Number.isInteger(manifest.reset_epoch) && manifest.reset_epoch >= 0
    && stringList(manifest.parent_planned_ids) && body && typeof body === 'object'
    && body.oracle && typeof body.oracle === 'object'
    && DIGEST_RE.test(body.base_plan_digest ?? '')
    && DIGEST_RE.test(body.base_manifest_digest ?? '')
    && stringList(body.parent_requirement_ids) && stringList(body.prerequisite_ids)
    && present(body.risk_source?.ref) && DIGEST_RE.test(body.risk_source?.sha256 ?? '')
    && body.fixture_lease && typeof body.fixture_lease === 'object'
    && body.lineage && typeof body.lineage === 'object'
    && manifest.budgets?.max_active_seconds === 300 && manifest.budgets?.max_attempts === 2
    && manifest.lease_requirements && typeof manifest.lease_requirements === 'object'
    && manifest.proposal_digest === proposalDigest && auxId === expectedId
    && manifest.aux_id === auxId && manifest.source_fingerprint === digestOf(frozen)
  if (!valid) return null
  return { aux_id: auxId, run_id: manifest.run_id, generation,
    source_fingerprint: manifest.source_fingerprint, proposal_digest: manifest.proposal_digest,
    base_plan_digest: body.base_plan_digest, base_manifest_digest: body.base_manifest_digest,
    requirement_ids: body.parent_requirement_ids, prerequisite_ids: body.prerequisite_ids,
    scope: manifest.scope, reset_epoch: manifest.reset_epoch, fixture_lease: body.fixture_lease,
    lineage: body.lineage, risk_source: body.risk_source }
}

export async function readExplorationCommitRecord(runDir, auxId) {
  const path = join(runDir, 'exploration', 'commits', `${auxId}.json`)
  let entry
  try { entry = await lstat(path) }
  catch (error) {
    return error.code === 'ENOENT'
      ? { present: false, pointer: null }
      : { present: true, pointer: null }
  }
  if (entry.isSymbolicLink()) return { present: true, pointer: null }
  try {
    const bytes = await readFile(path, 'utf8')
    try { return { present: true, pointer: JSON.parse(bytes) } }
    catch { return { present: true, pointer: null } }
  } catch { return { present: true, pointer: null } }
}

export async function exactExplorationCommitAuthority({
  runDir, auxId, generation, manifest, policyDigest, policy, receipt,
}) {
  const [{ pointer }, charter, reservation] = await Promise.all([
    readExplorationCommitRecord(runDir, auxId),
    readJson(join(runDir, 'exploration', 'charters', `${auxId}.json`), null).catch(() => null),
    readActionBudget(runDir, auxId, Number(generation)).catch(() => null),
  ])
  const authority = auxiliaryAuthority(manifest, auxId, Number(generation))
  let browserAuthorityValid = false
  try { validateAuxiliaryBrowserAuthority(reservation?.browser_authority); browserAuthorityValid = true }
  catch { browserAuthorityValid = false }
  return pointer?.schema_version === 'qbt-exploration-commit/v1' && authority
    && policy?.schema_version === 'qbt-execution-policy/v1' && digestOf(policy) === policyDigest
    && manifest.run_id === policy.run_id && manifest.body.base_plan_digest === policy.plan_digest
    && manifest.body.base_manifest_digest === policy.manifest_digest
    && pointer.aux_id === auxId && pointer.base_policy_digest === policyDigest
    && pointer.proposal_digest === manifest.proposal_digest
    && DIGEST_RE.test(pointer.reservation_identity?.reservation_digest ?? '')
    && pointer.charter_digest === digestOf(charter) && pointer.auxiliary_digest === digestOf(manifest)
    && pointer.reservation_identity?.aux_id === auxId
    && String(pointer.reservation_identity?.generation) === generation
    && validateCharter(charter, authority).valid
    && canonicalLeanJson(charter.oracle) === canonicalLeanJson(manifest.body.oracle)
    && reservation?.status === 'settled' && reservation.aux_id === auxId
    && String(reservation.generation) === generation && browserAuthorityValid
    && pointer.reservation_identity.reservation_digest === reservation.reservation_digest
    && reservation.terminal_receipt_sha256 === digestOf(receipt)
}
