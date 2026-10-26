import { renderNoProgressGroups } from '../no-progress-groups.mjs'
import { applyNoProgressSearch, restoreSearchFocus, searchFocusOf } from './search.mjs'
import { toSearch } from '../state.mjs'

export const prepareNoProgressHost = (document, app, view) => {
  const focus = searchFocusOf(document)
  const active = view === 'no-progress'
  document.documentElement.classList.toggle('np-page', active)
  document.body.classList.toggle('np-page', active)
  app.classList.toggle('np-app', active)
  const menuOpen = document.querySelector('.np-menu')?.open
  return () => {
    if (menuOpen && document.querySelector('.np-menu')) document.querySelector('.np-menu').open = true
    restoreSearchFocus(document, focus)
  }
}
export const handleNoProgressInput = (event, query, { document, history }) => {
  if (query.view !== 'no-progress' || event.type !== 'input' || event.target.id !== 'np-search') return null
  const next = { ...query, q: event.target.value, page: '' }
  history.replaceState({}, '', toSearch(next))
  applyNoProgressSearch(document, next.q)
  return next
}
export const focusNoProgressSearch = (event, document) => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
  const input = document.getElementById('np-search')
  if (!input) return
  event.preventDefault()
  input.focus()
}

export const renderNoProgressMain = (main, triage, query, document) => {
  main.innerHTML = renderNoProgressGroups(triage, query)
  applyNoProgressSearch(document, query.q)
}
