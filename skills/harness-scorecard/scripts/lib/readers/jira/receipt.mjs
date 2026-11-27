// The one receipt of source `jira`. Pure. Hashes, counts and codes only; never credentials.
// 'error' = the read could not start (auth, network, …); 'partial' = anything quarantined, any
// warning, any search not complete, or a field not found; otherwise 'ok'.
export const SOURCE_ID = 'jira'

// ownerScope (SPEC defect-verify-auto-mode B2): whose QA ownership the eligible population was read for,
// { kind: 'team' | 'you', name, owners, accounts? } (ownerScopeOf), or null when no ownership was read. accounts: the
// roster's account ids (no names), so the scope can list every QA owner, those with no eligible defect too.
export const ownerScopeOf = (owners) => (owners?.accounts?.length
  ? { kind: 'team', name: owners.name ?? null, owners: owners.accounts.length, accounts: [...owners.accounts] }
  : { kind: 'you', name: null, owners: 0 })

export const jiraReceipt = ({ startedAt, finishedAt, itemsRead = 0, quarantine = [], warnings = [], error = null, calls = 0, ownerScope = null }) => ({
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
  ownerScope,
})

// Search outcomes → receipt warnings (each non-complete search is a warning even when its
// pages already left one).
export const searchWarnings = (searches) =>
  searches.flatMap((s) => [
    ...s.warnings,
    ...(s.status !== 'complete' && !s.warnings.length && !s.quarantine.length ? [{ code: 'SEARCH_NOT_COMPLETE', search: s.name }] : []),
  ])
