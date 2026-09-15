const VIEWS = Object.freeze(['statistics', 'origins', 'changes', 'investigation'])
const BUCKETS = Object.freeze([
  'earlier-release', 'same-release', 'later-label', 'source-release-unknown', 'unknown',
])
const KEY = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const RELEASE = /^\d{2}\.\d{2}$/

export const emptySelection = () => ({
  view: 'statistics',
  reportBuild: null,
  featureRelease: null,
  sourceRelease: null,
  origin: null,
  selectedCase: null,
})

export const emptyOriginDrawer = () => ({ open: false, rows: [], returnFocus: null })

export const emptyNavigationState = () => ({
  ...emptySelection(),
  invalidSelection: null,
  originContext: null,
  originDrawer: emptyOriginDrawer(),
  originStatus: null,
  casePreview: null,
  caseStatus: null,
  statisticsDrawer: null,
})

const invalid = () => ({ ok: false, reason: 'invalid-selection' })

const noLoad = () => ({ origins: false, members: false, casePreview: false, caseQueue: false })

const single = (params, name) => {
  const values = params.getAll(name)
  if (values.length > 1 || values[0] === '') return { error: true }
  return { value: values[0] }
}

const token = (value, allowUnknown = false) => {
  if (value == null) return { value: null }
  if (allowUnknown && value === 'unknown') return { value }
  return RELEASE.test(value) ? { value } : { error: true }
}

function paramsOf(location) {
  if (typeof location === 'string') return new URL(location, 'http://local').searchParams
  if (location instanceof URL) return location.searchParams
  const search = location?.search ?? location?.href
  return search == null ? null : new URL(search, 'http://local').searchParams
}

function exclusive(origin, sourceRelease) {
  if (origin != null && sourceRelease != null) return invalid()
  return { origin: origin ?? null, sourceRelease: sourceRelease ?? null }
}

export function serializeViewLocation(selection = {}) {
  const params = new URLSearchParams()
  if (selection.view && selection.view !== 'statistics') params.set('view', selection.view)
  if (selection.reportBuild) params.set('reportBuild', selection.reportBuild)
  if (selection.featureRelease) params.set('release', selection.featureRelease)
  if (selection.sourceRelease) params.set('sourceRelease', selection.sourceRelease)
  if (selection.origin) params.set('origin', selection.origin)
  if (selection.selectedCase) params.set('case', selection.selectedCase)
  const query = params.toString()
  return query ? `/?${query}` : '/'
}

function parseParams(params) {
  const view = single(params, 'view')
  const reportBuild = single(params, 'reportBuild')
  const release = single(params, 'release')
  const sourceRelease = single(params, 'sourceRelease')
  const origin = single(params, 'origin')
  const selectedCase = single(params, 'case')
  if ([view, reportBuild, release, sourceRelease, origin, selectedCase].some((item) => item.error)) {
    return invalid()
  }
  const nextView = view.value ?? 'statistics'
  if (!VIEWS.includes(nextView)) return invalid()
  const scoped = token(reportBuild.value, true)
  const feature = token(release.value)
  const source = token(sourceRelease.value, true)
  if (scoped.error || feature.error || source.error) return invalid()
  if (origin.value != null && !BUCKETS.includes(origin.value)) return invalid()
  if (selectedCase.value != null && !KEY.test(selectedCase.value)) return invalid()
  const filter = exclusive(origin.value, source.value)
  if (filter.ok === false) return filter
  return {
    ok: true,
    selection: {
      view: nextView,
      reportBuild: scoped.value,
      featureRelease: feature.value,
      sourceRelease: filter.sourceRelease,
      origin: filter.origin,
      selectedCase: selectedCase.value ?? null,
    },
  }
}

export function parseViewLocation(location) {
  const params = paramsOf(location)
  return params == null ? invalid() : parseParams(params)
}

function asParsed(location) {
  if (location && typeof location === 'object' && typeof location.ok === 'boolean') return location
  if (location && typeof location === 'object' && paramsOf(location) == null) {
    const filter = exclusive(location.origin ?? null, location.sourceRelease ?? null)
    if (filter.ok === false) return filter
    return {
      ok: true,
      selection: { ...emptySelection(), ...location, ...filter },
    }
  }
  return parseViewLocation(location)
}

function requiredReads(previous, next, intent) {
  if (next.invalidSelection) return noLoad()
  const needsCase = next.selectedCase != null
  const needsMembers = next.origin != null || next.sourceRelease != null
  const needsQueue = next.view === 'investigation'
  const needsOrigins = needsMembers || needsCase || next.view === 'origins'
    || (next.view === 'investigation' && needsMembers)
    || (next.view !== 'investigation' && next.reportBuild != null)
  if (intent === 'boot') {
    return { origins: needsOrigins, members: needsMembers, casePreview: needsCase, caseQueue: needsQueue }
  }
  if (intent === 'popstate' && next.view === 'statistics') return noLoad()
  const sameScope = previous?.reportBuild === next.reportBuild
  const sameFilter = previous?.origin === next.origin && previous?.sourceRelease === next.sourceRelease
  const enteredOrigins = next.view === 'origins' && previous?.view !== 'origins'
  const enteredInvestigation = next.view === 'investigation' && previous?.view !== 'investigation'
  return {
    origins: needsOrigins && (
      !sameScope || enteredOrigins || (enteredInvestigation && previous?.view !== 'origins')
    ),
    members: needsMembers && (!sameScope || !sameFilter || enteredOrigins),
    casePreview: needsCase && (
      previous?.selectedCase !== next.selectedCase || !sameScope || !sameFilter || enteredInvestigation
    ),
    caseQueue: needsQueue && (enteredInvestigation || !sameScope),
  }
}

export function selectionOf(state = {}) {
  return {
    view: state.view ?? 'statistics',
    reportBuild: state.reportBuild ?? null,
    featureRelease: state.featureRelease ?? null,
    sourceRelease: state.sourceRelease ?? null,
    origin: state.origin ?? null,
    selectedCase: state.selectedCase ?? null,
    selectedNode: state.selectedNode ?? null,
    queueScroll: state.queueScroll ?? 0,
    originContext: state.originContext ?? null,
    invalidSelection: state.invalidSelection ?? null,
  }
}

const historyFor = (intent, url, state) => {
  if (intent === 'popstate') return { type: 'none' }
  return { type: intent === 'boot' ? 'replace' : 'push', url, state }
}

export function transitionView({
  location, previous = emptySelection(), intent = 'user', historyState = null,
} = {}) {
  const parsed = asParsed(location)
  if (!parsed.ok) {
    return {
      selection: { ...emptySelection(), invalidSelection: parsed.reason, originContext: null },
      history: historyFor(intent, serializeViewLocation(previous), historyState ?? {}),
      load: noLoad(),
    }
  }
  const changedCase = parsed.selection.selectedCase !== previous.selectedCase
  const selection = {
    ...parsed.selection,
    invalidSelection: null,
    originContext: intent === 'boot' ? null : (parsed.selection.originContext ?? previous.originContext ?? null),
    selectedNode: intent === 'popstate'
      ? (historyState?.selectedNode ?? null)
      : (intent === 'boot' || (intent === 'user' && changedCase)
        ? null
        : (historyState?.selectedNode ?? previous.selectedNode ?? null)),
    queueScroll: intent === 'popstate'
      ? (historyState?.queueScroll ?? 0)
      : (historyState?.queueScroll ?? previous.queueScroll ?? 0),
  }
  return {
    selection,
    history: historyFor(intent, serializeViewLocation(selection), { ...historyState, ...selection }),
    load: requiredReads(previous, selection, intent),
  }
}
