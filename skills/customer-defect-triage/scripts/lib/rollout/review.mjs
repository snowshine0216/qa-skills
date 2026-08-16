import { dirname, join } from 'node:path'
import { PRODUCTION_APPROVER } from './constants.mjs'
import { buildApproval, buildCutoverApproval, buildRollbackReceipt } from './documents.mjs'
import { fileSha, hashBytes, readExisting, readExistingJson, rejectRealProvenance, writeExclusiveJson } from './io.mjs'
import { observedClosure, requireClosed, requireExercisedCanary, requirePreserved } from './observation.mjs'

const requireApprover = (approvedBy, command) => {
  if (approvedBy !== PRODUCTION_APPROVER) {
    throw new Error(`${command} --approved-by must be ${PRODUCTION_APPROVER}`)
  }
}

const requireCommit = (input, deps) => {
  const commit = deps.currentCommit()
  if (input.exactCommit && input.exactCommit !== commit) {
    throw new Error('exact commit does not match candidate commit')
  }
  return { commit, tree: deps.currentTree() }
}

const sibling = (fromPath, ...parts) => join(dirname(dirname(fromPath)), ...parts)

const priorFor = async (phase, fromPath) => {
  if (phase === 'shadow') return { approvals: [], evidence: [] }
  const shadowApproval = sibling(fromPath, 'shadow', 'approval.json')
  const shadowEvidence = sibling(fromPath, 'shadow', 'evidence-manifest.json')
  if (phase === 'canary') {
    return {
      approvals: [await fileSha(shadowApproval, 'Shadow approval')],
      evidence: [await fileSha(shadowEvidence, 'Shadow evidence')],
    }
  }
  const canaryApproval = sibling(fromPath, 'canary', 'approval.json')
  const canaryEvidence = sibling(fromPath, 'canary', 'evidence-manifest.json')
  return {
    approvals: [
      await fileSha(shadowApproval, 'Shadow approval'),
      await fileSha(canaryApproval, 'Canary approval'),
    ],
    evidence: [
      await fileSha(shadowEvidence, 'Shadow evidence'),
      await fileSha(canaryEvidence, 'Canary evidence'),
    ],
  }
}

export const reviewRolloutPhase = async (input, deps = {}) => {
  rejectRealProvenance([input.evidencePath, input.outputPath])
  requireApprover(input.approvedBy, 'review-real-rollout-phase')
  const evidenceBytes = await readExisting(input.evidencePath, 'Rollout evidence')
  const evidence = JSON.parse(evidenceBytes)
  rejectRealProvenance([input.evidencePath], [evidence])
  if (evidence.phase !== input.phase) throw new Error('approval phase does not match evidence')
  const { commit, tree } = requireCommit(input, deps)
  const prior = await priorFor(input.phase, input.evidencePath)
  const document = buildApproval({
    phase: input.phase, commit, tree, bundleSha: evidence.versionBundleSha256,
    evidenceSha256: hashBytes(evidenceBytes),
    priorApprovalSha256s: prior.approvals,
    priorEvidenceSha256s: prior.evidence,
  })
  await writeExclusiveJson(input.outputPath, document)
  return { path: input.outputPath, document }
}

export const rehearseRollback = async (input, deps = {}) => {
  rejectRealProvenance([input.versionBundlePath, input.canaryEvidencePath, input.outputPath])
  const { commit, tree } = requireCommit(input, deps)
  const evidenceBytes = await readExisting(input.canaryEvidencePath, 'Canary evidence')
  const evidence = JSON.parse(evidenceBytes)
  rejectRealProvenance([input.canaryEvidencePath], [evidence])
  requireExercisedCanary(evidence, 'rollback rehearsal')
  const document = buildRollbackReceipt({
    commit, tree,
    bundleSha: hashBytes(await readExisting(input.versionBundlePath, 'Version bundle')),
    canaryEvidenceSha256: hashBytes(evidenceBytes),
  })
  await writeExclusiveJson(input.outputPath, document)
  return { path: input.outputPath, document }
}

export const reviewRollback = async (input, deps = {}) => {
  rejectRealProvenance([input.receiptPath, input.outputPath])
  requireApprover(input.approvedBy, 'review-real-rollback')
  const receiptBytes = await readExisting(input.receiptPath, 'Rollback receipt')
  const receipt = JSON.parse(receiptBytes)
  requirePreserved(receipt)
  const { commit, tree } = requireCommit(input, deps)
  const prior = await priorFor('rollback-rehearsal', input.receiptPath)
  const document = buildApproval({
    phase: 'rollback-rehearsal', commit, tree, bundleSha: receipt.versionBundleSha256,
    evidenceSha256: hashBytes(receiptBytes),
    priorApprovalSha256s: prior.approvals,
    priorEvidenceSha256s: prior.evidence,
  })
  await writeExclusiveJson(input.outputPath, document)
  return { path: input.outputPath, document }
}

const cutoverHashes = async (input) => ({
  shadowEvidence: await fileSha(input.shadowEvidencePath, 'Shadow evidence'),
  shadowApproval: await fileSha(input.shadowApprovalPath, 'Shadow approval'),
  canaryEvidence: await fileSha(input.canaryEvidencePath, 'Canary evidence'),
  canaryApproval: await fileSha(input.canaryApprovalPath, 'Canary approval'),
  rollbackReceipt: await fileSha(input.rollbackReceiptPath, 'Rollback receipt'),
  rollbackApproval: await fileSha(input.rollbackApprovalPath, 'Rollback approval'),
})

export const approveCutover = async (input, deps = {}) => {
  const paths = [
    input.versionBundlePath, input.shadowEvidencePath, input.shadowApprovalPath,
    input.canaryEvidencePath, input.canaryApprovalPath, input.rollbackReceiptPath,
    input.rollbackApprovalPath, input.outputPath,
  ]
  rejectRealProvenance(paths)
  requireApprover(input.approvedBy, 'approve-real-cutover')
  const { commit, tree } = requireCommit(input, deps)
  const receipt = await readExistingJson(input.rollbackReceiptPath, 'Rollback receipt')
  requirePreserved(receipt)
  const canary = await readExistingJson(input.canaryEvidencePath, 'Canary evidence')
  const cutoverBlockerClosure = observedClosure(canary)
  requireClosed(cutoverBlockerClosure)
  const hashes = await cutoverHashes(input)
  const document = buildCutoverApproval({
    commit, tree,
    bundleSha: hashBytes(await readExisting(input.versionBundlePath, 'Version bundle')),
    hashes,
    cutoverBlockerClosure,
  })
  await writeExclusiveJson(input.outputPath, document)
  return { path: input.outputPath, document }
}
