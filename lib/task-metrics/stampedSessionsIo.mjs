// A skill's own stamped sessions in a run folder, with their usage (SPEC-plan-run-metrics M3). Read-only I/O.
// The run's own stamps (receipts/session-*.json of `skill`) in time order; a Claude or Codex session's transcript
// usage is clipped to its stamp window (clipUsage.mjs), an open stamp ending now. Another runtime, or no transcript,
// gives usage null, which a record builder turns into an unavailable cost, never $0.
import { clipSessionUsage, sessionWindowOf, sessionsInOrder } from './clipUsage.mjs'
import { ownSessionsOf } from './ownCostIo.mjs'
import { readOwnSessionUsage } from './ownSessionUsageIo.mjs'

/** stamp, window, projectsDir, codexHome → the session usage clipped to its window, or null. */
export const windowUsageOf = ({ stamp, window, projectsDir, codexHome }) => {
  const read = readOwnSessionUsage({ stamp, projectsDir, codexHome })
  return read ? clipSessionUsage({ read, from: window.startedAt, to: window.endedAt }) : null
}

/** → [{ sessionId, runtime, startedAt, endedAt, usage }] in start order. */
export const stampedSessionsOf = ({ runDir, skill, nowIso, projectsDir, codexHome }) => sessionsInOrder(ownSessionsOf(runDir, { skill }))
  .map((stamp) => {
    const window = sessionWindowOf(stamp, nowIso)
    return { sessionId: stamp.sessionId, runtime: stamp.runtime, ...window, usage: windowUsageOf({ stamp, window, projectsDir, codexHome }) }
  })
