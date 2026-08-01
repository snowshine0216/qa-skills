import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildGateRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveStageAttempt } from './stageAttempt.mjs'

/** I/O: append one structured decision gate. The shared writer is non-fatal. */
export async function recordGateOutcome(runDir, {
  stage, gate, verdict, violations = [], attempt = null,
} = {}) {
  if (!runDir || !stage || !gate) return
  const resolvedAttempt = Number.isInteger(attempt)
    ? attempt
    : await resolveStageAttempt(runDir, stage)
  await appendTrace(runDir, buildGateRecord({
    stage,
    attempt: resolvedAttempt,
    timestamp: nowIso(),
    gate,
    verdict,
    violations,
  }))
}

/** I/O wrapper for synchronous assertion gates; records both exits and rethrows. */
export async function traceAssertionGate(runDir, { stage, gate, assert }) {
  try {
    const value = assert()
    await recordGateOutcome(runDir, { stage, gate, verdict: 'pass' })
    return value
  } catch (error) {
    await recordGateOutcome(runDir, {
      stage, gate, verdict: 'fail', violations: [error instanceof Error ? error.message : String(error)],
    })
    throw error
  }
}
