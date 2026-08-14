import { ASSIGNMENT_MARKER, RECOVERY_MARKER, findValidMarkers } from './comment.mjs'

export const observedAssignee = (issue) => issue?.fields?.assignee?.accountId ?? null
export const observedRevision = (issue) => issue?.fields?.updated ?? issue?.updated ?? null

const hasReceipt = (command, kind) => (command.receipts ?? []).some((receipt) => receipt.kind === kind)

export const isOwnRevision = (command, revision) =>
  (command.receipts ?? []).some((receipt) => receipt.observedRevision === revision)

export const isStaleSource = (command, issue, observed = null) => {
  const revision = observedRevision(issue)
  if (!revision || revision === command.expectedSourceRevision || isOwnRevision(command, revision)) {
    return false
  }
  if (hasReceipt(command, 'assignee') || hasReceipt(command, 'comment') || observed?.marker) {
    return false
  }
  return observedAssignee(issue) !== command.selectedAccountId
}

export const hydrateObservation = ({ command, issue, comments, serviceAccountId }) => {
  const markers = findValidMarkers({ comments, command, serviceAccountId })
  const assignmentMarker = markers.find((row) => row.schema === ASSIGNMENT_MARKER) ?? null
  const recoveryMarker = markers.find((row) => row.schema === RECOVERY_MARKER) ?? null
  const assignee = observedAssignee(issue)
  return {
    assignee,
    revision: observedRevision(issue),
    assigneeMatches: assignee === command.selectedAccountId,
    assignmentMarker,
    recoveryMarker,
    marker: assignmentMarker ?? recoveryMarker,
    commentIds: markers.map((row) => row.id),
    comments,
  }
}

const pendingSelection = (command) => ({ selectedAccountId: command.selectedAccountId })

export const reconcileState = (command, observed) => {
  const late = Boolean(observed.assignmentMarker && observed.recoveryMarker)
  if (command.state === 'assigned_comment_unconfirmed' && !observed.marker) {
    return {
      state: 'assigned_comment_unconfirmed',
      completed: false,
      currentAssignee: observed.assigneeMatches ? observed.assignee : command.currentAssignee ?? null,
      resumable: false,
      assignmentCommand: pendingSelection(command),
    }
  }
  if (observed.assigneeMatches && observed.marker) {
    return {
      state: 'completed',
      completed: true,
      currentAssignee: observed.assignee,
      health: late ? 'late_original_after_recovery' : command.health ?? null,
      logicalMovementCount: 1,
      commentIds: observed.commentIds,
      assignmentCommand: pendingSelection(command),
    }
  }
  if (!observed.assigneeMatches && (observed.marker || hasReceipt(command, 'assignee'))) {
    return {
      state: 'assignment_reconciliation_required',
      completed: false,
      currentAssignee: null,
      assignmentCommand: pendingSelection(command),
    }
  }
  if (observed.assigneeMatches && !observed.marker) {
    return {
      state: 'assigned_comment_pending',
      completed: false,
      currentAssignee: observed.assignee,
      assignmentCommand: pendingSelection(command),
    }
  }
  return {
    state: command.state ?? 'requested',
    completed: false,
    currentAssignee: null,
    assignmentCommand: pendingSelection(command),
  }
}

export const nextWritePlan = (command, observed) => {
  if (command.resumable === false || command.commentOutcome === 'outcome_uncertain') {
    return { assign: false, comment: false, stale: false }
  }
  if (observed.stale) return { assign: false, comment: false, stale: true }
  return {
    assign: !observed.assigneeMatches && !hasReceipt(command, 'assignee'),
    comment: observed.assigneeMatches && !observed.marker,
    stale: false,
  }
}
