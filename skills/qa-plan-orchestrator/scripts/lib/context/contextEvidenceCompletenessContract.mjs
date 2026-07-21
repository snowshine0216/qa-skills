// Evidence completeness contract: per-source-family artifact-file naming
// conventions (jira_issue_/jira_related_issues_/confluence_design_/
// github_diff_/github_traceability_/figma_metadata_) plus the run-wide
// supporting-artifact-summary requirement. Split out of contextRules.mjs,
// which remains a re-export facade for every name that used to live here.
import { normalizeSourceFamily, getField } from './contextSourcePolicy.mjs'

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null || value === '') return [];
  return [value];
}

export function evaluateSourceArtifactCompleteness({ sourceFamily, artifactPaths = [] }) {
  const failures = [];
  const normalizedSource = normalizeSourceFamily(sourceFamily);
  const paths = artifactPaths.map((path) => String(path || '').trim()).filter(Boolean);
  const lowerPaths = paths.map((path) => path.toLowerCase());

  const hasPathIncluding = (needle) => lowerPaths.some((path) => path.includes(needle));

  if (!normalizedSource) {
    failures.push('Artifact completeness check requires a source family.');
    return { ok: false, failures };
  }

  if (paths.length === 0) {
    failures.push(`Artifact completeness for ${normalizedSource} requires at least one artifact path.`);
    return { ok: false, failures };
  }

  if (normalizedSource === 'jira') {
    if (!hasPathIncluding('jira_issue_')) {
      failures.push('Jira evidence must include jira_issue_<FEATURE_ID>.md.');
    }
    if (!hasPathIncluding('jira_related_issues_')) {
      failures.push('Jira evidence must include jira_related_issues_<FEATURE_ID>.md.');
    }
  } else if (normalizedSource === 'confluence') {
    if (!hasPathIncluding('confluence_design_')) {
      failures.push('Confluence evidence must include confluence_design_<FEATURE_ID>.md.');
    }
  } else if (normalizedSource === 'github') {
    if (!hasPathIncluding('github_diff_')) {
      failures.push('GitHub evidence must include github_diff_<FEATURE_ID>.md.');
    }
    if (!hasPathIncluding('github_traceability_')) {
      failures.push('GitHub evidence must include github_traceability_<FEATURE_ID>.md.');
    }
  } else if (normalizedSource === 'figma') {
    if (!hasPathIncluding('figma_metadata_')) {
      failures.push('Figma evidence must include figma_metadata_<FEATURE_ID>.md.');
    }
  }

  return { ok: failures.length === 0, failures };
}

export function evaluateEvidenceCompleteness({ requestedSourceFamilies = [], spawnHistory = [], hasSupportingArtifacts = false, contextArtifactPaths = [] }) {
  const failures = [];
  const requested = requestedSourceFamilies.map(normalizeSourceFamily).filter(Boolean);
  const entriesBySource = new Map();
  const allArtifactPaths = [];

  for (const entry of spawnHistory) {
    const sourceFamily = normalizeSourceFamily(getField(entry, 'sourceFamily', 'source_family'));
    if (!sourceFamily) continue;
    if (!entriesBySource.has(sourceFamily)) entriesBySource.set(sourceFamily, []);
    entriesBySource.get(sourceFamily).push(entry);
    allArtifactPaths.push(...asArray(getField(entry, 'artifactPaths', 'artifact_paths')).map((p) => String(p || '').trim()).filter(Boolean));
  }

  for (const sourceFamily of requested) {
    const entries = entriesBySource.get(sourceFamily) || [];
    if (entries.length !== 1) {
      failures.push(`Cannot evaluate artifact completeness for ${sourceFamily}: expected exactly one spawn entry, got ${entries.length}.`);
      continue;
    }
    const artifactPaths = getField(entries[0], 'artifactPaths', 'artifact_paths') || [];
    const result = evaluateSourceArtifactCompleteness({ sourceFamily, artifactPaths });
    failures.push(...result.failures);
  }

  if (hasSupportingArtifacts) {
    const supportingArtifacts = [...allArtifactPaths, ...contextArtifactPaths.map((path) => String(path || '').trim())];
    const hasSupportingSummary = supportingArtifacts.some((path) => {
      const lower = path.toLowerCase();
      return lower.includes('supporting_issue_summary_') || lower.includes('supporting_artifact_summary_');
    });
    if (!hasSupportingSummary) {
      failures.push('Supporting artifacts were declared, so evidence must include supporting_issue_summary_<FEATURE_ID>.md.');
    }
  }

  return { ok: failures.length === 0, failures };
}
