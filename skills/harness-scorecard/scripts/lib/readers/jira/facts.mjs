// Raw Jira issue → the minimal stored fields (the only Jira data the ledger keeps). Pure.
// Display fields (spec §4.8): the summary (trimmed, capped at 200 characters) and the assignee's
// display name. No descriptions, comments or emails; the QA Owner is kept as its account id and display
// name only (SPEC defect-verify-auto-mode B2: coverage per QA owner), other custom user/customer fields
// as "is it set" booleans only; the Regression option as a fixed value (regression.mjs). The TC ids a ticket names come from a separate text
// search and are merged in by key (index.mjs, tcIds.mjs).
import { qaOwnerOf } from './ownership.mjs'
import { KEY_RE } from './query.mjs'
import { regressionOf } from './regression.mjs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const name = (value) => (isObject(value) && typeof value.name === 'string' ? value.name : null)
export const fieldName = name

export const SUMMARY_MAX = 200
const capped = (text) => [...text].slice(0, SUMMARY_MAX).join('')

// Plain-string summary, trimmed and capped; null when absent, blank or not a string.
export const summaryText = (value) => (typeof value === 'string' && value.trim() !== '' ? capped(value.trim()) : null)

// The assignee's display name only; null when unassigned or nameless.
export const assigneeName = (value) =>
  isObject(value) && typeof value.displayName === 'string' && value.displayName.trim() !== '' ? value.displayName.trim() : null

// Jira last updated (SPEC-data-accuracy §4.6): optional, so a missing or bad value is null and
// never quarantines the row.
const instantOrNull = (value) => (isInstant(value) ? value : null)

export const versionNames = (versions) => (Array.isArray(versions) ? versions.map(name).filter(Boolean) : [])

const linkKeys = (fields) => {
  const linked = (fields.issuelinks ?? []).map((link) => (link?.inwardIssue ?? link?.outwardIssue)?.key)
  const parent = fields.parent?.key
  return [...new Set([...linked, parent].filter((key) => typeof key === 'string' && KEY_RE.test(key)))].sort()
}

const isSet = (fields, id) => {
  if (!id) return null
  const value = fields[id]
  return value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)
}

const problem = (issue) => {
  if (!isObject(issue) || typeof issue.key !== 'string' || !KEY_RE.test(issue.key)) return 'BAD_KEY'
  const { fields } = issue
  if (!isObject(fields) || !('created' in fields)) return 'MISSING_FIELDS'
  if (!isInstant(fields.created)) return 'BAD_CREATED'
  if (!Array.isArray(fields.labels) || !fields.labels.every((l) => typeof l === 'string')) return 'BAD_LABELS'
  if (fields.issuelinks !== undefined && !Array.isArray(fields.issuelinks)) return 'BAD_LINKS'
  if (fields.resolutiondate && !isInstant(fields.resolutiondate)) return 'BAD_RESOLUTIONDATE'
  return null
}

export const storedFields = (issue, ids) => {
  const reason = problem(issue)
  if (reason) return { ok: false, key: typeof issue?.key === 'string' ? issue.key : null, reason }
  const { key, fields } = issue
  return {
    ok: true,
    stored: {
      key,
      project: key.split('-')[0],
      issuetype: name(fields.issuetype),
      status: name(fields.status),
      statusCategory: fields.status?.statusCategory?.key ?? null,
      resolution: name(fields.resolution),
      resolutiondate: fields.resolutiondate ?? null,
      created: fields.created,
      labels: [...fields.labels].sort(),
      fixVersions: versionNames(fields.fixVersions),
      parent: typeof fields.parent?.key === 'string' ? fields.parent.key : null,
      links: linkKeys(fields),
      qaOwnerSet: isSet(fields, ids.qaOwner),
      qaOwner: qaOwnerOf(fields, ids.qaOwner),
      affectedCustomersSet: isSet(fields, ids.affectedCustomers),
      regression: regressionOf(fields, ids.regression),
      summary: summaryText(fields.summary),
      assignee: assigneeName(fields.assignee),
      updated: instantOrNull(fields.updated),
    },
  }
}
