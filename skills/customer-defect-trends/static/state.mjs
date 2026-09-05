export const splitLabels = (split) => (
  split === 'regression'
    ? { yes: 'Regression', no: 'not Regression' }
    : { yes: 'Escalated', no: 'not Escalated' }
)

const emptyDrawer = () => ({
  open: false,
  click: null,
  rows: [],
  customers: [],
  reason: null,
  issue: null,
  view: 'keys',
})

export const initialState = () => ({
  split: 'escalated',
  expanded: { deliverySurface: false, capability: false, customer: false },
  drawer: emptyDrawer(),
})

export const withSplit = (state, split) => ({ ...state, split })

export const withExpanded = (state, overlay, expanded) => ({
  ...state,
  expanded: { ...state.expanded, [overlay]: expanded },
})

export const withDrawerView = (state, view) => ({
  ...state,
  drawer: { ...state.drawer, view },
})

export const openBucket = (state, click, rows, customers = [], reason = null) => ({
  ...state,
  drawer: {
    open: true,
    click,
    rows,
    customers,
    reason,
    issue: null,
    view: 'keys',
  },
})

export const openIssue = (state, issue) => ({
  ...state,
  drawer: { ...state.drawer, open: true, issue },
})

export const closeDrawer = (state) => ({
  ...state,
  drawer: emptyDrawer(),
})

export const clickFromMark = (dataset, split) => {
  const kind = dataset.kind
  const family = kind === 'regression' ? 'escalated' : split
  const click = { kind, split: family, side: dataset.side }
  if (kind === 'rank') return { ...click, overlay: dataset.overlay, slug: dataset.slug }
  if (kind === 'rca') return { ...click, rcaClass: dataset.rcaClass }
  return { ...click, defectRelease: dataset.release ?? '' }
}

export const releaseLabel = (name) => (name === '' ? '(empty)' : name)

export const formatRate = (rate) => `${((rate ?? 0) * 100).toFixed(1)}%`

export const formatDays = (value) => {
  if (value == null) return '—'
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)))
}

export const tokensText = (values) => (values?.length ? values.join(', ') : '—')
