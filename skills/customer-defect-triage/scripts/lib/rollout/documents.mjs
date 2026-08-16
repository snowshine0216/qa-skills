import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { cutoverClosure } from '../stageTrust/contract.mjs'
import {
  APPROVAL_SCOPES, EMPTY_CLOSURE, PRESERVED_FIELDS, PRODUCTION_APPROVER, SCHEMAS, SOURCE_REAL,
} from './constants.mjs'

export const candidateDoc = (schema, phase, commit, tree, bundleSha, extra) => ({
  schemaVersion: schema,
  candidateCommit: commit,
  candidateTree: tree,
  ...(phase == null ? {} : { phase }),
  versionBundleSha256: bundleSha,
  ...extra,
})

export const emptyClosure = () => ({ ...EMPTY_CLOSURE })

export const allPreserved = () => Object.fromEntries(PRESERVED_FIELDS.map((name) => [name, true]))

export const buildEvidence = ({
  phase, commit, tree, bundleSha, scopeSha256, windowSha256, scheduledRuns, priorApprovalSha256s, canary,
}) => candidateDoc(SCHEMAS.evidence, phase, commit, tree, bundleSha, {
  scopeSha256,
  windowSha256,
  sourceKind: SOURCE_REAL,
  scheduledRuns,
  priorApprovalSha256s,
  ...(phase === 'canary' ? {
    rereadConfirmedMutationCount: canary.rereadConfirmedMutationCount,
    legacyNotifierOverlapCount: canary.legacyNotifierOverlapCount,
    deliveryArtifactSha256s: canary.deliveryArtifactSha256s,
  } : {}),
})

export const buildApproval = ({
  phase, commit, tree, bundleSha, evidenceSha256, priorApprovalSha256s, priorEvidenceSha256s,
}) => candidateDoc(SCHEMAS.approval, phase, commit, tree, bundleSha, {
  evidenceSha256,
  approvedBy: PRODUCTION_APPROVER,
  approvalScope: APPROVAL_SCOPES[phase],
  priorApprovalSha256s,
  priorEvidenceSha256s,
})

export const buildRollbackReceipt = ({ commit, tree, bundleSha, canaryEvidenceSha256 }) =>
  candidateDoc(SCHEMAS.rollback, 'rollback-rehearsal', commit, tree, bundleSha, {
    canaryEvidenceSha256,
    status: 'green',
    ...allPreserved(),
  })

export const buildCutoverApproval = ({ commit, tree, bundleSha, hashes, cutoverBlockerClosure }) => {
  if (!cutoverClosure(cutoverBlockerClosure)) throw new Error('cutover blocker closure is unsafe')
  return candidateDoc(SCHEMAS.cutover, 'cutover', commit, tree, bundleSha, {
    shadowApprovalSha256: hashes.shadowApproval,
    canaryApprovalSha256: hashes.canaryApproval,
    rollbackApprovalSha256: hashes.rollbackApproval,
    approvedBy: PRODUCTION_APPROVER,
    approvalScope: APPROVAL_SCOPES.cutover,
    priorApprovalSha256s: [hashes.shadowApproval, hashes.canaryApproval, hashes.rollbackApproval],
    priorEvidenceSha256s: [hashes.shadowEvidence, hashes.canaryEvidence, hashes.rollbackReceipt],
    cutoverBlockerClosure,
    cutoverBlockerClosureSha256: sha256(canonicalJson(cutoverBlockerClosure)),
  })
}

export const buildVerification = ({ commit, tree, bundleSha, hashes, deliveryArtifactSha256s, cutoverBlockerClosure }) => {
  if (!cutoverClosure(cutoverBlockerClosure)) throw new Error('cutover blocker closure is unsafe')
  return {
    schemaVersion: SCHEMAS.verification,
    candidateCommit: commit,
    candidateTree: tree,
    versionBundleSha256: bundleSha,
    shadowApprovalSha256: hashes.shadowApproval,
    canaryApprovalSha256: hashes.canaryApproval,
    rollbackApprovalSha256: hashes.rollbackApproval,
    cutoverApprovalSha256: hashes.cutoverApproval,
    deliveryArtifactSha256s,
    status: 'green',
    residualFindingCount: 0,
    nextStage: null,
    cutoverBlockerClosure,
    cutoverBlockerClosureSha256: sha256(canonicalJson(cutoverBlockerClosure)),
  }
}
