// skills/qa-browser-test/scripts/lib/laneScheduler.mjs
// Pure round-robin lane assignment + dispatch-task builder. The actual fan-out cap is
// applied by skills/ci-batch-report/scripts/sliding-semaphore.mjs (runWithSlidingWindow)
// at the I/O edge (runStage.mjs) — this module only builds the thunks. No I/O here.
import { MAX_LANES } from './sessionName.mjs'

// Pure: assign each scenario id to a lane (1-based) round-robin across N lanes.
export function assignLanes(scenarioIds, laneCount) {
  const lanes = Math.max(1, Math.min(MAX_LANES, Number.isFinite(laneCount) ? Math.floor(laneCount) : 1))
  return scenarioIds.map((id, i) => ({ id, lane: (i % lanes) + 1 }))
}

// Pure: build one async thunk per assignment. Each thunk invokes the injected `dispatch`
// effect with { id, lane, laneSession, generation }. The lane session is looked up from
// laneSessions[lane-1]. generation defaults to 1 (Plan-B fenced redispatch bumps it).
export function buildDispatchTasks({ assignments, laneSessions, dispatch }) {
  return assignments.map((a) => () =>
    dispatch({
      id: a.id,
      lane: a.lane,
      laneSession: laneSessions[a.lane - 1],
      generation: a.generation ?? 1,
    }))
}
