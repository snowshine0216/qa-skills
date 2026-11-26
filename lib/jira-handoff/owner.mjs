// Pure reads of a raw Jira issue (`jira issue view --raw`): the QA owner and the status name.
export const DEFAULT_QA_OWNER_FIELD = 'customfield_10520'

/** { id, name } of the issue's QA Owner user field, or null when it is empty. */
export const qaOwnerOf = (issue, fieldId = DEFAULT_QA_OWNER_FIELD) => {
  const user = issue?.fields?.[fieldId]
  if (!user?.accountId) return null
  return { id: user.accountId, name: user.displayName || user.accountId }
}

export const issueStatus = (issue) => issue?.fields?.status?.name ?? null
