import { changelogProgressEvents } from './progress.mjs'

const names = { project: 'project', issuetype: 'issuetype', 'Issue Type': 'issuetype',
  status: 'status', resolution: 'resolution', labels: 'labels' }
const fieldOf = (item, catalog) => item.fieldId ?? names[item.field]
  ?? Object.values(catalog).find(field => field.catalogName === item.field)?.fieldId

const valueOf = (item, side, field, fields, catalog, observed) => {
  const value = item[`${side}String`] ?? item[side] ?? null
  if (value && typeof value === 'object') return value
  if (field === 'labels') return value ? String(value).split(/[ ,]+/).filter(Boolean) : []
  if (field === 'project') return (item[side] && item[side] === observed.project?.id)
    || [observed.project?.key, observed.project?.name].includes(value) ? observed.project : { key: value }
  if (field === 'status') return { id: item[side], name: value,
    statusCategory: item[`${side}StatusCategory`] ?? fields.status?.statusCategory }
  if (field === catalog.release.fieldId) return value ? { name: value } : null
  if (field === catalog.executiveEscalation.fieldId) return value ? { value } : null
  if (field === 'resolution' || field === 'issuetype') return value ? { name: value } : null
  if (fields[field] && Object.hasOwn(fields[field], 'value')) return value ? { value } : null
  if (fields[field] && Object.hasOwn(fields[field], 'name')) return value ? { name: value } : null
  return value
}

const historicalStatus = (history, side, fields, observed) => {
  const status = history.items?.find(item => item.field === 'status' || item.fieldId === 'status')
  if (!status) return fields
  const resolution = history.items.find(item => item.field === 'resolution' || item.fieldId === 'resolution')
  const known = (observed.status?.id && status[side] === observed.status.id)
    || (observed.status?.name && status[`${side}String`] === observed.status.name)
  const category = status[`${side}StatusCategory`] ?? (known ? observed.status.statusCategory
    : resolution ? { key: fields.resolution ? 'done' : 'new' } : fields.status?.statusCategory)
  return { ...fields, status: { ...fields.status, statusCategory: category } }
}

const applyHistory = (fields, history, side, catalog, observed) => {
  const next = (history.items ?? []).reduce((result, item) => {
    const field = fieldOf(item, catalog)
    if (!field) return result
    return { ...result, [field]: valueOf(item, side, field, result, catalog, observed) }
  }, fields)
  return historicalStatus(history, side, next, observed)
}

const commentsAt = (comments, at) => comments.filter(comment => Date.parse(comment.created) <= Date.parse(at))
const snapshot = (bundle, fields, comments, at, membershipAt) => ({ at,
  inTriage: membershipAt({ ...bundle, issue: { ...bundle.issue, fields }, comments: commentsAt(comments, at) }, at) })

// Rewind the retained Jira changes, then replay them with comment-author membership
// at each source timestamp. Never use the scheduler/fetch time as an entry event.
export const hydratedSourceHistory = ({ bundle, catalog, membershipAt }) => {
  const histories = [...(bundle.changelog ?? [])].filter(h => Number.isFinite(Date.parse(h.created)))
    .sort((a, b) => Date.parse(a.created) - Date.parse(b.created))
  const comments = bundle.comments ?? []
  const initial = histories.toReversed().reduce((fields, history) =>
    applyHistory(fields, history, 'from', catalog, bundle.issue.fields), bundle.issue.fields)
  const timeline = [...histories.map(history => ({ at: history.created, history })),
    ...comments.map(comment => ({ at: comment.created }))]
    .filter(item => Number.isFinite(Date.parse(item.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const first = { ...snapshot(bundle, initial, comments, bundle.issue.fields.created, membershipAt),
    issueKey: bundle.issue.key, createdAt: bundle.issue.fields.created }
  const replay = timeline.reduce(({ fields, events }, item) => {
    const next = item.history ? applyHistory(fields, item.history, 'to', catalog, bundle.issue.fields) : fields
    return { fields: next, events: [...events, snapshot(bundle, next, comments, item.at, membershipAt)] }
  }, { fields: initial, events: [first] })
  return [...replay.events, ...changelogProgressEvents(histories)]
}
