/**
 * Pure function: convert feature_prs.json array into a prompt fragment for the
 * defect-summary LLM subagent, instructing it to merge these PRs into the prs
 * array as sourceKind: 'feature_change'.
 */

export function featurePrsToManifestContext(featurePrs) {
  if (!Array.isArray(featurePrs) || featurePrs.length === 0) {
    return `## Feature Implementation PRs

No feature PRs were collected for this run. The \`prs\` array should contain only defect-fix PRs.
`;
  }

  const prLines = featurePrs
    .map((pr) => `  - URL: ${pr.url} | linkedIssueKey: ${pr.linkedIssueKey ?? 'unknown'} | repo: ${pr.repository ?? 'unknown'}`)
    .join('\n');

  return `## Feature Implementation PRs

The following PRs are feature implementation changes (not defect fixes). Merge them into the
\`prs\` array in \`defect_summary.json\` as \`"sourceKind": "feature_change"\`.

${prLines}

For each feature PR entry use:
- \`sourceKind: "feature_change"\`
- \`extractionSource: "feature_prs_context"\`
- \`linkedDefectKeys: []\` (feature PRs are not linked to specific defects)
- Set \`repository\`, \`number\`, and \`url\` from the data above.
`;
}
