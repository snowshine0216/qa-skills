'use strict'
{
// M5 (D2): wires the view and Sync range controls, ◀ ▶ and the quick ranges. It never owns state: it asks
// the page with `qa-range-request` and repaints on `qa-range-applied`. The hidden inputs hold the dates.
const model = globalThis.qaRangeModel
const element = id => document.getElementById(id)
const today = () => globalThis.qaCalendarState.today()
const view = () => ({ start: element('start').value, end: element('end').value })
const sync = () => ({ start: element('syncStart').value, end: element('syncEnd').value })
const usable = range => model.valid(range.start) && model.valid(range.end) && range.start <= range.end
const request = (kind, range, extra = {}) =>
  document.dispatchEvent(new CustomEvent('qa-range-request', { detail: { kind, range, ...extra } }))

const days = count => `${count} day${count === 1 ? '' : 's'}`

function stepLabel(range, direction) {
  const word = direction < 0 ? 'Previous' : 'Next'
  if (!usable(range)) return `${word} period`
  return model.isMonth(range, today()) ? `${word} month` : `${word} ${days(model.length(range))}`
}

function paintSteps(range) {
  const previous = element('view-prev')
  const next = element('view-next')
  previous.disabled = !usable(range)
  next.disabled = !usable(range) || !model.canShiftForward(range, today())
  previous.setAttribute('aria-label', stepLabel(range, -1))
  next.setAttribute('aria-label', stepLabel(range, 1))
  previous.title = previous.getAttribute('aria-label')
  next.title = next.getAttribute('aria-label')
}

function paintQuick(range) {
  const active = usable(range) ? model.activeQuick(range, today()) : null
  for (const button of document.querySelectorAll('.quick-ranges [data-quick]')) {
    button.setAttribute('aria-pressed', String(button.dataset.quick === active))
  }
}

function paintBack(range) {
  const from = history.state?.drilledFrom
  const back = element('view-back')
  const show = !!from && usable(from) && (from.start !== range.start || from.end !== range.end)
  back.hidden = !show
  back.textContent = show ? `↩ Back to ${model.label(from)}` : ''
}

function paintTrigger(id, name, range) {
  element(`${id}-label`).textContent = model.label(range)
  element(id).setAttribute('aria-label', `${name} range: ${model.label(range)}. Change`)
}

function refresh() {
  const range = view()
  paintTrigger('view-range', 'View', range)
  paintTrigger('sync-range', 'Sync', sync())
  paintSteps(range)
  paintQuick(range)
  paintBack(range)
}

const popover = globalThis.qaRangePopover
popover.create({ document, trigger: element('view-range'), panel: element('view-range-panel'), name: 'View',
  today, read: view, commit: range => request('view', range) })
popover.create({ document, trigger: element('sync-range'), panel: element('sync-range-panel'), name: 'Sync',
  quick: true, today, read: sync, commit: range => request('sync', range) })

document.querySelector('.quick-ranges').addEventListener('click', event => {
  const name = event.target.closest('[data-quick]')?.dataset.quick
  if (name) request('view', model.quick(name, today()))
})
element('view-prev').addEventListener('click', () => { if (usable(view())) request('view', model.shift(view(), -1, today())) })
element('view-next').addEventListener('click', () => { if (usable(view())) request('view', model.shift(view(), 1, today())) })
element('view-back').addEventListener('click', () => { element('view-range').focus(); history.back() })
document.addEventListener('qa-range-applied', refresh)
refresh()

globalThis.qaRangeControls = { refresh, request, view }
}
