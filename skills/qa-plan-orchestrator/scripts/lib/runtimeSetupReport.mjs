// Runtime-setup markdown rendering (Batch 4 extraction from runtimeEnv.mjs). Pure text
// building — no I/O.
export function buildRuntimeSetupMarkdown(featureId, requestedSources, setupEntries, hasSupportingArtifacts, failures, options = {}) {
  const rows = setupEntries.map((entry) => {
    const blockers = entry.blockers || '—'
    return `| ${entry.source_family} | ${entry.approved_skill} | ${entry.availability_validation} | ${entry.auth_validation} | ${entry.status} | ${entry.route_approved} | ${blockers} |`
  }).join('\n')

  const failureSection = failures.length > 0
    ? `\n## Failures\n\n${failures.map((failure) => `- ${failure}`).join('\n')}\n`
    : ''

  return `# Runtime Setup — ${featureId}

## Requested source families
${requestedSources.join(', ')}

## Setup entries

| source_family | approved_skill | availability_validation | auth_validation | status | route_approved | blockers |
|---|---|---|---|---|---|---|
${rows}

## has_supporting_artifacts
${hasSupportingArtifacts}

## support issue policy
${options.supportingIssuePolicy || 'none'}

## deep research policy
${options.deepResearchPolicy || 'none'}

## supporting issue keys
${(options.supportingIssueKeys || []).join(', ') || 'none'}
${failureSection}`
}
