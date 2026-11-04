'use strict'
{
// M5: a trend day or a breakdown day header ([data-drill-date]) opens that single day. The drill
// remembers the range it came from, so the page can offer Back to it.
const controls = globalThis.qaRangeControls

function drill(date) {
  const from = controls.view()
  if (from.start === from.end) return
  controls.request('view', { start: date, end: date }, { drilledFrom: from })
  // The clicked target is re-rendered away and the single day is shorter: show the view bar, keep focus.
  document.getElementById('calendar-controls').scrollIntoView?.({ block: 'start' })
  document.getElementById('view-range').focus({ preventScroll: true })
}

document.addEventListener('click', event => {
  const target = event.target.closest?.('[data-drill-date]')
  if (target) drill(target.dataset.drillDate)
})
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const target = event.target.closest?.('[data-drill-date][role="button"]')
  if (!target) return
  event.preventDefault()
  drill(target.dataset.drillDate)
})
}
