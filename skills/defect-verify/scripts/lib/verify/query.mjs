// Pure helpers for the defect-verify Ready For Validation queue.
import { consumptionQueueJql } from '../../../../../lib/qa-owners/consumption.mjs'

export const QUEUE_JQL =
  'type = Defect AND (assignee = currentUser() OR reporter = currentUser() )AND status = "Ready For Validation" ORDER BY updatedDate ASC'

// auto-mode A4: `list` covers the consumption QA owners (QA Owner or assignee on the roster);
// `list --mine` keeps the currentUser queue (QUEUE_JQL).
export const queueJql = ({ mine = false } = {}) => (mine ? QUEUE_JQL : consumptionQueueJql())

const ORDER_BY = /\s+order\s+by\s+/i

// search-jira.sh wraps the JQL in a project scope, so ORDER BY must be split
// off first and applied in code (see sortByUpdatedAsc).
export const splitOrderBy = (jql) => {
  const m = ORDER_BY.exec(jql)
  if (!m) return { where: jql.trim(), orderBy: '' }
  return {
    where: jql.slice(0, m.index).trim(),
    orderBy: jql.slice(m.index + m[0].length).trim(),
  }
}

const updatedMs = (issue) => Date.parse(issue.fields?.updated ?? '') || 0

export const sortByUpdatedAsc = (issues) =>
  [...issues].sort((a, b) => updatedMs(a) - updatedMs(b))

const VERIFY_LABEL = /^ai-verify-/
export const NOT_TESTABLE_LABEL = 'ai-verify-not-testable'

// V3.4: a not-testable defect is terminal, so neither queue lists it again. Filtered after the fetch, because
// search-jira.sh scopes the JQL itself.
export const withoutNotTestable = (issues) => issues.filter((i) => !(i.fields?.labels ?? []).includes(NOT_TESTABLE_LABEL))

export const summarizeIssue = (issue) => {
  const labels = issue.fields?.labels ?? []
  return {
    key: issue.key,
    summary: issue.fields?.summary ?? '',
    status: issue.fields?.status?.name ?? '',
    priority: issue.fields?.priority?.name ?? '',
    updated: issue.fields?.updated ?? '',
    labels,
    priorVerify: labels.filter((l) => VERIFY_LABEL.test(l)),
  }
}
