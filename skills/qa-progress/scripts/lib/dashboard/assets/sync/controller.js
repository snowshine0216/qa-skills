'use strict'
{
const api = globalThis.qaSyncApi
const view = globalThis.qaSyncView
const element = id => document.getElementById(id)
let attempts = []
let selectedId = null
let pending = []
let published = new Set()
let busy = false
let catalogReady = false
let poll = null
let readSequence = 0
let firstList = true
const selected = () => attempts.find(attempt => attempt.attemptId === selectedId)
const active = attempt => ['queued', 'running'].includes(attempt.state)

function status(text) { element('sync-status').textContent = text }
function controls() { element('sync-action').disabled = busy || !catalogReady }
// M2: the bar carries one line about the latest attempt; everything else lives in the drawer.
function summary() { element('sync-summary').textContent = globalThis.qaSyncSummary?.statusLine(attempts) ?? '' }
function openDrawer(open) {
  element('sync-drawer').hidden = !open
  element('sync-drawer-toggle').setAttribute('aria-expanded', String(open))
}
function display() {
  summary()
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
    acknowledge(data.attempts)
    attempts = data.attempts
    if (!selectedId || !selected()) selectedId = attempts[0]?.attemptId ?? null
    display()
    const completed = attempts.filter(attempt => !active(attempt) && !published.has(terminalKey(attempt)))
    published = new Set([...published, ...completed.map(terminalKey)])
    // Consumers released by this first list read after it, so what was already finished is in their snapshot.
    const silent = firstList && globalThis.qaStartup?.syncObserved() === true
    firstList = false
    if (previous && active(previous) && selected() && !active(selected())) {
      status(`Attempt ${selected().state}. Source outcomes are saved; original observation times and coverage are retained.`)
    }
    if (completed.length && !silent) document.dispatchEvent(new Event('qa-sync-saved'))
    if (data.executorErrors?.length) status('A source receipt could not be saved. Restart the backend to recover interrupted work, then Retry.')
    if (attempts.some(active)) poll = setTimeout(refresh, 700)
  } catch (error) {
    if (sequence !== readSequence) return
    status(`Receipt read unavailable: ${error.message}. Reload to recover durable progress.`)
    if (firstList) { firstList = false; globalThis.qaStartup?.syncObserved() }
  }
}
const terminalKey = attempt => JSON.stringify([attempt.attemptId, attempt.revision])
const sourceSet = ids => JSON.stringify([...ids].sort())
function acknowledge(receipts) {
  pending = pending.filter(command => !receipts.some(attempt => {
    const request = attempt.request
    return request.mutationId === command.body.mutationId &&
      (attempt.parentAttemptId ?? null) === (command.body.parentAttemptId ?? null) &&
      request.syncStart === command.scope.syncStart && request.syncEnd === command.scope.syncEnd &&
      sourceSet(request.requestedSources.map(source => source.descriptor.id)) === sourceSet(command.scope.sourceIds)
  }))
}
function mutation(retry, body, attempt) {
  const signature = JSON.stringify(retry ? { parentAttemptId: body.parentAttemptId } : body)
  const previous = pending.find(command => command.retry === retry && command.signature === signature)
  if (previous) return previous
  const keys = attempt?.sources.filter(source => ['failed', 'partial', 'interrupted'].includes(source.state))
    .map(source => source.sourceKey)
  const scope = retry ? { syncStart: attempt.request.syncStart, syncEnd: attempt.request.syncEnd,
    sourceIds: attempt.request.requestedSources.filter(source => keys.includes(source.sourceKey)).map(source => source.descriptor.id) } : body
  const command = { retry, signature, scope, body: { ...body, mutationId: crypto.randomUUID() } }
  pending = [...pending, command]
  return command
}
async function submit(retry) {
  if (busy) return
  const dates = { syncStart: element('syncStart').value, syncEnd: element('syncEnd').value }
  const error = globalThis.qaCalendarState.validate(dates.syncStart, dates.syncEnd, 'Sync')
  // Retry is receipt-bound and remains usable even when the current Sync draft is invalid.
  if (!retry && error) { status(error); return }
  const attempt = selected()
  const body = retry ? { parentAttemptId: attempt.attemptId, expectedRevision: attempt.revision } : {
    ...dates, sourceIds: [...element('sync-source-choices').querySelectorAll('input:checked')].map(input => input.value).sort(),
    ...(element('sync-backfill')?.checked ? { backfill: true } : {}),
  }
  if (!retry && !body.sourceIds.length) { status('Select at least one registered source.'); return }
  const draft = mutation(retry, body, attempt)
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
    acknowledge([saved])
    display()
    status('Request persisted. Reading captured server-owned sources; queued is not saved success.')
    await refresh()
  } catch (failure) {
    if (failure.message === 'ATTEMPT_IN_PROGRESS' && failure.current) return followRunning(failure.current)
    status(`Request not acknowledged: ${failure.message}. Draft and mutation identity kept; try again.`)
    openDrawer(true)
    if (failure.current) { attempts = [failure.current, ...attempts.filter(value => value.attemptId !== failure.current.attemptId)]; display() }
  } finally { busy = false; controls(); display() }
}
// Only one Sync runs at a time: show the one already running and follow its progress instead of a failed draft.
async function followRunning(current) {
  selectedId = current.attemptId
  attempts = [current, ...attempts.filter(value => value.attemptId !== current.attemptId)]
  display()
  status(`A Sync is already running for ${current.request.syncStart} – ${current.request.syncEnd}. Showing its progress; start a new one when it finishes.`)
  await refresh()
}
async function initialize() {
  try {
    const catalog = await api.catalog()
    view.sourceChoices(catalog.sources)
    catalogReady = catalog.sources.length > 0
    status(catalogReady ? 'Ready · Select registered retained evidence or read-only Jira verification. Only Sync starts acquisition.' :
      'Unavailable: no registered sources. Configure Jira or register safe hash-verified local evidence.')
    element('sync-explanation').textContent = 'Read-only Jira and GitHub reads · retained local evidence.'
    if (catalog.unavailable?.length) status(`${element('sync-status').textContent} ${catalog.unavailable.map(source => `${source.id}: ${source.reason}. ${source.action}`).join(' ')}`)
  } catch (error) { status(`Retained local evidence unavailable: ${error.message}. Check the local intake catalog.`) }
  controls()
  // The calendar and record list wait (briefly) for this first attempts list: see startup.js.
  await refresh()
}
element('sync-action').addEventListener('click', () => { void submit(false) })
element('sync-retry').addEventListener('click', () => { void submit(true) })
element('sync-history').addEventListener('change', event => { selectedId = event.target.value; display() })
element('sync-drawer-toggle').addEventListener('click', () => { openDrawer(element('sync-drawer').hidden) })
window.addEventListener('pagehide', () => clearTimeout(poll))
void initialize()
}
