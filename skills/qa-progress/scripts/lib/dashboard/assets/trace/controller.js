'use strict'
{
// M3: open a Trace → read it once from the server; copy buttons put a query on the clipboard; the filter applies.
const { html } = globalThis.qaCalendarJsonDisplay

async function readJson(path) {
  const response = await fetch(path)
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Trace unavailable: ${body?.error ?? 'error'} (HTTP ${response.status}).`)
  return body
}
async function fill(slot, path, render) {
  if (!slot) return
  try { slot.innerHTML = render(await readJson(path)) }
  catch (error) { slot.innerHTML = `<p class="trace-warning">${html(error.message)}</p>` }
}

function openRecord(details) {
  const { eventId, sourceId, recordId } = details.dataset
  const view = globalThis.qaRecordTrace
  return Promise.all([
    eventId && sourceId ? fill(details.querySelector('[data-trace-slot="jira"]'),
      `/api/record-trace?eventId=${encodeURIComponent(eventId)}&sourceId=${encodeURIComponent(sourceId)}`, view.jiraHtml) : null,
    recordId ? fill(details.querySelector('[data-trace-slot="record"]'), `/api/record-identities/v1-${encodeURIComponent(recordId)}`, view.recordHtml) : null])
}
const openSource = details => fill(details.querySelector('[data-trace-slot="source"]'),
  `/api/source-trace?attemptId=${encodeURIComponent(details.dataset.attemptId)}&sourceKey=${encodeURIComponent(details.dataset.sourceKey)}`,
  globalThis.qaSourceTrace.html)

function toggled(event) {
  const details = event.target
  if (!details.open || details.dataset.loaded) return
  if (details.matches?.('details.record-trace')) { details.dataset.loaded = 'true'; void openRecord(details) }
  if (details.matches?.('details.source-trace')) { details.dataset.loaded = 'true'; void openSource(details) }
}

async function copy(button) {
  try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = 'Copied' }
  catch { button.textContent = 'Copy failed — select the query text instead' }
}

document.addEventListener('toggle', toggled, true)
document.addEventListener('click', event => { const button = event.target.closest?.('button[data-copy]'); if (button) void copy(button) })
document.addEventListener('change', event => {
  if (event.target.id === 'evidence-filter') globalThis.qaEvidenceFilter?.apply(document, event.target.value)
})
}
