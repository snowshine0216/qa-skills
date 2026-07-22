// Feature-classification/design-validation-context helpers, extracted out of
// runPhase.mjs (batch-8, postValidate domain seam). Pure functions shared by
// postValidatePhase4a/4b/5a/6 to derive validator context from task state.
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'

export function buildDesignValidationContext(task) {
  return {
    requireSupportTrace: normalizeIssueKeys(task.supporting_issue_keys).length > 0,
    requireResearchTrace: Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0,
    requireTraceability: normalizeIssueKeys(task.supporting_issue_keys).length > 0
      || Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0,
    requiredTopics: Array.isArray(task.deep_research_topics) ? task.deep_research_topics : [],
  }
}

export function resolveFeatureClassification(task) {
  const classification = String(task.feature_classification || '').trim().toLowerCase()
  return classification === 'non_user_facing' ? 'non_user_facing' : 'user_facing'
}

export function buildCanonicalCompletenessContext(task) {
  // Must match validateE2EMinimum's non_user_facing policy: EndToEnd can be omitted
  // if justified in "Out of Scope / Assumptions". Also skip i18n/Accessibility for
  // backend-only features that have no UI surface.
  const skipLayers = resolveFeatureClassification(task) === 'non_user_facing'
    ? ['EndToEnd', 'i18n', 'Accessibility']
    : []
  return { skipLayers }
}
