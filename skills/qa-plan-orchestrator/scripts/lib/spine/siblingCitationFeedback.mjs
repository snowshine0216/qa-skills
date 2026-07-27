// Pure feedback rendering for the one bounded sibling-citation retry. The
// I/O caller owns persistence and dispatch; keeping token extraction here
// makes the retry prompt deterministic and independently testable.
function selectedArtifactTokens(manifest = {}) {
  const artifacts = new Map((manifest.artifacts || []).map((artifact) => [artifact.artifact_id, artifact]))
  return (manifest.selected || []).flatMap((selection) =>
    (selection.artifact_ids || []).map((artifactId) => {
      const artifact = artifacts.get(artifactId)
      return artifact?.source_token || `sibling:${selection.page_id}#page`
    }),
  )
}

export function buildSiblingCitationFeedback(manifest = {}) {
  const tokens = selectedArtifactTokens(manifest)
  return [
    '# Round feedback — phase2_5',
    '',
    'SIBLING_EVIDENCE_NOT_CITED: selected sibling evidence was available but no surviving coverage-spine dimension or interaction cited it.',
    '',
    'Selected pages and exact token forms:',
    ...tokens.map((token) => `- \`${token}\``),
    '',
    'When sibling evidence grounds a dimension or interaction, include its exact token in the JSON `source` field, for example: `"source": "sibling:123456789#page — explains the relevant mechanism"`.',
    'Do not fabricate a sibling citation when it does not ground the claim.',
    '',
  ].join('\n')
}
