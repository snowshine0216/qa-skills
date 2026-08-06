const sourceIndex = (snapshot) => snapshot.files
  .map((file) => `- ${file.family}: sources/${file.path}`)
  .join('\n')

const frozenEvidence = (snapshot) => [
  `Frozen source snapshot SHA-256: ${snapshot.sha256}`,
  'Use all six source families. Do not retrieve new evidence or read files outside this snapshot.',
  sourceIndex(snapshot),
].join('\n')

export function buildTemplateOnlyPrompt({ snapshot, templatePath, outputPath }) {
  return [
    'Generate the final BCIN-8194 QA plan directly in one pass.',
    `Follow the canonical QA-plan template at ${templatePath}.`,
    frozenEvidence(snapshot),
    'Preserve source traceability in HTML comments and make steps executable and observable.',
    `Write only the final plan to ${outputPath}.`,
  ].join('\n\n')
}

const actionInstructions = Object.freeze({
  analyze: 'Synthesize a compact evidence/risk model with explicit source-family references. Assign every distinct risk a stable sequential id in the exact form RISK-001, RISK-002, and so on.',
  draft: 'Write a complete final QA plan from the evidence analysis and frozen sources, following the canonical template; preserve every RISK-### id in the scenario or traceability comment that covers it.',
  review: 'Review the draft only for the deterministic blocking gaps supplied by the controller. Emit each unresolved item on its own line beginning BLOCKING_FINDING; emit NO_BLOCKING_FINDINGS when none remain.',
  refactor: 'Apply every blocking review finding to the draft without dropping already-covered evidence.',
})

export function buildDynamicPrompt({ action, snapshot, artifacts = {}, outputPath, templatePath }) {
  if (!actionInstructions[action]) throw new Error(`unknown dynamic prompt action: ${action}`)
  const inputs = Object.entries(artifacts).map(([name, path]) => `- ${name}: ${path}`).join('\n') || '- none'
  return [
    `Dynamic workflow action: ${action}`,
    actionInstructions[action],
    frozenEvidence(snapshot),
    templatePath ? `Canonical template: ${templatePath}` : null,
    `Prior workflow artifacts:\n${inputs}`,
    `Write the requested artifact to ${outputPath}.`,
  ].filter(Boolean).join('\n\n')
}
