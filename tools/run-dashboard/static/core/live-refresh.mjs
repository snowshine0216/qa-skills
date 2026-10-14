import { api } from './api.mjs'
import { isRenderableLiveExecution, liveExecutionNode, renderLiveExecution,
  replaceLiveExecutionNode } from '../views/live-execution.mjs'

const INTERVAL_MS = 15000
const REQUEST_TIMEOUT_MS = 10000
const LIVE_PROGRESS_SCHEMA = 'qbt-live-progress/v1'
const terminal = (live) => ['completed', 'completed_partial'].includes(live?.control_state)
const owned = (ctx, token) => ctx.state.liveRefresh?.token === token
const ownsRequest = (ctx, token, requestToken) => owned(ctx, token)
  && ctx.state.liveRefresh?.inflight?.token === requestToken
const sameRun = (ctx, state) => ctx.state.nav === state.nav
  && ctx.state.level === 2
  && ctx.state.detail?.run?.run_id === state.runId
const replace = (ctx, state) => ctx.transition((current) => ({
  ...current,
  liveRefresh: state ? Object.freeze(state) : null,
}))

function clearTimer(ctx) {
  const state = ctx.state.liveRefresh
  if (!state || state.timer === null) return state
  ctx.window.clearTimeout(state.timer)
  const next = { ...state, timer: null }
  replace(ctx, next)
  return next
}

function schedule(ctx) {
  const state = ctx.state.liveRefresh
  if (!state || state.timer !== null || state.inflight || state.paused || state.complete) return
  if (ctx.document.hidden || !sameRun(ctx, state)) return
  const timer = ctx.window.setTimeout(() => {
    if (!owned(ctx, state.token)) return
    replace(ctx, { ...ctx.state.liveRefresh, timer: null })
    void refresh(ctx, { manual: false })
  }, state.intervalMs)
  replace(ctx, { ...state, timer })
}

function finish(ctx, token, requestToken) {
  if (!ownsRequest(ctx, token, requestToken)) return
  replace(ctx, { ...ctx.state.liveRefresh, inflight: null })
  schedule(ctx)
}

function preflight(ctx, live) {
  const validSchema = live !== null && typeof live === 'object' && !Array.isArray(live)
    && live.schema_version === LIVE_PROGRESS_SCHEMA
  if (!validSchema || !isRenderableLiveExecution(live)) return { accepted: false, node: null }
  try { return { accepted: true, node: liveExecutionNode(ctx, live, { stale: false }) } }
  catch { return { accepted: false, node: null } }
}

function renderFallback(ctx, live) {
  try { return renderLiveExecution(ctx, live) }
  catch { return null }
}

function apply(ctx, token, requestToken, live) {
  const state = ctx.state.liveRefresh
  if (!state || !ownsRequest(ctx, token, requestToken) || !sameRun(ctx, state)) return
  const candidate = preflight(ctx, live)
  if (!candidate.accepted) {
    fail(ctx, token, requestToken)
    return
  }
  ctx.transition((current) => ({ ...current,
    detail: { ...current.detail, live_progress: live },
    liveRefresh: Object.freeze({ ...current.liveRefresh, complete: terminal(live), lastValid: live, stale: false }),
  }))
  replaceLiveExecutionNode(ctx, candidate.node)
}

function fail(ctx, token, requestToken) {
  const state = ctx.state.liveRefresh
  if (!state || !ownsRequest(ctx, token, requestToken) || !sameRun(ctx, state)) return
  replace(ctx, { ...state, stale: true })
  renderFallback(ctx, state.lastValid)
}

function boundedRequest(ctx, state, controller) {
  let timeout
  const expired = new Promise((_, reject) => {
    timeout = ctx.window.setTimeout(() => {
      controller.abort()
      reject(new Error('Live refresh timed out'))
    }, state.timeoutMs)
  })
  return {
    promise: Promise.race([api(ctx, state.path, { signal: controller.signal }), expired]),
    clear: () => ctx.window.clearTimeout(timeout),
  }
}

function refresh(ctx, { manual = true } = {}) {
  const original = ctx.state.liveRefresh
  if (!original || original.inflight || ctx.document.hidden || !sameRun(ctx, original)) return Promise.resolve(null)
  if (original.complete && !manual) return Promise.resolve(null)
  const state = clearTimer(ctx) ?? original
  const requestToken = Symbol('live-request')
  const controller = new AbortController()
  const bounded = boundedRequest(ctx, state, controller)
  const request = bounded.promise
    .then((body) => apply(ctx, state.token, requestToken, body.detail?.live_progress ?? null))
    .catch(() => fail(ctx, state.token, requestToken))
    .finally(() => {
      bounded.clear()
      finish(ctx, state.token, requestToken)
    })
  replace(ctx, { ...ctx.state.liveRefresh,
    inflight: Object.freeze({ token: requestToken, controller, request }) })
  return request
}

function dispose(ctx) {
  const state = clearTimer(ctx)
  if (!state) return
  state.inflight?.controller.abort()
  ctx.document.removeEventListener('visibilitychange', state.visibility)
  ctx.document.removeEventListener('live-refresh-request', state.manual)
  replace(ctx, null)
}

function setActive(ctx, active) {
  const state = clearTimer(ctx)
  if (!state) return
  replace(ctx, { ...state, paused: !active })
  if (active && !ctx.document.hidden) void refresh(ctx, { manual: false })
}

function start(ctx, { skill, feature, runId }, intervalMs, timeoutMs) {
  dispose(ctx)
  const live = ctx.state.detail?.live_progress
  if (!live) return null
  const token = Symbol(runId)
  const visibility = () => setActive(ctx, !ctx.document.hidden && ctx.state.level === 2)
  const manual = () => { void refresh(ctx, { manual: true }) }
  const state = { token, runId, nav: ctx.state.nav,
    path: `/api/run/${encodeURIComponent(skill)}/${encodeURIComponent(feature)}/${encodeURIComponent(runId)}`,
    complete: terminal(live), lastValid: live, stale: false, timer: null, inflight: null, paused: false,
    intervalMs, timeoutMs, visibility, manual }
  replace(ctx, state)
  ctx.document.addEventListener('visibilitychange', visibility)
  ctx.document.addEventListener('live-refresh-request', manual)
  schedule(ctx)
  return ctx.state.liveRefresh
}

export const createLiveRefreshOwner = ({ intervalMs = INTERVAL_MS, timeoutMs = REQUEST_TIMEOUT_MS } = {}) => Object.freeze({
  start: (ctx, options) => start(ctx, options, intervalMs, timeoutMs),
  refresh,
  dispose,
  setActive,
})
export const startLiveRefresh = (ctx, options) => start(ctx, options, INTERVAL_MS, REQUEST_TIMEOUT_MS)
export const refreshLiveExecution = (ctx) => refresh(ctx, { manual: true })
export const disposeLiveRefresh = (ctx) => { dispose(ctx) }
export const setLiveRefreshActive = (ctx, active) => { setActive(ctx, active) }
