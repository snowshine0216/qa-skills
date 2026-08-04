import { badge, empty, escapeHtml } from './renderShared.js'

const labels = Object.freeze({
  'artifact.previewed': 'Artifact opened', 'review.change-requested': 'Changes requested', 'review.change-request.retracted': 'Request retracted',
  'review.approved': 'Artifact approved', 'review.rejected': 'Artifact rejected', 'sync.started': 'Sync started', 'sync.completed': 'Sync completed',
  'evaluation.queued': 'Evaluation queued', 'evaluation.started': 'Evaluation started', 'evaluation.completed': 'Evaluation completed', 'retrieval.feedback': 'Retrieval feedback',
})
const eventRow = event => `<article class="activity-event" data-event-type="${escapeHtml(event.type)}"><div class="activity-mark" aria-hidden="true"></div><div><div class="title-row"><strong>${escapeHtml(labels[event.type] ?? event.type)}</strong><time>${escapeHtml(event.created_at)}</time></div><p>${escapeHtml(event.summary)}</p><div class="activity-meta"><code>${escapeHtml(event.artifact_id ?? event.run_id ?? '')}</code>${event.application_state ? badge(event.application_state) : ''}<span>${escapeHtml(event.actor)}</span></div>${event.reason ? `<blockquote>${escapeHtml(event.reason)}</blockquote>` : ''}</div></article>`

export const activity = state => {
  const types = [...new Set(state.journey.map(event => event.type))].toSorted()
  const query = state.activityQuery.toLowerCase()
  const events = state.journey.filter(event => (!state.activityType || event.type === state.activityType) && (!query || JSON.stringify(event).toLowerCase().includes(query)))
  return `<section class="activity-page"><div class="title-row"><div><p class="eyebrow">APPEND-ONLY · HASH-CHAIN VALIDATED</p><h1>Activity</h1><p>Review, sync, evaluation, and retrieval feedback evidence in one chronological stream. Retractions remain visible.</p></div>${badge(`${events.length}/${state.journey.length} events`)}</div><div class="activity-controls"><label>Event type<select id="activity-type"><option value="">All events</option>${types.map(type => `<option value="${escapeHtml(type)}" ${state.activityType === type ? 'selected' : ''}>${escapeHtml(labels[type] ?? type)}</option>`).join('')}</select></label><label>Search Activity<input id="activity-query" value="${escapeHtml(state.activityQuery)}"></label></div><div class="activity-stream">${events.length ? events.map(eventRow).join('') : empty('No Activity events match this view.')}</div></section>`
}
