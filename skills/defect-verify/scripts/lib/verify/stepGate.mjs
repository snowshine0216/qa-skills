// Pure: the step order gate (SPEC-verify-metrics V4). A gated step may open only after its gate step's
// last window closed ok: comment and apply after approve-verdict, browser-confirm after approve-cases.
// An auto-mode run (runMode.mjs, auto-mode A2) has no human gate, so nothing is ever missing.
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'

const GATES = Object.freeze({ comment: 'approve-verdict', apply: 'approve-verdict', 'browser-confirm': 'approve-cases' })

/** The gate step `name` waits for, or null when it has none. */
export const gateOf = (name) => GATES[name] ?? null

const lastStatus = (trace, name) => stepsFromTrace(trace).filter((s) => s.name === name).at(-1)?.status ?? null

/** trace records, step name, run mode → the gate still missing (not closed ok), or null when `name` may open. */
export const missingGate = (trace, name, mode = 'interactive') => {
  const gate = gateOf(name)
  if (gate === null || mode === 'auto') return null
  return lastStatus(trace, gate) === 'ok' ? null : gate
}

/** The one stderr line of a refusal. */
export const refusalLine = (name, gate) => `defect-verify: refused: ${name} needs ${gate} closed with status ok in trace.jsonl\n`
