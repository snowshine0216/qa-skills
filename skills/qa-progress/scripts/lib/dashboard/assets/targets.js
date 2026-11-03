{
const { html } = globalThis.qaCalendarJsonDisplay
const element = id => document.getElementById(id)
function history(target) {
  return (target.history ?? []).map(event => `<li>Revision ${html(event.revision)} · ${html(event.effectiveDate ?? target.effectiveDate)} · ${html(event.value)} · ${html(event.reason)}</li>`).join('')
}
function render(data, document) {
  const panel = element('targets-range')
  if (!panel) return
  const records = data.targetRecords ?? []
  const current = records.filter(target => target.metricId === 'rtt-outcomes' && target.unit === 'qualifying issues' &&
    target.effectiveDate <= data.range.startDate).at(-1)
  panel.innerHTML = `<header><p class="eyebrow">EFFECTIVE-DATED TARGETS</p><h2>Metric targets</h2><p>Targets apply from their effective date; unset segments have no judgment.</p></header>
    <div class="target-segments">${(data.targets ?? []).map(segment => `<span>${html(segment.metricId)} / ${html(segment.unit)} · ${html(segment.start)} → ${html(segment.end)} · ${html(segment.target ?? 'unset')}</span>`).join('') || '<span>No target revisions cover this view.</span>'}</div>
    <form id="target-form" class="target-form"><label>Metric<input name="metricId" value="${html(current?.metricId ?? 'rtt-outcomes')}" required></label><label>Unit<input name="unit" value="${html(current?.unit ?? 'qualifying issues')}" required></label><label>Effective date<input name="effectiveDate" type="date" value="${html(data.range.startDate)}" required></label><label>Target value<input name="value" type="number" min="0" step="any" value="${html(current?.value ?? '')}" required></label><label>Reason<textarea name="reason" required></textarea></label><button type="submit">Save target</button><output id="target-status" role="status"></output></form>
    <details><summary>Target revision history</summary><ul>${records.map(target => history(target)).join('') || '<li>No saved target history.</li>'}</ul></details>`
  let pending = null
  element('target-form').addEventListener('submit', async event => {
    event.preventDefault()
    const form = event.currentTarget, fields = Object.fromEntries(new FormData(form))
    const existing = records.find(target => target.metricId === fields.metricId && target.unit === fields.unit &&
      target.effectiveDate === fields.effectiveDate)
    const draft = { ...fields, value: Number(fields.value), expectedRevision: existing?.revision ?? 0, reason: fields.reason }
    const signature = JSON.stringify(draft)
    const body = pending?.signature === signature
      ? pending.body
      : { ...draft, mutationId: `target-${crypto.randomUUID()}` }
    pending = { signature, body }
    const status = element('target-status'); status.textContent = 'Saving…'
    try {
      const response = await fetch('/api/targets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'SAVE_UNAVAILABLE')
      status.textContent = `Saved revision ${result.revision}.`
      pending = null
      document.dispatchEvent(new CustomEvent('qa-target-saved'))
    } catch (error) { status.textContent = `Save failed: ${error.message}.` }
  })
}
globalThis.qaTargetsView = { render }
}
