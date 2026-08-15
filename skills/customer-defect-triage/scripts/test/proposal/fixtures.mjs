import { createVersionBundle } from '../../lib/version-bundle.mjs'
import { sha256 } from '../../lib/sha256.mjs'

export const XUYIN = 'jira-account-xuyin'
export const YAOLLI = 'jira-account-yaolli'
export const PCHEN = 'jira-account-pchen'
export const FINGERPRINT = sha256('proposal-issue-fingerprint')
export const NOW = '2026-08-14T04:00:00.000Z'
export const SHANGHAI_DAY_END = '2026-08-13T15:59:59.000Z'
export const SHANGHAI_NEXT_DAY = '2026-08-13T16:00:00.000Z'

export const evidenceHash = (label) => sha256(`evidence:${label}`)

export const createProposalBundle = (input = {}) => createVersionBundle({
  codeRevision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  reducerVersion: 'proposal-reducer-v1',
  contractVersion: 'proposal-contract-v1',
  requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
  ...input,
})

export const candidate = (accountId, rawScore, label = accountId) => ({
  accountId, rawScore, evidenceHash: evidenceHash(label),
})

export const validRanking = (overrides = {}) => ({
  status: 'valid',
  reason: null,
  candidates: [candidate(XUYIN, 0.82), candidate(YAOLLI, 0.41)],
  ...overrides,
})

export const ASOF = '2026-08-10T01:32:49.264Z'
export const TRANSFORM = Object.freeze({
  version: 'customer-defect-triage/confidence-transform/v1',
  kind: 'affine_sigmoid',
  a: 6,
  b: -2.5,
})
export const BUNDLE = createProposalBundle()

export const decisionPolicy = (overrides = {}) => ({
  escalated: false,
  unscheduled: true,
  alreadyProcessed: false,
  issueFingerprint: FINGERPRINT,
  versionBundleId: BUNDLE.versionBundleId,
  existingDecision: null,
  deterministicConflict: false,
  structuredOutputValid: true,
  evidenceComplete: true,
  requestedProvider: 'codex',
  observedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  observedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
  observedReasoning: 'medium',
  timeout: false,
  retryExhausted: false,
  budgetReason: null,
  terminal: true,
  ...overrides,
})

export const evaluationRow = (overrides = {}) => ({
  issueKey: 'BCDA-1',
  lifecycleGeneration: 1,
  asOfCutoff: ASOF,
  issueFingerprint: FINGERPRINT,
  versionBundleId: BUNDLE.versionBundleId,
  cohortId: 'holdout-v1',
  ranking: validRanking(),
  policy: decisionPolicy(),
  processedBy: [{ accountId: XUYIN }],
  processingEvidenceStatus: 'complete',
  comments: [{ accountId: XUYIN, commentId: 'c1' }],
  assignmentCommands: [],
  ...overrides,
})

export const holdoutRows = (count, overrides = {}) => Array.from({ length: count }, (_, index) => evaluationRow({
  issueKey: `BCDA-${index + 1}`,
  issueFingerprint: sha256(`proposal-issue-${index + 1}`),
  comments: [{ accountId: XUYIN, commentId: `c-${index + 1}` }],
  policy: decisionPolicy({ issueFingerprint: sha256(`proposal-issue-${index + 1}`) }),
  ...overrides,
}))

export const frozenEvaluation = (rows, overrides = {}) => ({
  schemaVersion: 'customer-defect-triage/frozen-evaluation/synthetic-v1',
  asOfCutoff: ASOF,
  transform: TRANSFORM,
  rows,
  ...overrides,
})

export const acceptedDecision = (accountId = XUYIN, confidence = 0.92) => ({
  disposition: 'accepted',
  proposedQePOC: { accountId },
  proposalConfidence: confidence,
  abstentionReason: null,
})

export const reviewDecision = (reason = 'below_threshold', confidence = 0.62) => ({
  disposition: 'human_review_required',
  proposedQePOC: null,
  proposalConfidence: confidence,
  abstentionReason: reason,
})

export const pendingDecision = () => ({
  disposition: 'pending',
  proposedQePOC: null,
  proposalConfidence: null,
  abstentionReason: null,
})

export const emptyLedger = () => ({ reservations: [], decisions: [], attempts: [] })

export const productionRequest = (overrides = {}) => ({
  action: 'reserve',
  issueFingerprint: FINGERPRINT,
  versionBundle: createProposalBundle(),
  launchKind: 'production',
  estimatedPromptTokens: 12000,
  estimatedResponseTokens: 2000,
  now: NOW,
  runId: 'run-1',
  attemptKind: 'initial',
  retryOfReservationId: null,
  reservationId: 'res-1',
  ...overrides,
})
