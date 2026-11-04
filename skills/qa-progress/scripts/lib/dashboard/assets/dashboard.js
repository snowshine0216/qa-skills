{
const stateModel = globalThis.qaCalendarState
const view = globalThis.qaCalendarView
const element = id => document.getElementById(id)
let state = stateModel.read(location.search)
let current = null
let request = 0

function showError(id, message) {
  const output = element(id)
  output.hidden = !message
  output.textContent = message ?? ''
}

function updateUrl() {
  const query = stateModel.query(state)
  history.replaceState({}, '', `${location.pathname}?${query}`)
}

function validateSync() {
  const error = stateModel.validate(state.syncStart, state.syncEnd, 'Sync')
  showError('sync-error', error)
  return !error
}

function validateView() {
  const error = stateModel.validate(state.start, state.end, 'View')
  showError('view-error', error)
  return !error
}

function renderCurrent() {
  if (current) view.render(current, state, document)
}

function clearRendered() {
  for (const id of ['mode-heading', 'overview', 'trends', 'queue-list', 'daily-groups', 'untimed', 'sources', 'rtt-range', 'script-range', 'pr-range', 'rca-range', 'feature-range', 'quality-range', 'attribution-range']) {
    element(id)?.replaceChildren()
  }
}

async function loadCalendar() {
  const sequence = ++request
  if (!validateView()) {
    current = null
    clearRendered()
    element('status').textContent = 'Calendar not rendered: invalid view range.'
    document.querySelector('main').setAttribute('aria-busy', 'false')
    return
  }
  element('status').textContent = 'Loading retained calendar evidence…'
  document.querySelector('main').setAttribute('aria-busy', 'true')
  try {
    const query = new URLSearchParams({ start: state.start, end: state.end })
    const response = await fetch(`/api/calendar?${query}`)
    const data = await response.json()
    if (!response.ok) throw new Error(data.error ?? 'CALENDAR_UNAVAILABLE')
    if (sequence !== request) return
    current = data
    renderCurrent()
    element('status').textContent = `${data.days.length} calendar day${data.days.length === 1 ? '' : 's'} · ${data.span.rtt.retainedCount} eligible retained verification records · coverage ${data.span.rtt.status}.`
    document.title = `AI Validation Metrics · ${data.mode === 'single-day' ? data.days[0].date : `${data.days[0].date}–${data.days.at(-1).date}`}`
  } catch (error) {
    if (sequence !== request) return
    current = null
    element('status').textContent = `Calendar unavailable: ${error.message}. Change the view dates to retry.`
    clearRendered()
  } finally {
    if (sequence === request) document.querySelector('main').setAttribute('aria-busy', 'false')
  }
}

function changed(event) {
  state = stateModel.fromDocument(document)
  updateUrl()
  if (event.target.id === 'syncStart' || event.target.id === 'syncEnd') {
    validateSync()
    return
  }
  if (event.target.name === 'area' || event.target.name === 'metric') {
    renderCurrent()
    return
  }
  void loadCalendar()
}

stateModel.apply(document, state)
updateUrl()
validateSync()
element('calendar-controls').addEventListener('change', changed)
element('syncStart').addEventListener('change', changed)
element('syncEnd').addEventListener('change', changed)
document.addEventListener('qa-record-saved', () => { void loadCalendar() })
document.addEventListener('qa-sync-saved', () => { void loadCalendar() })
document.addEventListener('qa-target-saved', () => { void loadCalendar() })
document.addEventListener('qa-pr-confirmation-saved', () => { void loadCalendar() })
// M2: wait for the first Sync attempts list when the page has one, so startup reads the calendar once.
if (globalThis.qaStartup) globalThis.qaStartup.defer(() => { void loadCalendar() })
else void loadCalendar()
}
