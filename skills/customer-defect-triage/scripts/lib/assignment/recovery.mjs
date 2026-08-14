import { RECOVERY_MARKER, buildAssignmentComment } from './comment.mjs'
import { guardIssueWrite } from './lease.mjs'
import { hydrateObservation, lastReceipt, reconcileState } from './reconcile.mjs'

export const withHydration = (command, observed, at) => ({
  ...command,
  hydrations: [
    ...(command.hydrations ?? []),
    { at, complete: true, markerFound: Boolean(observed.marker) },
  ],
})

export const hydrationsQualify = (command, nowIso, intervalMs) => {
  const deadline = Date.parse(command.deadlineAt ?? '')
  const now = Date.parse(nowIso)
  if (!Number.isFinite(deadline) || !Number.isFinite(now) || now < deadline) return false
  const rows = (command.hydrations ?? []).filter((row) => row.complete && !row.markerFound)
  if (rows.length < 2) return false
  const last = rows.slice(-2)
  return Date.parse(last[1].at) - Date.parse(last[0].at) >= intervalMs
}

export const markTerminalPartial = (command) => ({
  ...command,
  state: 'assigned_comment_unconfirmed',
  completed: false,
  resumable: false,
  mutationAuthority: null,
  fence: null,
})

export const applyLateOriginal = (command, observed) => {
  if (!observed.assigneeMatches || !observed.assignmentMarker || !observed.recoveryMarker) {
    return null
  }
  return {
    ...command,
    ...reconcileState(command, observed),
    health: 'late_original_after_recovery',
    logicalMovementCount: 1,
    commentIds: observed.commentIds,
  }
}

const call = (deps, name, ...args) => {
  const fn = deps[name] ?? deps.jira?.[name]
  return fn ? fn(deps.jiraConfig, ...args) : null
}

const observeRepair = async (command, deps) => {
  const serviceAccountId = deps.serviceAccountId ?? deps.jira?.serviceAccountId
  const issue = await call(deps, 'getIssue', command.issueKey)
  const comments = await call(deps, 'getAllIssueComments', command.issueKey) ?? []
  return hydrateObservation({ command, issue, comments, serviceAccountId })
}

const recoveryAttempted = (command) => {
  if (command.recoveryOutcome === 'outcome_uncertain') return true
  const last = lastReceipt(command, 'recovery')
  return Boolean(last && (
    last.phase === 'remote_write_started' || last.accepted === true || last.outcome === 'outcome_uncertain'
  ))
}

const persistStarted = (command, deps) => {
  const next = {
    ...command,
    receipts: [...(command.receipts ?? []), { kind: 'recovery', phase: 'remote_write_started' }],
  }
  deps.store?.put(next)
  return next
}

const uncertainRepair = (command, repair, request) => ({
  ...command,
  repairOperatorSnapshot: repair,
  recoveryCommandId: request.recoveryCommandId,
  recoveryOutcome: 'outcome_uncertain',
  state: 'assigned_comment_unconfirmed',
  resumable: false,
  completed: false,
})

const writeRecoveryComment = async (started, request, deps) => {
  if (deps.flushLedger) await deps.flushLedger(started)
  await guardIssueWrite(started, deps)
  await call(
    deps, 'addComment', started.issueKey,
    buildAssignmentComment(started, RECOVERY_MARKER, {
      commandId: request.recoveryCommandId,
      supersedesCommandId: started.commandId,
      schema: RECOVERY_MARKER,
    }),
  )
}

export const applyRepairComment = async (original, repair, request, deps) => {
  const observed = await observeRepair(original, deps)
  if (!observed.assigneeMatches) {
    throw new Error('Repair refuses to proceed: selected assignee or original payload no longer matches')
  }
  if (observed.assignmentMarker || observed.recoveryMarker) {
    return {
      ...original,
      repairOperatorSnapshot: repair,
      recoveryCommandId: request.recoveryCommandId,
      completed: true,
      state: 'completed',
      currentAssignee: observed.assignee,
    }
  }
  if (recoveryAttempted(original)) return uncertainRepair(original, repair, request)
  const started = persistStarted(original, deps)
  try {
    await writeRecoveryComment(started, request, deps)
  } catch (error) {
    if (error?.type === 'TIMEOUT' || error?.status == null) {
      return uncertainRepair(started, repair, request)
    }
    throw error
  }
  const after = await observeRepair(started, deps)
  return {
    ...started,
    repairOperatorSnapshot: repair,
    recoveryCommandId: request.recoveryCommandId,
    ...reconcileState(started, after),
    currentAssignee: after.assigneeMatches ? after.assignee : null,
  }
}
