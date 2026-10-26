import { toSearch } from './state.mjs'
import { handleJqlCopy, handleSourceFilter } from './no-progress/jql-export.mjs'

export const pinnedNoProgressQuery = (query, triage) =>
  ['no-progress', 'human-review'].includes(query.view) && triage.snapshot?.id && !query.snapshot
    ? { ...query, snapshot: triage.snapshot.id } : query

export const handleGroupClick = (event, _query, _navigate, dependencies = globalThis) =>
  handleJqlCopy(event, dependencies) || handleSourceFilter(event, dependencies)

export const handleGroupSearch = (event, query, navigate, { FormData } = globalThis) => {
  if (!event.target.matches('.np-search')) return false
  event.preventDefault()
  const q = new FormData(event.target).get('q')
  navigate(toSearch({ ...query, q, page: '' }))
  return true
}
