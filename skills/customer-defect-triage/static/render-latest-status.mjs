import { escape } from './render-shell.mjs'

const trimmedLatestStatus = (value) => String(value ?? '').trim()

export const latestStatusHtml = (row) => {
  const text = trimmedLatestStatus(row.latestStatus)
  if (!text) return '<span data-field="latest-status"></span>'
  return `<span data-field="latest-status"><button type="button" class="text-link" data-action="latest-status" data-latest-status="${escape(text)}">Latest status</button></span>`
}

export const latestStatusDialogHtml = () =>
  `<dialog id="latest-status-dialog" class="status-modal">
    <h2>Latest status</h2>
    <p data-latest-status-body></p>
    <form method="dialog"><button type="submit" data-action="close-latest-status">Close</button></form>
  </dialog>`
