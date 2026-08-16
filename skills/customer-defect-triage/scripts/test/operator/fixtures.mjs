import roster from '../../../config/eligible-roster.json' with { type: 'json' }

export const XUYIN_ACCOUNT_ID = '5c6689ca27daf22edc5dc5be'
export const DIRECTORY_PATH = 'skills/customer-defect-triage/config/operator-directory.json'
export const APPROVAL_KEYS = Object.freeze([
  'schemaVersion', 'candidateCommit', 'candidateTree', 'decision', 'directoryPath',
  'directoryVersion', 'directorySha256', 'enabledAccountIds', 'allowedRoles',
  'reviewedBy', 'approvedAt',
])
export const ALLOWED_ROLES = Object.freeze(['recorded_operator', 'triage_lead'])

export const expectedOperators = roster.candidates.map((row) => ({
  accountId: row.accountId,
  displayName: row.candidateName,
  enabled: true,
  roles: row.accountId === XUYIN_ACCOUNT_ID
    ? ['recorded_operator', 'triage_lead']
    : ['recorded_operator'],
}))

export const expectedAccountIds = expectedOperators.map((row) => row.accountId)
