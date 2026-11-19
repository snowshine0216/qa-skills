// Shared builders for the known-issue registry tests.
export const KEY = 'wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_10'

/** A valid active entry; `over` replaces top-level keys, `match` merges into match. */
export const entry = (over = {}, match = {}) => ({
  id: 'K-0001', status: 'active',
  match: { caseKeys: [KEY], signature: '3fa1c2d9', ...match },
  reason: 'wont-fix', jira: null,
  note: 'Error-presentation difference (Notification vs Server Error); owner: confirmed issue, won\'t fix.',
  addedBy: 'owner', addedAt: '2026-11-16', reviewBy: '2027-02-16',
  ...over,
})

export const registry = (entries) => ({ apiVersion: 'qa-review-registry/v1', entries })
