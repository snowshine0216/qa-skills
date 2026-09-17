import { closeDrawer, emptyDrawer } from '../state.mjs'

const closedDetail = (generation = 0) => ({
  generation,
  status: 'closed',
  pin: null,
  error: null,
})

const samePin = (left, pin) => (
  left?.metricId === pin?.metricId
  && left?.release === pin?.release
  && left?.bundleVersion === pin?.bundleVersion
  && (left?.surface ?? null) === (pin?.surface ?? null)
)

const nextGeneration = (state) => (state.metricDetail?.generation ?? 0) + 1

const membersDrawer = (metric, returnFocus) => ({
  ...emptyDrawer(),
  open: true,
  kind: 'members',
  metric,
  returnFocus,
})

export function invalidateMetricRequest(state) {
  const generation = nextGeneration(state)
  const membersOpen = state.drawer?.kind === 'members' || state.drawer?.kind === 'comparison'
  return {
    ...state,
    metricDetail: closedDetail(generation),
    ...(membersOpen ? { drawer: emptyDrawer() } : {}),
  }
}

export function beginMetricRequest(state, pin) {
  const generation = nextGeneration(state)
  return {
    ...state,
    metricDetail: { generation, status: 'loading', pin, error: null },
    drawer: membersDrawer({
      metricId: pin.metricId,
      status: 'loading',
      pin,
    }, pin.metricId),
  }
}

const canCommit = (state, generation, pin) => (
  state.metricDetail?.status !== 'closed'
  && state.metricDetail?.generation === generation
  && samePin(state.metricDetail?.pin, pin)
)

export function resolveMetricRequest(state, { generation, pin, body, error } = {}) {
  if (!canCommit(state, generation, pin)) return state
  if (error) {
    const message = error.message ?? String(error)
    return {
      ...state,
      metricDetail: { ...state.metricDetail, status: 'error', error: message },
      drawer: membersDrawer({
        metricId: pin.metricId,
        status: 'error',
        reason: message,
        pin,
      }, state.drawer.returnFocus),
    }
  }
  return {
    ...state,
    metricDetail: { ...state.metricDetail, status: 'ready', error: null },
    drawer: membersDrawer({ ...body, pin }, state.drawer.returnFocus),
  }
}

export function closeMetricDrawer(state) {
  return invalidateMetricRequest(closeDrawer(state))
}
