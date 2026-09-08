import { escapeHtml } from './escape.mjs'
import {
  RELEASE_TYPES, VOLUME_METRICS, withChartTab, withReleaseTypes, withVolumeMetrics,
} from './state.mjs'

const TYPE_LABELS = Object.freeze({
  all: 'All',
  escalated: 'Escalated',
  regression: 'Regression',
})

const METRIC_LABELS = Object.freeze({
  generated: 'Report-build',
  fixed: 'Release assignment',
})

const chip = (attr, value, label, pressed) =>
  `<button type="button" ${attr}="${escapeHtml(value)}" aria-pressed="${pressed}">${escapeHtml(label)}</button>`

const tabButton = (tab, value, label) =>
  `<button type="button" data-chart-tab="${value}" aria-pressed="${tab === value}">${escapeHtml(label)}</button>`

export function renderReleaseControls(state) {
  const tab = state.chartTab ?? 'volume'
  const types = state.releaseTypes ?? [...RELEASE_TYPES]
  const metrics = state.volumeMetrics ?? [...VOLUME_METRICS]
  const typeRow = `
    <div class="release-chips" role="group" aria-label="Release types">
      ${RELEASE_TYPES.map((type) => chip(
        'data-release-type',
        type,
        TYPE_LABELS[type],
        types.includes(type),
      )).join('')}
    </div>
  `
  const metricRow = tab === 'volume'
    ? `
    <div class="release-chips" role="group" aria-label="Volume metrics">
      ${VOLUME_METRICS.map((metric) => chip(
        'data-volume-metric',
        metric,
        METRIC_LABELS[metric],
        metrics.includes(metric),
      )).join('')}
    </div>
  `
    : ''
  return `
    <div class="release-tabs" role="group" aria-label="Calendar-shaped charts">
      ${tabButton(tab, 'volume', 'Volume')}
      ${tabButton(tab, 'lead', 'Fix lead time')}
    </div>
    ${typeRow}
    ${metricRow}
  `
}

export function applyReleaseControl(state, target) {
  const tab = target.closest?.('[data-chart-tab]')
  if (tab) return withChartTab(state, tab.getAttribute('data-chart-tab'))
  const type = target.closest?.('[data-release-type]')
  if (type) return withReleaseTypes(state, type.getAttribute('data-release-type'))
  const metric = target.closest?.('[data-volume-metric]')
  if (metric) return withVolumeMetrics(state, metric.getAttribute('data-volume-metric'))
  return null
}
