{
const { panelHtml } = globalThis.qaTargetsPanel
const state = globalThis.qaTargetsState, api = globalThis.qaTargetsApi
let latestPrefill = 0

const metricCatalog = data => (data.areas ?? []).filter(area => area.metricId)
  .map(({ metricId, name, unit }) => ({ metricId, name, unit }))
const selectionOf = (form) => ({ metricId: form.elements.metricId.value, effectiveDate: form.elements.effectiveDate.value })
const selectedKey = form => { const selection = selectionOf(form); return state.keyOf(selection.metricId, selection.effectiveDate) }
const exactRevision = (records, { metricId, effectiveDate }) =>
  records.find(target => target.metricId === metricId && target.effectiveDate === effectiveDate)?.revision ?? 0
const hasDraftValue = draft => draft?.value !== undefined && draft.value !== ''

function showNotice(document, notice) {
  document.getElementById('target-status').textContent = notice?.text ?? ''
  const actions = document.getElementById('target-conflict')
  actions.innerHTML = notice?.current === undefined ? '' :
    '<button type="button" data-target-action="reload">Reload current value</button><button type="button" data-target-action="reapply">Reapply my value</button>'
}

function applyPrefill(form, key, target) {
  if (hasDraftValue(state.draft(key))) return
  form.elements.value.value = target ? String(target.value) : ''
}

async function prefill(ctx, form) {
  const selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  const token = ++latestPrefill, label = ctx.document.getElementById('target-applicable')
  try {
    const target = await api.applicable(selection.metricId, selection.effectiveDate)
    if (token !== latestPrefill) return
    state.setRevision(key, target?.effectiveDate === selection.effectiveDate ? target.revision : 0)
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
  showNotice(ctx.document, state.notice(key))
  return prefill(ctx, form)
}

// The draft keeps the revision it was edited from, so a later refresh cannot rebase it silently.
function recordDraft(ctx, form) {
  const selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  const patch = { value: form.elements.value.value, reason: form.elements.reason.value }
  const draft = state.draft(key)
  const basis = draft?.basisRevision === undefined && patch.value !== ''
    ? { basisRevision: state.revision(key) ?? exactRevision(ctx.records, selection) } : {}
  state.saveDraft(key, { ...patch, ...basis })
  // An edit makes an earlier "Saved" notice untrue; a conflict notice stays until it is resolved.
  if (state.notice(key) && state.notice(key).current === undefined) state.setNotice(key, null)
}

function requestBody(ctx, form) {
  const selection = selectionOf(form), key = state.keyOf(selection.metricId, selection.effectiveDate)
  const fields = { ...selection, unit: form.elements.unit.value, value: Number(form.elements.value.value), reason: form.elements.reason.value }
  const signature = JSON.stringify(fields), pending = state.pending(key)
  if (pending?.signature === signature) return { key, signature, body: pending.body }
  const expectedRevision = state.draft(key)?.basisRevision ?? state.revision(key) ?? exactRevision(ctx.records, selection)
  return { key, signature, body: { ...fields, expectedRevision, mutationId: `target-${globalThis.crypto.randomUUID()}` } }
}

function failureNotice(key, response) {
  if (response.status >= 400 && response.status < 500) state.clearPending(key)
  if (response.status !== 409 || response.result.error !== 'STALE_REVISION') return { text: `Save failed: ${response.result.error ?? 'SAVE_UNAVAILABLE'}.` }
  const current = response.result.current ?? null
  state.setRevision(key, current?.revision ?? 0)
  return { current, text: current ? `Conflict: current revision ${current.revision} has value ${current.value}.` : 'Conflict: no saved revision exists yet.' }
}

async function submit(ctx, form) {
  if (form.elements.value.value === '') return showNotice(ctx.document, { text: 'Enter a target value; zero is a value.' })
  recordDraft(ctx, form)
  const { key, signature, body } = requestBody(ctx, form)
  state.setPending(key, { signature, body })
  showNotice(ctx.document, { text: 'Saving…' })
  const notice = await outcome(ctx, key, body)
  state.setNotice(key, notice)
  // A late result belongs to the pair that was submitted, never to the pair now on screen.
  if (selectedKey(form) !== key) return
  showNotice(ctx.document, notice)
  if (notice.current !== undefined) void prefill(ctx, form)
}

async function outcome(ctx, key, body) {
  try {
    const response = await api.save(body)
    if (!response.ok) return failureNotice(key, response)
    state.acknowledge(key, response.result.revision)
    ctx.document.dispatchEvent(new ctx.document.defaultView.CustomEvent('qa-target-saved'))
    return { text: `Saved revision ${response.result.revision}.` }
  } catch { return { text: 'Save failed: SAVE_UNAVAILABLE. Retry keeps the same mutation.' } }
}

function resolveConflict(ctx, form, action) {
  const key = selectedKey(form), current = state.notice(key)?.current
  const basisRevision = current?.revision ?? state.revision(key) ?? 0
  if (action === 'reload' && current) form.elements.value.value = String(current.value)
  state.saveDraft(key, { value: form.elements.value.value, basisRevision })
  const text = action === 'reload' ? 'Reloaded the current value.' : `Reapplied on revision ${basisRevision}; save again.`
  state.setNotice(key, { text })
  showNotice(ctx.document, { text })
}

function bind(ctx, form) {
  form.addEventListener('input', event => {
    // Selection fields fire input before change; only value/reason edits are drafts.
    if (['value', 'reason'].includes(event.target.name)) recordDraft(ctx, form)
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
