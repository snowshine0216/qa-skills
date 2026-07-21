// Request-fulfillment materials/commands/requirements composition (Batch 4 extraction from
// workflowState.mjs). Phase 7 hard-gates on the shape these functions emit — treat any
// change to the emitted requirement/material/command objects as a defect, not a refactor.
import { normalizeIssueKeys, normalizeTopics } from './runtimeInputNormalization.mjs'
import {
  buildConfluenceRequirement,
  buildSupportIssueRequirementSet,
  buildSupportModeRequirements,
  buildTopicRequirements,
} from './requestRequirementBuilders.mjs'

export const GENERATED_REQUEST_COMMAND_IDS = new Set([
  'cmd-research-tool-order',
  'cmd-support-mode-guardrail',
  'cmd-support-relation-expansion',
])

export const GENERATED_REQUEST_MATERIAL_PREFIXES = [
  'material-feature-',
  'material-confluence-',
  'material-support-',
  'material-research-',
]

export const GENERATED_REQUEST_REQUIREMENT_PREFIXES = [
  'req-read-primary-confluence',
  'req-read-support-',
  'req-summarize-support-',
  'req-save-support-summary',
  'req-support-only-mode',
  'req-no-defect-analysis',
  'req-research-',
]

export function buildRequestMaterials(task, featureId) {
  const materials = [
    {
      material_id: `material-feature-${featureId}`,
      material_type: 'feature_id',
      source_value: featureId,
      role: 'primary_feature',
      must_read: true,
      must_summarize: false,
    },
  ]
  const confluenceUrl = String(task.seed_confluence_url || '').trim()
  if (confluenceUrl) {
    materials.push({
      material_id: `material-confluence-${featureId}`,
      material_type: 'confluence_url',
      source_value: confluenceUrl,
      role: 'primary_design_doc',
      must_read: true,
      must_summarize: false,
    })
  }
  for (const issueKey of normalizeIssueKeys(task.supporting_issue_keys)) {
    materials.push({
      material_id: `material-support-${issueKey}`,
      material_type: 'jira_issue',
      source_value: issueKey,
      role: 'supporting_issue',
      must_read: true,
      must_summarize: true,
    })
  }
  for (const topic of normalizeTopics(task.deep_research_topics)) {
    materials.push({
      material_id: `material-research-${topic}`,
      material_type: 'research_topic',
      source_value: topic,
      role: 'deep_research_topic',
      must_read: true,
      must_summarize: true,
    })
  }
  return materials
}

export function buildRequestCommands() {
  return [
    {
      command_id: 'cmd-research-tool-order',
      policy_type: 'tool_order',
      command_text: 'use tavily-search before confluence for deep research',
      enforced_by_phase: 'phase3',
      failure_message: 'Deep research must execute tavily-search before any confluence fallback.',
    },
    {
      command_id: 'cmd-support-mode-guardrail',
      policy_type: 'mode_guardrail',
      command_text: 'keep supporting issues in context_only_no_defect_analysis mode',
      enforced_by_phase: 'phase0',
      failure_message: 'Supporting issues are context evidence only and must not enter defect-analysis mode.',
    },
    {
      command_id: 'cmd-support-relation-expansion',
      policy_type: 'relation_expansion',
      command_text: 'expand parent plus linked inward and linked outward support-issue relations',
      enforced_by_phase: 'phase1',
      failure_message: 'Supporting issue digestion must include parent chain and linked relations.',
    },
  ]
}

export function buildRequestRequirements(task, featureId) {
  const requirements = []
  const confluenceRequirement = buildConfluenceRequirement(task, featureId)
  if (confluenceRequirement) requirements.push(confluenceRequirement)

  const supportKeys = normalizeIssueKeys(task.supporting_issue_keys)
  for (const issueKey of supportKeys) {
    requirements.push(...buildSupportIssueRequirementSet(issueKey, featureId))
  }
  if (supportKeys.length > 0) {
    requirements.push(...buildSupportModeRequirements(featureId))
  }

  requirements.push(...buildTopicRequirements(task, featureId))
  return requirements
}
