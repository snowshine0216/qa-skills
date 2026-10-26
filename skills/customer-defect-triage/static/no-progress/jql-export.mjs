import { escape } from '../render-shell.mjs'
import { copyJql } from './clipboard.mjs'

export const jqlExportHtml = (value, id, label) => {
  const exported = value ?? { count: 0, jql: '', jiraUrl: null }
  const enabled = exported.count > 0 && Boolean(exported.jql)
  return `<div class="np-export" data-jql-export role="group" aria-label="${escape(label)} JQL">
    <p class="meta">${escape(label)} · ${escape(exported.count)} matching issues</p>
    <div class="np-export-actions"><button type="button" data-copy-jql${enabled ? '' : ' disabled'}>Copy JQL</button>
      ${enabled && exported.jiraUrl ? `<a href="${escape(exported.jiraUrl)}" target="_blank" rel="noopener noreferrer">Open in Jira</a>` : '<button type="button" disabled>Open in Jira</button>'}</div>
    ${enabled ? `<details><summary>Show JQL</summary><label class="sr-only" for="${id}">${escape(label)} JQL</label><textarea id="${id}" readonly rows="3" spellcheck="false">${escape(exported.jql)}</textarea></details>` : ''}
    <p class="meta np-copy-status" role="status" data-copy-status></p>
  </div>`
}

export const handleJqlCopy = (event, { document, navigator } = globalThis) => {
  const button = event.target.closest('[data-copy-jql]')
  if (!button) return false
  event.preventDefault()
  if (button.disabled) return true
  const container = button.closest('[data-jql-export]')
  const text = container?.querySelector('textarea')?.value
  if (!text) return true
  const status = container.querySelector('[data-copy-status]')
  status.textContent = 'Copying JQL…'
  copyJql(text, { document, navigator }).then((copied) => {
    status.textContent = copied ? 'JQL copied.' : 'Copy unavailable. Select the query in Show JQL to copy it.'
    if (!copied) container.querySelector('details').open = true
  })
  return true
}
