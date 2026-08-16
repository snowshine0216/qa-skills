import rosterConfig from '../../../config/eligible-roster.json' with { type: 'json' }
import {
  JIRA_BASE, PCHEN, XUYIN, YAOLLI,
  acceptedRow, escalatedRow, journalEvent, movement, noProgressRow, nonTriageProcessed,
  operatorDirectory, pendingAssignRow, policyExceptionRow, projection, recentAssignedRow,
  sourceRow,
} from '../view/fixtures.mjs'

export const DIRECTORY = operatorDirectory()
export const OPERATOR_VERSION = DIRECTORY.version
export const ROSTER = Object.freeze(rosterConfig.candidates
  .filter((row) => row.eligible)
  .map(({ accountId, candidateName, team }) => Object.freeze({
    accountId, displayName: candidateName, team: team ?? null,
  })))

const completedCommand = (overrides = {}) => ({
  commandId: 'cmd-done',
  actionKind: 'assign',
  state: 'completed',
  remoteWrites: { assignee: true, serviceComment: true },
  completedAt: '2026-08-14T01:00:00.000Z',
  ...overrides,
})

export const confirmedRow = () => sourceRow({
  issueKey: 'BCDA-40',
  inTriage: false,
  supportOnly: false,
  disposition: 'accepted',
  proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
  proposalConfidence: 0.94,
  originProposalDecisionId: 'prop-40',
  sourceRevision: 'rev-40',
  currentAssignee: { accountId: XUYIN, displayName: 'xuyin', team: 'Triage' },
  assignmentCommand: {
    commandId: 'cmd-40',
    selectedAccountId: XUYIN,
    state: 'completed',
    actionKind: 'assign',
    completedAt: '2026-08-14T01:05:00.000Z',
    recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
    originProposalDecisionRef: 'prop-40',
  },
  command: completedCommand({ commandId: 'cmd-40', selectedAccountId: XUYIN }),
})

export const correctedRow = () => sourceRow({
  issueKey: 'BCDA-41',
  inTriage: false,
  supportOnly: false,
  disposition: 'accepted',
  proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
  proposalConfidence: 0.93,
  originProposalDecisionId: 'prop-41',
  sourceRevision: 'rev-41',
  currentAssignee: { accountId: PCHEN, displayName: 'pchen', team: 'Platform' },
  assignmentCommand: {
    commandId: 'cmd-41',
    selectedAccountId: PCHEN,
    state: 'completed',
    actionKind: 'assign',
    completedAt: '2026-08-14T01:10:00.000Z',
    recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
    overrideReason: 'domain_mismatch',
    originProposalDecisionRef: 'prop-41',
  },
  command: completedCommand({ commandId: 'cmd-41', selectedAccountId: PCHEN }),
})

export const noProposalAssignedRow = () => sourceRow({
  issueKey: 'BCDA-42',
  inTriage: false,
  supportOnly: false,
  disposition: 'human_review_required',
  proposedQePOC: null,
  proposalConfidence: 0.62,
  abstentionReason: 'below_threshold',
  originProposalDecisionId: 'prop-42',
  sourceRevision: 'rev-42',
  currentAssignee: { accountId: PCHEN, displayName: 'pchen', team: 'Platform' },
  assignmentCommand: {
    commandId: 'cmd-42',
    selectedAccountId: PCHEN,
    state: 'completed',
    actionKind: 'assign',
    completedAt: '2026-08-14T01:15:00.000Z',
    recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
    originProposalDecisionRef: 'prop-42',
  },
  command: completedCommand({ commandId: 'cmd-42', selectedAccountId: PCHEN }),
})

const baseRows = () => [
  escalatedRow(),
  policyExceptionRow(),
  acceptedRow(),
  sourceRow(),
  noProgressRow(),
  recentAssignedRow(),
  confirmedRow(),
  correctedRow(),
  noProposalAssignedRow(),
  nonTriageProcessed(),
]

export const liveSnapshot = (rows = baseRows(), extras = {}) => projection(rows, {
  operators: DIRECTORY,
  roster: ROSTER,
  jiraBaseUrl: JIRA_BASE,
  movements: [
    movement(),
    movement({
      issueKey: 'BCDA-8', commandId: 'cmd-late', at: '2026-08-12T11:00:00.000Z',
    }),
  ],
  unsummarizedActions: [{ actionId: 'cmd-late', at: '2026-08-12T11:00:00.000Z' }],
  journal: [
    journalEvent(),
    journalEvent({
      eventId: 'evt-bcda-1', issueKey: 'BCDA-1', commandId: 'cmd-1',
      at: '2026-08-13T07:00:00.000Z',
    }),
  ],
  ...extras,
})

export const pendingSnapshot = () => liveSnapshot([...baseRows(), pendingAssignRow()])

export const applyAssignment = (snapshot, issueKey, body, mode) => {
  const rows = snapshot.rows.map((row) => {
    if (row.issueKey !== issueKey) return row
    const selected = ROSTER.find((item) => item.accountId === body.selectedAccountId)
    const operator = DIRECTORY.operators.find((item) => item.accountId === body.recordedOperatorAccountId)
    const reassign = body.actionKind === 'reassign'
    const command = {
      commandId: body.commandId ?? (reassign ? 'cmd-reassign' : 'cmd-live'),
      selectedAccountId: body.selectedAccountId,
      state: mode === 'pending' ? 'requested' : 'completed',
      actionKind: body.actionKind ?? (row.assignmentCommand?.state === 'completed' ? 'reassign' : 'assign'),
      completedAt: mode === 'pending' ? null : '2026-08-14T04:30:00.000Z',
      recordedOperator: operator
        ? { accountId: operator.accountId, displayName: operator.displayName }
        : null,
      overrideReason: body.overrideReason ?? null,
      assignmentReason: body.assignmentReason ?? null,
      assignmentNote: body.assignmentNote ?? null,
      originProposalDecisionRef: body.originProposalDecisionRef
        ?? row.assignmentCommand?.originProposalDecisionRef
        ?? row.originProposalDecisionId
        ?? null,
    }
    if (mode === 'pending') return { ...row, assignmentCommand: command }
    return {
      ...row,
      inTriage: row.escalated ? row.inTriage : false,
      supportOnly: row.escalated ? row.supportOnly : false,
      sourceRevision: `rev-${command.commandId}`,
      currentAssignee: selected
        ? { accountId: selected.accountId, displayName: selected.displayName, team: selected.team }
        : row.currentAssignee,
      assignmentCommand: command,
      command: completedCommand({
        commandId: command.commandId,
        actionKind: command.actionKind,
        selectedAccountId: body.selectedAccountId,
      }),
    }
  })
  return { ...snapshot, rows }
}

export { JIRA_BASE, PCHEN, XUYIN, YAOLLI, pendingAssignRow }
