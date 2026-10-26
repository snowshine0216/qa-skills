// Acquisition omissions must not become a completed replay merely because traversal ended.
// Semantic timestamp/comment gaps and current-state historical limits are retained, not retried forever.
const RETRY_GAPS = new Set(['run-malformed', 'detail-unavailable', 'pagination-gap', 'incomplete-results',
  'missing-result-total', 'search-cap', 'page-ended-early', 'search-failed', 'search-denied', 'search-partial'])
export function acquisitionStatus({ read, pages = [], gaps = [], omissions = [], terminalReached }) {
  if (pages.length && ['failed', 'denied'].includes(read)) return 'partial'
  if (read !== 'complete') return read
  return terminalReached === false || omissions.length || gaps.some(gap => RETRY_GAPS.has(gap.code)) ? 'partial' : 'complete'
}
export const sourceFinished = source => source && ['complete', 'unavailable'].includes(acquisitionStatus(source))
