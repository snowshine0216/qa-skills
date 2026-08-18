import { rowHumanLookedIn } from '../view/attention.mjs'
import { reduceLifecycle } from './generation.mjs'
import { deriveRecentAssignment } from './recentAssignment.mjs'

const ESCALATED = 'Escalated'
const AI_PROPOSED = 'Unscheduled · AI proposed'
const NEEDS_REVIEW = 'Unscheduled · Needs human review'
const NO_PROGRESS = 'No progress ≥14 days'
const SUMMARY_KEYS = Object.freeze([ESCALATED, AI_PROPOSED, NEEDS_REVIEW, NO_PROGRESS])
const POLICY_EXCEPTION = 'qe_poc_not_applicable_policy_exception'
const NOT_PROPOSAL_ELIGIBLE = 'not_proposal_eligible'

const emptyBucket = () => ({ count: 0, issueKeys: [], rows: [] })
const emptySummaries = () => Object.fromEntries(SUMMARY_KEYS.map((key) => [key, emptyBucket()]))

const lifecycleOf = (row) => Array.isArray(row?.sourceHistory)
  ? reduceLifecycle({
      sourceHistory: row.sourceHistory, observations: row.observations ?? [],
      commands: row.commands ?? [], now: row.now,
    })
  : null

const isEscalated = (row) =>
  row?.escalated === true || row?.issue?.fields?.customfield_10126?.value === 'Yes'

const isUnscheduled = (row) => {
  if (typeof row?.unscheduled === 'boolean') return row.unscheduled
  if (!row?.issue?.fields || !Object.hasOwn(row.issue.fields, 'customfield_10422')) return false
  const release = row.issue.fields.customfield_10422
  return release == null || release.name === 'Unscheduled'
}

const overlayOf = (row) => row.recentAssignment ?? deriveRecentAssignment({
  row, command: row.command, receipts: row.receipts, now: row.now,
})

const isOpen = (row, lifecycle) => lifecycle
  ? lifecycle.enteredAt != null && lifecycle.exitedAt == null
  : row?.inTriage !== false

const primaryOf = (row) => {
  if (isEscalated(row)) return ESCALATED
  if (!isUnscheduled(row)) return null
  if (row.disposition === 'accepted') return AI_PROPOSED
  return rowHumanLookedIn(row) ? null : NEEDS_REVIEW
}

const blockedDisposition = (row, processedBy) =>
  isEscalated(row) ? POLICY_EXCEPTION : processedBy.length > 0 ? NOT_PROPOSAL_ELIGIBLE : null

const classify = (row) => {
  const lifecycle = lifecycleOf(row)
  const processedBy = Array.isArray(row.processedBy) ? row.processedBy : []
  const blockedAssign = isEscalated(row) || processedBy.length > 0
  return Object.freeze({
    issueKey: row.issueKey ?? lifecycle?.issueKey ?? null,
    generationId: row.generationId ?? lifecycle?.generationId ?? null,
    disposition: blockedAssign ? blockedDisposition(row, processedBy) : (row.disposition ?? null),
    ordinaryProposal: !blockedAssign && row.disposition === 'accepted',
    ordinaryAssignment: !blockedAssign,
    processedBy,
    open: isOpen(row, lifecycle),
    noProgress14Days: row.noProgress14Days === true || lifecycle?.noProgress14Days === true,
    overlay: overlayOf(row),
    primary: primaryOf(row),
  })
}

const append = (summaries, key, classified) => ({
  ...summaries,
  [key]: {
    count: summaries[key].count + 1,
    issueKeys: [...summaries[key].issueKeys, classified.issueKey],
    rows: [...summaries[key].rows, classified],
  },
})

const freezeBucket = (bucket) => Object.freeze({
  count: bucket.count,
  issueKeys: Object.freeze([...bucket.issueKeys]),
  rows: Object.freeze([...bucket.rows]),
})

export const deriveTriageSummaries = (rows) => {
  const folded = (Array.isArray(rows) ? rows : []).reduce((summaries, row) => {
    const classified = classify(row)
    if (!classified.open || classified.overlay.excludeFromActiveSummaries) return summaries
    const next = classified.primary ? append(summaries, classified.primary, classified) : summaries
    return classified.noProgress14Days ? append(next, NO_PROGRESS, classified) : next
  }, emptySummaries())
  return Object.freeze(Object.fromEntries(SUMMARY_KEYS.map((key) => [key, freezeBucket(folded[key])])))
}
