// Frozen Jira read pages for the customer and feature inventories. Only the
// true external boundary (Jira HTTP) is replaced; every value is synthetic.
export const CUSTOMER_JQL = 'project IN (BCFR, BCED, BCDA, BCVE, BCIN) AND issuetype = Defect AND cf[10355] IS NOT EMPTY ORDER BY id ASC'
export const featureJql = release =>
  `issuetype = Feature AND cf[10520] = "5c6689ca27daf22edc5dc5be" AND cf[10422] = "${release}" ORDER BY id ASC`
export const PERSONAL_ACCOUNT = '5c6689ca27daf22edc5dc5be'
const OTHER_ACCOUNT = '5c00000000000000000000aa'

const jiraTime = day => `2026-${day}T09:00:00.000+0800`

export function defect(id, key, { created, resolved = null, updated = created }) {
  return { id: String(id), key, fields: {
    created: jiraTime(created), resolutiondate: resolved && jiraTime(resolved), updated: jiraTime(updated),
    resolution: resolved ? { name: 'Fixed' } : null, project: { key: key.split('-')[0] },
    issuetype: { name: 'Defect' }, customfield_10355: [{ value: 'Synthetic Customer' }] } }
}

export function feature(id, key, release, owner = PERSONAL_ACCOUNT) {
  return { id: String(id), key, fields: { summary: `Synthetic feature ${key}`, issuetype: { name: 'Feature' },
    customfield_10520: { accountId: owner }, customfield_10422: [{ id: `300${release.replace('.', '')}`, name: release }] } }
}

const historyEntry = (id, day, items) => ({ id: String(id), created: jiraTime(day),
  author: { accountId: 'synthetic-author' }, items })
const resolutionItem = (fromString, toString) => ({ field: 'resolution', fieldId: 'resolution', fromString, toString })

export const histories = {
  'BCFR-3': [historyEntry(9031, '10-04', [{ field: 'labels', fieldId: 'labels', fromString: '', toString: 'triaged' }])],
  'BCDA-4': [historyEntry(9041, '10-06', [{ field: 'Fix Version', fieldId: 'fixVersions', fromString: null, toString: '26.11' }])],
  'BCVE-5': [historyEntry(9051, '10-09', [resolutionItem(null, 'Fixed')])],
  'BCIN-6': [historyEntry(9061, '10-08', [resolutionItem('Fixed', null)]), historyEntry(9062, '10-12', [resolutionItem(null, 'Fixed')])],
  'BCFR-8': [historyEntry(9081, '10-07', [{ field: 'Fix Version', fieldId: 'fixVersions', fromString: null, toString: '26.12' }])],
  'BCED-2': [historyEntry(9021, '10-14', [{ field: 'Affected Customers', fieldId: 'customfield_10355', fromString: 'Synthetic Customer', toString: null }])],
  'FEAT-1': [], 'FEAT-2': [], 'FEAT-3': [],
  'FEAT-4': [historyEntry(9401, '10-14', [{ field: 'QA Owner', fieldId: 'customfield_10520', from: PERSONAL_ACCOUNT, to: OTHER_ACCOUNT }])],
}

const customerFirstPage = [defect(10001, 'BCIN-1', { created: '10-05' }), defect(10002, 'BCED-2', { created: '09-20' }),
  defect(10003, 'BCFR-3', { created: '08-01', resolved: '09-01', updated: '10-04' }),
  defect(10004, 'BCDA-4', { created: '08-02', resolved: '09-02', updated: '10-06' })]
const customerSecondPage = [defect(10005, 'BCVE-5', { created: '09-10', resolved: '10-09', updated: '10-09' }),
  defect(10006, 'BCIN-6', { created: '07-01', resolved: '10-12', updated: '10-12' }),
  defect(10007, 'BCIN-7', { created: '06-01', resolved: '07-01', updated: '09-01' }),
  defect(10008, 'BCFR-8', { created: '07-02', resolved: '08-02', updated: '10-07' })]

const page = (issues, nextPageToken) => ({ token: null, response: { issues, ...(nextPageToken ? { nextPageToken } : {}) } })
const pagesOf = (first, second) => [{ ...page(first, 'page-2') }, { ...page(second), token: 'page-2' }]
const changelog = (overrides = {}) => Object.fromEntries(Object.entries({ ...histories, ...overrides })
  .map(([key, value]) => [key, Array.isArray(value) ? { values: value } : value]))

const featureSearches = owners => [
  { jql: featureJql('26.10'), pages: [page([feature(20001, 'FEAT-1', '26.10'), feature(20002, 'FEAT-2', '26.10')])] },
  { jql: featureJql('26.11'), pages: [page([feature(20003, 'FEAT-3', '26.11'), ...owners])] },
  { jql: featureJql('26.12'), pages: [page([])] }]

export function firstCapturePackage() {
  return { schema: 'qa-progress-source-package/v1', search: [
    { jql: CUSTOMER_JQL, pages: pagesOf(customerFirstPage, customerSecondPage) },
    ...featureSearches([feature(20004, 'FEAT-4', '26.11')])], changelog: changelog({ 'FEAT-4': [] }) }
}

// Day two: BCED-2 lost its customer marker, BCIN-9 is new, BCDA-4 history is
// denied and FEAT-4 moved to another QA owner.
export function secondCapturePackage() {
  const firstPage = [defect(10001, 'BCIN-1', { created: '10-05' }), customerFirstPage[2], customerFirstPage[3]]
  const secondPage = [...customerSecondPage, defect(10009, 'BCIN-9', { created: '10-14' })]
  return { schema: 'qa-progress-source-package/v1', search: [
    { jql: CUSTOMER_JQL, pages: pagesOf(firstPage, secondPage) }, ...featureSearches([])],
  changelog: changelog({ 'BCDA-4': { error: { status: 403 } } }) }
}

export function failedSecondPagePackage() {
  const original = firstCapturePackage()
  const [customer, ...features] = original.search
  return { ...original, search: [{ ...customer, pages: [customer.pages[0], { token: 'page-2', error: { status: 500 } }] }, ...features] }
}

export function changedHistoryPackage() {
  const original = firstCapturePackage()
  const rewritten = [{ ...histories['BCVE-5'][0], items: [resolutionItem(null, 'Done')] }]
  return { ...original, changelog: { ...original.changelog, 'BCVE-5': { values: rewritten } } }
}

const withCustomerPages = (sourcePackage, rewrite) => {
  const [customer, ...features] = sourcePackage.search
  return { ...sourcePackage, search: [{ ...customer, pages: rewrite(customer.pages) }, ...features] }
}

// Jira's nextPageToken is opaque and rotates on every request while the data
// stays the same; this replays the first capture under a given token.
export function rotatedTokenPackage(token) {
  return withCustomerPages(firstCapturePackage(), ([first, second]) =>
    [{ ...first, response: { ...first.response, nextPageToken: token } }, { ...second, token }])
}

// The customer search's first page gains a response field: same issues and
// changelogs, so the events replay but the receipt's page digest changes.
export function changedCustomerPagePackage() {
  return withCustomerPages(firstCapturePackage(), ([first, second]) =>
    [{ ...first, response: { ...first.response, warningMessages: ['Synthetic warning'] } }, second])
}
