// Test helper: the rows of the rendered "Summary by classification" table (`<table class="sum">`,
// headers Class · Job · Test IDs · Hand check · Action · Notes) as { tc, class, job, build }.
// A row without a Class cell sits under the row-spanned Class cell above it; a job-level row
// (Test IDs `—`) is `JOB:<job>`; a job without a build (no `#N`) has build null.
const unescape = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
const plain = (html) => unescape(html.replace(/<[^>]+>/g, '')).trim()
const CELLS = 6

const cellsOf = (tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => plain(m[1]))

const jobOf = (text) => {
  const match = /^(\S+) #(\d+)$/.exec(text)
  return match ? { job: match[1], build: Number(match[2]) } : { job: text, build: null }
}

const classOf = (text) => text.replace(/ \(.*\)$/, '')

const entriesOf = (cls, cells) => {
  const [jobText, ids] = cells.slice(cells.length - (CELLS - 1))
  const { job, build } = jobOf(jobText)
  const tcs = ids === '—' ? [`JOB:${job}`] : ids.split(', ')
  return tcs.map((tc) => ({ tc, class: cls, job, build }))
}

export const summaryTableRows = (html) => {
  const table = /<table class="sum">([\s\S]*?)<\/table>/.exec(html)?.[1] ?? ''
  const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => cellsOf(m[1])).filter((cells) => cells.length > 0)
  return rows.reduce((acc, cells) => {
    const cls = cells.length === CELLS ? classOf(cells[0]) : acc.cls
    return { cls, entries: [...acc.entries, ...entriesOf(cls, cells)] }
  }, { cls: null, entries: [] }).entries
}

const PILLS = Object.freeze([['Overall', 'overall'], ['Passed', 'passed'], ['Failed', 'failed'], ['Unstable', 'unstable'], ['Not assessed', 'notAssessed']])

/** The count pills at the top of the page, keyed like summary.counts. */
export const countPills = (html) => Object.fromEntries(PILLS.map(([label, key]) => {
  const match = new RegExp(`<div class="pill">${label} <b>(\\d+)</b>`).exec(html)
  return [key, match ? Number(match[1]) : null]
}))
