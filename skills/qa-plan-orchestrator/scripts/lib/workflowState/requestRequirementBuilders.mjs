// Per-category request-requirement builders (Batch 4 extraction from workflowState.mjs).
// Module-private helpers behind buildRequestRequirements in requestRequirements.mjs — split
// out purely to keep that composition function, and this file, under the line/function
// size limits. Not part of workflowState.mjs's original public export surface.
import { normalizeIssueKeys, normalizeTopics } from './runtimeInputNormalization.mjs'

export const REQUEST_PHASES = new Set(['phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7'])

export function phaseToken(phaseId) {
  const normalized = String(phaseId || '').trim().toLowerCase()
  return REQUEST_PHASES.has(normalized) ? normalized : 'phase7'
}

export function createRequirement({
  requirementId,
  kind,
  userText,
  requiredPhase,
  requiredArtifacts = [],
  successPredicate,
  blockingOnMissing = true,
}) {
  return {
    requirement_id: requirementId,
    kind,
    user_text: userText,
    required_phase: phaseToken(requiredPhase),
    required_artifacts: requiredArtifacts,
    success_predicate: successPredicate,
    blocking_on_missing: Boolean(blockingOnMissing),
  }
}

export function buildConfluenceRequirement(task, featureId) {
  const confluenceUrl = String(task.seed_confluence_url || '').trim()
  if (!confluenceUrl) return null
  return createRequirement({
    requirementId: 'req-read-primary-confluence',
    kind: 'read_material',
    userText: `read the primary Confluence page ${confluenceUrl}`,
    requiredPhase: 'phase1',
    requiredArtifacts: [`context/confluence_design_${featureId}.md`],
    successPredicate: 'primary confluence evidence exists',
  })
}

export function buildSupportIssueRequirementSet(issueKey, featureId) {
  return [
    createRequirement({
      requirementId: `req-read-support-issue-${issueKey}`,
      kind: 'read_material',
      userText: `read Jira issue ${issueKey}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_summary_${issueKey}_${featureId}.md`],
      successPredicate: 'supporting issue summary exists',
    }),
    createRequirement({
      requirementId: `req-read-support-description-${issueKey}`,
      kind: 'read_material',
      userText: `read the ${issueKey} description`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_summary_${issueKey}_${featureId}.md`],
      successPredicate: 'supporting issue summary captures description evidence',
    }),
    createRequirement({
      requirementId: `req-read-support-links-${issueKey}`,
      kind: 'read_material',
      userText: `read linked issues for ${issueKey}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_relation_map_${featureId}.md`],
      successPredicate: 'supporting issue relation map includes linked issues',
    }),
    createRequirement({
      requirementId: `req-read-support-parent-${issueKey}`,
      kind: 'read_material',
      userText: `read parent issues for ${issueKey}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_relation_map_${featureId}.md`],
      successPredicate: 'supporting issue relation map includes parent chain',
    }),
    createRequirement({
      requirementId: `req-summarize-support-${issueKey}`,
      kind: 'summarize_material',
      userText: `summarize ${issueKey} and its relations`,
      requiredPhase: 'phase1',
      requiredArtifacts: [
        `context/supporting_issue_summary_${issueKey}_${featureId}.md`,
        `context/supporting_issue_summary_${featureId}.md`,
      ],
      successPredicate: 'per-issue and aggregate support summaries exist',
    }),
  ]
}

export function buildSupportModeRequirements(featureId) {
  return [
    createRequirement({
      requirementId: 'req-save-support-summary',
      kind: 'summarize_material',
      userText: 'save the support summary for future reference',
      requiredPhase: 'phase1',
      requiredArtifacts: [
        `context/supporting_issue_relation_map_${featureId}.md`,
        `context/supporting_issue_summary_${featureId}.md`,
      ],
      successPredicate: 'support relation map and aggregate support summary exist',
    }),
    createRequirement({
      requirementId: 'req-support-only-mode',
      kind: 'preserve_mode',
      userText: 'keep supporting issues in support-only mode',
      requiredPhase: 'phase0',
      requiredArtifacts: [`context/supporting_issue_request_${featureId}.md`],
      successPredicate: 'supporting issue policy is context_only_no_defect_analysis',
    }),
    createRequirement({
      requirementId: 'req-no-defect-analysis',
      kind: 'preserve_mode',
      userText: 'do not enter defect-analysis mode',
      requiredPhase: 'phase1',
      requiredArtifacts: [
        `context/supporting_issue_request_${featureId}.md`,
        `context/supporting_issue_summary_${featureId}.md`,
      ],
      successPredicate: 'no defect-analysis artifacts or routing appear in the workflow',
    }),
  ]
}

const TOPIC_REQUIREMENT_CONFIGS = {
  report_editor_workstation_functionality: {
    id: 'req-research-report-editor-workstation',
    text: 'research report-editor functionality in Workstation',
    artifact: (featureId) => `context/deep_research_tavily_report_editor_workstation_${featureId}.md`,
  },
  report_editor_library_vs_workstation_gap: {
    id: 'req-research-library-vs-workstation-gap',
    text: 'research the Library vs Workstation report-editor gap',
    artifact: (featureId) => `context/deep_research_tavily_library_vs_workstation_gap_${featureId}.md`,
  },
}

export function buildTopicRequirements(task, featureId) {
  const topics = normalizeTopics(task.deep_research_topics)
  const requirements = topics.map((topic) => {
    const config = TOPIC_REQUIREMENT_CONFIGS[topic] || {
      id: `req-research-${topic}`,
      text: `research ${topic}`,
      artifact: () => `context/deep_research_tavily_${topic}_${featureId}.md`,
    }
    return createRequirement({
      requirementId: config.id,
      kind: 'perform_research',
      userText: config.text,
      requiredPhase: 'phase3',
      requiredArtifacts: [config.artifact(featureId)],
      successPredicate: 'tavily-first research artifact exists',
    })
  })
  if (topics.length > 0) {
    requirements.push(createRequirement({
      requirementId: 'req-research-tool-order',
      kind: 'run_command_policy',
      userText: 'use tavily-search before confluence',
      requiredPhase: 'phase3',
      requiredArtifacts: [`context/deep_research_synthesis_report_editor_${featureId}.md`],
      successPredicate: 'tavily evidence recorded before any confluence fallback',
    }))
  }
  return requirements
}
