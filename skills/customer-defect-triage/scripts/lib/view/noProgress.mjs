import { buildJqlExport } from './jqlExport.mjs'
import { buildNoProgressSourceFilter } from './noProgressSource.mjs'
import { groupDefinitions, rowsForGroup, legacyOwnerGroups } from './noProgressGroups.mjs'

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
const matches = (row, q) => `${row.issueKey} ${row.summary ?? ''}`.toLowerCase()
  .includes(String(q ?? '').trim().toLowerCase())
const uniqueRows = (rows) => rows.filter((row, index) => rows.findIndex((item) => item.issueKey === row.issueKey) === index)

const buildGroup = (definition, snapshot, filters, source) => {
  const all = rowsForGroup(uniqueRows(snapshot.rows), 'processor', definition.groupId)
  const matching = all.filter((row) => matches(row, filters.q))
  return { ...definition, count: all.length, matchingCount: matching.length,
    oldestInactivityDays: all[0]?.inactivityDays ?? null,
    expanded: true, page: 1, pages: 1, pageSize: all.length, rows: matching,
    jqlExport: buildJqlExport(matching), sourceFilter: buildNoProgressSourceFilter(snapshot, definition, source),
    href: noProgressLink({ snapshot: snapshot.id, groupBy: 'processor', ...definition, q: filters.q }) }
}

export const buildNoProgressView = (snapshot, filters = {}, source = {}) => {
  const retained = uniqueRows(snapshot.rows)
  const definitions = groupDefinitions(retained)
  const groups = definitions.map((definition) => buildGroup(definition, snapshot, filters, source))
  const matching = retained.filter((row) => matches(row, filters.q))
  return { view: 'No progress ≥14 days', snapshot: { id: snapshot.id, asOf: snapshot.asOf,
    kind: snapshot.kind, sourceRevision: snapshot.sourceRevision }, freshness: snapshot.asOf,
    groupBy: 'processor', processorEvidenceAvailable: retained.every((row) => Array.isArray(row.labelProcessors)),
    jqlExport: buildJqlExport(matching), sourceFilter: buildNoProgressSourceFilter(snapshot, null, source),
    latestSnapshotHref: noProgressLink({ groupBy: 'processor', q: filters.q }),
    totalCount: retained.length, matchingCount: matching.length,
    membershipCount: groups.reduce((total, group) => total + group.matchingCount, 0),
    namedQeCount: groups.filter((group) => !['unknown', 'unlabelled'].includes(group.groupId)).length,
    unlabelledCount: groups.find((group) => group.groupId === 'unlabelled')?.count ?? 0,
    unknownCount: groups.find((group) => group.groupId === 'unknown')?.count ?? 0,
    selectedOwnerUnavailable: false, filters, qeSections: groups,
    groups: filters.groupBy === 'processor' ? groups : legacyOwnerGroups(retained), allMatchingRows: matching, rows: matching,
    summaries: { 'No progress ≥14 days': { count: retained.length } } }
}
