// Request-fulfillment model apply/merge (Batch 4 extraction from workflowState.mjs).
//
// applyRequestModel is the mutation entrypoint loadState calls on every load: it parses the
// raw request text (if present), normalizes source families/issue keys/policies, and
// regenerates the generated-* records (materials/commands/requirements) while preserving any
// hand-authored (non-generated) entries already on the task. buildRequestFulfillmentModel
// projects the requirements into the phase-7 tracking shape.
import { nowIso } from '../../../../../lib/json-io.mjs'
import {
  normalizeIssueKeys,
  normalizeTopics,
  ensureRequestedSourceFamilies,
} from './runtimeInputNormalization.mjs'
import { DEFAULT_SUPPORTING_ISSUE_POLICY, DEFAULT_DEEP_RESEARCH_POLICY } from './workflowStateDefaults.mjs'
import {
  buildRequestMaterials,
  buildRequestCommands,
  buildRequestRequirements,
  GENERATED_REQUEST_COMMAND_IDS,
  GENERATED_REQUEST_MATERIAL_PREFIXES,
  GENERATED_REQUEST_REQUIREMENT_PREFIXES,
} from './requestRequirements.mjs'
import { phaseToken } from './requestRequirementBuilders.mjs'

function mergeRecordsById(existing, generated, idKey) {
  const merged = Array.isArray(existing) ? [...existing] : []
  const seen = new Set(merged.map((entry) => String(entry?.[idKey] || '').trim()).filter(Boolean))
  for (const entry of Array.isArray(generated) ? generated : []) {
    const id = String(entry?.[idKey] || '').trim()
    if (id && seen.has(id)) continue
    if (id) seen.add(id)
    merged.push(entry)
  }
  return merged
}

function replaceGeneratedRecords(existing, generated, idKey, isGeneratedId) {
  const preserved = Array.isArray(existing)
    ? existing.filter((entry) => !isGeneratedId(String(entry?.[idKey] || '').trim()))
    : []
  return mergeRecordsById(preserved, generated, idKey)
}

function hasGeneratedPrefix(id, prefixes) {
  return prefixes.some((prefix) => id.startsWith(prefix))
}

function parseRawRequestText(task = {}) {
  const text = String(task.raw_user_request_text || task.user_request_text || '').trim()
  if (!text) return

  if (!task.seed_confluence_url) {
    const confluenceUrl = text.match(/https?:\/\/[^\s)]+atlassian\.net\/wiki\/[^\s)]+/i)?.[0] || ''
    if (confluenceUrl) {
      task.seed_confluence_url = confluenceUrl
    }
  }

  if (!Array.isArray(task.supporting_issue_keys) || task.supporting_issue_keys.length === 0) {
    const supportKeys = (text.match(/[A-Z][A-Z0-9]+-\d+/g) || [])
      .filter((issueKey) => String(issueKey).toUpperCase() !== String(task.feature_id || '').toUpperCase())
    task.supporting_issue_keys = normalizeIssueKeys(supportKeys)
  }

  const topics = []
  if (/report editor.*workstation|workstation.*report editor/i.test(text)) {
    topics.push('report_editor_workstation_functionality')
  }
  if (/library\s+vs\s+workstation|library-vs-workstation/i.test(text)) {
    topics.push('report_editor_library_vs_workstation_gap')
  }
  task.deep_research_topics = normalizeTopics([
    ...normalizeTopics(task.deep_research_topics),
    ...topics,
  ])

  if (/do not enter defect-analysis mode|support-only|context only/i.test(text)) {
    task.supporting_issue_policy = DEFAULT_SUPPORTING_ISSUE_POLICY
  }
  if (/tavily-search\s+first.*confluence\s+second|confluence\s+second.*tavily-search\s+first/i.test(text)) {
    task.deep_research_policy = DEFAULT_DEEP_RESEARCH_POLICY
  }
}

export function applyRequestModel(task, featureId = task?.feature_id || '') {
  const normalizedFeatureId = String(featureId || task?.feature_id || '').trim()
  task.primary_feature_id = String(task.primary_feature_id || normalizedFeatureId || '').trim()
  parseRawRequestText(task)
  task.seed_confluence_url = String(task.seed_confluence_url || '').trim() || null
  ensureRequestedSourceFamilies(task)
  task.supporting_issue_keys = normalizeIssueKeys(task.supporting_issue_keys)
  task.supporting_issue_policy = String(task.supporting_issue_policy || DEFAULT_SUPPORTING_ISSUE_POLICY).trim()
  task.deep_research_policy = String(task.deep_research_policy || DEFAULT_DEEP_RESEARCH_POLICY).trim()
  task.deep_research_topics = normalizeTopics(task.deep_research_topics)
  task.supporting_summary_required = task.supporting_issue_keys.length > 0
  task.request_fulfillment_required = task.request_fulfillment_required !== false
  task.request_materials = replaceGeneratedRecords(
    task.request_materials,
    buildRequestMaterials(task, normalizedFeatureId),
    'material_id',
    (id) => hasGeneratedPrefix(id, GENERATED_REQUEST_MATERIAL_PREFIXES),
  )
  task.request_commands = replaceGeneratedRecords(
    task.request_commands,
    buildRequestCommands(),
    'command_id',
    (id) => GENERATED_REQUEST_COMMAND_IDS.has(id),
  )
  task.request_requirements = replaceGeneratedRecords(
    task.request_requirements,
    buildRequestRequirements(task, normalizedFeatureId),
    'requirement_id',
    (id) => hasGeneratedPrefix(id, GENERATED_REQUEST_REQUIREMENT_PREFIXES),
  )
  return task
}

export function buildRequestFulfillmentModel(task, featureId = task?.feature_id || '') {
  const normalizedFeatureId = String(featureId || task?.feature_id || '').trim()
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : []
  return {
    feature_id: normalizedFeatureId,
    generated_at: nowIso(),
    requirements: requirements.map((requirement) => ({
      requirement_id: requirement.requirement_id,
      user_text: requirement.user_text,
      required_phase: phaseToken(requirement.required_phase),
      required_artifacts: requirement.required_artifacts || [],
      blocking_on_missing: Boolean(requirement.blocking_on_missing),
      status: 'pending',
      evidence_artifacts: [],
      blocker_or_waiver_reason: '',
    })),
  }
}
