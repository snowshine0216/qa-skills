export const mapAssignmentStatus = (result) => {
  if (Number.isInteger(result?.status)) return result.status
  if (result?.stale || result?.conflict) return 409
  if (result?.invalid) return 400
  if (result?.completed === false || result?.state === 'assignment_reconciliation_required') return 202
  if (result?.completed === true || result?.state === 'completed' || result?.state === 'confirmed') {
    return 200
  }
  return 500
}

export const createMutationHandlers = (assignmentAdapter) => {
  if (!assignmentAdapter) return null
  return Object.freeze({
    assign: (issueKey, body) => assignmentAdapter.assign({ issueKey, body }),
    repair: (issueKey, body) => assignmentAdapter.repairAssignmentComment({ issueKey, body }),
  })
}

export const mutationResult = (result) => ({
  status: mapAssignmentStatus(result),
  body: result?.body ?? result ?? { state: result?.state ?? null },
})
