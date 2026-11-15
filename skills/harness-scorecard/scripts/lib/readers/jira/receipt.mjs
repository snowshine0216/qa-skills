// The one receipt of source `jira`. Pure. Hashes, counts and codes only; never credentials.
// 'error' = the read could not start (auth, network, …); 'partial' = anything quarantined, any
// warning, any search not complete, or a field not found; otherwise 'ok'.
export const SOURCE_ID = 'jira'

export const jiraReceipt = ({ startedAt, finishedAt, itemsRead = 0, quarantine = [], warnings = [], error = null, calls = 0 }) => ({
  sourceId: SOURCE_ID,
  startedAt,
  finishedAt,
  status: error ? 'error' : quarantine.length || warnings.length ? 'partial' : 'ok',
  itemsRead,
  itemsExpected: null,
  quarantined: quarantine,
  warnings,
  error,
  calls,
})

// Search outcomes → receipt warnings (each non-complete search is a warning even when its
// pages already left one).
export const searchWarnings = (searches) =>
  searches.flatMap((s) => [
    ...s.warnings,
    ...(s.status !== 'complete' && !s.warnings.length && !s.quarantine.length ? [{ code: 'SEARCH_NOT_COMPLETE', search: s.name }] : []),
  ])
