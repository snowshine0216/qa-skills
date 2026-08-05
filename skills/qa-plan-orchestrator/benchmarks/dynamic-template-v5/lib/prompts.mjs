const sourceIndex = (snapshot) => snapshot.files
  .map((file) => `- ${file.family}: sources/${file.path}`)
  .join('\n')

const frozenEvidence = (snapshot) => [
  `Frozen source snapshot SHA-256: ${snapshot.sha256}`,
  'Use every listed source family. Do not retrieve new evidence and do not read outside this snapshot.',
  sourceIndex(snapshot),
].join('\n')

export function buildAnalyzePrompt({ snapshot, lensRegistry, outputJsonPath, outputMarkdownPath }) {
  const lenses = lensRegistry.map((lens) => `- ${lens.id} → ${lens.canonical_layer}: ${lens.explanation}`).join('\n')
  return [
    'Analyze BCIN-8194 evidence into a typed coverage brief before drafting any scenarios.',
    frozenEvidence(snapshot),
    `Required coverage lenses:\n${lenses}`,
    'Assign stable sequential risk IDs RISK-001, RISK-002, and so on. Every risk and lens disposition must cite source_refs.',
    'Each lens status is covered or not_applicable. not_applicable requires a concrete reason and source references; never invent behavior to populate a lens.',
    `Write schema-version 1.0.0 JSON to ${outputJsonPath}.`,
    `Write the equivalent readable Markdown to ${outputMarkdownPath}.`,
  ].join('\n\n')
}

export function buildDraftPrompt({ snapshot, briefPath, templatePath, templateSha256, outputPath }) {
  return [
    'Draft the final BCIN-8194 QA plan from the typed coverage brief and frozen evidence.',
    frozenEvidence(snapshot),
    `Coverage brief: ${briefPath}`,
    `Coverage boilerplate: ${templatePath}`,
    `Coverage boilerplate SHA-256: ${templateSha256}`,
    'Preserve every RISK-### ID, lens disposition, source-family trace, canonical layer, and Journey Synthesis row required by the boilerplate.',
    'When evidence does not support a scenario, write an explicit source-backed exclusion under Out of Scope / Assumptions; do not speculate.',
    `Write only the final plan to ${outputPath}.`,
  ].join('\n\n')
}

export function buildReviewPrompt({ briefPath, planPath, validationPath, outputPath }) {
  return [
    'Review the BCIN-8194 candidate against its typed coverage brief and deterministic validation gaps.',
    `Coverage brief: ${briefPath}`,
    `Candidate plan: ${planPath}`,
    `Deterministic validation: ${validationPath}`,
    'For each genuine blocking omission, write one line beginning `BLOCKING_FINDING`. Do not invent unsupported behavior.',
    `Write only the review findings to ${outputPath}.`,
  ].join('\n\n')
}

export function buildRefactorPrompt({ briefPath, planPath, validationPath, reviewPath, outputPath }) {
  return [
    'Refactor the BCIN-8194 candidate only to resolve the supplied deterministic gaps and blocking findings.',
    `Coverage brief: ${briefPath}`,
    `Candidate plan: ${planPath}`,
    `Deterministic validation: ${validationPath}`,
    `Review findings: ${reviewPath}`,
    'Preserve supported scenarios and source traceability. Resolve unsupported requirements with source-backed exclusions, never speculation.',
    `Write only the refactored final plan to ${outputPath}.`,
  ].join('\n\n')
}
