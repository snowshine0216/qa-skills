import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { getIssue, getIssueComments, getIssueRemoteLinks } from '../../../../lib/jira/client.mjs'
import { adfToText } from '../../../../lib/jira/adf.mjs'

const execFileAsync = promisify(execFile)

// Pure: extract GitHub PR URLs from a text string
function extractPrUrlsFromText(text) {
  if (!text) return []
  return [...new Set(
    (text.match(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+/g) ?? [])
  )]
}

// Pure: collect all unique PR URLs from description, comments, and remote links
export function extractAllPrUrls(descriptionText, comments, remoteLinks) {
  const fromDesc = extractPrUrlsFromText(descriptionText)
  const fromComments = comments.flatMap(c => extractPrUrlsFromText(c.bodyText ?? ''))
  const fromRemoteLinks = (remoteLinks ?? [])
    .map(l => l.object?.url)
    .filter(u => u?.includes('github.com') && u.includes('/pull/'))
  return [...new Set([...fromDesc, ...fromComments, ...fromRemoteLinks])]
}

// I/O: fetch PR metadata via gh CLI; returns null if gh is unavailable or PR not found
export async function fetchPrDetail(prUrl) {
  try {
    const { stdout } = await execFileAsync('gh', [
      'pr', 'view', prUrl,
      '--json', 'title,body,state,files',
    ], { timeout: 15_000 })
    const data = JSON.parse(stdout)
    return {
      url: prUrl,
      title: data.title ?? '',
      body: data.body ?? '',
      state: data.state ?? '',
      changedFiles: (data.files ?? []).map(f => f.path ?? f.filename ?? ''),
    }
  } catch {
    return null
  }
}

// Pure: transform raw Jira API responses + fetched PR details into an RCA context object
export function buildRcaContext(issue, comments, remoteLinks, prDetails) {
  const mappedComments = (comments ?? []).map(c => ({
    author: c.author?.displayName ?? 'Unknown',
    created: c.created ?? '',
    bodyText: c.bodyText ?? adfToText(c.body),
  }))

  const prLinks = (remoteLinks ?? [])
    .filter(l => l.object?.url?.includes('github.com') && l.object?.url?.includes('/pull/'))
    .map(l => ({ title: l.object.title ?? '', url: l.object.url }))

  const descriptionText = adfToText(issue.fields.description)

  const prUrls = extractAllPrUrls(descriptionText, mappedComments, remoteLinks)

  return {
    issueKey: issue.key,
    summary: issue.fields.summary ?? '',
    status: issue.fields.status?.name ?? '',
    priority: issue.fields.priority?.name ?? '',
    assignee: issue.fields.assignee?.displayName ?? 'Unassigned',
    reporter: issue.fields.reporter?.displayName ?? '',
    labels: issue.fields.labels ?? [],
    components: (issue.fields.components ?? []).map(c => c.name),
    descriptionText,
    comments: mappedComments,
    prLinks,
    prUrls,
    prDetails: (prDetails ?? []).filter(Boolean),
  }
}

// I/O: fetch all context for an RCA from Jira and GitHub in parallel
export async function fetchRcaContext(config, issueKey) {
  const [issue, commentsRes, remoteLinks] = await Promise.all([
    getIssue(config, issueKey),
    getIssueComments(config, issueKey),
    getIssueRemoteLinks(config, issueKey).catch(() => []),
  ])

  const comments = (commentsRes.comments ?? []).map(c => ({
    ...c,
    bodyText: adfToText(c.body),
  }))

  const descriptionText = adfToText(issue.fields.description)
  const prUrls = extractAllPrUrls(descriptionText, comments, remoteLinks)

  const prDetails = await Promise.all(prUrls.map(fetchPrDetail))

  return buildRcaContext(issue, comments, remoteLinks, prDetails.filter(Boolean))
}
