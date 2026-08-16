import { escape } from './render-shell.mjs'
import { assignmentReasonCopy, formatWhen } from './state.mjs'

const entryHtml = (entry) => {
  const reason = assignmentReasonCopy(entry)
  return `
  <article class="journal-entry" data-event="${escape(entry.eventId)}">
    <h3>${escape(entry.issueKey ?? '—')} · ${escape(entry.eventType ?? '')}</h3>
    <p>Recorded operator: ${escape(entry.recordedOperator?.displayName ?? '—')}</p>
    ${reason ? `<p data-field="assignment-reason">${escape(reason)}</p>` : ''}
    <p>${escape(formatWhen(entry.at))}</p>
    <p>Command ${escape(entry.links?.commandId ?? '—')}</p>
  </article>
`
}

export const renderJournal = ({ journal, filters }) => `
  <section class="journal-head">
    <h2>Audit journal</h2>
  </section>
  <form class="filters" aria-label="Journal filters">
    <label>Issue <input name="issue" aria-label="Issue" value="${escape(filters.issue ?? '')}"></label>
    <label>Event type <input name="eventType" aria-label="Event type" value="${escape(filters.eventType ?? '')}"></label>
    <label>Recorded operator <input name="operator" aria-label="Journal recorded operator" value="${escape(filters.operator ?? '')}"></label>
    <label>From <input name="timeFrom" type="datetime-local" aria-label="From" value="${escape(filters.timeFrom ?? '')}"></label>
    <label>To <input name="timeTo" type="datetime-local" aria-label="To" value="${escape(filters.timeTo ?? '')}"></label>
  </form>
  <section class="journal-list">
    ${(journal.entries ?? []).map(entryHtml).join('') || '<p class="empty">No journal entries.</p>'}
  </section>
`
