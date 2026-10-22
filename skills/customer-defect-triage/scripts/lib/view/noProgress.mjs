import { UNASSIGNED } from '../snapshot/schema.mjs'
export const noProgressLink = ({ snapshot, responsibleQe, q, page } = {}) => {
  const params = new URLSearchParams({ view: 'no-progress', snapshot })
  if (responsibleQe) params.set('responsibleQe', responsibleQe)
  if (q) params.set('q', q)
  if (page > 1) params.set('page', page)
  return `/?${params}`
}
const PAGE_SIZE = 25
const ownerOf = (row) => row.responsibleQe?.accountId ?? UNASSIGNED
const matches = (row, q) => `${row.issueKey} ${row.summary ?? ''}`.toLowerCase()
  .includes(String(q ?? '').trim().toLowerCase())
const pageOf = (value, pages) => Math.min(Math.max(Number.parseInt(value, 10) || 1, 1), pages)

export const buildNoProgressView = (snapshot, filters = {}) => {
  const owners = [...new Set(snapshot.rows.map(ownerOf))]
  const groups = owners.map((responsibleQe) => {
    const all = snapshot.rows.filter((row) => ownerOf(row) === responsibleQe)
    const matching = all.filter((row) => matches(row, filters.q))
    const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE))
    const page = pageOf(filters.page, pages)
    return { responsibleQe, displayName: all[0].responsibleQe?.displayName ?? 'QE not assigned',
      count: all.length, matchingCount: matching.length, oldestInactivityDays: all[0].inactivityDays,
      expanded: filters.responsibleQe === responsibleQe,
      page, pages, pageSize: PAGE_SIZE, rows: matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      href: noProgressLink({ snapshot: snapshot.id, responsibleQe, q: filters.q }) }
  }).toSorted((a, b) => Number(a.responsibleQe === UNASSIGNED) - Number(b.responsibleQe === UNASSIGNED)
    || a.displayName.localeCompare(b.displayName))
  const selected = groups.find((group) => group.responsibleQe === filters.responsibleQe)
  return { view: 'No progress ≥14 days', snapshot: { id: snapshot.id, asOf: snapshot.asOf,
    kind: snapshot.kind, sourceRevision: snapshot.sourceRevision }, freshness: snapshot.asOf,
    totalCount: snapshot.rows.length, matchingCount: groups.reduce((n, g) => n + g.matchingCount, 0),
    selectedOwnerUnavailable: Boolean(filters.responsibleQe && !selected),
    filters, groups, rows: selected?.rows ?? [],
    summaries: { 'No progress ≥14 days': { count: snapshot.rows.length } } }
}
