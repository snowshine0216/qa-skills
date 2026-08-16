import { ASSIGNMENT_MARKER, RECOVERY_MARKER, findValidMarkers } from './comment.mjs'

export const observedAssignee = (issue) => issue?.fields?.assignee?.accountId ?? null
export const observedRevision = (issue) => issue?.fields?.updated ?? issue?.updated ?? null

const hasReceipt = (command, kind) => (command.receipts ?? []).some((receipt) => receipt.kind === kind)

export const lastReceipt = (command, kind) => {
  const rows = (command.receipts ?? []).filter((receipt) => receipt.kind === kind)
  return rows.at(-1) ?? null
}

const openStartedWrite = (command) => {
  const receipts = command.receipts ?? []
  const kinds = [...new Set(receipts.filter((row) => row.phase === 'remote_write_started').map((row) => row.kind))]
  return kinds.some((kind) => {
    const lastStart = receipts.findLastIndex((row) => row.kind === kind && row.phase === 'remote_write_started')
    const lastDone = receipts.findLastIndex((row) => row.kind === kind && row.phase !== 'remote_write_started')
    return lastStart > lastDone
  })
}

const uncertainCommentOrRecovery = (command) => ['comment', 'recovery'].some((kind) => {
  const last = lastReceipt(command, kind)
  return last?.outcome === 'outcome_uncertain' || command[`${kind}Outcome`] === 'outcome_uncertain'
})

export const hasUnresolvedRemoteWrite = (command) => {
  if (!command || command.completed) return false
  return openStartedWrite(command) || uncertainCommentOrRecovery(command)
}

const rememberLedger = (seen, row) => {
  if (row?.commandId && !seen.has(row.commandId)) seen.set(row.commandId, row)
}

export const commandLedgersForIssue = ({ store, command, commandId, existing } = {}) => {
  const seen = new Map()
  rememberLedger(seen, store?.get?.(existing?.commandId))
  rememberLedger(seen, store?.get?.(commandId))
  const issueKey = existing?.issueKey ?? command?.issueKey
  for (const row of store?.all?.() ?? []) {
    if (!issueKey || row.issueKey == null || row.issueKey === issueKey) rememberLedger(seen, row)
  }
  rememberLedger(seen, command)
  return [...seen.values()]
}

export const hasForeignUnresolvedRemoteWrite = (query) =>
  commandLedgersForIssue(query).some((ledger) => (
    hasUnresolvedRemoteWrite(ledger) && ledger.commandId !== query.commandId
  ))

const isRetryableAssignee = (receipt) => {
  if (!receipt || receipt.phase === 'remote_write_started') return true
  if (receipt.accepted === true) return false
  if (receipt.outcome === 'outcome_uncertain' || receipt.status == null) return true
  return receipt.status >= 500
}

const commentCreateBlocked = (command) => {
  if (command.commentOutcome === 'outcome_uncertain' || command.recoveryOutcome === 'outcome_uncertain') {
    return true
  }
  const last = lastReceipt(command, 'comment')
  if (!last) return false
  return last.phase === 'remote_write_started' || last.accepted === true || last.outcome === 'outcome_uncertain'
}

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
  if (command.resumable === false) return { assign: false, comment: false, stale: false }
  if (observed.stale) return { assign: false, comment: false, stale: true }
  return {
    assign: !observed.assigneeMatches && isRetryableAssignee(lastReceipt(command, 'assignee')),
    comment: observed.assigneeMatches && !observed.marker && !commentCreateBlocked(command),
    stale: false,
  }
}
