const authorOf = (user) => ({
  accountId: user?.accountId ?? null,
  accountType: user?.accountType ?? null,
})

const commentOf = (comment) => ({
  id: comment.id,
  created: comment.created ?? null,
  updated: comment.updated ?? null,
  author: authorOf(comment.author),
})

const itemOf = (item) => ({
  field: item.field ?? null,
  fieldId: item.fieldId ?? null,
  from: item.from ?? null,
  to: item.to ?? null,
})

const historyOf = (history) => ({
  id: history.id,
  created: history.created ?? null,
  author: authorOf(history.author),
  items: (history.items ?? []).map(itemOf),
})

const issueOf = (record, sourceConfig) => ({
  issueKey: record.requestedIssueKey ?? record.issue.key,
  observedIssueKey: record.observedIssueKey ?? record.issue.key,
  lifecycleGeneration: 1,
  sourceRevision: record.issue.fields?.updated ?? null,
  sourcePolicyVersion: sourceConfig.sourcePolicyVersion,
  redactionProfileVersion: sourceConfig.redactionProfileVersion,
  comments: (record.comments ?? []).map(commentOf),
  changelog: (record.changelog ?? []).map(historyOf),
})

export const sanitizeFetchedHistory = ({ issues, context, policy, sourceConfig }) => ({
  candidateCommit: context.candidateCommit,
  candidateTree: context.candidateTree,
  asOfCutoff: context.asOfCutoff,
  observedAt: context.observedAt,
  projects: sourceConfig.projects,
  policy,
  issues: issues.map((record) => issueOf(record, sourceConfig)),
})
