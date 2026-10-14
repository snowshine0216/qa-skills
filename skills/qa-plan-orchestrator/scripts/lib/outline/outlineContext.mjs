// Pure: the tree-check options a run's outline (and every later tree check
// against it) uses. UI checklist sections are required for a user-facing plan
// unless the task says it has no UI.
import { buildCanonicalCompletenessContext, resolveFeatureClassification } from '../postValidate/featureClassificationContext.mjs'

export const PLAN_OUTLINE_FILE = 'plan_outline.md'
export const OUTLINE_PROPOSAL_FILE = 'plan_outline_proposal.json'
export const OUTLINE_PHASE = 'phase_v5_outline'

export function outlineTreeOptions(task = {}) {
  return {
    hasUi: resolveFeatureClassification(task) === 'user_facing' && task.has_ui !== false,
    optionalLayers: buildCanonicalCompletenessContext(task).skipLayers,
  }
}
