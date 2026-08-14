import { RECOVERY_MARKER, buildAssignmentComment } from './comment.mjs'
import { hydrateObservation, reconcileState } from './reconcile.mjs'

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

export const applyRepairComment = async (original, repair, request, deps) => {
  const serviceAccountId = deps.serviceAccountId ?? deps.jira?.serviceAccountId
  const issue = await call(deps, 'getIssue', original.issueKey)
  const comments = await call(deps, 'getAllIssueComments', original.issueKey) ?? []
  const observed = hydrateObservation({ command: original, issue, comments, serviceAccountId })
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
  if (deps.flushLedger) await deps.flushLedger(original)
  await call(
    deps, 'addComment', original.issueKey,
    buildAssignmentComment(original, RECOVERY_MARKER, {
      commandId: request.recoveryCommandId,
      supersedesCommandId: original.commandId,
      schema: RECOVERY_MARKER,
    }),
  )
  const afterComments = await call(deps, 'getAllIssueComments', original.issueKey) ?? []
  const after = hydrateObservation({
    command: original,
    issue: await call(deps, 'getIssue', original.issueKey),
    comments: afterComments,
    serviceAccountId,
  })
  return {
    ...original,
    repairOperatorSnapshot: repair,
    recoveryCommandId: request.recoveryCommandId,
    ...reconcileState(original, after),
    currentAssignee: after.assigneeMatches ? after.assignee : null,
  }
}
