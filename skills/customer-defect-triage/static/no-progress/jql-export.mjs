import { escape, safeUrl } from './format.mjs'
import { copyJql } from './clipboard.mjs'

export const exportActions = (value, id, { root = false } = {}) => {
  const enabled = Boolean(value?.jql)
  const url = enabled && safeUrl(value.jiraUrl)
  return `<div class="${root ? 'root-actions' : 'section-tools'}">
    <button type="button" class="action primary" data-copy-jql aria-controls="${id}"${enabled ? '' : ' disabled'}>${root ? 'Copy all JQL' : 'Copy JQL'}</button>
    ${url ? `<a class="action" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${root ? 'Open all in Jira' : 'Open in Jira'} ↗</a>`
    : '<button type="button" class="action" disabled>Open in Jira unavailable</button>'}
    <button type="button" class="action show-query" data-show-query aria-expanded="false" aria-controls="${id}">Source filter</button></div>`
}
export const queryPanel = (value, id) => `<div class="query-panel" id="${id}" hidden>
  <label for="${id}-text">Read-only Jira source filter · search text above does not change this query</label>
  ${value?.jql ? `<textarea id="${id}-text" readonly spellcheck="false">${escape(value.jql)}</textarea>` : ''}
  ${value?.reason ? `<p class="query-reason">${escape(value.reason)}</p>` : ''}</div>
  <p class="np-copy-status" role="status" data-copy-status></p>`

export const handleSourceFilter = (event, { document } = globalThis) => {
  const button = event.target.closest('[data-show-query]')
  if (!button) return false
  event.preventDefault()
  const panel = document.getElementById(button.getAttribute('aria-controls'))
  panel.hidden = !panel.hidden
  button.setAttribute('aria-expanded', String(!panel.hidden))
  return true
}
export const handleJqlCopy = (event, dependencies = globalThis) => {
  const button = event.target.closest('[data-copy-jql]')
  if (!button) return false
  event.preventDefault()
  if (button.disabled) return true
  const container = button.closest('[data-jql-export]')
  const textarea = container?.querySelector('textarea')
  if (!textarea?.value) return true
  const status = container.querySelector('[data-copy-status]')
  status.textContent = 'Copying JQL…'
  copyJql(textarea.value, dependencies).then((copied) => {
    status.textContent = copied ? 'JQL copied.' : 'Copy unavailable. Select the source filter to copy it manually.'
    button.textContent = copied ? 'Copied' : 'Copy failed'
    if (copied) return
    const panel = textarea.closest('.query-panel')
    if (panel) panel.hidden = false
    const toggle = container.querySelector('[data-show-query]')
    toggle?.setAttribute('aria-expanded', 'true')
    const details = textarea.closest('details')
    if (details) details.open = true
  })
  return true
}
