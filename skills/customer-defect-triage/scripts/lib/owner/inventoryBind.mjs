import { evidenceSha256 } from './evidenceHash.mjs'

const COMMENT_LEDGER = 'customer-defect-triage/comment-processor-ledger/v1'
const COMPARE = Object.freeze(['commentCreatedAt', 'authorAccountId', 'authorAccountType'])

const identity = (row) => `${row.issueKey}:${row.lifecycleGeneration}:${row.commentId}`

const instant = (value) => {
  if (value == null) return value
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : value
}

const comparable = (row) => ({
  commentCreatedAt: instant(row.commentCreatedAt),
  authorAccountId: row.authorAccountId ?? null,
  authorAccountType: row.authorAccountType ?? null,
})

const commentEvidence = (row) => ({
  issueKey: row.issueKey,
  lifecycleGeneration: row.lifecycleGeneration,
  commentId: row.commentId,
  commentCreatedAt: row.commentCreatedAt,
  authorAccountId: row.authorAccountId,
  authorAccountType: row.authorAccountType,
  authorMissingState: row.authorMissingState,
  sourceRevision: row.sourceRevision,
  sourcePolicyVersion: row.sourcePolicyVersion,
  redactionProfileVersion: row.redactionProfileVersion,
  asOfCutoff: row.asOfCutoff,
})

const bindComment = (row, fact) => {
  const live = comparable(row)
  const expected = comparable(fact)
  if (COMPARE.some((key) => live[key] !== expected[key])) {
    throw new Error(`Inventory fact mismatch for ${identity(row)}`)
  }
  const bound = {
    ...row,
    sourceRevision: fact.sourceRevision,
    asOfCutoff: fact.asOfCutoff,
    ...(fact.sourcePolicyVersion ? { sourcePolicyVersion: fact.sourcePolicyVersion } : {}),
    ...(fact.redactionProfileVersion ? { redactionProfileVersion: fact.redactionProfileVersion } : {}),
  }
  return { ...bound, evidenceSha256: evidenceSha256(commentEvidence(bound)) }
}

export const inventoryAsOf = (inventory) =>
  (inventory?.comments ?? []).map((row) => row.asOfCutoff)
    .find((value) => typeof value === 'string' && value) ?? null

export const bindInventoryFacts = (ledger, inventory) => {
  if (!inventory) return ledger
  const facts = new Map((inventory.comments ?? []).map((row) => [identity(row), row]))
  return ledger.map((row) => {
    if (row.schemaVersion !== COMMENT_LEDGER) return row
    const fact = facts.get(identity(row))
    return fact ? bindComment(row, fact) : row
  })
}
