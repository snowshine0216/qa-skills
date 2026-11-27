// Stored Jira fields → claim rows: defect:<KEY>, verify:<KEY>, escape:<KEY>. Pure.
import { createHash } from 'node:crypto'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { featureKeysOf, featureOwnerOf } from './ownership.mjs'
import { isEligible, labelDate, reopenedAfterLabel, verifyLabel } from './verify.mjs'

const CLAIM_LABELS = ['ai-discovered', 'ai-filed']
const ESCAPE_LABEL = 'ai-escaped'

export const storedHash = (stored) => `sha256:${createHash('sha256').update(JSON.stringify(stored)).digest('hex')}`
const day = (instant) => instant.slice(0, 10)

const baseRow = (lane, stored, { date, kind, readAt, facts }) => ({
  id: rowId(lane, stored.key),
  lane,
  date,
  project: stored.project,
  view: null,
  job: null,
  model: null,
  facts,
  source: { kind, ref: `jira:${stored.key}`, hash: storedHash(stored), readAt },
})

const defectFacts = (stored, { featureKeys, ownership, history }) => {
  const { key, project, ...kept } = stored
  return {
    ...kept,
    mergedPrs: 0,
    archived: false,
    reopenedAt: history?.reopenedAt ?? null,
    workflow: null,
    aiClaimed: stored.labels.some((l) => CLAIM_LABELS.includes(l)),
    onOwnedFeature: ownership.available ? featureKeys.length > 0 : null,
    featureKeys,
  }
}

const verifyRow = (stored, { featureKeys, ownership, history, readAt }) => {
  const { label, labelName } = verifyLabel(stored.labels, history?.labelDates)
  const eligible = isEligible(stored, featureKeys, ownership)
  if (!label && eligible !== true) return null
  const { labelAt, labelDateBasis } = labelDate(labelName, stored, history)
  const date = day(labelAt ?? stored.resolutiondate ?? stored.created)
  // The QA owner (SPEC defect-verify-auto-mode B2): the defect's own, else its owned feature's; null when neither.
  const qaOwner = stored.qaOwner ?? featureOwnerOf(featureKeys, ownership)
  const facts = { label, labelName, labelAt, labelDateBasis, reopened: label ? reopenedAfterLabel(labelAt, history) : null, eligible, featureKeys, qaOwner }
  return baseRow('verify', stored, { date, kind: history ? 'jira-issue' : 'jira-search', readAt, facts })
}

const escapeFacts = (stored, featureKeys) => {
  const byLabel = stored.labels.includes(ESCAPE_LABEL)
  return {
    escape: byLabel ? true : stored.affectedCustomersSet,
    escapeBasis: byLabel ? 'label' : stored.affectedCustomersSet ? 'affected-customers' : null,
    feature: featureKeys[0] ?? stored.parent ?? null,
    aiClaimed: stored.labels.some((l) => CLAIM_LABELS.includes(l)),
  }
}

// ctx: { ownership, history (summarizeHistory result or null), readAt }
export const issueRows = (stored, { ownership, history = null, readAt }) => {
  const featureKeys = featureKeysOf(stored, ownership)
  const ctx = { featureKeys, ownership, history, readAt }
  return [
    baseRow('defect', stored, { date: day(stored.created), kind: 'jira-search', readAt, facts: defectFacts(stored, ctx) }),
    verifyRow(stored, ctx),
    baseRow('escape', stored, { date: day(stored.created), kind: 'jira-search', readAt, facts: escapeFacts(stored, featureKeys) }),
  ].filter(Boolean)
}
