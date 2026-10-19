import { featureJql, firstCapturePackage } from './jira-package.mjs'

// Synthetic changelogs and search pages carrying text that trips the store's
// secret scanner. Every value is invented; no real credential is involved.
export const UNSAFE_TEXT = 'synthetic password=not-a-real-secret'

const jiraTime = day => `2026-${day}T09:00:00.000+0800`
const entry = (id, day, items) => ({ id: String(id), created: jiraTime(day), author: { accountId: 'synthetic-author' }, items })
const resolution = (fromString, toString) => ({ field: 'resolution', fieldId: 'resolution', fromString, toString })
const withChangelog = (sourcePackage, key, values) =>
  ({ ...sourcePackage, changelog: { ...sourcePackage.changelog, [key]: { values } } })

// BCVE-5's resolution change also edits its description, a field the
// customer source never requested.
export function unrequestedDescriptionPackage() {
  return withChangelog(firstCapturePackage(), 'BCVE-5', [entry(9051, '10-09', [resolution(null, 'Fixed'),
    { field: 'description', fieldId: 'description', fromString: 'Synthetic steps', toString: UNSAFE_TEXT }])])
}

// BCIN-6 is re-resolved with unsafe text in a requested field (resolution).
export function unsafeRequestedFieldPackage() {
  return withChangelog(firstCapturePackage(), 'BCIN-6',
    [entry(9061, '10-08', [resolution('Fixed', null)]), entry(9062, '10-12', [resolution(null, UNSAFE_TEXT)])])
}

const withUnsafeSummary = issue => ({ ...issue, fields: { ...issue.fields, summary: `Synthetic ${UNSAFE_TEXT}` } })

// FEAT-2's requested summary field is unsafe in the 26.10 search page itself.
export function unsafeFeatureSummaryPackage() {
  const original = firstCapturePackage()
  const search = original.search.map(query => query.jql !== featureJql('26.10') ? query : { ...query,
    pages: query.pages.map(page => ({ ...page, response: { ...page.response,
      issues: page.response.issues.map(issue => (issue.key === 'FEAT-2' ? withUnsafeSummary(issue) : issue)) } })) })
  return { ...original, search }
}
