import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { canonicalResultSha256 } from '../unit-commit/currentGenerationFence.mjs'
import { readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'
import { inspectBehavioralCandidates } from './behavioralCandidate.mjs'
import { readExplorationCommitRecord } from './admissionAuthority.mjs'
import { exactTerminalReceipt } from './admissionControl.mjs'

const present = (value) => typeof value === 'string' && value.trim() !== ''
const failure = (code, detail, resultPath) => ({ code, detail, result_path: resultPath })
async function exists(path) { try { await access(path); return true } catch { return false } }

function legacyAuthorityFailure(runRead, manifest, result) {
  if (runRead.failure || !present(runRead.value?.run_id)) {
    return runRead.failure ?? 'current run identity is missing'
  }
  const candidates = Array.isArray(result.behavioral_candidates) ? result.behavioral_candidates : []
  const runIds = [manifest?.run_id, result?.run_id,
    ...candidates.map((candidate) => candidate?.execution?.run_id)]
  return runIds.every((runId) => runId === runRead.value.run_id)
    ? null : 'auxiliary manifest, result, or candidate names a foreign run'
}

async function explorationAuthorityFailure(runDir, auxId, result, manifest) {
  let committed
  try { committed = await readCommittedExecutionPolicy(runDir) }
  catch (error) { return error.message }
  if (!committed) return 'committed exploration policy is missing'
  const exact = await exactTerminalReceipt(runDir, auxId, String(result.generation), manifest,
    committed.pointer.policy_digest, committed.policy)
  return exact ? null : 'auxiliary exploration outcome lacks exact settled authority'
}

export async function inspectBehavioralAuxiliary(runDir, auxId, storedPaths) {
  const root = join(runDir, 'auxiliary', auxId), resultPath = join(root, 'result.json')
  const [resultRead, manifestRead, runRead, commit] = await Promise.all([
    readJsonOrFailure(resultPath, null),
    readJsonOrFailure(join(root, 'manifest.json'), null),
    readJsonOrFailure(join(runDir, 'run.json'), null),
    readExplorationCommitRecord(runDir, auxId),
  ])
  const result = resultRead.value, manifest = manifestRead.value
  if (resultRead.failure || manifestRead.failure) return { sources: [], failures: [failure(
    'BEHAVIORAL_RESULT_UNREADABLE', resultRead.failure ?? manifestRead.failure, resultPath)] }
  if (!result?.behavioral_candidates) return { sources: [], failures:
    storedPaths.has(resultPath) && await exists(resultPath) ? [failure(
      'BEHAVIORAL_CANDIDATE_MALFORMED',
      'stored source candidate container is absent or invalid', resultPath)] : [] }
  const receipt = await readJson(join(root, 'attempts', String(result.generation),
    'terminal_actor_receipt.json'), null).catch(() => null)
  if (!manifest || receipt?.aux_id !== auxId || receipt.generation !== result.generation
      || receipt.outcome !== result.outcome
      || receipt.canonical_result_sha256 !== canonicalResultSha256(result)) {
    return { sources: [], failures: [failure('BEHAVIORAL_SOURCE_UNCOMMITTED',
      'auxiliary result lacks its admitted terminal receipt', resultPath)] }
  }
  const strict = manifest.subtype === 'exploration' || commit.present
  const authorityDetail = strict
    ? await explorationAuthorityFailure(runDir, auxId, result, manifest)
    : legacyAuthorityFailure(runRead, manifest, result)
  const inspected = inspectBehavioralCandidates(result, { runId: manifest.run_id,
    unitKind: 'auxiliary', unitId: auxId, generation: result.generation,
    sourceFingerprint: manifest.source_fingerprint, scope: manifest.scope })
  const sources = await Promise.all(inspected.candidates.map(async (candidate) => ({ candidate,
    authorityState: authorityDetail ? 'invalid' : 'valid', authoritativeScope: manifest.scope,
    scopeProvenance: 'frozen_auxiliary_manifest', resultPath,
    ...(strict && authorityDetail ? { requiresPriorSource: true } : {}),
    evidenceMissing: !(await Promise.all(candidate.evidence_refs
      .map((ref) => exists(join(runDir, ref))))).every(Boolean) })))
  const failures = inspected.failures.map((item) => ({ ...item, result_path: resultPath }))
  if (authorityDetail) failures.push(failure(
    'BEHAVIORAL_SOURCE_AUTHORITY_INVALID', authorityDetail, resultPath))
  return { sources, failures }
}
