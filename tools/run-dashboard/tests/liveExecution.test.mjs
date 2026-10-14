import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import { liveExecutionNode } from '../static/views/live-execution.mjs'
import { createLiveRefreshOwner, refreshLiveExecution, startLiveRefresh, disposeLiveRefresh, setLiveRefreshActive } from '../static/core/live-refresh.mjs'

const live = { schema_version: 'qbt-live-progress/v1', control_state: 'paused_blocker', coverage: { units: { total: 4, held_attempted: 0, held_unattempted: 2, status_counts: { running: 1 } } }, blockers: [{ prerequisite_id: 'fixture-C', state: 'confirmed', evidence_refs: ['control/evidence.json'] }], liveness: { child: { status: 'stale' }, meaningful_progress: { summary: 'Waiting at login' } }, next_action: { action: 'repair_prerequisite' } }
const expectStaleViews = (ctx, state) => {
  expect(state.liveRefresh.stale).toBe(true)
  expect(ctx.document.querySelector('#live-execution').classList.contains('is-stale')).toBe(true)
  expect(liveExecutionNode(ctx, state.detail.live_progress).classList.contains('is-stale')).toBe(true)
  expect(liveExecutionNode(ctx, state.detail.live_progress).textContent).toContain('stale')
  expect(liveExecutionNode(ctx, state.detail.live_progress, { stale: false }).classList.contains('is-stale')).toBe(false)
}
const expectFreshView = (ctx, state) => {
  expect(state.liveRefresh.stale).toBe(false)
  expect(liveExecutionNode(ctx, state.detail.live_progress).classList.contains('is-stale')).toBe(false)
}
const malformedRefreshHarness = (malformed, initial = live) => {
  const window = new JSDOM('<body><div id="live-execution"></div></body>').window
  Object.defineProperty(window.document, 'hidden', { configurable: true, value: false })
  const state = { level: 2, nav: 13, detail: { run: { run_id: 'r1' }, live_progress: initial } }
  const ctx = { window, document: window.document, get state() { return state },
    transition: (next) => Object.assign(state, typeof next === 'function' ? next(state) : next),
    fetch: vi.fn(async () => ({ ok: true, headers: new window.Headers(),
      json: async () => ({ detail: { live_progress: malformed } }) })),
    liveRefresh: createLiveRefreshOwner({ intervalMs: 60000 }) }
  ctx.liveRefresh.start(ctx, { skill: 'qa-browser-test', feature: 'F', runId: 'r1' })
  return { ctx, state }
}
describe('live execution dashboard', () => {
  it('renders raw policy admission reason and exact operator action in the live card', () => {
    const window = new JSDOM('<body></body>').window
    const planDigest = 'a'.repeat(64)
    const admission = { ...live, policy_admission: { state: 'needs_attention',
      reason: 'mapping_unsupported', affected_unit_ids: ['U-A', 'U-B'], plan_digest: planDigest,
      raw_capabilities: [{ source_scenario_id: 'scenario-01', token: 'column-axis', op: '=' }] },
    next_action: { action: 'obtain_supported_mapping', reason: 'mapping_unsupported' } }
    const node = liveExecutionNode({ document: window.document,
      state: { detail: { run: { skill: 'qa-browser-test', feature: 'F', run_id: 'r1' } } } }, admission)

    expect(node.textContent).toContain('mapping unsupported')
    expect(node.textContent).toContain('column-axis =')
    expect(node.textContent).toContain('U-A · U-B')
    expect(node.querySelector(`[title="${planDigest}"]`).textContent).toContain(planDigest.slice(0, 12))
    expect(node.textContent).toContain('obtain supported mapping')
  })

  it('projects current journal truth over stale reports without writes', () => {
    const window = new JSDOM('<body></body>').window
    const node = liveExecutionNode({ document: window.document, state: { detail: { run: { skill: 'qa-browser-test', feature: 'F', run_id: 'r1' } } } }, live)
    expect(node.textContent).toContain('fixture-C')
    expect(node.textContent).toContain('0 attempted · 2 unattempted')
    expect(node.textContent).toContain('repair prerequisite')
    expect(node.querySelector('a').textContent).toBe('control/evidence.json')
  })
  it('does not render or poll a non-QBT detail without live progress', () => {
    const window = new JSDOM('<body></body>').window
    const state = { level: 2, nav: 1, detail: { run: { run_id: 'other' }, live_progress: null } }
    const ctx = { window, document: window.document, get state() { return state },
      transition: (next) => Object.assign(state, next), fetch: vi.fn(), liveRefresh: createLiveRefreshOwner() }

    expect(liveExecutionNode(ctx, null)).toBeNull()
    expect(startLiveRefresh(ctx, { skill: 'other', feature: 'F', runId: 'other' })).toBeNull()
    expect(ctx.fetch).not.toHaveBeenCalled()
  })

  it('serializes timer refresh and rejects a delayed response after navigation', async () => {
    const window = new JSDOM('<body><div id="live-execution"></div><textarea id="draft">keep me</textarea></body>').window
    const scheduled = []
    window.setTimeout = vi.fn((callback) => { scheduled.push(callback); return scheduled.length })
    window.clearTimeout = vi.fn()
    Object.defineProperty(window.document, 'hidden', { configurable: true, value: false })
    let resolveFetch
    const state = { level: 2, nav: 7, detail: { run: { run_id: 'r1' }, live_progress: live } }
    const ctx = { window, document: window.document, get state() { return state },
      transition: (next) => Object.assign(state, typeof next === 'function' ? next(state) : next),
      fetch: vi.fn(() => new Promise((resolve) => { resolveFetch = resolve })), liveRefresh: createLiveRefreshOwner() }
    const session = startLiveRefresh(ctx, { skill: 'qa-browser-test', feature: 'F', runId: 'r1' })
    expect(scheduled).toHaveLength(1)
    const pending = scheduled.shift()()
    expect(ctx.fetch).toHaveBeenCalledTimes(1)
    expect(ctx.fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
    expect(scheduled).toHaveLength(1)
    state.nav = 8
    state.detail = { run: { run_id: 'r2' }, live_progress: live }
    resolveFetch({ ok: true, headers: new window.Headers(), json: async () => ({ detail: { live_progress: { ...live, control_state: 'completed' } } }) })
    await pending
    expect(window.document.querySelector('#draft').value).toBe('keep me')
    expect(state.detail.run.run_id).toBe('r2')
    expect(state.detail.live_progress.control_state).toBe('paused_blocker')
    disposeLiveRefresh(ctx)
  })

  it('keeps a timed-out live snapshot stale across detail rerender until accepted refresh', async () => {
    const window = new JSDOM('<body><div id="live-execution"></div><textarea id="draft">keep me</textarea></body>').window
    const scheduled = new Map()
    let timerId = 0
    window.setTimeout = vi.fn((callback, delay) => { timerId += 1; scheduled.set(timerId, { callback, delay }); return timerId })
    window.clearTimeout = vi.fn((id) => scheduled.delete(id))
    Object.defineProperty(window.document, 'hidden', { configurable: true, value: false })
    let resolveHung
    let hungSignal
    const completed = { ...live, control_state: 'completed' }
    const state = { level: 2, nav: 11, detail: { run: { run_id: 'r1' }, live_progress: live } }
    const ctx = { window, document: window.document, get state() { return state },
      transition: (next) => Object.assign(state, typeof next === 'function' ? next(state) : next),
      fetch: vi.fn((_path, options = {}) => {
        if (!resolveHung) {
          hungSignal = options.signal
          return new Promise((resolve) => { resolveHung = resolve })
        }
        return Promise.resolve({ ok: true, headers: new window.Headers(), json: async () => ({ detail: { live_progress: completed } }) })
      }), liveRefresh: createLiveRefreshOwner({ intervalMs: 60000, timeoutMs: 100 }) }

    ctx.liveRefresh.start(ctx, { skill: 'qa-browser-test', feature: 'F', runId: 'r1' })
    const timedOut = refreshLiveExecution(ctx)
    expect(hungSignal).toBeInstanceOf(AbortSignal)
    expect([...scheduled.values()].map(({ delay }) => delay)).toEqual([100])
    scheduled.values().next().value.callback()
    await timedOut
    expect(hungSignal.aborted).toBe(true)
    expect(state.detail.live_progress).toBe(live)
    expectStaleViews(ctx, state)

    expect([...scheduled.values()].map(({ delay }) => delay)).toEqual([60000])
    scheduled.values().next().value.callback()
    await vi.waitFor(() => expect(state.detail.live_progress).toEqual(completed))
    expect(ctx.fetch).toHaveBeenCalledTimes(2)
    expectFreshView(ctx, state)

    state.nav = 12
    state.detail = { run: { run_id: 'r2' }, live_progress: live }
    ctx.liveRefresh.start(ctx, { skill: 'qa-browser-test', feature: 'F', runId: 'r2' })
    expectFreshView(ctx, state)
    ctx.liveRefresh.dispose(ctx)
    expect(state.liveRefresh).toBeNull()
    resolveHung({ ok: true, headers: new window.Headers(), json: async () => ({ detail: { live_progress: { ...live, control_state: 'failed' } } }) })
    await Promise.resolve()
    await Promise.resolve()
    expect(state.detail.run.run_id).toBe('r2')
    expect(state.detail.live_progress).toBe(live)
    expect(window.document.querySelector('#draft').value).toBe('keep me')
  })

  it.each([
    ['null live progress', null],
    ['empty live progress', {}],
    ['wrong schema', { ...live, schema_version: 'other-live-progress/v1' }],
    ['blockers', { ...live, blockers: {} }],
    ['evidence_refs', { ...live, blockers: [{ ...live.blockers[0], evidence_refs: {} }] }],
    ['evidence_refs member', { ...live, blockers: [{ ...live.blockers[0], evidence_refs: [{ toString: 'not a function' }] }] }],
    ['blocker text', { ...live, blockers: [{ ...live.blockers[0], prerequisite_id: { toString: 'not a function' } }] }],
  ])('retains accepted live data when a refresh has malformed %s', async (_field, malformed) => {
    const { ctx, state } = malformedRefreshHarness(malformed)
    await expect(refreshLiveExecution(ctx)).resolves.toBeUndefined()
    expect(state.detail.live_progress).toBe(live)
    expect(state.liveRefresh.lastValid).toBe(live)
    expectStaleViews(ctx, state)
    ctx.liveRefresh.dispose(ctx)
  })

  it('does not reject when the stale fallback is itself unrenderable', async () => {
    const malformed = { ...live, blockers: [{ ...live.blockers[0], prerequisite_id: { toString: 'not a function' } }] }
    const { ctx, state } = malformedRefreshHarness(malformed, malformed)
    await expect(refreshLiveExecution(ctx)).resolves.toBeUndefined()
    expect(state.liveRefresh.stale).toBe(true)
    ctx.liveRefresh.dispose(ctx)
  })

  it('pauses while hidden, refreshes immediately when visible, retains stale data on error, and stops terminal polling', async () => {
    const window = new JSDOM('<body><div id="live-execution"></div></body>').window
    const scheduled = new Map()
    let timerId = 0
    window.setTimeout = vi.fn((callback) => { timerId += 1; scheduled.set(timerId, callback); return timerId })
    window.clearTimeout = vi.fn((id) => scheduled.delete(id))
    let hidden = false
    Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => hidden })
    const responses = [new Error('offline'), { detail: { live_progress: { ...live, control_state: 'completed' } } }]
    const state = { level: 2, nav: 3, detail: { run: { run_id: 'r1' }, live_progress: live } }
    const ctx = { window, document: window.document, get state() { return state },
      transition: (next) => Object.assign(state, typeof next === 'function' ? next(state) : next),
      fetch: vi.fn(async () => {
        const next = responses.shift()
        if (next instanceof Error) throw next
        return { ok: true, headers: new window.Headers(), json: async () => next }
      }), liveRefresh: createLiveRefreshOwner() }
    startLiveRefresh(ctx, { skill: 'qa-browser-test', feature: 'F', runId: 'r1' })
    state.level = 1
    setLiveRefreshActive(ctx, false)
    window.document.dispatchEvent(new window.Event('live-refresh-request'))
    expect(ctx.fetch).not.toHaveBeenCalled()
    state.level = 2
    hidden = true
    window.document.dispatchEvent(new window.Event('visibilitychange'))
    expect(window.clearTimeout).toHaveBeenCalled()
    hidden = false
    window.document.dispatchEvent(new window.Event('visibilitychange'))
    await vi.waitFor(() => expect(window.document.querySelector('#live-execution').classList.contains('is-stale')).toBe(true))
    expect(state.detail.live_progress).toBe(live)
    window.document.dispatchEvent(new window.Event('live-refresh-request'))
    await vi.waitFor(() => expect(state.detail.live_progress.control_state).toBe('completed'))
    expect(scheduled.size).toBe(0)
    await refreshLiveExecution(ctx)
    expect(ctx.fetch).toHaveBeenCalledTimes(3)
    disposeLiveRefresh(ctx)
  })
})
