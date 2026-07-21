// Research-integrity contract: Tavily must run before the Confluence
// fallback for any research topic, and any declared supporting-context
// research must produce at least one supporting_issue_summary artifact
// (and never smuggle in defect-analysis artifacts, which are a different
// skill's domain). Split out of contextRules.mjs, which remains a re-export
// facade for every name that used to live here.
function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null || value === '') return [];
  return [value];
}

export function validateResearchOrder(doc = {}) {
  const steps = Array.isArray(doc.steps) ? doc.steps : Array.isArray(doc.request_execution_log) ? doc.request_execution_log : [];
  const failures = [];
  const byTopic = new Map();
  for (const entry of steps) {
    const topic = String(entry.topic_slug || '').trim();
    if (!topic) continue;
    if (!byTopic.has(topic)) byTopic.set(topic, []);
    byTopic.get(topic).push(String(entry.tool || '').trim().toLowerCase());
  }
  for (const [topic, tools] of byTopic.entries()) {
    const confluenceIndex = tools.indexOf('confluence');
    if (confluenceIndex === -1) continue;
    const tavilyIndex = tools.findIndex((tool) => tool === 'tavily-search' || tool === 'tavily');
    if (tavilyIndex === -1 || tavilyIndex > confluenceIndex) {
      failures.push(`Tavily must run before Confluence fallback for ${topic}.`);
    }
  }
  return { ok: failures.length === 0, failures };
}

export function validateSupportingContextIntegrity(document = {}) {
  const requirements = Array.isArray(document.requirements) ? document.requirements : [];
  const failures = [];
  const supportSummaryArtifacts = requirements.flatMap((requirement) => {
    return asArray(requirement.evidence_artifacts || requirement.required_artifacts)
      .map((artifact) => String(artifact || '').trim());
  }).filter((artifact) => artifact.includes('supporting_issue_summary_'));

  if (supportSummaryArtifacts.length === 0) {
    failures.push('Supporting context integrity requires at least one supporting_issue_summary artifact.');
  }

  for (const requirement of requirements) {
    const artifacts = asArray(requirement.evidence_artifacts || requirement.required_artifacts)
      .map((artifact) => String(artifact || '').toLowerCase());
    if (artifacts.some((artifact) => artifact.includes('defect_analysis'))) {
      failures.push(`Supporting context artifact path violates non-defect policy: ${artifacts.find((artifact) => artifact.includes('defect_analysis'))}`);
    }
  }
  return { ok: failures.length === 0, failures };
}
