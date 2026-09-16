const IMPLEMENTABLE_STATES = new Set(['approved', 'revised'])

const refused = (reason) => ({ recorded: false, reason })

function isApproved(action) {
  return action?.approval != null && IMPLEMENTABLE_STATES.has(action.state)
}

function bindsApprovedProposal(action) {
  const approval = action?.approval
  return approval?.proposalId === (action?.proposalId ?? action?.actionId)
    && approval?.proposalVersion === action?.version
    && approval?.proposalDigest === action?.digest
    && approval?.reviewedEvidenceDigest === action?.evidenceDigest
}

function hasLocator(implementation) {
  return typeof implementation?.locator === 'string'
    && implementation.locator.length > 0
    && typeof implementation?.revision === 'string'
    && implementation.revision.length > 0
}

function hasImplementationEvidence(implementation) {
  return typeof implementation?.appliedAt === 'string'
    && Number.isFinite(Date.parse(implementation.appliedAt))
    && typeof implementation?.evidenceDigest === 'string'
    && implementation.evidenceDigest.length > 0
}

function implementationRecord(action, implementation) {
  return {
    locator: implementation.locator,
    revision: implementation.revision,
    appliedAt: implementation.appliedAt,
    evidenceDigest: implementation.evidenceDigest,
    recordedBy: implementation.recordedBy ?? action.owner ?? null,
  }
}

export function recordImplementation({ action, implementation } = {}) {
  if (!hasLocator(implementation)) return refused('implementation-locator-required')
  if (!isApproved(action)) return refused('approval-required')
  if (!bindsApprovedProposal(action)) return refused('proposal-binding-mismatch')
  if (!hasImplementationEvidence(implementation)) return refused('implementation-record-required')
  const record = implementationRecord(action, implementation)
  const history = Array.isArray(action.history) ? action.history : []
  return {
    recorded: true,
    action: {
      ...action,
      state: 'implemented',
      implementation: record,
      verification: { ...action.verification, status: 'unverified' },
      history: [...history, { type: 'implementation', ...record }],
    },
  }
}
