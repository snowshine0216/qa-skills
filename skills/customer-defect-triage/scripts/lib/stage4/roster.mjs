import { PRODUCTION_APPROVER } from '../stageTrust/contract.mjs'
import { loadCandidateUniverse } from '../owner/candidateUniverse.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster } from '../owner/rosterPolicy.mjs'
import { persistRosterDocument } from './documents.mjs'
import { clock, required } from './options.mjs'
import { hashFile, loadJson, writeJson } from './persist.mjs'

export const rosterPolicyFrom = (approval) => ({
  approved: true,
  approvedBy: approval.approvedBy,
  approvedAt: approval.approvedAt,
  rosterPolicyVersion: approval.rosterPolicyVersion,
  rosterPolicyHash: approval.rosterPolicyVersion,
  eligibleAccountIds: approval.eligibleAccountIds,
  candidates: approval.candidates,
})

const eligibleIds = (policy) => policy.candidates.filter((row) => row.eligible).map((row) => row.accountId)

const approvalInput = (policy, approvedBy, approvedAt, rosterPolicyHash) => ({
  schemaVersion: 'customer-defect-triage/final-eligible-roster-approval/v1',
  decision: 'approved',
  approvedBy,
  approvedAt,
  rosterPolicyVersion: rosterPolicyHash,
  rosterPolicyHash,
  eligibleAccountIds: eligibleIds(policy),
})

const persistDocument = async (runtime, options, corpus, approved, rosterPolicyHash, approvedBy, approvedAt) => {
  const document = persistRosterDocument({
    candidateCommit: corpus.candidateCommit,
    candidateTree: corpus.candidateTree,
    corpusManifestSha256: await hashFile(runtime, options['--corpus-manifest']),
    processorLedgerSha256: await hashFile(runtime, options['--processor-ledger']),
    approvedBy,
    approvedAt,
    rosterPolicyVersion: approved.rosterPolicyVersion,
    registrySha256: rosterPolicyHash,
    candidates: approved.candidates,
    eligibleAccountIds: approved.eligibleAccountIds,
  })
  await writeJson(options['--output'], document)
  return { path: options['--output'], document }
}

export const runRosterReview = async (args, runtime) => {
  const options = required(args, [
    '--candidate-universe', '--roster-policy', '--corpus-manifest',
    '--processor-ledger', '--approved-by', '--output',
  ], 'review-owner-roster requires --candidate-universe --roster-policy --corpus-manifest --processor-ledger --approved-by --output')
  const approvedBy = options['--approved-by']
  if (approvedBy !== PRODUCTION_APPROVER) {
    throw new Error(`review-owner-roster --approved-by must be ${PRODUCTION_APPROVER}`)
  }
  const [universe, policyDoc, corpus] = await Promise.all([
    loadJson(runtime, options['--candidate-universe'], 'Candidate universe'),
    loadJson(runtime, options['--roster-policy'], 'Roster policy'),
    loadJson(runtime, options['--corpus-manifest'], 'Corpus manifest'),
  ])
  loadCandidateUniverse(universe)
  const policy = loadEligibleRoster(policyDoc)
  const rosterPolicyHash = hashRosterPolicy(policy)
  const approvedAt = clock(runtime)
  const approved = approveEligibleRoster({
    policy, approval: approvalInput(policy, approvedBy, approvedAt, rosterPolicyHash),
  })
  return persistDocument(runtime, options, corpus, approved, rosterPolicyHash, approvedBy, approvedAt)
}
