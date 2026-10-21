import { openAssignDialog } from './assign-actions.mjs'

export const openAssign = ({ issueKey, triage, drafts, operator }) => {
  const row = triage.rows.find((item) => item.issueKey === issueKey)
  openAssignDialog({
    dialog: document.getElementById('assign-dialog'),
    row,
    draft: drafts[issueKey] ?? {},
    operator: operator,
    roster: triage.roster,
  })
}

export const openLatestStatus = (trigger) => {
  const dialog = document.getElementById('latest-status-dialog')
  const body = dialog?.querySelector('[data-latest-status-body]')
  if (!dialog || !body) return
  body.textContent = trigger.getAttribute('data-latest-status') ?? ''
  dialog.showModal()
}

export const bindAppEvents = (app, handlers) => {
  for (const [event, handler] of Object.entries(handlers)) app.addEventListener(event, handler)
}
