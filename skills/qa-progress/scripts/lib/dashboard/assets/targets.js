{
const { panelHtml } = globalThis.qaTargetsPanel
const state = globalThis.qaTargetsState, api = globalThis.qaTargetsApi
let latestPrefill = 0

const metricCatalog = data => (data.areas ?? []).filter(area => area.metricId)
  .map(({ metricId, name, unit }) => ({ metricId, name, unit }))
const selectionOf = (form) => ({ metricId: form.elements.metricId.value, effectiveDate: form.elements.effectiveDate.value })
const exactRevision = (records, { metricId, effectiveDate }) =>
  records.find(target => target.metricId === metricId && target.effectiveDate === effectiveDate)?.revision ?? 0

function showNotice(document, notice) {
  document.getElementById('target-status').textContent = notice?.text ?? ''
  const actions = document.getElementById('target-conflict')
  actions.innerHTML = notice?.current === undefined ? '' :
    '<button type="button" data-target-action="reload">Reload current value</button><button type="button" data-target-action="reapply">Reapply my value</button>'
}

function applyPrefill(form, key, target) {
  const draft = state.draft(key)
  if (draft?.value !== undefined) return
  form.elements.value.value = target ? String(target.value) : ''
}

async function prefill(ctx, form) {
  const selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  const token = ++latestPrefill, label = ctx.document.getElementById('target-applicable')
  try {
    const target = await api.applicable(selection.metricId, selection.effectiveDate)
    if (token !== latestPrefill) return
    if (target?.effectiveDate === selection.effectiveDate) state.setRevision(key, target.revision)
    else state.setRevision(key, 0)
    applyPrefill(form, key, target)
    label.textContent = target ? `Applies from ${target.effectiveDate} · revision ${target.revision}` : 'No target applies on this date.'
  } catch {
    if (token === latestPrefill) label.textContent = 'Current target unavailable; the value starts empty.'
  }
}

function showSelection(ctx, form) {
  const selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  const draft = state.draft(key)
  form.elements.unit.value = ctx.catalog.find(entry => entry.metricId === selection.metricId)?.unit ?? ''
  form.elements.value.value = draft?.value ?? ''
  form.elements.reason.value = draft?.reason ?? ''
  showNotice(ctx.document, state.notice())
  return prefill(ctx, form)
}

function requestBody(ctx, form) {
  const selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  const fields = { ...selection, unit: form.elements.unit.value, value: Number(form.elements.value.value), reason: form.elements.reason.value }
  const signature = JSON.stringify(fields), pending = state.pending(key)
  if (pending?.signature === signature) return { key, signature, body: pending.body }
  const expectedRevision = state.revision(key) ?? exactRevision(ctx.records, selection)
  return { key, signature, body: { ...fields, expectedRevision, mutationId: `target-${globalThis.crypto.randomUUID()}` } }
}

function conflictNotice(key, result) {
  state.setRevision(key, result.current?.revision ?? 0)
  const current = result.current ?? null
  const text = current ? `Conflict: current revision ${current.revision} has value ${current.value}.` : 'Conflict: no saved revision exists yet.'
  return { text, current }
}

function failureNotice(key, response) {
  if (response.status === 409 && response.result.error === 'STALE_REVISION') {
    state.clearPending(key)
    return conflictNotice(key, response.result)
  }
  if (response.status >= 400 && response.status < 500) state.clearPending(key)
  return { text: `Save failed: ${response.result.error ?? 'SAVE_UNAVAILABLE'}.` }
}

async function submit(ctx, form) {
  if (form.elements.value.value === '') return showNotice(ctx.document, { text: 'Enter a target value; zero is a value.' })
  const { key, signature, body } = requestBody(ctx, form)
  state.saveDraft(key, { value: form.elements.value.value, reason: form.elements.reason.value })
  state.setPending(key, { signature, body })
  showNotice(ctx.document, { text: 'Saving…' })
  let notice
  try {
    const response = await api.save(body)
    if (response.ok) {
      state.acknowledge(key, response.result.revision)
      state.setNotice({ text: `Saved revision ${response.result.revision}.` })
      ctx.document.dispatchEvent(new ctx.document.defaultView.CustomEvent('qa-target-saved'))
      return
    }
    notice = failureNotice(key, response)
  } catch { notice = { text: 'Save failed: SAVE_UNAVAILABLE. Retry keeps the same mutation.' } }
  state.setNotice(notice)
  showNotice(ctx.document, notice)
}

function resolveConflict(ctx, form, action) {
  const notice = state.notice(), selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  if (action === 'reload' && notice?.current) {
    state.saveDraft(key, { value: String(notice.current.value) })
    form.elements.value.value = String(notice.current.value)
  }
  const text = action === 'reload' ? 'Reloaded the current value.' : `Reapplied on revision ${state.revision(key) ?? 0}; save again.`
  state.setNotice({ text })
  showNotice(ctx.document, { text })
}

function bind(ctx, form) {
  form.addEventListener('input', event => {
    // Selection fields fire input before change; only value/reason edits are drafts.
    if (!['value', 'reason'].includes(event.target.name)) return
    const selection = selectionOf(form)
    state.saveDraft(state.keyOf(selection.metricId, selection.effectiveDate), { value: form.elements.value.value, reason: form.elements.reason.value })
  })
  form.addEventListener('change', event => {
    if (!['metricId', 'effectiveDate'].includes(event.target.name)) return
    state.select(selectionOf(form))
    void showSelection(ctx, form)
  })
  form.addEventListener('submit', event => { event.preventDefault(); void submit(ctx, form) })
  form.addEventListener('click', event => {
    const action = event.target.dataset?.targetAction
    if (action) resolveConflict(ctx, form, action)
  })
}

function render(data, document) {
  const panel = document.getElementById('targets-range')
  if (!panel) return
  const catalog = metricCatalog(data)
  const selection = state.selection() ?? { metricId: catalog[0]?.metricId ?? '', effectiveDate: data.range.startDate }
  panel.innerHTML = panelHtml({ data, catalog, selection })
  const form = document.getElementById('target-form')
  const ctx = { document, catalog, records: data.targetRecords ?? [] }
  bind(ctx, form)
  void showSelection(ctx, form)
}
globalThis.qaTargetsView = { render }
}
