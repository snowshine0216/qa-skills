// Batch-8 extraction from runPhase.mjs (phase0 service): the request
// fulfillment model bootstrap + support-only mode gate runPhase0 writes.
// Moved verbatim, no behavior change.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, writeJson } from '../../../../../lib/json-io.mjs'
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import { buildRequestFulfillmentModel } from '../workflowState/requestModel.mjs'
import {
  renderRequestFulfillmentMarkdown,
  mergeRequestFulfillment,
  isResolvedRequestStatus,
} from '../workflowState/requestFulfillmentTracking.mjs'

export async function writePhase0RequestArtifacts(featureId, runDir, task, run) {
  const contextDir = join(runDir, 'context')
  const requestPath = join(contextDir, `supporting_issue_request_${featureId}.md`)
  const fulfillmentJsonPath = join(contextDir, `request_fulfillment_${featureId}.json`)
  const fulfillmentMdPath = join(contextDir, `request_fulfillment_${featureId}.md`)
  const existingFulfillment = (await fileExists(fulfillmentJsonPath))
    ? JSON.parse(await readFile(fulfillmentJsonPath, 'utf8'))
    : null
  const fulfillment = mergeRequestFulfillment(
    buildRequestFulfillmentModel(task, featureId),
    existingFulfillment,
  )
  run.request_fulfillment_generated_at = new Date().toISOString()
  run.unsatisfied_request_requirements = fulfillment.requirements
    .filter((requirement) => requirement.blocking_on_missing)
    .filter((requirement) => !isResolvedRequestStatus(requirement.status))
    .map((requirement) => requirement.requirement_id)
  await writeFile(requestPath, renderSupportingIssueRequest(task, featureId), 'utf8')
  await writeJson(fulfillmentJsonPath, fulfillment)
  await writeFile(fulfillmentMdPath, renderRequestFulfillmentMarkdown(fulfillment), 'utf8')
}

export function assertSupportOnlyMode(task) {
  const hasSupportIssues = normalizeIssueKeys(task.supporting_issue_keys).length > 0
  if (!hasSupportIssues) return
  if (String(task.supporting_issue_policy || '').trim() !== 'context_only_no_defect_analysis' || task.defect_analysis_mode === true) {
    throw new Error('support-only issue context cannot be combined with defect-analysis mode')
  }
}

function renderSupportingIssueRequest(task, featureId) {
  const supportKeys = normalizeIssueKeys(task.supporting_issue_keys)
  return `# Supporting Issue Request — ${featureId}

- primary_feature_id: ${task.primary_feature_id || featureId}
- seed_confluence_url: ${task.seed_confluence_url || 'none'}
- supporting_issue_keys: ${supportKeys.join(', ') || 'none'}
- support issue policy: ${task.supporting_issue_policy}
- deep research policy: ${task.deep_research_policy}
- deep research topics: ${(task.deep_research_topics || []).join(', ') || 'none'}
`
}
