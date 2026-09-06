import { listenProjectionRefresh, loadBucket, loadIssue, loadManager } from './api.js'
import { nearestTrendPoint, renderTrendTooltip } from './charts/trend.mjs'
import { renderDrawer } from './render-drawer.mjs'
import { renderRank } from './render-rank.mjs'
import { renderRca } from './render-rca.mjs'
import { applyReleaseControl } from './release-controls.mjs'
import { renderRelease, trendRowsFor } from './render-release.mjs'
import { renderShell } from './render-shell.mjs'
import { renderStrip } from './render-strip.mjs'
import {
  clickFromMark, clickFromTrend, closeDrawer, initialState, openBucket, openIssue,
  trendFocusTarget, withDrawerView, withExpanded, withSplit, withTooltip,
} from './state.mjs'

const app = document.getElementById('app')
let projection = null
let state = initialState()

const paint = () => {
  if (!projection) return
  app.innerHTML = renderShell({
    strip: renderStrip(projection.strip),
    split: state.split,
    ranks: [
      renderRank('deliverySurface', 'Delivery surface', projection.rankings.deliverySurface, state),
      renderRank('capability', 'Capability', projection.rankings.capability, state),
      renderRank('customer', 'Customer', projection.rankings.customer, state),
    ].join(''),
    releases: renderRelease(
      'calendar',
      'Calendar-shaped Defect Release',
      projection.releases.calendar,
      state,
    ),
    rca: renderRca(projection.rca, state.split),
    drawer: renderDrawer(state.drawer),
  })
}

const focusDrawerClose = () => app.querySelector('[data-drawer-close]')?.focus()
const restoreTrendFocus = (target) => {
  if (!target) return
  const point = [...app.querySelectorAll('.trend-hit[data-trend-point]')].find((candidate) => (
    candidate.dataset.series === target.series
    && candidate.dataset.release === target.release
    && Number(candidate.dataset.trendPoint) === target.point
  ))
  point?.focus()
}
const closeDrawerAndRestoreFocus = () => {
  const target = state.drawer.returnFocus
  state = closeDrawer(state)
  paint()
  restoreTrendFocus(target)
}
const pointerPosition = (event) => {
  const usesPointer = event.type === 'pointermove'
    || (event.type === 'click' && event.detail > 0)
  return usesPointer ? { x: event.clientX, y: event.clientY } : null
}

const trendPointFromEvent = (event) => {
  const target = event.target.closest?.('[data-trend-point]')
  const pointer = pointerPosition(event)
  if (!target || !pointer) return target
  const trend = target.closest('[data-trend]')
  const points = [...trend.querySelectorAll('.trend-dot[data-trend-point]')].map((node) => {
    const bounds = node.getBoundingClientRect()
    return {
      node,
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    }
  })
  return nearestTrendPoint(points, pointer)?.node ?? target
}
const load = async () => {
  const { body } = await loadManager()
  projection = body
  paint()
}

const showBucket = async (click, returnFocus) => {
  const { body } = await loadBucket(click)
  state = openBucket(state, click, body.rows ?? [], body.customers ?? [], body.reason ?? null, returnFocus)
  paint()
  if (returnFocus) focusDrawerClose()
}

const onClick = async (event) => {
  const split = event.target.closest('[data-split-choice]')
  if (split) {
    state = withSplit(state, split.getAttribute('data-split-choice'))
    paint()
    return
  }
  const controls = applyReleaseControl(state, event.target)
  if (controls) {
    state = controls
    paint()
    return
  }
  const point = trendPointFromEvent(event)
  if (point) {
    await showBucket(clickFromTrend(point.dataset), trendFocusTarget(point.dataset))
    return
  }
  const more = event.target.closest('[data-expand]')
  if (more) {
    const overlay = more.getAttribute('data-expand')
    state = withExpanded(state, overlay, !state.expanded[overlay])
    paint()
    return
  }
  if (event.target.closest('[data-drawer-close]')) {
    closeDrawerAndRestoreFocus()
    return
  }
  if (event.target.closest('[data-drawer-back]')) {
    state = openBucket(
      state,
      state.drawer.click,
      state.drawer.rows,
      state.drawer.customers,
      state.drawer.reason,
    )
    paint()
    return
  }
  const view = event.target.closest('[data-drawer-view-choice]')
  if (view) {
    state = withDrawerView(state, view.getAttribute('data-drawer-view-choice'))
    paint()
    return
  }
  const key = event.target.closest('[data-issue-key]')
  if (key) {
    const { body } = await loadIssue(key.getAttribute('data-issue-key'))
    state = openIssue(state, body)
    paint()
    return
  }
  const mark = event.target.closest('button[data-click]')
  if (mark) await showBucket(clickFromMark(mark.dataset, state.split))
}
app.addEventListener('click', (event) => { onClick(event) })

const showTrendTooltip = (event) => {
  const point = trendPointFromEvent(event)
  if (!point) return
  const tooltip = { i: Number(point.dataset.trendPoint), series: point.dataset.series }
  if (state.tooltip?.i === tooltip.i && state.tooltip?.series === tooltip.series) return
  replaceTrendTooltip(tooltip)
}

const replaceTrendTooltip = (tooltip) => {
  state = withTooltip(state, tooltip)
  const trend = app.querySelector('[data-trend]')
  if (!trend) return
  trend.querySelector('[data-trend-tooltip]')?.remove()
  const rows = trendRowsFor(projection.releases.calendar.buckets)
  const html = renderTrendTooltip(rows, state.chartTab, tooltip, {
    types: state.releaseTypes,
    volumeMetrics: state.volumeMetrics,
  })
  if (html) trend.insertAdjacentHTML('beforeend', html)
}

const trendPoint = (target) => target?.closest?.('.trend-hit[data-trend-point]')

const restoreTooltipAfterExit = (event) => {
  if (!trendPoint(event.target) || trendPoint(event.relatedTarget)) return
  const fallback = event.type === 'pointerout'
    ? trendPoint(document.activeElement)
    : app.querySelector('.trend-hit:hover')
  replaceTrendTooltip(fallback
    ? { i: Number(fallback.dataset.trendPoint), series: fallback.dataset.series }
    : null)
}

app.addEventListener('pointermove', showTrendTooltip)
app.addEventListener('focusin', showTrendTooltip)
app.addEventListener('pointerout', restoreTooltipAfterExit)
app.addEventListener('focusout', restoreTooltipAfterExit)
window.addEventListener('keydown', (event) => {
  const point = event.target.closest?.('.trend-hit[data-trend-point]')
  if (point && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    point.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return
  }
  if (event.key !== 'Escape' || !state.drawer.open) return
  closeDrawerAndRestoreFocus()
})
listenProjectionRefresh(load)
await load()
