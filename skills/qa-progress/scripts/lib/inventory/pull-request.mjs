// Automation PR population member (AC06). PR metadata is delivery identity and
// lifecycle only; it is never verification, attempt or start evidence.
function lifecycleState(item) {
  if (item.draft) return 'draft'
  if (item.state === 'open') return 'open'
  return item.pull_request?.merged_at ? 'merged' : 'closed-unmerged'
}

export const projectPullRequest = item => ({ issueId: String(item.id), key: `web-dossier#${item.number}`, number: item.number,
  title: item.title ?? null, state: lifecycleState(item), createdAt: item.created_at ?? null, closedAt: item.closed_at ?? null,
  mergedAt: item.pull_request?.merged_at ?? null, updatedAt: item.updated_at ?? null, authorLogin: item.user?.login ?? null,
  labels: (item.labels ?? []).map(label => label.name), membership: 'member', reason: 'matches-automation-pr-query',
  starts: 'not-from-pr-discovery',
  delivery: { evidence: 'pr-metadata', verification: 'not-established',
    reason: 'PR state and green checks without execution logs are delivery evidence only.' } })
