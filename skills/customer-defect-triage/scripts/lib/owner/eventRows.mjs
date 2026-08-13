import { atOrBeforeCutoff } from './commentRows.mjs'
import { evidenceSha256 } from './evidenceHash.mjs'

const actorState = (author) => typeof author?.accountId === 'string' && author.accountId
  && typeof author?.accountType === 'string' && author.accountType
  ? {
    actorAccountId: author.accountId,
    actorAccountType: author.accountType,
    actorMissingState: null,
  }
  : {
    actorAccountId: null,
    actorAccountType: null,
    actorMissingState: 'missing',
  }

const classifyItem = (item) => {
  if (item.field === 'assignee' || item.fieldId === 'assignee') return 'assignment'
  if (item.field === 'resolution' || item.fieldId === 'resolution') return 'closure'
  if (item.field === 'status' || item.fieldId === 'status') return 'work'
  return 'changelog'
}

const eventEvidence = (row) => ({
  issueKey: row.issueKey,
  lifecycleGeneration: row.lifecycleGeneration,
  evidenceKind: row.evidenceKind,
  eventId: row.eventId,
  eventCreatedAt: row.eventCreatedAt,
  actorAccountId: row.actorAccountId,
  fieldId: row.fieldId,
  fromValue: row.fromValue,
  toValue: row.toValue,
  sourceRevision: row.sourceRevision,
  asOfCutoff: row.asOfCutoff,
})

const eventRow = (history, item, issue, context) => {
  const row = {
    schemaVersion: 'customer-defect-triage/pre-roster-evidence/v1',
    evidenceKind: classifyItem(item),
    candidateCommit: context.candidateCommit,
    candidateTree: context.candidateTree,
    issueKey: issue.issueKey,
    lifecycleGeneration: issue.lifecycleGeneration,
    eventId: history.id,
    eventCreatedAt: history.created,
    ...actorState(history.author),
    fieldId: item.fieldId ?? item.field,
    fromValue: item.from ?? null,
    toValue: item.to ?? null,
    sourceRevision: issue.sourceRevision,
    sourcePolicyVersion: issue.sourcePolicyVersion,
    redactionProfileVersion: issue.redactionProfileVersion,
    asOfCutoff: context.asOfCutoff,
    observedAt: history.created ?? context.observedAt,
  }
  return { ...row, evidenceSha256: evidenceSha256(eventEvidence(row)) }
}

export const buildEventRows = (issue, context) => (issue.changelog ?? [])
  .filter((history) => atOrBeforeCutoff(history.created, context.asOfCutoff))
  .flatMap((history) => (history.items ?? []).map((item) => eventRow(history, item, issue, context)))
