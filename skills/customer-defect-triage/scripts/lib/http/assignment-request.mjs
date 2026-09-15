import { isOperationalMember } from '../source/sourceMembership.mjs'

const operatorsOf = (snapshot) => {
  const directory = snapshot?.operators
  if (Array.isArray(directory)) return directory
  if (Array.isArray(directory?.operators)) return directory.operators
  if (Array.isArray(directory?.operators?.operators)) return directory.operators.operators
  return []
}

export const rosterOf = (snapshot) => (Array.isArray(snapshot?.roster) ? snapshot.roster : [])
export const assignNoteOf = (value) => String(value ?? '').trim() || null
const namedAccount = (item) => (item ? { accountId: item.accountId, displayName: item.displayName } : null)
const projectOf = (issueKey) => String(issueKey ?? '').split('-')[0] || null

export const invalidAssignBody = (body) => !body?.selectedAccountId
  || !body?.recordedOperatorAccountId
  || !body?.assignmentReason
  || !assignNoteOf(body.assignmentNote)

export function assignableSnapshotRow(rows, issueKey) {
  const row = (rows ?? []).find((item) => item.issueKey === issueKey)
  return row && isOperationalMember(row) ? row : null
}

const originRefOf = (row, body) => body?.originProposalDecisionRef
  ?? row.assignmentCommand?.originProposalDecisionRef
  ?? row.originProposalDecisionRef
  ?? row.originProposalDecisionId
  ?? null

const namedFromSnapshot = (snapshot, accountId, fallback) =>
  rosterOf(snapshot ?? {}).find((item) => item.accountId === accountId)
  ?? operatorsOf(snapshot ?? {}).find((item) => item.accountId === accountId)
  ?? fallback

export const liveRevisionOf = (issue) => issue?.fields?.updated ?? issue?.updated ?? null

export const prepareAssignRow = (row, body, issue) => {
  const revision = liveRevisionOf(issue)
  if (!revision) return { row, body }
  return {
    row: { ...row, sourceRevision: revision },
    body: { ...body, expectedSourceRevision: revision },
  }
}

export const refreshRowFromIssue = (row, issue, snapshot) => {
  const revision = liveRevisionOf(issue)
  const assignee = issue?.fields?.assignee
  const accountId = assignee?.accountId ?? null
  const fallback = row.currentAssignee?.accountId === accountId ? row.currentAssignee : assignee
  return {
    ...row,
    ...(revision ? { sourceRevision: revision } : {}),
    currentAssignee: accountId ? namedAccount(namedFromSnapshot(snapshot, accountId, fallback)) : null,
  }
}

export const journalEventOf = (row, body, snapshot, result, at) => {
  const operator = operatorsOf(snapshot).find((item) => item.accountId === body.recordedOperatorAccountId)
  const selected = rosterOf(snapshot).find((item) => item.accountId === body.selectedAccountId)
    ?? operatorsOf(snapshot).find((item) => item.accountId === body.selectedAccountId)
  return {
    eventId: `journal:${body.commandId}`,
    issueKey: row.issueKey,
    eventType: 'assignment',
    recordedOperator: namedAccount(operator),
    selectedAccountId: body.selectedAccountId ?? null,
    selected: namedAccount(selected) ?? (body.selectedAccountId
      ? { accountId: body.selectedAccountId, displayName: null }
      : null),
    assignmentReason: body.assignmentReason,
    assignmentNote: assignNoteOf(body.assignmentNote),
    at,
    commandId: body.commandId,
    receiptIds: (result?.receipts ?? []).map((item) => item.id).filter(Boolean),
    proposalDecisionId: originRefOf(row, body),
    deliveryIds: [],
    recoveryCommandId: null,
  }
}

export const mentionNamesOf = (snapshot, rosterPolicy) => {
  const names = {}
  for (const item of [...rosterOf(snapshot), ...operatorsOf(snapshot)]) {
    if (item?.accountId) names[item.accountId] = item.displayName ?? item.candidateName
  }
  for (const item of rosterPolicy?.candidates ?? []) {
    if (item?.accountId && !names[item.accountId]) names[item.accountId] = item.candidateName
  }
  return names
}

export const projectionsOf = (row) => ({
  issueKey: row.issueKey,
  project: projectOf(row.issueKey),
  sourceRevision: row.sourceRevision ?? row.updatedAt,
  proposalDecision: {
    disposition: row.disposition ?? row.proposalDecision?.disposition ?? null,
    proposedQePOC: row.proposedQePOC ?? row.proposalDecision?.proposedQePOC ?? null,
    fingerprint: row.proposalDecisionFingerprint
      ?? row.originProposalDecisionId
      ?? row.proposalDecision?.fingerprint
      ?? null,
  },
})

const acceptedOrigin = (row) =>
  (row?.disposition ?? row?.proposalDecision?.disposition) === 'accepted'

export const requestOf = (issueKey, body, mentionNames, row) => ({
  commandId: body.commandId,
  issueKey,
  actionKind: body.actionKind,
  selectedAccountId: body.selectedAccountId,
  expectedSourceRevision: body.expectedSourceRevision,
  rosterPolicyVersion: body.rosterPolicyVersion,
  operatorAccountId: body.recordedOperatorAccountId,
  directoryVersion: body.operatorDirectoryVersion,
  assignmentReason: body.assignmentReason,
  assignmentNote: assignNoteOf(body.assignmentNote),
  overrideReason: acceptedOrigin(row) ? body.overrideReason ?? null : null,
  proposalDecisionFingerprint: body.proposalDecisionFingerprint,
  priorCommandId: body.priorCommandId,
  originProposalDecisionRef: body.originProposalDecisionRef,
  mentionNames,
})

export const assignedRow = (row, body, snapshot, result) => {
  const selected = rosterOf(snapshot).find((item) => item.accountId === body.selectedAccountId)
  const operator = operatorsOf(snapshot).find((item) => item.accountId === body.recordedOperatorAccountId)
  const origin = originRefOf(row, body)
  return {
    ...row,
    currentAssignee: namedAccount(selected) ?? { accountId: body.selectedAccountId, displayName: null },
    sourceRevision: row.sourceRevision,
    assignmentCommand: {
      commandId: result.commandId ?? body.commandId ?? crypto.randomUUID(),
      selectedAccountId: body.selectedAccountId,
      state: result.state ?? 'completed',
      actionKind: body.actionKind ?? (row.assignmentCommand?.state === 'completed' ? 'reassign' : 'assign'),
      recordedOperator: namedAccount(operator),
      assignmentReason: body.assignmentReason,
      assignmentNote: assignNoteOf(body.assignmentNote),
      ...(origin ? { originProposalDecisionRef: origin } : {}),
    },
  }
}
