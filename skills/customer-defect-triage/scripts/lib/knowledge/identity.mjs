const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/
const SHA256_HEX = /^[a-f0-9]{64}$/
const CLOSED_STATUSES = new Set(['Done', 'Closed', 'Resolved'])

export const fail = (code) => {
  throw new Error(code)
}

export const isIssueKey = (value) => typeof value === 'string' && ISSUE_KEY.test(value)
export const isClosureRevision = (value) => typeof value === 'string' && SHA256_HEX.test(value)
export const isPositiveGeneration = (value) => Number.isSafeInteger(value) && value > 0
export const isTimestamp = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export const isClosedSnapshot = (snapshot) => Boolean(
  snapshot
  && CLOSED_STATUSES.has(snapshot.status)
  && isTimestamp(snapshot.closedAt)
  && typeof snapshot.resolution === 'string'
  && snapshot.resolution.length > 0,
)

const issueKeys = ({ snapshot, observations, ownerFeedback }) => [
  snapshot?.issueKey,
  ...(observations ?? []).map((item) => item?.issueKey),
  ownerFeedback?.issueKey,
]

export const assertClosedInput = ({ snapshot, observations, ownerFeedback }) => {
  if (!isClosedSnapshot(snapshot)) fail('NON_CLOSED_SNAPSHOT')
  if (!isClosureRevision(snapshot.closureRevision)) fail('MISSING_CLOSURE_REVISION')
  if (!isIssueKey(snapshot.issueKey) || !isPositiveGeneration(snapshot.lifecycleGeneration)) {
    fail('ISSUE_KEY_MISMATCH')
  }
  if (issueKeys({ snapshot, observations, ownerFeedback }).some((key) => key !== snapshot.issueKey)) {
    fail('ISSUE_KEY_MISMATCH')
  }
}
