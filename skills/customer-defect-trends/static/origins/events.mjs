import { loadOriginMembers as readOriginMembers, loadOrigins as readOrigins } from '../api.js'
import { emptyOriginDrawer } from '../navigation/state.mjs'
import {
  caseSelection, originListSelection, originMembersSelection,
  sameCaseSelection, sameOriginList, sameOriginMembers, shouldCommit,
} from './generations.mjs'
import { observationDestination } from './observations.mjs'

const statusOf = (error, fallback) => {
  if (error?.status === 409) {
    return { kind: 'stale', message: 'Origin membership pin changed. Refresh to load current members.' }
  }
  if (error?.status === 404) {
    return { kind: 'error', message: error.message ?? 'Case not found in this origin pin.' }
  }
  return { kind: 'error', message: error?.message ?? fallback }
}

const commit = (ctx, next) => {
  ctx.setState(next)
  ctx.paint()
}
const current = (ctx, key, generation, requested, same, select) => shouldCommit({
  generation, current: ctx.generation(key), requested, actual: select(ctx.getState()), same,
})
const closeOriginDrawer = (ctx) => {
  const target = ctx.getState().originDrawer?.returnFocus
  commit(ctx, { ...ctx.getState(), originDrawer: emptyOriginDrawer() })
  if (!target) return
  ctx.app.querySelector(
    `[data-origin-bucket="${target}"], [data-origin-cell][data-source-release="${target}"]`,
  )?.focus()
}
export async function loadOrigins(ctx) {
  const state = ctx.getState()
  if (state.invalidSelection) return null
  const generation = ctx.bump('origins')
  const requested = originListSelection(state)
  ctx.setState({ ...state, originStatus: { kind: 'loading' } })
  ctx.paint()
  try {
    const { body } = await readOrigins({ reportBuild: requested.reportBuild })
    if (!current(ctx, 'origins', generation, requested, sameOriginList, originListSelection)) return { stale: true }
    ctx.setOrigins(body)
    ctx.setSourceObservations(body.sourceObservations ?? [])
    ctx.setState({ ...ctx.getState(), originContext: body.context, originStatus: { kind: 'ready' } })
    ctx.paint()
    return body
  } catch (error) {
    if (!current(ctx, 'origins', generation, requested, sameOriginList, originListSelection)) return { stale: true }
    ctx.setState({ ...ctx.getState(), originStatus: statusOf(error, 'Could not load customer origins.') })
    ctx.paint()
    return null
  }
}
export async function loadOriginMembers(ctx, { openDrawer = true, returnFocus = null } = {}) {
  const state = ctx.getState()
  const context = ctx.getOrigins()?.context ?? state.originContext
  if (state.invalidSelection || context == null) return null
  if (state.origin == null && state.sourceRelease == null) return null
  const generation = ctx.bump('members')
  const requested = originMembersSelection(state)
  const last = ctx.getOriginMembers()
  if (!sameOriginMembers(last?.selection, requested)) {
    ctx.setState({
      ...state,
      originDrawer: openDrawer
        ? { open: true, rows: [], returnFocus: returnFocus ?? state.originDrawer?.returnFocus }
        : state.originDrawer,
      originStatus: { kind: 'loading' },
    })
    ctx.paint()
  }
  try {
    const { body } = await readOriginMembers({
      reportBuild: requested.reportBuild, bucket: requested.origin,
      sourceRelease: requested.sourceRelease, context,
    })
    if (!current(ctx, 'members', generation, requested, sameOriginMembers, originMembersSelection)) return { stale: true }
    ctx.setOriginMembers({ ...body, selection: requested })
    ctx.setState({
      ...ctx.getState(),
      originContext: body.context ?? context,
      originDrawer: openDrawer
        ? { open: true, rows: body.rows ?? [], returnFocus: returnFocus ?? state.originDrawer?.returnFocus }
        : ctx.getState().originDrawer,
      originStatus: { kind: 'ready' },
    })
    ctx.paint()
    if (openDrawer) ctx.app.querySelector('[data-origin-drawer-close]')?.focus()
    return body
  } catch (error) {
    if (!current(ctx, 'members', generation, requested, sameOriginMembers, originMembersSelection)) return { stale: true }
    ctx.setState({ ...ctx.getState(), originStatus: statusOf(error, 'Could not load origin members.') })
    ctx.paint()
    return null
  }
}

export async function loadPinnedCasePreview(ctx) {
  const state = ctx.getState()
  if (state.invalidSelection || state.selectedCase == null) return null
  const context = ctx.getOrigins()?.context ?? state.originContext
  if (context == null) return null
  const generation = ctx.bump('case')
  const requested = caseSelection(state)
  ctx.setState({ ...state, caseStatus: { kind: 'loading' } })
  ctx.paint()
  try {
    const { body } = await readOriginMembers({
      reportBuild: requested.reportBuild, bucket: requested.origin,
      sourceRelease: requested.sourceRelease, context, key: requested.selectedCase,
    })
    if (!current(ctx, 'case', generation, requested, sameCaseSelection, caseSelection)) return { stale: true }
    ctx.setOriginMembers({ ...body, selection: originMembersSelection(requested) })
    ctx.setState({
      ...ctx.getState(),
      casePreview: body.rows?.[0] ?? null,
      caseStatus: { kind: 'dossier-not-collected' },
    })
    ctx.paint()
    return body
  } catch (error) {
    if (!current(ctx, 'case', generation, requested, sameCaseSelection, caseSelection)) return { stale: true }
    ctx.setState({ ...ctx.getState(), caseStatus: statusOf(error, 'Pinned case is unavailable.') })
    ctx.paint()
    return null
  }
}

async function navigateObservation(ctx, destination) {
  ctx.setOrigins(null)
  ctx.setState({
    ...ctx.getState(), view: 'origins', reportBuild: destination.reportBuild,
    origin: destination.origin, sourceRelease: null, selectedCase: null,
    originContext: destination.originContext,
  })
  await ctx.goTo(destination)
  return loadOriginMembers(ctx)
}

function onOriginClick(ctx, event) {
    const destination = observationDestination(event.target)
    if (destination?.limited) return true
    if (destination) {
      void navigateObservation(ctx, destination)
      return true
    }
    const bucket = event.target.closest?.('[data-origin-bucket]')
    if (bucket) {
      void ctx.goTo({
        view: 'origins', origin: bucket.getAttribute('data-origin-bucket'), sourceRelease: null,
      }, { returnFocus: bucket.getAttribute('data-origin-bucket') })
      return true
    }
    const cell = event.target.closest?.('[data-origin-cell]')
    if (cell) {
      void ctx.goTo({
        view: 'origins',
        sourceRelease: cell.getAttribute('data-source-release'),
        origin: null,
        reportBuild: cell.getAttribute('data-report-build') || undefined,
      }, { returnFocus: cell.getAttribute('data-source-release') })
      return true
    }
    const key = event.target.closest?.('[data-origin-member-key]')
    if (key) {
      const id = key.getAttribute('data-origin-member-key')
      const row = (ctx.getOriginMembers()?.rows ?? ctx.getState().originDrawer.rows)
        .find((item) => item.key === id)
      ctx.setState({
        ...ctx.getState(),
        casePreview: row ?? null,
        caseStatus: { kind: 'dossier-not-collected' },
      })
      void ctx.goTo({ view: 'investigation', selectedCase: id })
      return true
    }
    if (event.target.closest?.('[data-origin-drawer-close]')) {
      closeOriginDrawer(ctx)
      return true
    }
    if (event.target.closest?.('[data-back-to-origins]')) {
      void ctx.goTo({ view: 'origins', selectedCase: null })
      return true
    }
    return false
}

export function attachOriginEvents(ctx) {
  ctx.app.addEventListener('click', (event) => {
    onOriginClick(ctx, event)
  })
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !ctx.getState().originDrawer?.open) return
    event.preventDefault()
    closeOriginDrawer(ctx)
  })
}
