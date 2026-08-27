import { escape, optionHtml } from './render-shell.mjs'
import { formatWhen } from './state.mjs'

const card = (title, body) => `<article class="metric"><h2>${escape(title)}</h2>${body}</article>`

const ratio = (value) => {
  if (!value || value.denominator === 0 || value.value == null) {
    return '<p data-correctness="pending">Pending</p>'
  }
  return `<p>${escape(`${value.numerator} / ${value.denominator}`)}</p>`
}

const pct = (value) => (value == null ? '—' : `${Math.round(value * 100)}%`)

const cells = (values) => values.map((value) => `<td>${escape(value ?? '—')}</td>`).join('')

const processingRow = (row) => `<tr>
  <th scope="row">${escape(row.processor?.displayName ?? row.processor?.accountId)}</th>
  ${cells([row.issueKey, row.summary, row.shortReview])}
  <td>${escape(formatWhen(row.firstProcessedAt))}</td>
  <td>${escape(formatWhen(row.lastProcessedAt))}</td>
</tr>`

const proposalRow = (row) => `<tr>
  ${cells([
    row.issueKey,
    row.proposed?.displayName ?? row.proposed?.accountId,
    pct(row.confidence),
    row.why,
    row.disposition,
    row.vsProcessedBy,
    row.vsAssignTo,
  ])}
</tr>`

const grid = (className, title, caption, headers, rows, renderRow) => `
  <section class="${className}" aria-label="${escape(title)}">
    <h2>${escape(title)}</h2>
    <table>
      <caption>${escape(caption)}</caption>
      <thead><tr>${headers.map((header) => `<th>${escape(header)}</th>`).join('')}</tr></thead>
      <tbody>${(rows ?? []).map(renderRow).join('')}</tbody>
    </table>
  </section>`

const dateOptions = (summary, extras) => {
  const selected = extras.date || ''
  const listed = extras.dates ?? [summary.window?.date].filter(Boolean)
  return [
    optionHtml('', 'All days in span', selected === ''),
    ...listed.map((date) => optionHtml(date, date, date === selected)),
  ].join('')
}

const quarterOptionsHtml = (summary, extras) =>
  (summary.quarters ?? extras.quarters ?? []).map((item) =>
    optionHtml(item.value, item.label, item.value === (extras.quarter || summary.window?.quarter))).join('')

export const renderSummary = (summary, extras = {}) => `
  <section class="summary-head">
    <h2>End-of-day summary</h2>
    <p>${escape(summary.window?.label ?? '00:00–18:00 Asia/Shanghai')}</p>
    <form class="filters" aria-label="Summary date">
      <label>Quarter
        <select name="quarter" aria-label="Summary quarter">${quarterOptionsHtml(summary, extras)}</select>
      </label>
      <label>Day
        <select name="date" aria-label="Summary day">${dateOptions(summary, extras)}</select>
      </label>
    </form>
  </section>
  <section class="metrics" aria-label="Movement cards">
    ${card('Tickets assigned', `<p>${escape(summary.cards?.ticketsAssigned?.tickets ?? 0)} tickets · ${escape(summary.cards?.ticketsAssigned?.actions ?? 0)} assignment actions</p>`)}
    ${card('Meaningful progress', `<p>${escape(summary.cards?.meaningfulProgress?.count ?? 0)}</p>`)}
    ${card('AI proposals correct', ratio(summary.cards?.proposalCorrectness))}
    ${card('Tickets processed by humans', `<p>${escape(summary.cards?.humanProcessed?.count ?? 0)}</p>`)}
    ${card('QE processing', `<p>${escape(summary.cards?.qeProcessing?.processed ?? 0)} processed · ${escape(summary.cards?.qeProcessing?.unresolved ?? 0)} unresolved</p>`)}
    ${card('Entered / left triage', `<p>${escape(summary.cards?.membership?.entered ?? 0)} / ${escape(summary.cards?.membership?.exited ?? 0)}</p>`)}
    ${card('Moved out of source projects', `<p>${escape(summary.cards?.movedOut?.count ?? 0)}</p><p>${escape((summary.cards?.movedOut?.issueKeys ?? []).join(', ') || '—')}</p>`)}
    ${card('Moved and QE-processed', `<p>${escape(summary.cards?.movedProcessed?.count ?? 0)}</p><p>${escape((summary.cards?.movedProcessed?.issueKeys ?? []).join(', ') || '—')}</p>`)}
  </section>
  <section class="carry">
    <h2>Carried forward since prior summary</h2>
    <p>${escape(summary.carriedForward?.count ?? 0)} actions</p>
  </section>
  ${grid(
    'processing-grid',
    'QE processing',
    'QE processing',
    ['Processor', 'Issue', 'Summary', 'Short review', 'First', 'Last'],
    summary.processingGrid,
    processingRow,
  )}
  ${grid(
    'proposal-grid',
    'AI proposal',
    'AI proposal',
    ['Issue', 'Proposed', 'Conf.', 'Why', 'Disposition', 'vs processedBy', 'vs Assign-to'],
    summary.proposalGrid,
    proposalRow,
  )}
`
