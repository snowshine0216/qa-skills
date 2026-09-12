import { resolveStall } from './stallResolution.mjs'
import { canLaunchWithAffinity, selectAffinityLaunches } from '../coverage-contract/laneAffinity.mjs'
import { classifySchedulerWait } from '../coverage-contract/schedulerWaitReason.mjs'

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

function classifyStarted(request, event, observation, termination) {
  if (termination?.status && termination.status !== 'confirmed') {
    return { bucket: 'termination_required', value: termination }
  }
  if (!termination && observation?.kind === 'valid') return { bucket: 'commits', value: request }
  const action = resolveStall({
    observation: termination ? { kind: 'stalled' } : observation,
    attempt: event.attempt, maxAttempts: 3,
    unit: request.unit ?? { id: request.unit_id },
  })
  if ((action.kind === 'retry' || action.kind === 'exhausted') && !termination) {
    return {
      bucket: 'termination_required',
      value: termination ?? {
        status: 'termination_required', identity: request.dispatch_identity ?? {
          kind: 'scenario', unit_id: request.unit_id, generation: event.attempt,
        },
      },
    }
  }
  if (action.kind === 'retry') {
    return { bucket: 'retries', value: { ...request, generation: action.nextGeneration } }
  }
  if (action.kind === 'exhausted') {
    return { bucket: 'exhausted', value: { ...request, syntheticResult: action.syntheticResult } }
  }
  return { bucket: 'active', value: request }
}

function waitFromPool({
  launchCandidates, launches, active, available, occupancy, laneAccounts,
  terminationRequired, last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
}) {
  const affinityContext = { occupancy, laneAccounts }
  const launched_unit_ids = launches.map((request) => request.unit_id)
  const eligible_unit_ids = launchCandidates.map((request) => request.unit_id)
  const affinity_skipped_ids = launchCandidates
    .filter((candidate) => !canLaunchWithAffinity(candidate, affinityContext))
    .map((candidate) => candidate.unit_id)
  const inflight_unit_ids = active.map((request) => request.unit_id)
  return classifySchedulerWait({
    launched_unit_ids,
    eligible_unit_ids,
    inflight_unit_ids,
    affinity_skipped_ids,
    termination_required: terminationRequired,
    available_lanes: available,
    last_progress_or_spawn_at: last_progress_or_spawn_at ?? null,
    now: now ?? null,
    outstanding: outstanding ?? (
      eligible_unit_ids.length > 0 || inflight_unit_ids.length > 0 || launched_unit_ids.length > 0
    ),
    unmet_artifact_ids,
  })
}

export function advanceDispatchPool({
  requests, events, observations, laneLimit, terminations = {}, occupancy, laneAccounts,
  last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
}) {
  const sourceRequests = Array.isArray(requests) ? requests : []
  const sourceEvents = Array.isArray(events) ? events : []
  const { ended, starts } = lifecycle(sourceEvents)
  const initial = { commits: [], retries: [], exhausted: [], active: [], termination_required: [] }
  const state = sourceRequests.reduce((current, request) => {
    if (ended.has(request.unit_id)) return current
    const start = starts.get(request.unit_id)
    if (!start) return current
    const classified = classifyStarted(
      request, start, observationFor(observations, request.unit_id), terminations[request.unit_id],
    )
    return { ...current, [classified.bucket]: [...current[classified.bucket], classified.value] }
  }, initial)

  const retryIds = new Set(state.retries.map((request) => request.unit_id))
  const requiredIds = new Set(state.termination_required.map((entry) => entry.identity.unit_id))
  const active = [
    ...state.active,
    ...sourceRequests.filter((request) => requiredIds.has(request.unit_id)),
  ]
  const pending = sourceRequests.filter((request) => (
    !ended.has(request.unit_id) && !starts.has(request.unit_id) && !retryIds.has(request.unit_id)
  ))
  const available = Math.max(0, Math.floor(laneLimit) - active.length)
  const launchCandidates = [...state.retries, ...pending]
  const launches = state.termination_required.length > 0
    ? []
    : selectAffinityLaunches(launchCandidates, available, { occupancy, laneAccounts })
  const wait = waitFromPool({
    launchCandidates, launches, active, available, occupancy, laneAccounts,
    terminationRequired: state.termination_required.length > 0,
    last_progress_or_spawn_at, now, outstanding, unmet_artifact_ids,
  })
  return {
    ...state,
    active,
    retries: state.retries.map((request) => ({ unit_id: request.unit_id, generation: request.generation })),
    launches,
    wait,
  }
}
