import { requireBodyFree } from './bodyFree.mjs'
import { before, notAfter } from './timestamp.mjs'

const COMMENT_LEDGER = 'customer-defect-triage/comment-processor-ledger/v1'
const LEDGER_FIELDS = [
  'schemaVersion', 'candidateCommit', 'candidateTree', 'issueKey', 'lifecycleGeneration',
  'commentId', 'commentCreatedAt', 'authorAccountId', 'authorAccountType', 'authorMissingState',
  'evidenceSha256', 'sourceRevision', 'sourcePolicyVersion', 'redactionProfileVersion',
  'asOfCutoff', 'observedAt',
]

const copyLedger = (row) => Object.fromEntries(LEDGER_FIELDS.map((name) => [name, row[name]]))

const eligibleAt = (accountId, record, roster) => accountId === null || (roster.candidates ?? []).some(
  (candidate) => candidate.accountId === accountId && candidate.eligible
    && candidate.managerRestriction === 'allow' && candidate.availabilityRestriction === 'allow'
    && notAfter(candidate.effectiveFrom, record.commentCreatedAt)
    && before(record.commentCreatedAt, candidate.effectiveUntil),
)

const processedByOf = (record, roster) => record.authorAccountId !== null
  && eligibleAt(record.authorAccountId, record, roster) ? [record.authorAccountId] : []

const decidedFields = (accountId) => ({
  currentAssignee: accountId,
  selectedAccountId: accountId,
  precedence: 'command',
  disposition: 'decided',
})

const abstainedFields = () => ({
  currentAssignee: null,
  selectedAccountId: null,
  precedence: 'none',
  disposition: 'abstained',
})

const projectComment = ({ row, roster, reviewer }) => {
  const ledger = copyLedger(row)
  const processedBy = processedByOf(ledger, roster)
  const selected = processedBy[0]
  return requireBodyFree({
    ...ledger,
    processedBy,
    included: true,
    reason: 'reviewed',
    reviewedBy: reviewer,
    ...(selected ? decidedFields(selected) : abstainedFields()),
    rosterPolicyVersion: roster.rosterPolicyVersion,
  })
}

export const projectCommentAdjudications = ({ ledger, roster, reviewer }) =>
  (ledger ?? [])
    .filter((row) => row?.schemaVersion === COMMENT_LEDGER)
    .map((row) => projectComment({ row, roster, reviewer }))
