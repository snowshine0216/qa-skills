import { buildJqlExport } from './jqlExport.mjs'
import { groupDefinitions, rowsForGroup, selectedGroupId } from './noProgressGroups.mjs'

export const noProgressLink = ({ snapshot, groupBy, responsibleQe, processorQe, q, page } = {}) => {
  const params = new URLSearchParams({ view: 'no-progress' })
  if (snapshot) params.set('snapshot', snapshot)
  if (groupBy === 'processor') {
    params.set('groupBy', 'processor')
    if (processorQe) params.set('processorQe', processorQe)
  } else if (responsibleQe) params.set('responsibleQe', responsibleQe)
  if (q) params.set('q', q)
  if (page > 1) params.set('page', page)
  return `/?${params}`
}
const PAGE_SIZE = 25
const matches = (row, q) => `${row.issueKey} ${row.summary ?? ''}`.toLowerCase()
  .includes(String(q ?? '').trim().toLowerCase())
const pageOf = (value, pages) => Math.min(Math.max(Number.parseInt(value, 10) || 1, 1), pages)

const buildGroup = (definition, snapshot, filters, groupBy) => {
  const all = rowsForGroup(snapshot.rows, groupBy, definition.groupId)
  const matching = all.filter((row) => matches(row, filters.q))
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE))
  const page = pageOf(filters.page, pages)
  return { ...definition, count: all.length, matchingCount: matching.length,
    oldestInactivityDays: all[0].inactivityDays,
    expanded: selectedGroupId(filters, groupBy) === definition.groupId,
    page, pages, pageSize: PAGE_SIZE, rows: matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    jqlExport: buildJqlExport(matching),
    href: noProgressLink({ snapshot: snapshot.id, groupBy, ...definition, q: filters.q }) }
}

export const buildNoProgressView = (snapshot, filters = {}) => {
  const groupBy = filters.groupBy === 'processor' ? 'processor' : 'assignee'
  const processorEvidenceAvailable = snapshot.rows.every((row) => Array.isArray(row.labelProcessors))
  const definitions = groupBy === 'processor' && !processorEvidenceAvailable
    ? [] : groupDefinitions(snapshot.rows, groupBy)
  const groups = definitions.map((definition) => buildGroup(definition, snapshot, filters, groupBy))
  const selected = groups.find((group) => group.expanded)
  const matching = snapshot.rows.filter((row, index, rows) => matches(row, filters.q)
    && rows.findIndex((item) => item.issueKey === row.issueKey) === index)
  const jqlExport = buildJqlExport(matching)
  return { view: 'No progress ≥14 days', snapshot: { id: snapshot.id, asOf: snapshot.asOf,
    kind: snapshot.kind, sourceRevision: snapshot.sourceRevision }, freshness: snapshot.asOf,
    groupBy, processorEvidenceAvailable, jqlExport,
    latestSnapshotHref: noProgressLink({ groupBy, q: filters.q }),
    totalCount: new Set(snapshot.rows.map((row) => row.issueKey)).size, matchingCount: jqlExport.count,
    selectedOwnerUnavailable: Boolean(selectedGroupId(filters, groupBy) && !selected),
    filters, groups, allMatchingRows: matching, rows: selected?.rows ?? [],
    summaries: { 'No progress ≥14 days': { count: snapshot.rows.length } } }
}
