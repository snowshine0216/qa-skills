export const humanReviewLink = ({ snapshot, q, page } = {}) => {
  const params = new URLSearchParams({ view: 'human-review' })
  for (const [key, value] of Object.entries({ snapshot, q, page })) if (value) params.set(key, String(value))
  return `/?${params}`
}
export const buildHumanReviewView = (snapshot, filters = {}) => {
  const q = String(filters.q ?? '').trim()
  const matching = snapshot.humanReview.filter((row) => `${row.issueKey} ${row.summary ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  const pages = Math.max(1, Math.ceil(matching.length / 25))
  const page = Math.max(1, Math.min(pages, Number.parseInt(filters.page, 10) || 1))
  return { view: 'human-review', title: 'Needs AI or human schedule', snapshot: { id: snapshot.id, asOf: snapshot.asOf, kind: snapshot.kind },
    freshness: snapshot.asOf, totalCount: snapshot.humanReview.length, matchingCount: matching.length,
    page, pages, pageSize: 25, filters: { q }, rows: matching.slice((page - 1) * 25, page * 25) }
}
