export const INITIAL_STATE = Object.freeze({
  l0: null,
  index: null,
  timeline: null,
  detail: null,
  detailSource: null,
  detailProvenance: null,
  detailNotice: null,
  level: 0,
  phaseFilter: 'all',
  nav: 0,
  filters: Object.freeze({ feature: '', skills: Object.freeze([]), statuses: Object.freeze([]) }),
  artifactFilter: Object.freeze([]),
  annotations: null,
  digest: null,
  digestError: null,
  annotationPopover: null,
  annotationPopoverSeq: 0,
  annotationRefreshIssued: 0,
  annotationRefreshApplied: 0,
  boardRefreshIssued: 0,
  boardRefreshApplied: 0,
  artifactObjectUrl: null,
  scrollByLevel: Object.freeze({}),
})

const frozenFilters = (filters) => Object.freeze({
  feature: filters.feature,
  skills: Object.freeze([...filters.skills]),
  statuses: Object.freeze([...filters.statuses]),
})

const freezeState = (state) => Object.freeze({
  ...state,
  filters: frozenFilters(state.filters),
  artifactFilter: Object.freeze([...state.artifactFilter]),
  scrollByLevel: Object.freeze({ ...state.scrollByLevel }),
  annotationPopover: state.annotationPopover ? Object.freeze({ ...state.annotationPopover }) : null,
})

export function createStateStore(overrides = {}) {
  let current = freezeState({ ...INITIAL_STATE, ...overrides })
  const read = () => current
  const transition = (change) => {
    const next = typeof change === 'function' ? change(current) : { ...current, ...change }
    current = freezeState(next)
    return current
  }
  return Object.freeze({ read, transition })
}
