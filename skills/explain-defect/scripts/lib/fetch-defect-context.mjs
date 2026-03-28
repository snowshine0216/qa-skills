import { getIssue, getIssueComments, getIssueRemoteLinks } from '../../../../lib/jira/client.mjs'
import { adfToText } from '../../../../lib/jira/adf.mjs'

// Pure: extract GitHub PR URLs from a text string
export function extractPrUrls(text) {
  if (!text) return []
  const matches = text.match(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+/g) ?? []
  return [...new Set(matches)]
}

// Pure: transform raw Jira API responses into a structured context object
export function buildDefectContext(issue, comments, remoteLinks) {
  const prLinks = (remoteLinks ?? [])
    .filter(l => l.object?.url?.includes('github.com') && l.object?.url?.includes('/pull/'))
    .map(l => ({ title: l.object.title ?? '', url: l.object.url }))

  return {
    issueKey: issue.key,
    summary: issue.fields.summary ?? '',
    status: issue.fields.status?.name ?? '',
    priority: issue.fields.priority?.name ?? '',
    assignee: issue.fields.assignee?.displayName ?? 'Unassigned',
    reporter: issue.fields.reporter?.displayName ?? '',
    labels: issue.fields.labels ?? [],
    components: (issue.fields.components ?? []).map(c => c.name),
    descriptionText: adfToText(issue.fields.description),
    comments: (comments ?? []).map(c => ({
      author: c.author?.displayName ?? 'Unknown',
      created: c.created ?? '',
      bodyText: adfToText(c.body),
    })),
    prLinks,
  }
}

// I/O: fetch all context for a defect from Jira in parallel
export async function fetchDefectContext(config, issueKey) {
  const [issue, commentsRes, remoteLinks] = await Promise.all([
    getIssue(config, issueKey),
    getIssueComments(config, issueKey),
    getIssueRemoteLinks(config, issueKey).catch(() => []),
  ])
  return buildDefectContext(issue, commentsRes.comments ?? [], remoteLinks)
}
