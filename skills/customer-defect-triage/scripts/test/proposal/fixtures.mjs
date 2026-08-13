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
