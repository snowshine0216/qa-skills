import { requireBodyFree } from './bodyFree.mjs'
import { evidenceSha256 } from './evidenceHash.mjs'

const requireApproved = (rosterPolicy) => {
  if (!rosterPolicy?.approved) {
    throw new Error('No final reduction before a valid roster approval')
  }
  return rosterPolicy
}

const generationId = (row) => `${row.issueKey}:${row.lifecycleGeneration}`

const splitGenerations = ({ adjudication, holdoutGenerationIds, trainGenerationIds }) => {
  const all = [...new Set((adjudication.records ?? []).map(generationId))]
  const holdout = holdoutGenerationIds ?? (adjudication.records ?? [])
    .filter((row) => row.included === false)
    .map(generationId)
  const train = trainGenerationIds ?? all.filter((id) => !holdout.includes(id))
  return {
    train: [...train].toSorted(),
    holdout: [...holdout].toSorted(),
  }
}

export const freezeOwnerEvaluation = ({
  corpusManifest,
  ledger,
  rosterPolicy,
  adjudication,
  reviewer,
  samplingMethod,
  holdoutMethod,
  holdoutGenerationIds,
  trainGenerationIds,
}) => {
  const approved = requireApproved(rosterPolicy)
  const splits = splitGenerations({ adjudication, holdoutGenerationIds, trainGenerationIds })
  const overlap = splits.train.filter((id) => splits.holdout.includes(id))
  const leakage = {
    trainHash: evidenceSha256(splits.train),
    holdoutHash: evidenceSha256(splits.holdout),
    overlappingGenerationCount: overlap.length,
  }
  const document = {
    schemaVersion: 'customer-defect-triage/frozen-owner-evaluation-manifest/v1',
    candidateCommit: corpusManifest.candidateCommit,
    candidateTree: corpusManifest.candidateTree,
    corpusManifestSha256: evidenceSha256(corpusManifest),
    processorLedgerSha256: evidenceSha256(ledger),
    rosterApprovalSha256: evidenceSha256({
      rosterPolicyVersion: approved.rosterPolicyVersion,
      rosterPolicyHash: approved.rosterPolicyHash,
      eligibleAccountIds: approved.eligibleAccountIds,
    }),
    adjudicationManifestSha256: evidenceSha256(adjudication),
    reviewers: [reviewer],
    samplingMethod,
    holdoutMethod,
    leakageCheckPass: overlap.length === 0,
    datasetVersion: evidenceSha256({ corpus: corpusManifest, splits }),
    splits,
    leakage,
  }
  return requireBodyFree({
    ...document,
    evaluationSha256: evidenceSha256(document),
    contentSha256: evidenceSha256(document),
  })
}
