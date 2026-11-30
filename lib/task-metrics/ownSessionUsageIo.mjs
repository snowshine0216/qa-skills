// readOwnSessionUsage: a skill's own stamped session, read by its runtime, for the skill's end step only. I/O edge.
// Claude: readSessionUsage (projectsDir). Codex: readCodexSessionUsage (codexHome). Both return the same shape;
// another runtime, or no transcript, is null, which a record builder turns into an unavailable cost, never $0.
// The harness scorecard never calls this: it reads the records the skills write (AGENTS.md rule 7).
import { readCodexSessionUsage } from './codexOwnCostIo.mjs'
import { readSessionUsage } from './ownCostIo.mjs'

const READERS = Object.freeze({
  claude: ({ stamp, projectsDir }) => readSessionUsage({ sessionId: stamp.sessionId, projectsDir }),
  codex: ({ stamp, codexHome }) => readCodexSessionUsage({ sessionId: stamp.sessionId, codexHome }),
})

/** stamp { runtime, sessionId }, projectsDir, codexHome → the readSessionUsage shape, or null. */
export const readOwnSessionUsage = ({ stamp, projectsDir, codexHome }) => {
  const reader = READERS[stamp?.runtime]
  if (!reader) return null
  const read = reader({ stamp, projectsDir, codexHome })
  return read.transcriptFound ? read : null
}
