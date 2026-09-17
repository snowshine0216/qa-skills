import { loadCase as readCase, loadCases as readCases } from '../api.js'
import { applyHistory } from '../navigation/events.mjs'
import { selectionOf, serializeViewLocation } from '../navigation/state.mjs'
import {
  initialInvestigationState, queueContextOf, shouldApplyDetail, transitionInvestigation,
} from './state.mjs'

const investigationOf = (state) => state.investigation ?? initialInvestigationState()

const commit = (ctx, next) => {
  ctx.setState(next)
  ctx.paint()
}

const withInvestigation = (state, investigation) => ({ ...state, investigation })

export async function loadCaseQueue(ctx, { readQueue = readCases } = {}) {
  const state = ctx.getState()
  if (state.invalidSelection || state.view !== 'investigation') return null
  const generation = ctx.bump('caseQueue')
  const context = queueContextOf(state.originContext)
  commit(ctx, withInvestigation(state, transitionInvestigation(investigationOf(state), { type: 'queue-loading' })))
  try {
    const { body } = await readQueue({ reportBuild: state.reportBuild, context })
    if (ctx.generation('caseQueue') !== generation) return { stale: true }
    const next = withInvestigation(ctx.getState(), transitionInvestigation(investigationOf(ctx.getState()), {
      type: 'queue-ready', queue: body.rows ?? [], queueContext: body.context ?? context,
    }))
    if (next.selectedCase == null && (body.rows ?? []).length > 0) {
      const selected = { ...next, selectedCase: body.rows[0].caseKey }
      ctx.setState(selected)
      ctx.paint()
      await loadSelectedCase(ctx)
      applyHistory({ type: 'replace', url: serializeViewLocation(selected), state: selectionOf(selected) })
      return body
    }
    commit(ctx, next)
    return body
  } catch (error) {
    if (ctx.generation('caseQueue') !== generation) return { stale: true }
    commit(ctx, withInvestigation(ctx.getState(), transitionInvestigation(investigationOf(ctx.getState()), {
      type: 'queue-error', message: error.message,
    })))
    return null
  }
}

function requestedOf(state) {
  const investigation = investigationOf(state)
  const row = (investigation.queue ?? []).find((item) => item.caseKey === state.selectedCase)
  return {
    caseKey: state.selectedCase,
    context: {
      ...queueContextOf(investigation.queueContext ?? state.originContext),
      caseRevision: row?.caseRevision ?? null,
    },
  }
}

export async function loadSelectedCase(ctx, { readCase: read = readCase } = {}) {
  const state = ctx.getState()
  if (state.invalidSelection || state.selectedCase == null) return null
  const generation = ctx.bump('caseDetail')
  const requested = requestedOf(state)
  commit(ctx, withInvestigation(state, transitionInvestigation(investigationOf(state), {
    type: 'detail-loading', requestedCaseKey: requested.caseKey,
  })))
  try {
    const { body } = await read(requested.caseKey, {
      reportBuild: state.reportBuild, context: requested.context,
    })
    const actual = { caseKey: body.caseKey, context: body.context }
    const current = ctx.getState()
    if (!shouldApplyDetail({
      generation, current: ctx.generation('caseDetail'), requested, actual,
    }) || current.selectedCase !== requested.caseKey) return { stale: true }
    commit(ctx, withInvestigation(current, transitionInvestigation(investigationOf(current), {
      type: 'detail-ready', packet: body, requestedCaseKey: requested.caseKey,
      requestedContext: requested.context,
    })))
    return { body }
  } catch (error) {
    const current = ctx.getState()
    if (ctx.generation('caseDetail') !== generation || current.selectedCase !== requested.caseKey) {
      return { stale: true }
    }
    commit(ctx, withInvestigation(current, transitionInvestigation(investigationOf(current), {
      type: 'detail-error', requestedCaseKey: requested.caseKey,
      status: error.status, message: error.body?.error ?? error.message,
    })))
    return null
  }
}

function openNode(ctx, nodeId) {
  const state = ctx.getState()
  const queue = ctx.app.querySelector('[data-case-queue]')
  const queueScroll = queue ? queue.scrollLeft || queue.scrollTop : investigationOf(state).queueScroll
  const next = {
    ...state,
    selectedNode: nodeId,
    queueScroll,
    investigation: transitionInvestigation(investigationOf(state), {
      type: 'open-node', selectedNode: nodeId, queueScroll, activatingNode: nodeId,
    }),
  }
  ctx.setState(next)
  applyHistory({ type: 'push', url: serializeViewLocation(next), state: selectionOf(next) })
  ctx.paint()
}

function closeNode(ctx) {
  if (window.history.state?.selectedNode) {
    window.history.back()
    return
  }
  const state = ctx.getState()
  commit(ctx, {
    ...state, selectedNode: null,
    investigation: transitionInvestigation(investigationOf(state), { type: 'close-detail' }),
  })
}

export function selectInvestigationCase(ctx, selectedCase) {
  const state = ctx.getState()
  if (state.view === 'investigation' && state.selectedCase === selectedCase) return loadSelectedCase(ctx)
  return ctx.goTo({ view: 'investigation', selectedCase })
}

function onInvestigationClick(ctx, event) {
  const row = event.target.closest?.('[data-queue-row]')
  if (row) {
    void selectInvestigationCase(ctx, row.getAttribute('data-case-key'))
    return true
  }
  const node = event.target.closest?.('[data-node-open]')
  if (node) {
    openNode(ctx, node.getAttribute('data-node-open'))
    return true
  }
  if (event.target.closest?.('[data-node-close]')) {
    closeNode(ctx)
    return true
  }
  if (event.target.closest?.('[data-case-retry]')) {
    void loadSelectedCase(ctx)
    return true
  }
  return false
}

export function attachInvestigationEvents(ctx) {
  ctx.app.addEventListener('click', (event) => {
    onInvestigationClick(ctx, event)
  })
  ctx.app.addEventListener('scroll', (event) => {
    if (!event.target?.matches?.('[data-case-queue]')) return
    const queueScroll = event.target.scrollLeft || event.target.scrollTop
    const state = ctx.getState()
    ctx.setState({
      ...state, queueScroll,
      investigation: transitionInvestigation(investigationOf(state), { type: 'set-queue-scroll', queueScroll }),
    })
  }, true)
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !ctx.getState().selectedNode) return
    event.preventDefault()
    closeNode(ctx)
  })
}

export function ensureInvestigationStyles() {
  if (document.querySelector('link[data-investigation-css]')) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = '/investigation/investigation.css'
  link.dataset.investigationCss = ''
  document.head.appendChild(link)
}

export function restoreInvestigationScroll(app, state) {
  const queue = app.querySelector('[data-case-queue]')
  if (queue) queue.scrollLeft = state.queueScroll ?? investigationOf(state).queueScroll ?? 0
  const nodeId = state.selectedNode ?? investigationOf(state).activatingNode
  if (nodeId) app.querySelector(`[data-node-open="${nodeId}"]`)?.focus()
}
