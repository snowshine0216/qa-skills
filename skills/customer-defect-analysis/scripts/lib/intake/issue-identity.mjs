// Preserve captured identity and the intake assessment; this never judges ownership.
export function issueIdentityOf(snapshot) {
  if (!snapshot) return null
  const issue = snapshot.issue ?? snapshot
  const issueKey = issue.key ?? snapshot.issueKey
  const project = issue.fields?.project?.key ?? snapshot.project
  const issueType = issue.fields?.issuetype?.name ?? snapshot.issueType
  if (!issueKey || !issueType) return null
  if (typeof project !== 'string' || !issueKey.startsWith(`${project}-`)) {
    throw new Error('Captured issue identity must retain its actual Jira project and key')
  }
  const enhancement = issueType === 'Story' && project === 'BI'
  return { issueKey, project, issueType,
    customerIssueKind: enhancement ? 'enhancement' : snapshot.customerIssueKind ?? 'defect',
    ...(snapshot.scopeAssessment ? { scopeAssessment: snapshot.scopeAssessment } : {}),
  }
}

export const isEnhancement = (identity) => identity?.customerIssueKind === 'enhancement'
