{
const view = globalThis.qaRecordView
const equal = (left, right) => globalThis.qaScriptControls?.equal(left, right) ?? left === right
const element = id => document.getElementById(id)
let state = { records: [], selectedId: null, drafts: {} }
let loadSequence = 0
let publicationEpoch = 0
const recordById = id => state.records.find(record => record.id === id) ?? null
const selected = () => recordById(state.selectedId)
const pendingClear = draft => draft.mutation?.action === 'clear'
const replayClear = draft => pendingClear(draft) &&
  (!draft.mutation.rejected || draft.reason.trim() === draft.mutation.reason)
const canClear = (record, draft) => record.history.at(-1)?.action === 'correct' || replayClear(draft)
const rejectionCodes = {
  400: ['REASON_REQUIRED', 'INVALID_REASON', 'VALUE_REQUIRED', 'UNSUPPORTED_VALUE', 'MUTATION_ID_REQUIRED',
    'INVALID_MUTATION_ID', 'INVALID_RECORD_ID', 'INVALID_RECORD_ID_ENCODING', 'INVALID_JSON',
    'PAYLOAD_TOO_LARGE', 'NO_ACTIVE_CORRECTION', 'INVALID_ACTION'],
  403: ['INVALID_ORIGIN'], 404: ['RECORD_NOT_FOUND'], 405: ['METHOD_NOT_ALLOWED'],
  409: ['STALE_REVISION', 'MUTATION_ID_CONFLICT'],
}
const knownRejection = (status, code) => rejectionCodes[status]?.includes(code) === true
function renderClearAvailability(record, draft) {
  element('clear-correction').disabled = Boolean(draft.mutation?.inFlight) || !canClear(record, draft)
}
const defaultDraft = record => ({ value: record?.effectiveValue ?? '', reason: '', mutation: null, status: null, clean: true })
function draftFor(recordId) {
  return Object.hasOwn(state.drafts, recordId) ? state.drafts[recordId] : defaultDraft(recordById(recordId))
}
function setDraft(recordId, change) {
  state = { ...state, drafts: { ...state.drafts, [recordId]: { ...draftFor(recordId), ...change } } }
}
function newestRecord(record) {
  const current = recordById(record.id)
  return current && current.revision >= record.revision ? current : record
}
function replaceRecord(incoming) {
  const record = newestRecord(incoming)
  if (record !== incoming) return record
  publicationEpoch += 1
  state = { ...state, records: state.records.map(item => item.id === record.id ? record : item) }
  return record
}
function followCleanRecords(records) {
  for (const record of records) {
    const draft = draftFor(record.id)
    if (draft.clean && !draft.mutation) setDraft(record.id, { value: record.effectiveValue })
  }
}
function syncSelectedDraft() {
  if (!state.selectedId || element('correction-form').hidden) return
  const draft = draftFor(state.selectedId)
  const value = globalThis.qaQualityControls?.read(document, selected()) ?? globalThis.qaScriptControls?.read(document, selected()) ?? element('correction-value').value
  const reason = element('correction-reason').value
  setDraft(state.selectedId, { value, reason, clean: draft.clean && equal(value, draft.value) && reason === draft.reason })
  renderClearAvailability(selected(), draftFor(state.selectedId))
}
function generalStatus() {
  const count = state.records.length
  const unit = state.records.some(record => record.stream === 'rca' || (record.stream === 'feature-testing' && record.kind !== 'feature-candidate')) ? 'evidence' : 'verification'
  return count ? `${count} admitted ${unit} record${count === 1 ? '' : 's'} · select a record to inspect or correct.` :
    'No admitted verification records.'
}
function render() {
  const record = selected()
  const draft = record ? draftFor(record.id) : null
  element('record-list').innerHTML = view.listHtml(state.records, state.selectedId)
  element('record-detail').innerHTML = record ? view.detailHtml(record) : '<p class="empty">No admitted verification records.</p>'
  element('correction-form').hidden = !record || record.kind === 'pull-request' || record.stream === 'rca' || (record.stream === 'feature-testing' && record.kind !== 'feature-candidate')
  element('record-status').textContent = draft?.status ?? generalStatus()
  if (!record || (record.stream === 'feature-testing' && record.kind !== 'feature-candidate')) return
  const busy = Boolean(draft.mutation?.inFlight)
  if (globalThis.qaQualityControls?.render(document, record, draft.value)) {}
  else if (globalThis.qaScriptControls) globalThis.qaScriptControls.render(document, record, draft.value)
  else element('correction-value').value = draft.value
  element('correction-reason').value = draft.reason
  element('correction-form').toggleAttribute('aria-busy', busy)
  element('correction-form').querySelector('[type="submit"]').disabled = busy
  renderClearAvailability(record, draft)
}
async function load() {
  const sequence = ++loadSequence
  const epoch = publicationEpoch
  element('record-status').textContent = 'Loading admitted records…'
  try {
    const response = await fetch('/api/records')
    const data = await response.json()
    if (sequence !== loadSequence) return
    if (epoch !== publicationEpoch) return load()
    if (!response.ok) throw new Error(data.error ?? 'RECORDS_UNAVAILABLE')
    const records = data.records.filter(record => record.stream === 'rtt' || record.stream === 'rca' || view.isFeatureExecution?.(record) === true || view.isFeatureCandidate?.(record) === true || ['job-outcome', 'pull-request'].includes(record.kind)).map(newestRecord)
    followCleanRecords(records)
    state = { ...state, records, selectedId: state.selectedId ?? records[0]?.id ?? null }
    render()
  } catch (error) {
    if (sequence !== loadSequence) return
    if (epoch !== publicationEpoch) return load()
    element('record-status').textContent = `Record workspace unavailable: ${error.message}`
  }
}
function mutationFor(record, draft, action) {
  if (action === 'clear' && replayClear(draft)) return draft.mutation
  const value = action === 'correct' ? draft.value : null
  const reason = draft.reason.trim()
  const signature = JSON.stringify({ recordId: record.id, action, value,
    reason })
  if (draft.mutation?.signature === signature) return draft.mutation
  return { id: globalThis.crypto.randomUUID(), action, signature, value, reason, editorValue: draft.value,
    expectedRevision: record.revision }
}
const changedSinceRequest = (draft, request) => !equal(draft.value, request.editorValue) ||
  draft.reason.trim() !== request.reason
const correctionPath = recordId => `/api/record-identities/v1-${encodeURIComponent(recordId)}/corrections`
function acknowledge(recordId, request, action, acknowledgement, current) {
  const draft = draftFor(recordId)
  if (draft.mutation?.id !== request.id) return
  const newerDraft = changedSinceRequest(draft, request)
  const newerRevision = current.revision > acknowledgement.revision ? ` Showing newer revision ${current.revision}.` : ''
  const status = `${action === 'clear' ? 'Cleared' : 'Saved'} at durable revision ${acknowledgement.revision}.${newerRevision}`
  setDraft(recordId, newerDraft ? { mutation: null, clean: false, status: `${status} Newer draft retained.` } :
    { value: current.effectiveValue, reason: '', mutation: null, clean: true, status })
}
async function save(action) {
  syncSelectedDraft()
  const record = selected()
  const draft = record ? draftFor(record.id) : null
  if (!record) return requireReason()
  if (draft.mutation?.inFlight) return
  if (action === 'clear' && !canClear(record, draft)) return render()
  const request = mutationFor(record, draft, action)
  if (!request.reason) return requireReason(record.id)
  setDraft(record.id, { mutation: { ...request, rejected: false, inFlight: true }, clean: false,
    status: action === 'clear' ? 'Clearing correction…' : 'Saving correction…' })
  render()
  let rejected = false
  try {
    const response = await fetch(correctionPath(record.id), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: request.action,
        expectedRevision: request.expectedRevision, mutationId: request.id, value: request.value, reason: request.reason }),
    })
    const data = await response.json()
    if (!response.ok) {
      rejected = knownRejection(response.status, data?.error)
      if (response.status === 409 && data.current) replaceRecord(data.current)
      throw new Error(data.error ?? 'SAVE_UNAVAILABLE')
    }
    const current = replaceRecord(data)
    document.dispatchEvent(new CustomEvent('qa-record-saved', {
      detail: { recordId: data.id, revision: data.revision },
    }))
    acknowledge(record.id, request, action, data, current)
  } catch (error) {
    if (draftFor(record.id).mutation?.id === request.id) setDraft(record.id, { mutation: { ...request, rejected, inFlight: false },
      status: `Save failed: ${error.message}. Draft kept; retry when ready.` })
  }
  render()
}
function requireReason(recordId) {
  if (recordId) setDraft(recordId, { status: 'A reason is required before saving or clearing.' })
  render()
  if (state.selectedId === recordId) element('correction-reason').focus()
}
function selectRecord(button) {
  if (!button) return
  const recordId = decodeURIComponent(button.dataset.recordId)
  if (!recordById(recordId)) return
  syncSelectedDraft()
  state = { ...state, selectedId: recordId }
  render()
  const detail = element('record-detail')
  detail.focus()
  detail.scrollIntoView?.({ block: 'nearest' })
}
const selectFromEvent = event => selectRecord(event.target.closest('[data-record-id]'))
element('record-list').addEventListener('click', selectFromEvent)
element('untimed').addEventListener('click', selectFromEvent)
element('quality-range')?.addEventListener('click', selectFromEvent)
element('feature-range')?.addEventListener('click', selectFromEvent)
element('daily-groups')?.addEventListener('click', selectFromEvent)
// M4: in the queue only a Correct button opens the record; forms and traces there carry record IDs too.
element('confirmation-queue')?.addEventListener('click', event => selectRecord(event.target.closest('button[data-queue-action="correct"]')))
element('rca-range')?.addEventListener('click', selectFromEvent)
element('rtt-range')?.addEventListener('click', selectFromEvent)
element('script-range')?.addEventListener('click', selectFromEvent)
element('correction-form').addEventListener('input', syncSelectedDraft)
element('correction-form').addEventListener('change', syncSelectedDraft)
element('correction-form').addEventListener('submit', event => { event.preventDefault(); void save('correct') })
element('clear-correction').addEventListener('click', () => { void save('clear') })
document.addEventListener('qa-sync-saved', () => { syncSelectedDraft(); void load() })
// M2: wait for the first Sync attempts list when the page has one, so startup reads the records once.
if (globalThis.qaStartup) globalThis.qaStartup.defer(load)
else load()
}
