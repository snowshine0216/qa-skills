// Spawn policy contract: every subagent spawn dispatched for a requested
// source family must declare the approved skill, at least one artifact
// path, a completed status, and the browser/web-fetch tool prohibitions the
// source's approved rule requires — plus exactly one dedicated spawn per
// source family that requires one. Split out of contextRules.mjs, which
// remains a re-export facade for every name that used to live here.
import { getApprovedSourceRule, normalizeSourceFamily, getField, normalizeSkillName, normalizeStatus, isApprovedSkill } from './contextSourcePolicy.mjs'

// Per-spawn-entry checks against an entry already known to have an approved
// rule (checked by the caller).
function spawnEntryFailures({ entry, sourceFamily, expectedRule }) {
  const failures = [];
  const approvedSkill = normalizeSkillName(getField(entry, 'approvedSkill', 'approved_skill'));
  if (!isApprovedSkill(expectedRule, approvedSkill)) {
    failures.push(
      `Spawn for ${sourceFamily} must declare approved skill in [${expectedRule.approvedSkills.join(', ')}], got ${approvedSkill || 'none'}`
    );
  }

  const artifactPaths = getField(entry, 'artifactPaths', 'artifact_paths');
  if (!Array.isArray(artifactPaths) || artifactPaths.length === 0) {
    failures.push(`Spawn for ${sourceFamily} must declare at least one artifact path.`);
  }

  const status = normalizeStatus(entry.status);
  if (status && !['completed', 'complete', 'success', 'succeeded', 'pass'].includes(status)) {
    failures.push(`Spawn for ${sourceFamily} must end in a completed status, got ${status}.`);
  }

  const disallowedTools = new Set(
    (getField(entry, 'disallowedTools', 'disallowed_tools') || []).map((tool) => String(tool).trim().toLowerCase())
  );
  if (!expectedRule.allowsBrowserFetch) {
    const blocksBrowser = disallowedTools.has('browser') || disallowedTools.has('browser fetch') || disallowedTools.has('browser scraping');
    if (!blocksBrowser) {
      failures.push(`Spawn for ${sourceFamily} must explicitly disallow browser fetch/scraping.`);
    }
  }
  if (!expectedRule.allowsGenericWebFetch) {
    const blocksWebFetch = disallowedTools.has('generic web fetch') || disallowedTools.has('web fetch') || disallowedTools.has('web_fetch');
    if (!blocksWebFetch) {
      failures.push(`Spawn for ${sourceFamily} must explicitly disallow generic web fetch.`);
    }
  }
  return failures;
}

// The exactly-one-dedicated-spawn invariant, checked once per requested
// source family after every spawn entry has been tallied.
function dedicatedSpawnFailures(requested, seenBySource) {
  const failures = [];
  for (const sourceFamily of requested) {
    const expectedRule = getApprovedSourceRule(sourceFamily);
    if (!expectedRule) {
      failures.push(`Requested source family has no approved rule: ${sourceFamily}`);
      continue;
    }
    const count = seenBySource.get(sourceFamily) || 0;
    if (expectedRule.requiresDedicatedSpawn && count !== 1) {
      failures.push(`Requested source family ${sourceFamily} must have exactly one dedicated spawn, got ${count}.`);
    }
  }
  return failures;
}

export function evaluateSpawnPolicy({ requestedSourceFamilies = [], spawnHistory = [] }) {
  const requested = requestedSourceFamilies.map(normalizeSourceFamily).filter(Boolean);
  const seenBySource = new Map();
  const failures = [];

  for (const entry of spawnHistory) {
    const sourceFamily = normalizeSourceFamily(getField(entry, 'sourceFamily', 'source_family'));
    const expectedRule = getApprovedSourceRule(sourceFamily);
    if (!expectedRule) {
      failures.push(`Spawn entry has unknown source family: ${getField(entry, 'sourceFamily', 'source_family')}`);
      continue;
    }

    seenBySource.set(sourceFamily, (seenBySource.get(sourceFamily) || 0) + 1);
    failures.push(...spawnEntryFailures({ entry, sourceFamily, expectedRule }));
  }

  failures.push(...dedicatedSpawnFailures(requested, seenBySource));

  return { ok: failures.length === 0, failures };
}
