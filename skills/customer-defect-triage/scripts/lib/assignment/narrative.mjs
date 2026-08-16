import { buildMentionNode } from '../../../../../lib/jira/adf.mjs'

export const REASON_LABELS = Object.freeze({
  domain_mismatch: 'Domain mismatch',
  availability: 'Availability',
  capacity: 'Capacity',
  incorrect_team: 'Incorrect team',
  other: 'Other',
})

export const assignmentReasonLabel = (code) => REASON_LABELS[code] ?? code ?? ''

const nameOf = (names, accountId) => names?.[accountId] ?? accountId

const namesOf = (command, extra = {}) => {
  const actorId = command.operatorSnapshot?.accountId
  const actorName = command.operatorSnapshot?.displayName
  return {
    ...(actorId && actorName ? { [actorId]: actorName } : {}),
    ...(command.mentionNames ?? {}),
    ...(extra.mentionNames ?? extra.names ?? {}),
  }
}

export const buildNarrativeParagraph = ({
  assigneeAccountId, actorAccountId, assignmentReason, assignmentNote, names,
}) => ({
  type: 'paragraph',
  content: [
    buildMentionNode(assigneeAccountId, nameOf(names, assigneeAccountId)),
    { type: 'text', text: ': the ticket is assigned to you by ' },
    buildMentionNode(actorAccountId, nameOf(names, actorAccountId)),
    {
      type: 'text',
      text: `. Reason: ${assignmentReasonLabel(assignmentReason)}; ${String(assignmentNote ?? '').trim()}`,
    },
  ],
})

export const mergeNarrativeWithAudit = (paragraph, auditDoc) => ({
  version: 1,
  type: 'doc',
  content: [paragraph, ...(auditDoc?.content ?? [])],
})

export const buildAssignmentNarrativeDoc = (command, auditDoc, extra = {}) =>
  mergeNarrativeWithAudit(buildNarrativeParagraph({
    assigneeAccountId: command.selectedAccountId,
    actorAccountId: command.operatorSnapshot?.accountId,
    assignmentReason: command.assignmentReason ?? extra.assignmentReason,
    assignmentNote: command.assignmentNote ?? extra.assignmentNote,
    names: namesOf(command, extra),
  }), auditDoc)
