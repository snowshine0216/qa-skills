// Request-fulfillment contract: every operator-added mid-run request
// requirement must be well-formed (unique id, kind, phase, artifacts), and
// every requirement flagged blocking-on-missing must resolve to a terminal
// status before the plan can finalize. Split out of contextRules.mjs, which
// remains a re-export facade for every name that used to live here.
export function validateRequestFulfillmentManifest(task = {}) {
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : [];
  const failures = [];
  const seenIds = new Set();
  for (const requirement of requirements) {
    const requirementId = String(requirement.requirement_id || '').trim();
    if (!requirementId) {
      failures.push('Every request requirement must include requirement_id.');
      continue;
    }
    if (seenIds.has(requirementId)) {
      failures.push(`Duplicate request requirement id: ${requirementId}`);
    }
    seenIds.add(requirementId);
    if (!String(requirement.kind || '').trim()) {
      failures.push(`Request requirement ${requirementId} must include kind.`);
    }
    if (!String(requirement.required_phase || '').trim()) {
      failures.push(`Request requirement ${requirementId} must include required_phase.`);
    }
    if (!Array.isArray(requirement.required_artifacts) || requirement.required_artifacts.length === 0) {
      failures.push(`Request requirement ${requirementId} must include required_artifacts.`);
    }
  }
  return { ok: failures.length === 0, failures };
}

export function validateRequestFulfillmentStatus(document = {}) {
  const requirements = Array.isArray(document.requirements) ? document.requirements : [];
  const failures = [];
  for (const requirement of requirements) {
    if (!requirement.blocking_on_missing) continue;
    const status = String(requirement.status || '').trim().toLowerCase();
    if (!['satisfied', 'blocked_with_reason', 'explicitly_waived_by_user'].includes(status)) {
      failures.push(`Blocking request requirement remains unresolved: ${requirement.requirement_id || 'unknown'}`);
    }
  }
  return { ok: failures.length === 0, failures };
}
