import { formatDays } from '../state.mjs'
import { CHURN_AXIS_LABEL, deliverySeries, hasChurn } from './trend-delivery.mjs'

export const TREND_W = 1040
export const TREND_H = 168
export const TREND_PAD = Object.freeze({ l: 58, r: 58, t: 16, b: 48 })
export const DEFAULT_TYPES = Object.freeze(['all', 'escalated', 'regression'])
export const DEFAULT_METRICS = Object.freeze(['generated', 'fixed'])
export const LEAD_AXIS_MAX = 150

export const niceMax = (max) => {
  if (!max || max <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  const n = max / exp
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return nice * exp
}

export const plotX = (i, n) =>
  TREND_PAD.l + (i / Math.max(1, n - 1)) * (TREND_W - TREND_PAD.l - TREND_PAD.r)

export const plotY = (value, max) =>
  TREND_PAD.t + (1 - value / max) * (TREND_H - TREND_PAD.t - TREND_PAD.b)

export const ticks = (max) => [0, 0.25, 0.5, 0.75, 1].map((part) => Math.round(max * part))

export const shortName = (name) => String(name).split(' ')[0]

const TYPE_META = Object.freeze({
  all: { label: 'All', tone: 'ink' },
  escalated: { label: 'Escalated', tone: 'yes' },
  regression: { label: 'Regression', tone: 'reg' },
})

const METRIC_META = Object.freeze({
  generated: { label: 'Report-build', dashed: false, kind: 'generated' },
  fixed: { label: 'Release assignment', dashed: true, kind: 'volume' },
})

const typeBucket = (type) => {
  if (type === 'escalated') return { type, split: 'escalated', side: 'yes' }
  if (type === 'regression') return { type, split: 'regression', side: 'yes' }
  return { type: 'all' }
}

const seriesValue = (series, index) => series.formatValue?.(series.values[index]) ?? series.values[index]

const pointTip = (row, index, series) => [
  row.name,
  `${series.label} ${seriesValue(series, index)}`,
]

const sideVolume = (bucket, split) => bucket.splits?.[split]?.yes?.volume ?? 0
const sideLead = (bucket, split, field) => bucket.splits?.[split]?.yes?.leadTime?.[field] ?? null
const generatedSide = (bucket, split) => bucket.generatedSplits?.[split]?.yes ?? 0

export function toTrendRows(buckets) {
  return buckets.map((bucket) => ({
    name: bucket.name,
    n: bucket.volume ?? 0,
    generatedAll: bucket.generated ?? 0,
    generatedEsc: generatedSide(bucket, 'escalated'),
    generatedReg: generatedSide(bucket, 'regression'),
    volumeAll: bucket.volume ?? 0,
    volumeEsc: sideVolume(bucket, 'escalated'),
    volumeReg: sideVolume(bucket, 'regression'),
    medAll: bucket.leadTime?.medianDays ?? null,
    p75All: bucket.leadTime?.p75Days ?? null,
    medEsc: sideLead(bucket, 'escalated', 'medianDays'),
    p75Esc: sideLead(bucket, 'escalated', 'p75Days'),
    medReg: sideLead(bucket, 'regression', 'medianDays'),
    p75Reg: sideLead(bucket, 'regression', 'p75Days'),
    featuresReleased: bucket.featuresReleased ?? 0,
    churnLoc: bucket.churnLoc ?? null,
  }))
}

export const controlsOf = (controls) => ({
  types: controls?.types ?? DEFAULT_TYPES,
  volumeMetrics: controls?.volumeMetrics ?? DEFAULT_METRICS,
})

const volumeField = (metric, type) => {
  if (metric === 'generated') {
    if (type === 'escalated') return 'generatedEsc'
    if (type === 'regression') return 'generatedReg'
    return 'generatedAll'
  }
  if (type === 'escalated') return 'volumeEsc'
  if (type === 'regression') return 'volumeReg'
  return 'volumeAll'
}

const leadField = (stat, type) => {
  const prefix = stat === 'median' ? 'med' : 'p75'
  if (type === 'escalated') return `${prefix}Esc`
  if (type === 'regression') return `${prefix}Reg`
  return `${prefix}All`
}

const visibleMax = (series, axis) => Math.max(
  0,
  ...series.filter((item) => item.axis === axis)
    .flatMap((item) => item.values)
    .filter((value) => value != null),
)

const volumeAxis = (key, side, series) => ({
  key,
  side,
  label: METRIC_META[key].label,
  max: niceMax(visibleMax(series, key)),
})

const volumeSeries = (rows, types, volumeMetrics, axisKey) => types.flatMap((type) =>
  volumeMetrics.map((metric) => {
    const meta = METRIC_META[metric]
    const typeMeta = TYPE_META[type]
    return {
      key: `${metric}-${type}`,
      label: `${meta.label} (${typeMeta.label})`,
      values: rows.map((row) => row[volumeField(metric, type)]),
      dashed: meta.dashed,
      tone: typeMeta.tone,
      axis: axisKey,
      bucket: { kind: meta.kind, ...typeBucket(type) },
    }
  }),
)

const countAxis = (series) => ({
  key: 'count',
  side: 'left',
  label: 'Tickets',
  max: niceMax(visibleMax(series, 'count')),
})

const churnAxis = (rows) => ({
  key: 'churn',
  side: 'right',
  label: CHURN_AXIS_LABEL,
  max: niceMax(Math.max(0, ...rows.map((row) => row.churnLoc).filter((value) => value != null))),
})

const volumeModel = (rows, { types, volumeMetrics }) => {
  const shared = volumeMetrics.includes('generated') && volumeMetrics.includes('fixed')
  const axisKey = shared ? 'count' : volumeMetrics[0]
  const series = [
    ...volumeSeries(rows, types, volumeMetrics, axisKey),
    ...deliverySeries(rows, axisKey),
  ]
  const axes = [
    ...(shared ? [countAxis(series)] : [volumeAxis(volumeMetrics[0], 'left', series)]),
    ...(hasChurn(rows) ? [churnAxis(rows)] : []),
  ]
  return {
    title: 'Volume — chronological trend',
    yLabel: 'Tickets',
    axes,
    series,
    tip: pointTip,
  }
}

const leadItem = (rows, type, stat) => {
  const typeMeta = TYPE_META[type]
  return {
    key: `${stat}-${type}`,
    label: `${stat === 'median' ? 'Median' : 'p75'} (${typeMeta.label})`,
    values: rows.map((row) => row[leadField(stat, type)]),
    dashed: stat === 'p75',
    tone: typeMeta.tone,
    bucket: { kind: 'leadTime', ...typeBucket(type) },
    formatValue: formatDays,
  }
}

const leadModel = (rows, { types }) => ({
  title: 'Fix lead time — chronological trend',
  yLabel: 'Days',
  axes: [{
    key: 'lead',
    side: 'left',
    label: 'Days',
    max: LEAD_AXIS_MAX,
    formatTick: formatDays,
  }],
  series: types.flatMap((type) => [leadItem(rows, type, 'median'), leadItem(rows, type, 'p75')]),
  formatAxisTick: formatDays,
  tip: pointTip,
})

export function trendModel(rows, tab, controls) {
  const resolved = controlsOf(controls)
  if (tab === 'lead') return leadModel(rows, resolved)
  return volumeModel(rows, resolved)
}
