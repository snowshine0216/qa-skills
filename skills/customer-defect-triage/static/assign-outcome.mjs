export const mutationAnnouncement = (status, issueKey, kind = 'assign') => {
  const noun = kind === 'repair' ? 'repair' : 'assignment'
  if (status === 200) return { reload: true, tone: 'pending-confirm', message: null }
  if (status === 202) {
    return { reload: false, tone: 'reconciling', message: `Reconciling ${noun} for ${issueKey}` }
  }
  if (status === 409) {
    return { reload: false, tone: 'stale', message: `Stale revision for ${issueKey}` }
  }
  if (status === 'unknown') {
    return { reload: true, tone: 'unknown', message: `Unknown ${noun} outcome for ${issueKey}` }
  }
  const label = kind === 'repair' ? 'Repair' : 'Assignment'
  return { reload: false, tone: 'error', message: `${label} error for ${issueKey}` }
}

export const successAnnouncement = (row, selectedAccountId, issueKey) => (
  row?.currentAssignee?.accountId === selectedAccountId
    ? `Assigned ${issueKey}`
    : `Reconciling assignment for ${issueKey}`
)

export function classifyAssignResult({ result, issueKey, kind = 'assign' }) {
  const status = result?.response?.status
  if (result?.transport || result?.response == null) {
    return mutationAnnouncement('unknown', issueKey, kind)
  }
  if ((status === 200 || status === 202) && result.parseOk === false) {
    return mutationAnnouncement('unknown', issueKey, kind)
  }
  return mutationAnnouncement(status, issueKey, kind)
}

export function applyAssignOutcome({
  outcome, body, issueKey, setDraft, announce, writeOperator, operators, resolveOperator,
}) {
  if (!outcome.reload || outcome.tone === 'unknown') {
    setDraft(issueKey, {
      commandId: body.commandId,
      error: outcome.tone === 'stale'
        ? 'Stale revision — review the refreshed Jira state.'
        : outcome.message,
    })
    announce(outcome.message)
    return { nextOperator: null, announceSuccess: false }
  }
  const operator = {
    accountId: body.recordedOperatorAccountId,
    operatorDirectoryVersion: body.operatorDirectoryVersion,
  }
  writeOperator(operator)
  setDraft(issueKey, { commandId: null, error: null })
  return { nextOperator: resolveOperator(operator, operators), announceSuccess: true }
}
