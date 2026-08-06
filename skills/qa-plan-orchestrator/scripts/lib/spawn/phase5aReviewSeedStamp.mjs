// Sticky phase5a review-seed stamp applied at spawn entry.
import { saveState } from '../workflowState/runStateIO.mjs'
import {
  nextPhase5aReviewSeedStamp,
  phase5aReviewSeedContradictsEnv,
} from '../promptDrafting/phase5aReviewSeedEnv.mjs'

export async function applyPhase5aReviewSeedStamp(state, env = process.env) {
  if (phase5aReviewSeedContradictsEnv(state.task, env)) {
    console.warn(`[phase5a] phase5a_review_seed_enabled stamp (${state.task.phase5a_review_seed_enabled}) contradicts FQPO_PHASE5A_REVIEW_SEED — honoring the stamp for the remainder of this run.`)
  }
  if (typeof state.task.phase5a_review_seed_enabled !== 'boolean') {
    state.task.phase5a_review_seed_enabled = nextPhase5aReviewSeedStamp(state.task, env)
    await saveState(state)
  }
  return state
}
