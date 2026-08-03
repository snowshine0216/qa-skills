// Artifact-metadata classification rules, extracted out of
// artifactLookup.mjs (module decomposition batch 1b). Pure: given a context
// artifact's filename (and the task.json requirements list), determines its
// artifact key/kind/source-family/policy-tag, which phase produced it, and
// whether it satisfies a declared user request. No I/O — the rule table is a
// pure lookup, so it lives independently of writeArtifactLookup's
// filesystem/render responsibilities.
import { basename } from 'node:path';

const ARTIFACT_KIND_RULES = [
  [/^jira_/, { artifactKey: 'jira_context', artifactKind: 'jira_issue', sourceFamily: 'jira', policyTag: 'primary' }],
  [/^confluence_/, { artifactKey: 'confluence_context', artifactKind: 'confluence_design', sourceFamily: 'confluence', policyTag: 'primary' }],
  [/^github_/, { artifactKey: 'github_context', artifactKind: 'github_evidence', sourceFamily: 'github', policyTag: 'primary' }],
  [/^figma_/, { artifactKey: 'figma_context', artifactKind: 'figma_evidence', sourceFamily: 'figma', policyTag: 'primary' }],
  [/^supporting_issue_request_/, { artifactKey: 'supporting_issue_request', artifactKind: 'supporting_issue_request', sourceFamily: 'jira', policyTag: 'support_context' }],
  [/^supporting_issue_relation_map_/, { artifactKey: 'supporting_issue_relation_map', artifactKind: 'supporting_issue_relation_map', sourceFamily: 'jira', policyTag: 'support_context' }],
  [/^supporting_issue_summary_/, { artifactKey: 'supporting_issue_summary', artifactKind: 'supporting_issue_summary', sourceFamily: 'jira', policyTag: 'support_context' }],
  [/^deep_research_plan_/, { artifactKey: 'deep_research_plan', artifactKind: 'deep_research_plan', sourceFamily: 'tavily-search', policyTag: 'deep_research' }],
  [/^deep_research_tavily_/, { artifactKey: 'deep_research_tavily', artifactKind: 'deep_research_tavily', sourceFamily: 'tavily-search', policyTag: 'deep_research' }],
  [/^deep_research_confluence_/, { artifactKey: 'deep_research_confluence', artifactKind: 'deep_research_confluence', sourceFamily: 'confluence', policyTag: 'deep_research_fallback' }],
  [/^deep_research_synthesis_/, { artifactKey: 'deep_research_synthesis', artifactKind: 'deep_research_synthesis', sourceFamily: 'tavily-search', policyTag: 'deep_research' }],
  [/^knowledge_pack_summary_.*\.json$/, { artifactKey: 'knowledge_pack_summary_json', artifactKind: 'knowledge_pack_summary_json', sourceFamily: 'workflow', policyTag: 'context' }],
  [/^knowledge_pack_summary_/, { artifactKey: 'knowledge_pack_summary', artifactKind: 'knowledge_pack_summary', sourceFamily: 'workflow', policyTag: 'context' }],
  [/^knowledge_pack_retrieval_.*\.json$/, { artifactKey: 'knowledge_pack_retrieval_json', artifactKind: 'knowledge_pack_retrieval_json', sourceFamily: 'workflow', policyTag: 'coverage' }],
  [/^knowledge_pack_retrieval_/, { artifactKey: 'knowledge_pack_retrieval', artifactKind: 'knowledge_pack_retrieval', sourceFamily: 'workflow', policyTag: 'coverage' }],
  [/^coverage_ledger_.*\.json$/, { artifactKey: 'coverage_ledger_json', artifactKind: 'coverage_ledger_json', sourceFamily: 'workflow', policyTag: 'coverage' }],
  [/^request_fulfillment_/, { artifactKey: 'request_fulfillment', artifactKind: 'request_fulfillment', sourceFamily: 'workflow', policyTag: 'request_audit' }],
  [/^coverage_ledger_/, { artifactKey: 'coverage_ledger', artifactKind: 'coverage_ledger', sourceFamily: 'workflow', policyTag: 'coverage' }],
  [/^review_notes_/, { artifactKey: 'review_notes', artifactKind: 'review_notes', sourceFamily: 'workflow', policyTag: 'review' }],
  [/^review_delta_/, { artifactKey: 'review_delta', artifactKind: 'review_delta', sourceFamily: 'workflow', policyTag: 'review' }],
  [/^checkpoint_audit_/, { artifactKey: 'checkpoint_audit', artifactKind: 'checkpoint_audit', sourceFamily: 'workflow', policyTag: 'checkpoint' }],
  [/^checkpoint_delta_/, { artifactKey: 'checkpoint_delta', artifactKind: 'checkpoint_delta', sourceFamily: 'workflow', policyTag: 'checkpoint' }],
  [/^quality_delta_/, { artifactKey: 'quality_delta', artifactKind: 'quality_delta', sourceFamily: 'workflow', policyTag: 'quality' }],
  [/^qa_plan_phase/, { artifactKey: 'qa_plan_draft', artifactKind: 'qa_plan_draft', sourceFamily: 'workflow', policyTag: 'draft' }],
  [/^coverage_preservation_audit_/, { artifactKey: 'coverage_preservation_audit', artifactKind: 'coverage_preservation_audit', sourceFamily: 'workflow', policyTag: 'coverage' }],
  [/^research_phase4a_/, { artifactKey: 'research_phase4a', artifactKind: 'research_phase4a', sourceFamily: 'workflow', policyTag: 'bounded_research' }],
  [/^research_phase4b_/, { artifactKey: 'research_phase4b', artifactKind: 'research_phase4b', sourceFamily: 'workflow', policyTag: 'bounded_research' }],
  [/^research_phase5a_/, { artifactKey: 'research_phase5a', artifactKind: 'research_phase5a', sourceFamily: 'workflow', policyTag: 'bounded_research' }],
  [/^research_phase5b_/, { artifactKey: 'research_phase5b', artifactKind: 'research_phase5b', sourceFamily: 'workflow', policyTag: 'bounded_research' }],
  [/^research_phase6_/, { artifactKey: 'research_phase6', artifactKind: 'research_phase6', sourceFamily: 'workflow', policyTag: 'bounded_research' }],
];

function matchArtifactKindRule(stem) {
  for (const [pattern, metadata] of ARTIFACT_KIND_RULES) {
    if (pattern.test(stem)) return metadata;
  }
  return null;
}

function fallbackArtifactKind(stem) {
  return {
    artifactKey: stem.replace(/_[A-Z]+-\d+$/, '').replace(/_/g, '_'),
    artifactKind: stem.replace(/_[A-Z]+-\d+$/, ''),
    sourceFamily: 'workflow',
    policyTag: 'context',
  };
}

function specialArtifactKind(filename) {
  const path = String(filename || '').replaceAll('\\', '/')
  if (path === 'qa_plan_final.xmind' || path.endsWith('/qa_plan_final.xmind')) {
    return { artifactKey: 'qa_plan_final_xmind', artifactKind: 'Phase 7 final-plan XMind', sourceFamily: 'workflow', policyTag: 'final' }
  }
  if (!path.includes('sibling_plans_')) return null
  if (path.endsWith('.xmind.md')) {
    return { artifactKey: 'sibling_xmind_markdown', artifactKind: 'sibling XMind derived Markdown', sourceFamily: 'confluence', policyTag: 'sibling_evidence' }
  }
  if (path.endsWith('.xmind')) {
    return { artifactKey: 'sibling_xmind_binary', artifactKind: 'sibling XMind source binary', sourceFamily: 'confluence', policyTag: 'sibling_evidence' }
  }
  if (path.endsWith('.page.md')) {
    return { artifactKey: 'sibling_page_body', artifactKind: 'sibling page body', sourceFamily: 'confluence', policyTag: 'sibling_evidence' }
  }
  return null
}

function inferSourcePhase(filename) {
  const phaseDraft = filename.match(/^qa_plan_(phase\w+)_/i)?.[1]
  const phaseAudit = filename.match(/^coverage_preservation_audit_(phase\w+)_/i)?.[1]
  if (phaseDraft || phaseAudit) return (phaseDraft || phaseAudit).replace(/^phase/i, 'Phase ')
  if (filename.startsWith('knowledge_pack_summary_')) return 'Phase 0';
  if (filename.startsWith('coverage_ledger_')) return 'Phase 3';
  if (filename.startsWith('knowledge_pack_retrieval_')) return 'Phase 3';
  if (filename.startsWith('review_')) return 'Phase 5a';
  if (filename.startsWith('checkpoint_')) return 'Phase 5b';
  if (filename.startsWith('quality_')) return 'Phase 6';
  if (filename.startsWith('research_phase4a_')) return 'Phase 4a';
  if (filename.startsWith('research_phase4b_')) return 'Phase 4b';
  if (filename.startsWith('research_phase5a_')) return 'Phase 5a';
  if (filename.startsWith('research_phase5b_')) return 'Phase 5b';
  if (filename.startsWith('research_phase6_')) return 'Phase 6';
  return 'Phase 1';
}

function findRequirementIds(filePath, task = {}) {
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : [];
  return requirements
    .filter((requirement) => {
      const artifacts = Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : [];
      return artifacts.includes(filePath);
    })
    .map((requirement) => String(requirement.requirement_id || '').trim())
    .filter(Boolean);
}

function findPhaseRequiredBy(requirementIds, task = {}) {
  if (requirementIds.length === 0) return '—';
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : [];
  const phases = requirements
    .filter((requirement) => requirementIds.includes(String(requirement.requirement_id || '').trim()))
    .map((requirement) => String(requirement.required_phase || '').trim())
    .filter(Boolean);
  return phases.length > 0 ? [...new Set(phases)].join(', ') : '—';
}

// filename is the bare context/<name> segment (e.g. "jira_issue_BCIN-7289.md");
// task is the run's task.json (or {} when unavailable).
export function detectArtifactMetadata(filename, task = {}) {
  const stem = basename(filename, '.md');
  const base = specialArtifactKind(filename) ?? matchArtifactKindRule(stem) ?? fallbackArtifactKind(stem);
  const filePath = filename.includes('/') ? filename : `context/${filename}`;
  const requirementIds = findRequirementIds(filePath, task);
  return {
    ...base,
    sourcePhase: inferSourcePhase(stem),
    phaseRequiredBy: findPhaseRequiredBy(requirementIds, task),
    requirementIds: requirementIds.length > 0 ? requirementIds.join(', ') : '—',
    satisfiesUserRequest: requirementIds.length > 0 ? 'yes' : 'no',
  };
}
