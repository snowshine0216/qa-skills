import { toSearch } from './state.mjs'
import { handleJqlCopy } from './no-progress/jql-export.mjs'

export const pinnedNoProgressQuery = (query, triage) =>
  ['no-progress', 'human-review'].includes(query.view) && triage.snapshot?.id && !query.snapshot
    ? { ...query, snapshot: triage.snapshot.id } : query

export const handleGroupClick = (event, query, navigate) => {
  if (handleJqlCopy(event)) return true
  const group = event.target.closest('[data-group-owner]')
  if (!group) return false
  const identity = group.dataset.ownerIdentity
  const selection = query.groupBy === 'processor'
    ? { processorQe: group.dataset.groupOwner, responsibleQe: '' }
    : { responsibleQe: group.dataset.groupOwner, processorQe: '' }
  Promise.resolve(navigate(toSearch({ ...query, ...selection, page: '' })))
    .then(() => [...document.querySelectorAll('[data-owner-identity]')]
      .find((node) => node.dataset.ownerIdentity === identity)?.focus({ preventScroll: true }))
  return true
}

export const handleGroupSearch = (event, query, navigate) => {
  if (!event.target.matches('.np-search')) return false
  event.preventDefault()
  const q = new FormData(event.target).get('q')
  navigate(toSearch({ ...query, q, page: '' }))
  return true
}
