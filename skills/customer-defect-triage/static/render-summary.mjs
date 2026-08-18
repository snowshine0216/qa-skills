import { escape } from './render-shell.mjs'
import { formatWhen } from './state.mjs'

const card = (title, body) => `<article class="metric"><h2>${escape(title)}</h2>${body}</article>`

const ratio = (value) => {
  if (!value || value.denominator === 0 || value.value == null) {
    return '<p data-correctness="pending">Pending</p>'
  }
  return `<p>${escape(`${value.numerator} / ${value.denominator}`)}</p>`
}

const matrixRow = (row) => `<tr>
  <th scope="row">${escape(row.displayName ?? row.accountId)}</th>
  <td>${escape(row.aiProposed)}</td>
  <td>${escape(row.decided)}</td>
  <td>${escape(row.correct)}</td>
  <td>${escape(row.incorrect)}</td>
  <td>${escape(row.humanProcessed)}</td>
  <td>${escape(row.progressUpdates)}</td>
</tr>`

export const renderSummary = (summary, extras = {}) => `
  <section class="summary-head">
    <h2>End-of-day summary</h2>
    <p>${escape(summary.window?.label ?? '00:00–18:00 Asia/Shanghai')}</p>
    <form class="filters" aria-label="Summary date">
      <label>Day
        <select name="date" aria-label="Summary day">
          ${(extras.dates ?? [summary.window?.date].filter(Boolean)).map((date) =>
    `<option value="${escape(date)}" ${date === (extras.date || summary.window?.date) ? 'selected' : ''}>${escape(date)}</option>`).join('')}
        </select>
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
  <section class="matrix" aria-label="QE matrix">
    <table>
      <caption>QE proposal and processing matrix</caption>
      <thead><tr><th>QE</th><th>AI proposed</th><th>Correctness decided</th><th>Correct</th><th>Incorrect</th><th>Human processed</th><th>Progress updates</th></tr></thead>
      <tbody>${(summary.matrix?.rows ?? []).map(matrixRow).join('')}</tbody>
    </table>
    <p>Pending correctness ${escape(summary.matrix?.pendingCorrectness ?? 0)} · Multi-QE ${escape(summary.matrix?.multiQe ?? 0)} · Unresolved ${escape(summary.matrix?.unresolved ?? 0)}</p>
  </section>
  <section class="movements" aria-label="Ticket movement">
    <table>
      <caption>Ticket movement</caption>
      <thead><tr><th>Issue</th><th>Movement</th><th>Recorded operator</th><th>Assignee</th><th>Time</th></tr></thead>
      <tbody>
        ${(summary.movements ?? []).map((item) => `<tr>
          <td>${escape(item.issueKey)}</td>
          <td>${escape(item.movementType ?? item.source)}</td>
          <td>${escape(item.recordedOperator?.displayName ?? item.source ?? '')}</td>
          <td>${escape(item.currentAssignee?.displayName ?? '')}</td>
          <td>${escape(formatWhen(item.at))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </section>
`
