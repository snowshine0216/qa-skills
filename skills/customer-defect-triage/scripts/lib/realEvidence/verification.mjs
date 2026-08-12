import { readdir } from 'node:fs/promises'
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { promptEvidenceMatchesStage1Facts } from '../stageTrust/observation.mjs'
import { validRealApproval, validRealArtifact, validRealVerification } from '../stageTrust/stage6.mjs'
import { ALL_NAMES, ARTIFACT_IDS, ARTIFACT_NAMES } from './constants.mjs'
import { currentCommit, gitTree } from './git.mjs'
import { exactE2Path, publish, roots, safeDirectoryList, safeRead } from './io.mjs'
import { loadObservationSource } from './source.mjs'

const same = (left, right) => canonicalJson(left) === canonicalJson(right)
const expectedNames = (phase) => phase === 'verify' ? ARTIFACT_NAMES : [...ARTIFACT_NAMES, 'verification.json']
const exactDirectory = async (phase, overrides) => {
  const { e2 } = roots(overrides)
  const names = (await safeDirectoryList(e2, overrides)).sort()
  if (!same(names, [...expectedNames(phase)].sort())) throw new Error('REAL_E2_ARTIFACT_SET_MISMATCH')
  return e2
}
const buildVerification = async (e2, expectedCommit, overrides) => {
  const bytes = await Promise.all(ARTIFACT_NAMES.map((name) => safeRead(`${e2}/${name}`, overrides)))
  const values = bytes.map((item) => JSON.parse(item))
  const manifest = values[0]
  const tree = await gitTree(expectedCommit, overrides)
  const verification = { schemaVersion: 'customer-defect-triage/real-outer-orchestrator-verification/v1', status: 'green',
    sourceKind: 'real_outer_orchestrator', candidateCommit: expectedCommit, candidateTree: tree,
    versionBundleSha256: manifest.versionBundleId, attemptId: values[1].attemptId, artifactIds: ARTIFACT_IDS,
    artifactHashes: bytes.map(sha256), completeRealArtifactCount: 8, exactCommitMatch: true,
    crossStreamMismatchCount: 0, residualFindingCount: 0 }
  if (!validRealVerification(verification, expectedCommit, tree) ||
    !bytes.every((item, index) => validRealArtifact(item, verification, index, bytes, e2))) throw new Error('REAL_E2_INVALID_ARTIFACT')
  const source = await loadObservationSource(manifest.sanitizedInputRef.split('#sha256=')[0], overrides)
  if (!await promptEvidenceMatchesStage1Facts(manifest, source.factsBytes, source.recordBytes, source.reconciliationBytes)) throw new Error('REAL_E2_SOURCE_JOIN_MISMATCH')
  return verification
}

export const verifyRealEvidence = async ({ evidenceDir, expectedCommit, output }, overrides = {}) => {
  const { e2 } = roots(overrides)
  if (evidenceDir !== e2 || !exactE2Path(output, 'verification.json', overrides) || !/^[a-f0-9]{40}$/.test(expectedCommit)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  await exactDirectory('verify', overrides)
  if (await currentCommit(overrides) !== expectedCommit) throw new Error('REAL_E2_STALE_COMMIT')
  const verification = await buildVerification(e2, expectedCommit, overrides)
  await publish(output, verification, { ...overrides, expectedCommit, currentCommit: () => currentCommit(overrides) })
  return verification
}

export const reviewRealEvidence = async ({ evidenceDir, verification, approvedBy, output }, overrides = {}) => {
  const { e2 } = roots(overrides)
  if (evidenceDir !== e2 || approvedBy !== 'xuyin' || !exactE2Path(verification, 'verification.json', overrides) ||
    !exactE2Path(output, 'approval.json', overrides)) throw new Error('REAL_E2_APPROVAL_REJECTED')
  await exactDirectory('review', overrides)
  const verificationBytes = await safeRead(verification, overrides)
  const captured = JSON.parse(verificationBytes)
  const head = await currentCommit(overrides)
  const rebuilt = await buildVerification(e2, head, overrides)
  if (!same(captured, rebuilt) || !validRealVerification(captured, head, await gitTree(head, overrides))) throw new Error('REAL_E2_STALE_VERIFICATION')
  const approval = { schemaVersion: 'customer-defect-triage/real-outer-orchestrator-approval/v1', approvedBy,
    approvalScope: 'real-outer-orchestrator', verificationSha256: sha256(verificationBytes), candidateCommit: captured.candidateCommit,
    candidateTree: captured.candidateTree, versionBundleSha256: captured.versionBundleSha256, attemptId: captured.attemptId,
    artifactIds: captured.artifactIds, artifactHashes: captured.artifactHashes }
  if (!validRealApproval(approval, captured, sha256(verificationBytes))) throw new Error('REAL_E2_APPROVAL_REJECTED')
  await publish(output, approval, { ...overrides, expectedCommit: head, currentCommit: () => currentCommit(overrides) })
  return approval
}
