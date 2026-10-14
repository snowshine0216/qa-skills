// Phase 0 feature-decision gate (ADR 0037, issue #959).
//
// The feature-type decision is asked ONCE, up front: with no parity-map shard
// and no --feature-type, phase 0 halts with one operator question covering
// feature_type and capability_applicability, so phase 2.5 can never loop on an
// undecided routing decision. A complete declared answer is persisted to the
// shard here (resolveDecisionContext), so later runs and --refine reuse it.
// Phase 2.5 keeps its own gate as the backstop.
import { resolveDecisionContext } from '../featureRouting/decisionContext.mjs'
import { persistPhaseHalt } from '../workflowState/phaseHaltPersistence.mjs'
import { applyDesignSeedDecision } from './designSeedGate.mjs'

export const PHASE0_DECISION_HALT_CODE = 5

const asPhase0Halt = (haltText) => haltText.replace(/^PHASE: phase2_5$/m, 'PHASE: phase0')

export async function applyFeatureDecisionGate({ featureId, runDir, state, env = process.env }) {
  const context = await resolveDecisionContext({ featureId, task: state.task, env })
  if (context.ok) return context
  const error = new Error(asPhase0Halt(context.haltText))
  error.code = PHASE0_DECISION_HALT_CODE
  await persistPhaseHalt({ featureId, runDir, phaseId: 'phase0', state, error })
  throw error
}

/**
 * I/O: phase 0's gates before knowledge work — the design-seed gate (a URL
 * answer seeds the Confluence source family), then the ask-once feature
 * decision. Frozen replays carry their own decision.
 */
export async function applyPhase0Gates({ featureId, runDir, state, frozenRuntime }) {
  await applyDesignSeedDecision({ featureId, runDir, task: state.task })
  if (!frozenRuntime) await applyFeatureDecisionGate({ featureId, runDir, state })
}
