// Pure pagination completeness for Confluence list/search pages.
// nextStart keeps the historical cap rule; extra fields are additive.

export function pageCompleteness({ hasMore, start, rowCount, cap }) {
  const serverHasMore = Boolean(hasMore)
  const nextStart = serverHasMore && start + rowCount < cap ? start + rowCount : null
  const truncated = serverHasMore && nextStart === null
  return {
    nextStart,
    serverHasMore,
    truncated,
    capReason: truncated ? 'client-row-cap' : null,
  }
}
