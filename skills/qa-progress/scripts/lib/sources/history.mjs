import { getAllIssueChangelog } from '../../../../../lib/jira/client.mjs'
import { readError, readStatusOf } from './read-status.mjs'

async function readOneHistory(issue, request) {
  try {
    const entries = await getAllIssueChangelog({}, issue.key, { request })
    return { issueId: issue.id, key: issue.key, status: 'complete', entries }
  } catch (error) {
    return { issueId: issue.id, key: issue.key, status: readStatusOf(error), error: readError(error), entries: [] }
  }
}

// Sequential on purpose: history reads are few and the order stays deterministic.
export async function readHistories(issues, request) {
  let histories = []
  for (const issue of issues) histories = [...histories, await readOneHistory(issue, request)]
  return histories
}
