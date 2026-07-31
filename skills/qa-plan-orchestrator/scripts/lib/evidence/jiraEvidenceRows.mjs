const keyOf = (issue) => String(issue?.key || '').trim().toUpperCase()

const provenance = (issue, source) => ({
  source,
  source_key: keyOf(issue),
  source_key_created: issue?.fields?.created ?? null,
})

function descriptionRow(issue) {
  if (issue?.fields?.description == null) return []
  return [{
    evidence_id: `${keyOf(issue)}:description`,
    evidence_kind: 'description_revision',
    observed_at: issue.fields.updated ?? null,
    provenance: provenance(issue, 'jira_issue_updated'),
    content: issue.fields.description,
  }]
}

function commentRows(issue) {
  const comments = Array.isArray(issue?.fields?.comment?.comments) ? issue.fields.comment.comments : []
  return comments.map((comment) => ({
    evidence_id: `${keyOf(issue)}:comment:${comment.id ?? 'unknown'}`,
    evidence_kind: 'jira_comment',
    observed_at: comment.created ?? null,
    provenance: provenance(issue, 'jira_comment'),
    content: comment.body ?? null,
  }))
}

export const evidenceRowsFromIssues = (issues = []) =>
  issues.flatMap((issue) => [...descriptionRow(issue), ...commentRows(issue)])

export function commentTruncationFailures(issues = []) {
  return issues.flatMap((issue) => {
    const comments = issue?.fields?.comment
    const returned = Array.isArray(comments?.comments) ? comments.comments.length : 0
    const total = Number(comments?.total)
    return Number.isFinite(total) && total > returned
      ? [{ scope: 'comments', reason: `jira comment stream truncated for ${keyOf(issue)}: ${returned} of ${total} returned` }]
      : []
  })
}
