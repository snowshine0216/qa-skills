'use strict'
{
const api = globalThis.qaSyncApi
const view = globalThis.qaSyncView
const element = id => document.getElementById(id)
let attempts = []
let selectedId = null
let primaryDraft = null
let retryDraft = null
let busy = false
let catalogReady = false
let poll = null
let readSequence = 0
const selected = () => attempts.find(attempt => attempt.attemptId === selectedId)
const active = attempt => ['queued', 'running'].includes(attempt.state)

function status(text) { element('sync-status').textContent = text }
function controls() { element('sync-action').disabled = busy || !catalogReady }
function display() {
  view.history(attempts, selectedId)
  view.render(selected())
  if (busy) element('sync-retry').disabled = true
}
async function refresh() {
  const sequence = ++readSequence
  clearTimeout(poll)
  try {
    const data = await api.list()
    if (sequence !== readSequence) return
    const previous = selected()
    attempts = data.attempts
    if (!selectedId || !selected()) selectedId = attempts[0]?.attemptId ?? null
    display()
    if (previous && active(previous) && selected() && !active(selected())) {
      status(`Attempt ${selected().state}. Source outcomes are saved; original observation times and coverage are retained.`)
      document.dispatchEvent(new Event('qa-sync-saved'))
    }
    if (data.executorErrors?.length) status('A source receipt could not be saved. Restart the backend to recover interrupted work, then Retry.')
    if (attempts.some(active)) poll = setTimeout(refresh, 700)
  } catch (error) {
    if (sequence !== readSequence) return
    status(`Receipt read unavailable: ${error.message}. Reload to recover durable progress.`)
  }
}
function mutation(draft, body) {
  const signature = JSON.stringify(body)
  return draft?.signature === signature ? draft : { signature,
    body: { ...body, mutationId: crypto.randomUUID() } }
}
async function submit(retry) {
  if (busy) return
  const dates = { syncStart: element('syncStart').value, syncEnd: element('syncEnd').value }
  const error = globalThis.qaCalendarState.validate(dates.syncStart, dates.syncEnd, 'Sync')
  // Retry is receipt-bound and remains usable even when the current Sync draft is invalid.
  if (!retry && error) { status(error); return }
  const attempt = selected()
  const body = retry ? { parentAttemptId: attempt.attemptId, expectedRevision: attempt.revision } : {
    ...dates, sourceIds: [...element('sync-source-choices').querySelectorAll('input:checked')].map(input => input.value),
  }
  if (!retry && !body.sourceIds.length) { status('Select at least one registered source.'); return }
  const draft = mutation(retry ? retryDraft : primaryDraft, body)
  if (retry) retryDraft = draft
  else primaryDraft = draft
  busy = true
  readSequence += 1
  clearTimeout(poll)
  controls()
  display()
  status('Saving the captured request…')
  try {
    const saved = await (retry ? api.retry(draft.body) : api.start(draft.body))
    selectedId = saved.attemptId
    attempts = [saved, ...attempts.filter(value => value.attemptId !== selectedId)]
    if (retry) retryDraft = null
    else primaryDraft = null
    display()
    status('Request persisted. Reading retained local evidence; queued is not saved success.')
    await refresh()
  } catch (failure) {
    status(`Request not acknowledged: ${failure.message}. Draft and mutation identity kept; try again.`)
    if (failure.current) { attempts = [failure.current, ...attempts.filter(value => value.attemptId !== failure.current.attemptId)]; display() }
  } finally { busy = false; controls(); display() }
}
async function initialize() {
  try {
    const catalog = await api.catalog()
    view.sourceChoices(catalog.sources)
    catalogReady = catalog.sources.length > 0
    status(catalogReady ? 'Ready · Retained local evidence. Sync re-reads original files; it is not a fresh provider fetch.' :
      'Unavailable: no registered local evidence. Register a safe, hash-verified local intake first.')
  } catch (error) { status(`Retained local evidence unavailable: ${error.message}. Check the local intake catalog.`) }
  controls()
  await refresh()
}
element('sync-action').addEventListener('click', () => { void submit(false) })
element('sync-retry').addEventListener('click', () => { void submit(true) })
element('sync-history').addEventListener('change', event => { selectedId = event.target.value; display() })
window.addEventListener('pagehide', () => clearTimeout(poll))
void initialize()
}
