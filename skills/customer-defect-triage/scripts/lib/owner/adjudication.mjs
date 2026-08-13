import { requireBodyFree } from './bodyFree.mjs'
import { deriveProcessedBy } from './processedBy.mjs'

const requireApproved = (rosterPolicy) => {
  if (!rosterPolicy?.approved) {
    throw new Error('No final reduction before a valid roster approval')
  }
  return rosterPolicy
}

const recordOf = ({ issue, reduction, reviewer, rosterPolicy }) => ({
  issueKey: issue.issueKey,
  lifecycleGeneration: issue.lifecycleGeneration,
  included: issue.included !== false,
  reason: issue.included === false ? (issue.excludeReason ?? 'excluded') : 'reviewed',
  membershipReason: issue.membershipReason,
  processedBy: reduction.processedBy,
  processingEvidenceStatus: reduction.processingEvidenceStatus,
  currentAssignee: issue.currentAssignee ?? null,
  selectedAccountId: issue.selectedAccountId ?? null,
  reviewedBy: reviewer,
  sourceRevision: reduction.sourceRevision,
  asOfCutoff: reduction.asOfCutoff,
  reducerVersion: reduction.reducerVersion,
  rosterPolicyVersion: rosterPolicy.rosterPolicyVersion,
})

const measurementOf = (issue, reduction) => ({
  issueKey: issue.issueKey,
  lifecycleGeneration: issue.lifecycleGeneration,
  processedBy: reduction.processedBy,
  processingEvidenceStatus: reduction.processingEvidenceStatus,
  sourceRevision: reduction.sourceRevision,
  asOfCutoff: reduction.asOfCutoff,
  reducerVersion: reduction.reducerVersion,
})

const adjudicateIssue = ({ issue, ledger, rosterPolicy, reviewer, asOf }) => {
  const reduction = deriveProcessedBy({
    evidence: ledger,
    rosterPolicy,
    issueContext: issue,
    asOf,
  })
  return {
    record: recordOf({ issue, reduction, reviewer, rosterPolicy }),
    measurement: issue.included === false ? null : measurementOf(issue, reduction),
  }
}

export const adjudicateOwnerGroundTruth = ({
  ledger,
  rosterPolicy,
  issues,
  reviewer,
  asOf,
  priorMeasurements = [],
}) => {
  const approved = requireApproved(rosterPolicy)
  const decided = (issues ?? []).map((issue) => adjudicateIssue({
    issue,
    ledger,
    rosterPolicy: approved,
    reviewer,
    asOf,
  }))
  return requireBodyFree({
    schemaVersion: 'customer-defect-triage/owner-adjudication-manifest/v1',
    reductionAt: asOf,
    reviewedBy: reviewer,
    records: decided.map(({ record }) => record),
    measurements: [
      ...priorMeasurements,
      ...decided.flatMap(({ measurement }) => (measurement ? [measurement] : [])),
    ],
  })
}
