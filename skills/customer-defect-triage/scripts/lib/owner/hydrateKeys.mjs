const hydrateIssue = async (jiraConfig, issueKey, reads) => {
  const issue = await reads.getIssue(jiraConfig, issueKey)
  const [comments, changelog] = await Promise.all([
    reads.getAllIssueComments(jiraConfig, issueKey),
    reads.getAllIssueChangelog(jiraConfig, issueKey),
  ])
  return {
    issue, comments, changelog,
    requestedIssueKey: issueKey,
    observedIssueKey: issue?.key ?? issueKey,
  }
}

export const hydrateIssuesByKeys = async (jiraConfig, issueKeys, reads) => {
  const keys = [...new Set((issueKeys ?? []).filter((key) => typeof key === 'string' && key.length > 0))]
  if (keys.length === 0) throw new Error('hydrateIssuesByKeys requires issueKeys')
  const issues = await Promise.all(keys.map((key) => hydrateIssue(jiraConfig, key, reads)))
  return {
    fieldIds: {},
    issues,
    queryEvidence: { distinctKeys: keys.length, openPages: 0, changedPages: 0 },
  }
}
