import { emptyNavigationState } from './navigation/state.mjs'

export const splitLabels = (split) => {
  if (split === 'regression') return { yes: 'Regression', no: 'not Regression' }
  if (split === 'done') return { yes: 'Done', no: 'not Done' }
  return { yes: 'Escalated', no: 'not Escalated' }
}

export const emptyDrawer = () => ({
  open: false,
  kind: null,
  click: null,
  rows: [],
  customers: [],
  reason: null,
  issue: null,
  metric: null,
  finding: null,
  prevention: null,
  view: 'keys',
  returnFocus: null,
})

export const RELEASE_TYPES = Object.freeze(['all', 'escalated', 'regression'])
export const VOLUME_METRICS = Object.freeze(['generated', 'fixed'])

export const initialState = () => ({
  split: 'escalated',
  chartTab: 'volume',
  releaseTypes: [...RELEASE_TYPES],
  volumeMetrics: [...VOLUME_METRICS],
  tooltip: null,
  featureRelease: null,
  expanded: { deliverySurface: false, capability: false, customer: false },
  drawer: emptyDrawer(),
  ...emptyNavigationState(),
})

const toggleMembership = (selected, value, canonical) => {
  if (!canonical.includes(value)) return selected
  const next = selected.includes(value)
    ? selected.filter((item) => item !== value)
    : [...selected, value]
  if (next.length === 0) return selected
  return canonical.filter((item) => next.includes(item))
}

export const withSplit = (state, split) => ({ ...state, split, tooltip: null })

export const withFeatureRelease = (state, featureRelease) => (
  state.featureRelease === featureRelease ? state : { ...state, featureRelease }
)

export const withChartTab = (state, chartTab) => ({ ...state, chartTab, tooltip: null })

export const withReleaseTypes = (state, type) => {
  const releaseTypes = toggleMembership(state.releaseTypes, type, RELEASE_TYPES)
  if (releaseTypes === state.releaseTypes) return state
  return { ...state, releaseTypes, tooltip: null }
}

export const withVolumeMetrics = (state, metric) => {
  const volumeMetrics = toggleMembership(state.volumeMetrics, metric, VOLUME_METRICS)
  if (volumeMetrics === state.volumeMetrics) return state
  return { ...state, volumeMetrics, tooltip: null }
}

export const withTooltip = (state, tooltip) => ({ ...state, tooltip })

export const withExpanded = (state, overlay, expanded) => ({
  ...state,
  expanded: { ...state.expanded, [overlay]: expanded },
})

export const withDrawerView = (state, view) => ({
  ...state,
  drawer: { ...state.drawer, view },
})

export const trendFocusTarget = (dataset) => ({
  series: dataset.series,
  release: dataset.release ?? '',
  point: Number(dataset.trendPoint),
})

export const openBucket = (
  state,
  click,
  rows,
  customers = [],
  reason = null,
  returnFocus = state.drawer.returnFocus,
) => ({
  ...state,
  drawer: {
    open: true,
    kind: 'bucket',
    click,
    rows,
    customers,
    reason,
    issue: null,
    metric: null,
    finding: null,
    prevention: null,
    view: 'keys',
    returnFocus,
  },
})

export const openIssue = (state, issue) => ({
  ...state,
  drawer: { ...state.drawer, open: true, kind: 'issue', issue },
})

export const openMembers = (state, metric, returnFocus = state.drawer.returnFocus) => ({
  ...state,
  drawer: {
    ...emptyDrawer(),
    open: true,
    kind: 'members',
    metric,
    returnFocus,
  },
})

export const openFinding = (state, finding, returnFocus = state.drawer.returnFocus) => ({
  ...state,
  drawer: {
    ...emptyDrawer(),
    open: true,
    kind: 'finding',
    finding,
    returnFocus,
  },
})

export const openPrevention = (state, prevention, returnFocus = state.drawer.returnFocus) => ({
  ...state,
  drawer: {
    ...emptyDrawer(),
    open: true,
    kind: 'prevention',
    prevention,
    returnFocus,
  },
})

export const closeDrawer = (state) => ({
  ...state,
  drawer: emptyDrawer(),
})

const releaseClick = (dataset) => {
  const click = { kind: dataset.kind, defectRelease: dataset.release ?? '' }
  if (dataset.type === 'escalated') return { ...click, split: 'escalated', side: 'yes' }
  if (dataset.type === 'regression') return { ...click, split: 'regression', side: 'yes' }
  return click
}

export const clickFromMark = (dataset, split) => {
  const kind = dataset.kind
  if (kind === 'volume' || kind === 'generated' || kind === 'leadTime') return releaseClick(dataset)
  const family = kind === 'regression'
    ? 'escalated'
    : kind === 'rank' && dataset.overlay === 'customer'
      ? 'done'
      : split
  const click = { kind, split: family, side: dataset.side }
  if (kind === 'rank') return { ...click, overlay: dataset.overlay, slug: dataset.slug }
  if (kind === 'rca') return { ...click, rcaClass: dataset.rcaClass }
  return { ...click, defectRelease: dataset.release ?? '' }
}

export const clickFromTrend = (dataset) => {
  if (dataset.type) return releaseClick(dataset)
  const click = { kind: dataset.kind, defectRelease: dataset.release ?? '' }
  if (!dataset.split || !dataset.side) return click
  return { ...click, split: dataset.split, side: dataset.side }
}

export const releaseLabel = (name) => (name === '' ? '(empty)' : name)

export const formatRate = (rate) => `${((rate ?? 0) * 100).toFixed(1)}%`

export const formatDays = (value) => {
  if (value == null) return '—'
  return Number(value).toFixed(1)
}

export const tokensText = (values) => (values?.length ? values.join(', ') : '—')
