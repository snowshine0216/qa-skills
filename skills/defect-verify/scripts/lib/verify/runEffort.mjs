// The owner's minutes at the two defect-verify gates (SPEC-verify-metrics V5, SPEC-contract-ext C2).
// At approve-cases and approve-verdict the agent records the owner's answer with
// lib/task-metrics/cli/effort.mjs into <RUN_DIR>/metrics/human-effort.jsonl. A run record sums its own
// folder's entries; the single combined case-list approval of a batch is logged once, with round
// "batch", in the first run folder and belongs to the verify_batch record only. Pure, except
// readRunEffort, whose only I/O is the injected deps.readEffort.
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { effortContext, effortOf, gateSecondsOf } from '../../../../../lib/task-metrics/effort.mjs'

export const GATE_STEPS = Object.freeze(['approve-cases', 'approve-verdict'])
export const BATCH_ROUND = 'batch'

const effortPart = (entries) => {
  const { minutes, byActivity } = effortOf(entries)
  return { minutes, context: effortContext(byActivity) }
}

/** This run folder's entries (batch round excluded) and trace → { minutes, context } with the gate clock. */
export const runEffortOf = ({ entries, trace }) => {
  const own = effortPart(entries.filter((e) => e.round !== BATCH_ROUND))
  return { minutes: own.minutes, context: { ...own.context, gate_wall_seconds: gateSecondsOf(stepsFromTrace(trace), GATE_STEPS) } }
}

/** The first run folder's entries → { minutes, context } of the batch round only. */
export const batchEffortOf = (entries) => effortPart(entries.filter((e) => e.round === BATCH_ROUND))

const describe = (err) => (err instanceof Error ? err.message : String(err))

/** → { entries, warning }. Never throws: no reader is no entries; a throw or a bad line is warning text. */
export const readRunEffort = (runDir, deps) => {
  if (typeof deps.readEffort !== 'function') return { entries: [], warning: '' }
  try {
    const { entries, errors } = deps.readEffort(runDir)
    return { entries, warning: errors.map((e) => `defect-verify warning: human-effort.jsonl ${e}\n`).join('') }
  } catch (err) {
    return { entries: [], warning: `defect-verify warning: human effort not read: ${describe(err)}\n` }
  }
}
