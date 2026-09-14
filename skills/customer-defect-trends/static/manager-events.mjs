import { loadBucket, loadInvestigationFamily, loadIssue, loadMetric, loadPreventionAction } from './api.js'
import { nearestTrendPoint, renderTrendTooltip } from './charts/trend.mjs'
import { applyReleaseControl } from './release-controls.mjs'
import { loadFeatureRelease } from './release-load.mjs'
import { selectedReleaseBundle } from './release-selection.mjs'
import { trendRowsFor } from './render-release.mjs'
import {
  clickFromMark, clickFromTrend, closeDrawer, openBucket, openFinding, openIssue, openMembers,
  openPrevention, trendFocusTarget, withDrawerView, withExpanded, withFeatureRelease, withSplit,
  withTooltip,
} from './state.mjs'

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
    return { node, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  })
  return nearestTrendPoint(points, pointer)?.node ?? target
}

const trendPoint = (target) => target?.closest?.('.trend-hit[data-trend-point]')

const restoreTrendFocus = (app, target) => {
  if (!target) return
  const point = [...app.querySelectorAll('.trend-hit[data-trend-point]')].find((candidate) => (
    candidate.dataset.series === target.series
    && candidate.dataset.release === target.release
    && Number(candidate.dataset.trendPoint) === target.point
  ))
  point?.focus()
}

const replaceTrendTooltip = ({ app, getState, setState, getProjection }, tooltip) => {
  setState(withTooltip(getState(), tooltip))
  const trend = app.querySelector('[data-trend]')
  if (!trend) return
  trend.querySelector('[data-trend-tooltip]')?.remove()
  const state = getState()
  const html = renderTrendTooltip(
    trendRowsFor(getProjection().releases.calendar.buckets),
    state.chartTab,
    tooltip,
    { types: state.releaseTypes, volumeMetrics: state.volumeMetrics },
  )
  if (html) trend.insertAdjacentHTML('beforeend', html)
}

const commit = ({ setState, paint }, next) => {
  setState(next)
  paint()
}

const closeDrawerAndRestoreFocus = (ctx) => {
  const target = ctx.getState().drawer.returnFocus
  commit(ctx, closeDrawer(ctx.getState()))
  restoreTrendFocus(ctx.app, target)
}

const showBucket = async (ctx, click, returnFocus) => {
  const { body } = await loadBucket(click)
  commit(ctx, openBucket(
    ctx.getState(),
    click,
    body.rows ?? [],
    body.customers ?? [],
    body.reason ?? null,
    returnFocus,
  ))
  if (returnFocus) ctx.app.querySelector('[data-drawer-close]')?.focus()
}

const onMetricOrFinding = async (ctx, event) => {
  const metric = event.target.closest('button[data-metric-id]')
  if (metric) {
    const selection = selectedReleaseBundle(ctx)
    const { body } = await loadMetric(
      metric.getAttribute('data-metric-id'),
      selection.release,
      selection.bundleVersion,
    )
    commit(ctx, openMembers(ctx.getState(), body))
    return true
  }
  const family = event.target.closest('button[data-family-id]')
  if (!family) return false
  const selection = selectedReleaseBundle(ctx)
  const { body } = await loadInvestigationFamily(
    family.getAttribute('data-family-id'), selection.release, selection.bundleVersion,
  )
  commit(ctx, openFinding(ctx.getState(), body))
  return true
}

const onPrevention = async (ctx, event) => {
  const card = event.target.closest('[data-action-id]')
  if (!card) return false
  const selection = selectedReleaseBundle(ctx)
  const { body } = await loadPreventionAction(
    card.getAttribute('data-action-id'), selection.release, selection.bundleVersion,
  )
  commit(ctx, openPrevention(ctx.getState(), body))
  return true
}

const onClick = async (ctx, event) => {
  const split = event.target.closest('[data-split-choice]')
  if (split) return commit(ctx, withSplit(ctx.getState(), split.getAttribute('data-split-choice')))
  const featureRelease = event.target.closest('[data-feature-release]')
  if (featureRelease) {
    const next = withFeatureRelease(ctx.getState(), featureRelease.getAttribute('data-feature-release'))
    if (next === ctx.getState()) return true
    await loadFeatureRelease(ctx, next, ctx.getState())
    ctx.syncLocation?.({ featureRelease: ctx.getState().featureRelease })
    return true
  }
  const controls = applyReleaseControl(ctx.getState(), event.target)
  if (controls) return commit(ctx, controls)
  const point = trendPointFromEvent(event)
  if (point) return showBucket(ctx, clickFromTrend(point.dataset), trendFocusTarget(point.dataset))
  const more = event.target.closest('[data-expand]')
  if (more) {
    const overlay = more.getAttribute('data-expand')
    return commit(ctx, withExpanded(ctx.getState(), overlay, !ctx.getState().expanded[overlay]))
  }
  if (event.target.closest('[data-drawer-close]')) return closeDrawerAndRestoreFocus(ctx)
  if (event.target.closest('[data-drawer-back]')) {
    const drawer = ctx.getState().drawer
    return commit(ctx, openBucket(ctx.getState(), drawer.click, drawer.rows, drawer.customers, drawer.reason))
  }
  const view = event.target.closest('[data-drawer-view-choice]')
  if (view) return commit(ctx, withDrawerView(ctx.getState(), view.getAttribute('data-drawer-view-choice')))
  const key = event.target.closest('[data-issue-key]')
  if (key) {
    const { body } = await loadIssue(key.getAttribute('data-issue-key'))
    return commit(ctx, openIssue(ctx.getState(), body))
  }
  if (await onMetricOrFinding(ctx, event)) return
  if (await onPrevention(ctx, event)) return
  const mark = event.target.closest('button[data-click]')
  if (mark) await showBucket(ctx, clickFromMark(mark.dataset, ctx.getState().split))
}

const bindTooltips = (ctx) => {
  const showTrendTooltip = (event) => {
    const point = trendPointFromEvent(event)
    if (!point) return
    const tooltip = { i: Number(point.dataset.trendPoint), series: point.dataset.series }
    const current = ctx.getState().tooltip
    if (current?.i === tooltip.i && current?.series === tooltip.series) return
    replaceTrendTooltip(ctx, tooltip)
  }
  const restoreTooltipAfterExit = (event) => {
    if (!trendPoint(event.target) || trendPoint(event.relatedTarget)) return
    const fallback = event.type === 'pointerout'
      ? trendPoint(document.activeElement)
      : ctx.app.querySelector('.trend-hit:hover')
    replaceTrendTooltip(ctx, fallback
      ? { i: Number(fallback.dataset.trendPoint), series: fallback.dataset.series }
      : null)
  }
  ctx.app.addEventListener('pointermove', showTrendTooltip)
  ctx.app.addEventListener('focusin', showTrendTooltip)
  ctx.app.addEventListener('pointerout', restoreTooltipAfterExit)
  ctx.app.addEventListener('focusout', restoreTooltipAfterExit)
}

export function attachManagerEvents(ctx) {
  ctx.app.addEventListener('click', (event) => {
    void onClick(ctx, event).catch((error) => {
      ctx.setReleaseStatus?.({
        kind: 'error',
        message: `Dashboard request failed. ${error.message}`,
      })
    })
  })
  bindTooltips(ctx)
  window.addEventListener('keydown', (event) => {
    const point = event.target.closest?.('.trend-hit[data-trend-point]')
    if (point && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      point.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      return
    }
    if (event.key !== 'Escape' || !ctx.getState().drawer.open) return
    closeDrawerAndRestoreFocus(ctx)
  })
}
