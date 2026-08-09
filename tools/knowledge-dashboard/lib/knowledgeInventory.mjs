import { artifactFileName } from './artifactFileName.mjs'

const STATUS = Object.freeze({
  approved: 'published',
  published: 'published',
  reviewed: 'published',
  candidate: 'needs-review',
  staged: 'needs-review',
  draft: 'draft',
  'needs-update': 'draft',
  rejected: 'rejected',
  current: 'current',
})

const VISIBLE_STATUS = Object.freeze({
  draft: 'draft', 'needs-review': 'needs-review', 'needs-process': 'needs-process',
  'changes-requested': 'changes-requested', processed: 'processed', published: 'published',
  approved: 'published', reviewed: 'published', rejected: 'rejected',
  candidate: 'needs-review', staged: 'needs-review', 'needs-update': 'draft', current: 'current',
})

export const APPROVED_VISIBLE_STATUSES = Object.freeze([
  'draft', 'needs-review', 'needs-process', 'changes-requested', 'published', 'processed', 'rejected',
])
export const isApprovedVisibleStatus = value => APPROVED_VISIBLE_STATUSES.includes(value)
export const visibleStatus = record => {
  const status = record?.status
  if (status == null || (typeof status === 'string' && !status.trim())) return 'draft'
  return VISIBLE_STATUS[status] ?? status
}
export const isRetrievalEligible = record => Boolean(record) && record.category !== 'system'
  && ['published', 'draft'].includes(visibleStatus(record))

const categoryFor = record => {
  if (record.kind === 'system-file') return 'system'
  if (record.kind === 'golden-dataset') return 'golden'
  const path = record.path?.replaceAll('_', '-') ?? ''
  if (path.startsWith('cross-functional/')) return 'cross-functional'
  if (path.startsWith('operational/')) return 'operational'
  return 'domain'
}

const normalizedStatus = record => typeof record.status === 'string' && !record.status.trim()
  ? 'draft'
  : STATUS[record.status] ?? record.status ?? 'draft'

const normalizeRecord = record => {
  const category = categoryFor(record)
  const status = normalizedStatus(record)
  const governable = status === 'draft' || record.kind === 'staging-proposal' || record.kind === 'golden-dataset'
  return Object.freeze({
    ...record,
    title: record.title ?? record.artifact_id,
    file_name: artifactFileName(record),
    source: record.source ?? record.source_id ?? 'Repository',
    tags: Object.freeze([...(record.tags ?? [])]),
    category,
    status,
    searchable: category !== 'system' && ['published', 'draft'].includes(status),
    governable,
    feedback_allowed: true,
  })
}

export const normalizeInventory = records => Object.freeze(records.map(normalizeRecord))

export const inventoryCounts = records => records.reduce((counts, record) => ({
  ...counts,
  operator: counts.operator + Number(record.category !== 'system'),
  needsReview: counts.needsReview + Number(record.status === 'needs-review'),
  draft: counts.draft + Number(record.status === 'draft'),
  processed: counts.processed + Number(record.status === 'processed'),
  rejected: counts.rejected + Number(record.status === 'rejected'),
  system: counts.system + Number(record.category === 'system'),
}), { operator: 0, needsReview: 0, draft: 0, processed: 0, rejected: 0, system: 0 })

export const visibleStatusCounts = records => records.reduce((counts, record) => {
  const status = visibleStatus(record)
  return { ...counts, [status]: (counts[status] ?? 0) + 1 }
}, { draft: 0, 'needs-review': 0, 'needs-process': 0, 'changes-requested': 0, published: 0, processed: 0, rejected: 0 })

const searchableText = item => [item.file_name, item.title, item.source, item.artifact_id, item.source_path, item.path, ...item.tags]
  .filter(Boolean).join(' ').toLocaleLowerCase()

const compareRecent = (left, right) => String(right.updated_at ?? '').localeCompare(String(left.updated_at ?? ''))
const compareFileName = (left, right) => left.file_name.localeCompare(right.file_name) || left.artifact_id.localeCompare(right.artifact_id)
const compareStatus = (left, right) => left.status.localeCompare(right.status) || compareFileName(left, right)

const sortItems = (items, sort) => [...items].sort(sort === 'title' ? compareFileName : sort === 'status' ? compareStatus : compareRecent)

export const selectInventory = (records, state) => {
  const query = state.query.trim().toLocaleLowerCase()
  const visible = records.filter(item => (
    (state.includeSystem || item.category !== 'system')
    && (state.status === 'all' || item.status === state.status)
    && (state.type === 'all' || item.category === state.type)
    && (!query || searchableText(item).includes(query))
  ))
  const systems = sortItems(visible.filter(item => item.category === 'system'), 'title')
  const operators = sortItems(visible.filter(item => item.category !== 'system'), state.sort)
  const items = state.includeSystem ? [...systems, ...operators] : operators
  const selectedArtifactId = items.some(item => item.artifact_id === state.selectedArtifactId)
    ? state.selectedArtifactId
    : null
  return Object.freeze({ items: Object.freeze(items), selectedArtifactId })
}
