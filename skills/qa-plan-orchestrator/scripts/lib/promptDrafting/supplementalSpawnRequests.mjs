import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeSpawnInput } from '../normalizeSpawnInput.mjs'
import { getPhaseReferenceInstructions } from './phaseReferenceInstructions.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { DEFAULT_DEEP_RESEARCH_POLICY } from '../workflowState/workflowStateDefaults.mjs'

// Batch-5: split out of promptBuilders.mjs -- supplemental (non-phase1-source-family)
// spawn requests: supporting-issue context and deep-research. Small, independent domain.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')
const DEFAULT_AGENT_ID = 'qa-plan-orchestrator'
const DEFAULT_RUNTIME = 'subagent'
const DEFAULT_MODE = 'run'

export function buildSupportingIssueSpawnRequest({
  featureId,
  supportingIssueKey,
  runDir,
  requestRequirementIds = [],
}) {
  if (!supportingIssueKey) {
    throw new Error('Supporting issue spawn request requires supportingIssueKey.')
  }
  const outputArtifactPaths = [
    `context/supporting_issue_relation_map_${featureId}.md`,
    `context/supporting_issue_summary_${supportingIssueKey}_${featureId}.md`,
    `context/supporting_issue_summary_${featureId}.md`,
  ]
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label: `supporting-${supportingIssueKey}-${featureId}`,
    task: `Role: supporting issue context sub-agent for feature QA planning.

Feature ID: ${featureId}
Supporting issue key: ${supportingIssueKey}
Run directory: ${runDir}

Requirements:
- Keep the supporting issue in ${'context_only_no_defect_analysis'} mode.
- Read the issue description, parent chain, linked inward issues, and linked outward issues.
- Save the relation map and both summary artifacts under ${runDir}/context.
- Do not create defect-analysis artifacts or route this work into defect-analysis behavior.
- Return the written artifact paths in the session result.

${USAGE_REPORTING_INSTRUCTION}`,
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'supporting-issue-context',
      feature_id: featureId,
      supporting_issue_key: supportingIssueKey,
      request_requirement_ids: requestRequirementIds,
      output_artifact_paths: outputArtifactPaths,
    },
  })
  return request.requests[0]
}

function researchArtifactPath(kind, topicSlug, featureId) {
  const mapping = {
    report_editor_workstation_functionality: 'report_editor_workstation',
    report_editor_library_vs_workstation_gap: 'library_vs_workstation_gap',
  }
  const slug = mapping[topicSlug] || topicSlug
  return `deep_research_${kind}_${slug}_${featureId}`
}

export function buildDeepResearchSpawnRequest({
  featureId,
  topicSlug,
  runDir,
  deepResearchPolicy,
  requestRequirementIds = [],
}) {
  if (deepResearchPolicy !== DEFAULT_DEEP_RESEARCH_POLICY) {
    throw new Error(`Deep research policy must be ${DEFAULT_DEEP_RESEARCH_POLICY}.`)
  }
  const outputArtifactPaths = [
    `context/${researchArtifactPath('tavily', topicSlug, featureId)}.md`,
    `context/${researchArtifactPath('confluence', topicSlug, featureId)}.md`,
  ]
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label: `deep-research-${topicSlug}-${featureId}`,
    task: `Role: deep research sub-agent for feature QA planning.

Feature ID: ${featureId}
Research topic: ${topicSlug}
Run directory: ${runDir}

${getPhaseReferenceInstructions('phase3', SKILL_ROOT)}

Requirements:
- Run Tavily first and persist the Tavily artifact under ${runDir}/${outputArtifactPaths[0]}.
- Use Confluence fallback only when Tavily evidence is insufficient, and record that insufficiency in the Tavily artifact before writing ${runDir}/${outputArtifactPaths[1]}.
- Do not skip the Tavily pass or swap the tool order.
- Return the written artifact paths in the session result.

${USAGE_REPORTING_INSTRUCTION}`,
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'deep-research',
      feature_id: featureId,
      topic_slug: topicSlug,
      request_requirement_ids: requestRequirementIds,
      output_artifact_paths: outputArtifactPaths,
    },
  })
  return request.requests[0]
}

// Batch-5 note: collectRequirementIds is dead code -- defined in the original
// promptBuilders.mjs but never called anywhere in the repo (verified by repo-wide grep
// before this extraction). Carried forward UNCHANGED rather than dropped, since removing
// it is a behavior-preserving cleanup outside this batch's scope, not part of the
// assigned violation set -- and it costs nothing (module-private, unexported, unreferenced).
function collectRequirementIds(task, phaseId, artifactNeedles = []) {
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : []
  return requirements
    .filter((requirement) => String(requirement.required_phase || '').trim().toLowerCase() === phaseId)
    .filter((requirement) => {
      const artifacts = Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : []
      return artifactNeedles.some((needle) => artifacts.some((artifact) => String(artifact || '').includes(needle)))
    })
    .map((requirement) => String(requirement.requirement_id || '').trim())
    .filter(Boolean)
}
