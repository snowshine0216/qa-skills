import { toSearch } from './state.mjs'

export const pinnedNoProgressQuery = (query, triage) =>
  ['no-progress', 'human-review'].includes(query.view) && triage.snapshot?.id && !query.snapshot
    ? { ...query, snapshot: triage.snapshot.id } : query

export const handleGroupClick = (event, query, navigate) => {
  const group = event.target.closest('[data-group-owner]')
  if (!group) return false
  const identity = group.dataset.ownerIdentity
  Promise.resolve(navigate(toSearch({ ...query, responsibleQe: group.dataset.groupOwner, page: '' })))
    .then(() => document.querySelector(`[data-owner-identity="${CSS.escape(identity)}"]`)?.focus({ preventScroll: true }))
  return true
}

export const handleGroupSearch = (event, query, navigate) => {
  if (!event.target.matches('.np-search')) return false
  event.preventDefault()
  const q = new FormData(event.target).get('q')
  navigate(toSearch({ ...query, q, page: '' }))
  return true
}
