/**
 * Per-phase evaluator dispatch table.
 *
 * The eval harness imports `PHASE_EVALUATORS` and calls
 * `PHASE_EVALUATORS[phaseId].evaluate(ctx)` after each phase finishes. When a
 * phase has no evaluator (phase 0/1/2 — fixture setup phases), the harness
 * skips the per-phase capture entirely.
 */
import * as phase3 from './phase3.mjs'
import * as phase4a from './phase4a.mjs'
import * as phase4b from './phase4b.mjs'
import * as phase5a from './phase5a.mjs'
import * as phase5b from './phase5b.mjs'
import * as phase6 from './phase6.mjs'
import * as phase7 from './phase7.mjs'

export const PHASE_EVALUATORS = {
  phase3,
  phase4a,
  phase4b,
  phase5a,
  phase5b,
  phase6,
  phase7,
}

export const EVALUATED_PHASES = Object.keys(PHASE_EVALUATORS)

export function hasEvaluator(phaseId) {
  return Object.prototype.hasOwnProperty.call(PHASE_EVALUATORS, phaseId)
}

export function getEvaluator(phaseId) {
  const mod = PHASE_EVALUATORS[phaseId]
  if (!mod) {
    throw new Error(
      `perPhase/index: unknown phaseId "${phaseId}". Known: ${Object.keys(PHASE_EVALUATORS).join(', ')}`
    )
  }
  if (typeof mod.evaluate !== 'function') {
    throw new Error(`perPhase/index: phase module "${phaseId}" has no evaluate export`)
  }
  return mod.evaluate
}
