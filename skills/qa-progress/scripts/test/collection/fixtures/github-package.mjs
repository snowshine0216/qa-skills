// Frozen GitHub search pages for the personal automation PR population.
export const PR_QUERY = 'repo:mstr-kiai/web-dossier is:pr label:"Test Automation" author:xuyin_mstr'

function pullRequest(id, number, title, { state = 'open', draft = false, mergedAt = null }) {
  return { id, number, title, state, draft, user: { login: 'xuyin_mstr' }, labels: [{ name: 'Test Automation' }],
    created_at: '2026-10-03T02:00:00Z', closed_at: state === 'closed' ? '2026-10-09T02:00:00Z' : null,
    pull_request: { merged_at: mergedAt } }
}

export const pullRequests = [
  pullRequest(7101, 101, 'Fix flaky dossier export spec', { state: 'closed', mergedAt: '2026-10-09T02:00:00Z' }),
  pullRequest(7102, 102, 'Fix flaky dossier export spec (superseded)', { state: 'closed' }),
  pullRequest(7103, 103, 'Add grid coverage and repair filter spec', {}),
  pullRequest(7104, 104, 'WIP dossier automation', { draft: true })]

export function githubSearch(pages = [[pullRequests[0], pullRequests[1]], [pullRequests[2], pullRequests[3]]]) {
  const total = pages.flat().length
  return [{ query: PR_QUERY, pages: pages.map((items, index) => ({ page: index + 1, response: { total_count: total, items } })) }]
}
