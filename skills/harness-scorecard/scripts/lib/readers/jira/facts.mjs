// Raw Jira issue → the minimal stored fields (the only Jira data the ledger keeps). Pure.
// No summaries, descriptions, comments, user names or emails; custom user/customer fields are
// stored as "is it set" booleans only; the Regression option as a fixed value (regression.mjs). The TC ids a ticket names come from a separate text
// search and are merged in by key (index.mjs, tcIds.mjs).
import { KEY_RE } from './query.mjs'
import { regressionOf } from './regression.mjs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isInstant = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const name = (value) => (isObject(value) && typeof value.name === 'string' ? value.name : null)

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
      fixVersions: (fields.fixVersions ?? []).map(name).filter(Boolean),
      parent: typeof fields.parent?.key === 'string' ? fields.parent.key : null,
      links: linkKeys(fields),
      qaOwnerSet: isSet(fields, ids.qaOwner),
      affectedCustomersSet: isSet(fields, ids.affectedCustomers),
      regression: regressionOf(fields, ids.regression),
    },
  }
}
