import { isTrackedCalendarRelease } from '../scripts/lib/series/defectRelease.mjs'
import { markButton } from './charts/bar.mjs'
import { leadMarkButton } from './charts/lead-mark.mjs'
import { renderTrend } from './charts/trend.mjs'
import { toTrendRows } from './charts/trend-model.mjs'
import { escapeHtml } from './escape.mjs'
import { renderReleaseControls } from './release-controls.mjs'
import { formatRate, releaseLabel, RELEASE_TYPES, VOLUME_METRICS } from './state.mjs'

export const CALENDAR_CAPTION =
  'Tabs switch the chronological trend and the detail chart. Volume plots report-build calendar versus Defect Release assignment; neither series is introduction, deployment, or proven fix. Features released share that count scale; code churn uses a separate LOC axis. Chips filter types and those two volume metrics, not the delivery overlays. Hover or focus a trend point for values; click it to open the matching bucket.'

const TYPE_SPECS = Object.freeze([
  { key: 'all', label: 'All', tone: 'ink' },
  { key: 'escalated', label: 'Escalated', tone: 'yes' },
  { key: 'regression', label: 'Regression', tone: 'reg' },
])

export const filterTrackedCalendarBuckets = (buckets) =>
  buckets.filter((bucket) => isTrackedCalendarRelease(bucket.name))

export const trendRowsFor = (buckets) =>
  toTrendRows(filterTrackedCalendarBuckets(buckets))

const selectedTypes = (state) => state.releaseTypes ?? [...RELEASE_TYPES]
const selectedMetrics = (state) => state.volumeMetrics ?? [...VOLUME_METRICS]
const typeSpec = (key) => TYPE_SPECS.find((item) => item.key === key)

const typeGenerated = (bucket, type) => (
  type === 'all' ? (bucket.generated ?? 0) : (bucket.generatedSplits?.[type]?.yes ?? 0)
)

const typeVolume = (bucket, type) => (
  type === 'all' ? bucket.volume : (bucket.splits?.[type]?.yes?.volume ?? 0)
)

const typeLead = (bucket, type) => (
  type === 'all'
    ? (bucket.leadTime ?? { nDone: 0, medianDays: null, p75Days: null })
    : (bucket.splits?.[type]?.yes?.leadTime ?? { nDone: 0, medianDays: null, p75Days: null })
)

const summaryType = (types) => (types.length === 1 ? types[0] : 'all')

const volumeValues = (bucket, types, metrics) => types.flatMap((type) =>
  metrics.map((metric) => (metric === 'generated' ? typeGenerated(bucket, type) : typeVolume(bucket, type))),
)

const volumeMax = (buckets, types, metrics) => Math.max(
  1,
  ...buckets.flatMap((bucket) => volumeValues(bucket, types, metrics)),
)

const leadMax = (buckets, types) => Math.max(
  1,
  ...buckets.flatMap((bucket) => types.map((type) => typeLead(bucket, type).p75Days ?? 0)),
)

const volumeMarks = (bucket, types, metrics, max) => types.flatMap((type) => {
  const spec = typeSpec(type)
  return metrics.map((metric) => markButton({
    kind: metric === 'generated' ? 'generated' : 'volume',
    type,
    label: `${metric === 'generated' ? 'Report-build' : 'Release assignment'} (${spec.label})`,
    value: metric === 'generated' ? typeGenerated(bucket, type) : typeVolume(bucket, type),
    max,
    tone: spec.tone,
    release: bucket.name,
  }))
}).join('')

const volumeSummary = (bucket, types) => {
  const key = summaryType(types)
  const text = `report-build ${typeGenerated(bucket, key)} · assignment ${typeVolume(bucket, key)}`
  if (!types.includes('regression')) return text
  return `${text} · reg ${bucket.regression.count} · ${formatRate(bucket.regression.rate)}`
}

const volumeRow = (bucket, types, metrics, max) => `
  <div class="chart-row">
    <div class="name">${escapeHtml(releaseLabel(bucket.name))}</div>
    <div class="pair">${volumeMarks(bucket, types, metrics, max)}</div>
    <div class="n">${escapeHtml(volumeSummary(bucket, types))}</div>
  </div>
`

const leadRow = (bucket, types, max) => `
  <div class="chart-row">
    <div class="name">${escapeHtml(releaseLabel(bucket.name))}</div>
    <div class="pair">
      ${types.map((type) => leadMarkButton({
        type,
        label: typeSpec(type).label,
        stats: typeLead(bucket, type),
        max,
        release: bucket.name,
        tone: typeSpec(type).tone,
      })).join('')}
    </div>
  </div>
`

const volumeChart = (buckets, types, metrics) => `
  <div data-chart="volume">
    <h3>Volume</h3>
    ${buckets.map((bucket) => volumeRow(bucket, types, metrics, volumeMax(buckets, types, metrics))).join('')}
  </div>
`

const leadChart = (buckets, types) => `
  <div data-chart="leadTime">
    <h3>Fix lead time (median + p75, days)</h3>
    ${buckets.map((bucket) => leadRow(bucket, types, leadMax(buckets, types))).join('')}
  </div>
`

const packCaption = (pack) => {
  const unlabeled = pack.generatedUnlabeled ?? 0
  if (unlabeled === 0) return CALENDAR_CAPTION
  return `${CALENDAR_CAPTION} Unlabeled builds ${unlabeled}.`
}

const trendControls = (state) => ({
  types: selectedTypes(state),
  volumeMetrics: selectedMetrics(state),
})

export function renderRelease(series, title, pack, state) {
  const tab = state.chartTab === 'lead' ? 'lead' : 'volume'
  const types = selectedTypes(state)
  const metrics = selectedMetrics(state)
  const buckets = filterTrackedCalendarBuckets(pack.buckets)
  const detail = tab === 'lead'
    ? leadChart(buckets, types)
    : volumeChart(buckets, types, metrics)
  return `
    <section class="block" data-release-series="${escapeHtml(series)}">
      <h2>${escapeHtml(title)}</h2>
      <p class="caption">${escapeHtml(packCaption(pack))}</p>
      <div class="release-stack">
        ${renderReleaseControls(state)}
        ${renderTrend(trendRowsFor(pack.buckets), tab, trendControls(state), state.tooltip)}
        ${detail}
      </div>
    </section>
  `
}
