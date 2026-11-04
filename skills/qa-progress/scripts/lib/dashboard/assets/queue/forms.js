'use strict'
{
// M4: the two inline queue forms (Confirm a merged PR, Set a target) and the save request each one sends.
const { html } = globalThis.qaCalendarJsonDisplay
const KINDS = [['ai-fix', 'AI fix'], ['new-automation', 'New automation'], ['other', 'Other']]
const count = value => Number.isSafeInteger(value) && value >= 0 ? String(value) : ''
const data = (name, value) => ` data-${name}="${html(value)}"`

function confirmHtml(action) {
  const shown = action.suggested ?? {}
  const kind = KINDS.some(([value]) => value === shown.kind) ? shown.kind : ''
  const options = [['', 'Choose…'], ...KINDS].map(([value, label]) => `<option value="${value}"${value === kind ? ' selected' : ''}>${label}</option>`).join('')
  return `<form class="queue-form queue-confirm"${data('pr-record-id', action.recordId)}${data('repository', action.repository)}${data('number', action.number)}${data('facts-digest', action.factsDigest)}${data('expected-revision', action.expectedRevision ?? 0)}>
    <label>Kind of change<select name="kind" required>${options}</select></label>
    <label class="queue-check"><input type="checkbox" name="humanAssisted"${shown.humanAssisted ? ' checked' : ''}> Human assisted</label>
    <label>TCs fixed<input type="number" name="tcsFixedCount" min="0" step="1" required value="${count(shown.tcsFixedCount)}"></label>
    <label>TCs not fixed<input type="number" name="tcsNotFixedCount" min="0" step="1" required value="${count(shown.tcsNotFixedCount)}"></label>
    <button type="submit">Save confirmation</button><output class="queue-form-status" role="status"></output></form>`
}

function targetHtml(action) {
  return `<form class="queue-form queue-target"${data('metric-id', action.metricId)}${data('unit', action.unit)}>
    <label>Target value <span class="muted">(${html(action.unit)})</span><input type="number" name="value" min="0" step="any" required></label>
    <label>Effective from<input type="date" name="effectiveDate" required value="${html(action.effectiveDate ?? '')}"></label>
    <label>Reason<input name="reason" required placeholder="Why this target?"></label>
    <button type="submit">Save target</button><output class="queue-form-status" role="status"></output></form>`
}

const integer = value => value === '' ? null : Number(value)
function confirmPayload(form) {
  const set = form.dataset, field = form.elements
  return { recordId: set.prRecordId, repository: set.repository, number: Number(set.number), factsDigest: set.factsDigest,
    expectedRevision: Number(set.expectedRevision), value: { kind: field.kind.value, humanAssisted: field.humanAssisted.checked,
      tcsFixedCount: integer(field.tcsFixedCount.value), tcsNotFixedCount: integer(field.tcsNotFixedCount.value) } }
}
function targetPayload(form) {
  const field = form.elements
  return { metricId: form.dataset.metricId, unit: form.dataset.unit, effectiveDate: field.effectiveDate.value,
    value: Number(field.value.value), reason: field.reason.value, expectedRevision: 0 }
}

globalThis.qaQueueForms = { confirmHtml, targetHtml, confirmPayload, targetPayload }
}
