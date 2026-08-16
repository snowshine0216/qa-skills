import { JOURNAL_VIEW, TITLE } from './constants.mjs'
import { issueUrl } from './url.mjs'

const FORBIDDEN = /^(body|email|emailAddress|commentBody|token|password|secret|authorization|description)$/i

const sanitize = (value) => {
  if (Array.isArray(value)) return value.map(sanitize)
  if (!value || typeof value !== 'object') return value
  return Object.freeze(Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !FORBIDDEN.test(key))
      .map(([key, item]) => [key, sanitize(item)]),
  ))
}

const matches = (entry, filters = {}) => {
  if (filters.issue && !String(entry.issueKey ?? '').includes(filters.issue)) return false
  if (filters.eventType && entry.eventType !== filters.eventType) return false
  if (filters.operator && entry.recordedOperator?.accountId !== filters.operator) return false
  const at = Date.parse(entry.at)
  if (filters.timeFrom && !(at >= Date.parse(filters.timeFrom))) return false
  if (filters.timeTo && !(at <= Date.parse(filters.timeTo))) return false
  return true
}

const toEntry = (event, jiraBaseUrl) => Object.freeze({
  eventId: event.eventId,
  issueKey: event.issueKey,
  eventType: event.eventType,
  recordedOperator: event.recordedOperator ?? null,
  assignmentReason: event.assignmentReason ?? null,
  assignmentNote: event.assignmentNote ?? null,
  at: event.at,
  links: Object.freeze({
    issueUrl: event.issueKey ? issueUrl(jiraBaseUrl, event.issueKey) : null,
    commandId: event.commandId ?? null,
    receiptIds: Object.freeze([...(event.receiptIds ?? [])]),
    proposalDecisionId: event.proposalDecisionId ?? null,
    deliveryIds: Object.freeze([...(event.deliveryIds ?? [])]),
    recoveryCommandId: event.recoveryCommandId ?? null,
  }),
})

export const parseJournalQuery = (params) => Object.freeze({
  issue: params.get('issue') || undefined,
  eventType: params.get('eventType') || undefined,
  operator: params.get('operator') || undefined,
  timeFrom: params.get('timeFrom') || undefined,
  timeTo: params.get('timeTo') || undefined,
})

export const buildJournalViewModel = ({ projection, filters = {} } = {}) => {
  const source = Array.isArray(projection?.journal) ? projection.journal : []
  const events = source.map((event) => sanitize(event)).filter((event) => matches(event, filters))
  return Object.freeze({
    title: TITLE,
    view: JOURNAL_VIEW,
    filters: Object.freeze({ ...filters }),
    entries: Object.freeze(events.map((event) => toEntry(event, projection?.jiraBaseUrl))),
  })
}
