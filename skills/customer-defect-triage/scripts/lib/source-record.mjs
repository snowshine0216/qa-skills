import { adfToText } from '../../../../lib/jira/adf.mjs'
import { createHash } from 'node:crypto'

const identity = (user) => user ? {
  accountId: user.accountId ?? null,
  displayName: user.displayName ?? null,
} : null

const namedEntity = (value) => value ? {
  id: value.id ?? null,
  name: value.name ?? value.value ?? null,
} : null

const textValue = (value) => {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join('\n')
  if (value.type || Array.isArray(value.content)) return adfToText(value)
  return String(value.value ?? value.name ?? '')
}

const normalizeStatus = (status) => status ? {
  id: status.id ?? null,
  name: status.name ?? null,
  categoryId: status.statusCategory?.id ?? null,
  categoryKey: status.statusCategory?.key ?? null,
  categoryName: status.statusCategory?.name ?? null,
} : null

const normalizeComment = (comment) => ({
  id: comment.id,
  author: identity(comment.author),
  created: comment.created ?? null,
  updated: comment.updated ?? null,
  bodyText: adfToText(comment.body),
})

const normalizeChangeItem = (item) => ({
  field: item.field ?? null,
  fieldId: item.fieldId ?? null,
  from: item.from ?? null,
  fromString: item.fromString ?? null,
  to: item.to ?? null,
  toString: item.toString ?? null,
})

const normalizeHistory = (history) => ({
  id: history.id,
  author: identity(history.author),
  created: history.created ?? null,
  items: (history.items ?? []).map(normalizeChangeItem),
})

const normalizeFields = (fields, fieldIds) => ({
  summary: fields.summary ?? '',
  descriptionText: adfToText(fields.description),
  environmentText: adfToText(fields.environment),
  affectedCustomersText: textValue(fields[fieldIds.affectedCustomers]),
  latestStatusText: textValue(fields[fieldIds.latestStatus]),
  release: namedEntity(fields[fieldIds.release]),
  assignee: identity(fields.assignee),
  reporter: identity(fields.reporter),
  status: normalizeStatus(fields.status),
  resolution: namedEntity(fields.resolution),
  priority: namedEntity(fields.priority),
  project: fields.project ? {
    id: fields.project.id ?? null,
    key: fields.project.key ?? null,
    name: fields.project.name ?? null,
  } : null,
  issueType: namedEntity(fields.issuetype),
  created: fields.created ?? null,
  updated: fields.updated ?? null,
  resolutionDate: fields.resolutiondate ?? null,
})

export const normalizeSourceRecord = ({ issue, comments = [], changelog = [], fieldIds }) => ({
  schemaVersion: 1,
  issueKey: issue.key,
  sourceRevision: issue.fields.updated,
  sourceUrl: issue.self ?? null,
  fields: normalizeFields(issue.fields, fieldIds),
  comments: comments.map(normalizeComment),
  changelog: changelog.map(normalizeHistory),
})

const v2Identity = (user) => user ? {
  accountId: user.accountId ?? null,
  accountType: user.accountType ?? null,
} : null

const v2Entity = (value, keys) => value ? Object.fromEntries(keys.map((key) => [key, value[key] ?? null])) : null

const v2Status = (status) => status ? {
  id: status.id ?? null,
  name: status.name ?? null,
  statusCategory: v2Entity(status.statusCategory, ['id', 'key', 'name']),
} : null

const v2Fields = (fields, catalog) => ({
  project: fields.project ? v2Entity(fields.project, ['id', 'key', 'name', 'projectTypeKey']) : null,
  assignee: v2Identity(fields.assignee),
  status: v2Status(fields.status),
  release: v2Entity(fields[catalog.release.fieldId], ['id', 'name', 'released', 'archived']),
  priority: v2Entity(fields.priority, ['id', 'name']),
  issueType: v2Entity(fields.issuetype, ['id', 'name']),
  affectedCustomersPresent: fields[catalog.affectedCustomers.fieldId] != null,
  latestStatusPresent: fields[catalog.latestStatus.fieldId] != null,
  caseStatusCandidate: v2Entity(fields[catalog.caseStatusCandidate.fieldId], ['id', 'value']),
  created: fields.created ?? null,
  updated: fields.updated ?? null,
  resolutionDate: fields.resolutiondate ?? null,
})

const v2Comment = (comment) => ({
  id: comment.id ?? null,
  author: v2Identity(comment.author),
  created: comment.created ?? null,
  updated: comment.updated ?? null,
})

const v2History = (history) => ({
  id: history.id ?? null,
  author: v2Identity(history.author),
  created: history.created ?? null,
  items: (history.items ?? []).map((item) => ({ field: item.field ?? null, fieldId: item.fieldId ?? null })),
})

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) =>
    `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

const checksum = (record) => createHash('sha256').update(canonicalJson(record)).digest('hex')

const requiredCatalogFields = Object.freeze(['affectedCustomers', 'latestStatus', 'release', 'executiveEscalation', 'caseStatusCandidate'])

const assertV2SourceShape = ({ issue, catalog }) => {
  const fields = issue?.fields
  const validCatalog = requiredCatalogFields.every((name) => typeof catalog?.[name]?.fieldId === 'string' && catalog[name].fieldId)
  const validIssue = typeof issue?.key === 'string' && typeof fields?.project?.key === 'string' &&
    typeof fields?.issuetype?.name === 'string' && typeof fields?.status?.statusCategory?.key === 'string' &&
    validCatalog && requiredCatalogFields.every((name) => Object.hasOwn(fields, catalog[name].fieldId))
  if (!validIssue) throw new Error('v2 source record requires stable field IDs and Jira status shapes')
}

export const normalizeSourceRecordV2 = ({ issue, comments = [], changelog = [], catalog, policy }) => {
  assertV2SourceShape({ issue, catalog })
  const record = {
    schemaVersion: 'customer-defect-triage/source-record/v2',
    issueKey: issue.key,
    sourceRevision: issue.fields.updated ?? null,
    sourcePolicyVersion: policy.sourcePolicyVersion,
    redactionProfileVersion: policy.redactionProfileVersion,
    fields: v2Fields(issue.fields, catalog),
    comments: comments.map(v2Comment),
    changelog: changelog.map(v2History),
  }
  return { ...record, checksum: checksum(record) }
}
