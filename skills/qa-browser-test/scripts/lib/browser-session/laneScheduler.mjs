// skills/qa-browser-test/scripts/lib/browser-session/laneScheduler.mjs
// Pure round-robin lane assignment + dispatch-task builder. The actual fan-out cap is
// applied by lib/sliding-semaphore.mjs (runWithSlidingWindow)
// at the I/O edge (pipeline/executionStage.mjs) — this module only builds the thunks.
// No I/O here.
import { MAX_LANES } from './sessionName.mjs'
import { applyAccountAffinity } from '../coverage-contract/laneAffinity.mjs'

// Pure: assign each scenario id to a lane (1-based) round-robin across N lanes.
// Optional affinityContext pins a retained-live consumer to its producer's
// account/lane instead of a different round-robin user.
export function assignLanes(scenarioIds, laneCount, affinityContext) {
  if (!Array.isArray(scenarioIds)) {
    throw new Error(`assignLanes: scenarioIds must be an array, got ${scenarioIds === null ? 'null' : typeof scenarioIds}`)
  }
  const lanes = Math.max(1, Math.min(MAX_LANES, Number.isFinite(laneCount) ? Math.floor(laneCount) : 1))
  const assigned = scenarioIds.map((id, i) => ({ id, lane: (i % lanes) + 1 }))
  return affinityContext ? applyAccountAffinity(assigned, affinityContext) : assigned
}

// Pure: build one async thunk per assignment. Each thunk invokes the injected `dispatch`
// effect with { id, lane, laneSession, generation }. The lane session is looked up from
// laneSessions[lane-1]. generation defaults to 1 (Plan-B fenced redispatch bumps it).
export function buildDispatchTasks({ assignments, laneSessions, dispatch }) {
  if (!Array.isArray(assignments)) {
    throw new Error(`buildDispatchTasks: assignments must be an array, got ${assignments === null ? 'null' : typeof assignments}`)
  }
  if (assignments.length === 0) return []
  if (!Array.isArray(laneSessions)) {
    throw new Error(`buildDispatchTasks: laneSessions must be an array, got ${laneSessions === null ? 'null' : typeof laneSessions}`)
  }
  // Each assignment must carry a positive-integer lane; otherwise the maxLane reduce below
  // goes NaN (Math.max(0, undefined)) and the length guard is silently skipped, dispatching
  // with an undefined laneSession. Validate per-assignment first.
  for (const a of assignments) {
    if (!Number.isInteger(a?.lane) || a.lane < 1) {
      throw new Error(`buildDispatchTasks: each assignment needs a positive integer lane, got ${JSON.stringify(a?.lane)}`)
    }
  }
  // Every assignment looks up laneSessions[lane-1]; a short array would silently dispatch with an
  // undefined laneSession. Validate up-front with a contextual error (deriveLaneSessionName style).
  const maxLane = assignments.reduce((m, a) => Math.max(m, a.lane), 0)
  if (laneSessions.length < maxLane) {
    throw new Error(`buildDispatchTasks: laneSessions has ${laneSessions.length} entries but an assignment references lane ${maxLane}`)
  }
  return assignments.map((a) => () =>
    dispatch({
      id: a.id,
      lane: a.lane,
      laneSession: laneSessions[a.lane - 1],
      generation: a.generation ?? 1,
    }))
}
