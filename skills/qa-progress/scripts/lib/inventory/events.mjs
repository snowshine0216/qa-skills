import { JIRA_SITE, SITE_SLUG } from '../sources/definitions.mjs'
import { normalizedInstant } from './time.mjs'

// Immutable changelog events keep requested source content only. Customer names in the
// Affected Customers field are reduced to presence flags.
const SENSITIVE_FIELD_IDS = ['customfield_10355']
const present = value => value !== null && value !== undefined && value !== ''
// Jira items carry a 'toString' key, so inherited Object members must never leak in.
const own = (item, key) => (Object.hasOwn(item, key) ? item[key] : null)

function sanitizedItem(item) {
  const base = { field: item.field ?? null, fieldId: item.fieldId ?? null }
  if (SENSITIVE_FIELD_IDS.includes(item.fieldId)) {
    return { ...base, fromPresent: present(own(item, 'from')) || present(own(item, 'fromString')),
      toPresent: present(own(item, 'to')) || present(own(item, 'toString')) }
  }
  return { ...base, from: own(item, 'from'), fromString: own(item, 'fromString'), to: own(item, 'to'), toString: own(item, 'toString') }
}

export const eventSourceKey = (issueId, historyId) => `jira:${SITE_SLUG}:issue:${issueId}:changelog:${historyId}`

const sourceEvent = (history, entry, items) => ({
  sourceKey: eventSourceKey(history.issueId, entry.id),
  payload: { schema: 'qa-progress/v1', type: 'source-event', source: 'jira-changelog', site: JIRA_SITE,
    issueId: history.issueId, issueKey: history.key, historyId: String(entry.id), eventTime: normalizedInstant(entry.created),
    authorAccountId: entry.author?.accountId ?? null, items: items.map(sanitizedItem) } })

// Collect only the fields the source requested (#986 R02): changelog items for
// any other field (description, comments, fix versions) are dropped, and an
// entry that touched no requested field yields no event.
export const sourceEventsOf = (history, fieldsRequested) => history.entries
  .map(entry => ({ entry, items: (entry.items ?? []).filter(item => fieldsRequested.includes(item.fieldId)) }))
  .filter(({ items }) => items.length > 0)
  .map(({ entry, items }) => sourceEvent(history, entry, items))
