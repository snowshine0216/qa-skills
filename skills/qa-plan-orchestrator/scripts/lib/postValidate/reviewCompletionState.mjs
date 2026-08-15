import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { applyReviewTransition } from '../reviewLoop/reviewTransition.mjs'

export function buildPhase5bCompletionState(state, { transition, draftPath, completedAt }) {
  const nextTask = applyReviewTransition({
    ...state.task,
    current_phase: 'phase_5b_checkpoint_refactor',
  }, transition)
  updateLatestDraftMetadata(nextTask, draftPath, 'phase5b')
  return {
    ...state,
    task: nextTask,
    run: { ...state.run, review_completed_at: completedAt },
  }
}

export function buildPhase6CompletionState(state, { draftPath, completedAt }) {
  const nextTask = {
    ...state.task,
    current_phase: 'phase_6_quality_refactor',
    return_to_phase: null,
    review_transition: null,
  }
  updateLatestDraftMetadata(nextTask, draftPath, 'phase6')
  return {
    ...state,
    task: nextTask,
    run: { ...state.run, refactor_completed_at: completedAt },
  }
}
