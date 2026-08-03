import { adfToText } from '../../../../lib/jira/adf.mjs'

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
