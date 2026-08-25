import { resolveStall } from './stallResolution.mjs'

const isStart = (event) => event?.kind === 'scenario_start'
const isEnd = (event) => event?.kind === 'scenario_end'
const isStoppedAttempt = (event) => event?.kind === 'scenario_attempt_stalled'
const identity = (event) => event?.id ?? event?.scenario_id ?? event?.object_name

const observationFor = (observations, unitId) => {
  if (Array.isArray(observations)) return observations.find((entry) => entry.unit_id === unitId)?.observation
  return observations?.[unitId]
}

function lifecycle(events) {
  const ended = new Set()
  const starts = new Map()
  const latestStarts = new Map()
  for (const event of events) {
    const unitId = identity(event)
    if (isStart(event)) {
      ended.delete(unitId)
      starts.set(unitId, event)
      latestStarts.set(unitId, event)
    }
    if (isStoppedAttempt(event) && starts.get(unitId)?.attempt === event.attempt) {
      starts.delete(unitId)
    }
    if (isEnd(event) && (!latestStarts.has(unitId) || latestStarts.get(unitId).attempt === event.attempt)) {
      starts.delete(unitId)
      ended.add(unitId)
    }
  }
  return { ended, starts }
}

function classifyStarted(request, event, observation) {
  if (observation?.kind === 'valid') return { bucket: 'commits', value: request }
  const action = resolveStall({
    observation, attempt: event.attempt, maxAttempts: 3,
    unit: request.unit ?? { id: request.unit_id },
  })
  if (action.kind === 'retry') {
    return { bucket: 'retries', value: { ...request, generation: action.nextGeneration } }
  }
  if (action.kind === 'exhausted') {
    return { bucket: 'exhausted', value: { ...request, syntheticResult: action.syntheticResult } }
  }
  return { bucket: 'active', value: request }
}

export function advanceDispatchPool({ requests, events, observations, laneLimit }) {
  const sourceRequests = Array.isArray(requests) ? requests : []
  const sourceEvents = Array.isArray(events) ? events : []
  const { ended, starts } = lifecycle(sourceEvents)
  const initial = { commits: [], retries: [], exhausted: [], active: [] }
  const state = sourceRequests.reduce((current, request) => {
    if (ended.has(request.unit_id)) return current
    const start = starts.get(request.unit_id)
    if (!start) return current
    const classified = classifyStarted(request, start, observationFor(observations, request.unit_id))
    return { ...current, [classified.bucket]: [...current[classified.bucket], classified.value] }
  }, initial)

  const retryIds = new Set(state.retries.map((request) => request.unit_id))
  const pending = sourceRequests.filter((request) => (
    !ended.has(request.unit_id) && !starts.has(request.unit_id) && !retryIds.has(request.unit_id)
  ))
  const available = Math.max(0, Math.floor(laneLimit) - state.active.length)
  const launchCandidates = [...state.retries, ...pending]
  return {
    ...state,
    retries: state.retries.map((request) => ({ unit_id: request.unit_id, generation: request.generation })),
    launches: launchCandidates.slice(0, available),
  }
}
