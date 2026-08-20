// Pure: parse `playwright-cli list` Browsers rows. Names drop the trailing colon.
// Status is `open` or `closed`. Browser-server attach rows are not sessions.

const SESSION_ROW = /^- ([A-Za-z0-9_-]+):\s*$/
const STATUS_ROW = /^\s+- status:\s+(open|closed)\s*$/

export function parseSessionList(stdout) {
  return parseBrowserRows(browsersSection(String(stdout ?? '')))
}

export function sessionIsOpen(rows, name) {
  return (rows ?? []).some((row) => row.name === name && row.status === 'open')
}

function browsersSection(text) {
  const heading = text.search(/^### Browsers\b/m)
  if (heading < 0) return ''
  const afterHeading = dropFirstLine(text.slice(heading))
  const nextHeading = afterHeading.search(/^### /m)
  return nextHeading < 0 ? afterHeading : afterHeading.slice(0, nextHeading)
}

function dropFirstLine(text) {
  const nl = text.indexOf('\n')
  return nl < 0 ? '' : text.slice(nl + 1)
}

function parseBrowserRows(section) {
  return section.split('\n').reduce(accumulateRow, [])
}

function accumulateRow(rows, line) {
  const session = line.match(SESSION_ROW)
  if (session) return [...rows, { name: session[1], status: 'closed' }]
  const status = line.match(STATUS_ROW)
  if (!status || rows.length === 0) return rows
  const last = rows[rows.length - 1]
  return [...rows.slice(0, -1), { ...last, status: status[1] }]
}
