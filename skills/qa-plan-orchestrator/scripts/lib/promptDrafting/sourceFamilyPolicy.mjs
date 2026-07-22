// Batch-5: split out of promptBuilders.mjs -- pure source-family policy lookups
// (artifact paths, approved skill, disallowed tools) with no dependency on any other
// promptDrafting leaf.

// Return per-source-family artifact paths for spawn_history recording
export function getSourceFamilyArtifactPaths(sourceFamily, featureId) {
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  if (normalized === 'jira') {
    return [
      `context/jira_issue_${featureId}.md`,
      `context/jira_related_issues_${featureId}.md`,
    ]
  }
  if (normalized === 'confluence') {
    return [`context/confluence_design_${featureId}.md`]
  }
  if (normalized === 'github') {
    return [
      `context/github_diff_${featureId}.md`,
      `context/github_traceability_${featureId}.md`,
    ]
  }
  if (normalized === 'figma') {
    return [`context/figma_metadata_${featureId}.md`]
  }
  return []
}

// Return the approved skill name for a source family
export function getApprovedSkillForFamily(sourceFamily) {
  const map = { jira: 'jira-cli', confluence: 'confluence', github: 'github', figma: 'browser' }
  return map[String(sourceFamily || '').trim().toLowerCase()] || sourceFamily
}

// Return disallowed tools list for evaluateSpawnPolicy validation
export function getDisallowedToolsForFamily(sourceFamily) {
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  // jira/confluence/github: no browser, no generic web fetch
  if (normalized === 'jira' || normalized === 'confluence' || normalized === 'github') {
    return ['browser', 'generic web fetch']
  }
  // figma: browser capture is allowed (playwright-cli), but generic web fetch is not
  if (normalized === 'figma') {
    return ['generic web fetch']
  }
  return []
}
