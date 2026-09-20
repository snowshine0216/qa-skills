const DEFAULT_FAMILIES = Object.freeze(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'])

const sourceIndex = (snapshot) => snapshot.files
  .map((file) => `- ${file.family}: sources/${file.path}`)
  .join('\n')

const familyUnion = (requiredFamilies) => requiredFamilies.map((id) => `'${id}'`).join(' | ')

const CLIENT_JOURNEY_RULE = [
  'API-route on a spine value is evidence origin, not a skip for the client journey.',
  'If feasibility.authoring_surfaces includes a client host (Library, Workstation, Webstation, BIWeb) and feasibility.routes includes api, the draft MUST include a Core Functional Flows (not extra EndToEnd) client journey that Saves/exercises that kind on that host.',
  '## Automation suggestions unit rows are additional, never a substitute: unit-coverage suggestions are additional.',
  'Hide-gates, operator Out of Scope, and unused API type: replace remain skippable.',
].join(' ')

const ITERATES_LOOP_ONLY_RULE = [
  '`Iterates:` is loop-only: one line per dimension, two or more values, steps execute each declared value.',
  'Single-value coverage is the spine value verbatim in the scenario title or action/expected, not a one-value Iterates stamp.',
  'Do not park implementation identifiers (SetTemplate, editInLibraryWeb, editInMstrWeb) on Iterates: to dodge wording lint; spine values must be product language.',
].join(' ')

const EXECUTABLE_SCENARIO_RULE = [
  'Use canonical XMindMark indentation 0/4/8/12/16 for layer/subcategory/scenario/action/expected.',
  'For every executable scenario, author a resolvable setup naming the object, role, and starting state; a concrete operation; and an observable outcome.',
  'Resolve shared setup references explicitly. Enumerate or split distinct alternatives when their operations or outcomes differ.',
  'Use concise unique behavioral titles such as "Saving a selected qualification creates a reusable filter".',
].join(' ')

const coverageSpineLine = (spinePath) => (
  spinePath
    ? `Coverage spine: ${spinePath} — read this path; do not inline the JSON.`
    : 'Coverage spine: coverage_spine.json — read this path when present; do not inline the JSON.'
)

const frozenEvidence = (snapshot) => [
  `Frozen source snapshot SHA-256: ${snapshot.sha256}`,
  'Use every listed source family. Do not retrieve new evidence and do not read outside this snapshot.',
  sourceIndex(snapshot),
].join('\n')

export function buildAnalyzePrompt({ snapshot, lensRegistry, outputJsonPath, outputMarkdownPath, featureId = 'BCIN-8194', requiredFamilies = DEFAULT_FAMILIES, spinePath }) {
  const lenses = lensRegistry.map((lens) => `- ${lens.id} → ${lens.canonical_layer}: ${lens.explanation}`).join('\n')
  const contract = [
    `Root: { schema_version: '1.0.0', feature_id: '${featureId}', source_families: SourceFamily[], risks: Risk[], lens_dispositions: LensDisposition[] }`,
    `SourceFamily: { id: ${familyUnion(requiredFamilies)}, disposition: 'used', source_refs: string[] }`,
    "Risk: { id: 'RISK-###', priority: 'P0' | 'P1' | 'P2' | 'P3', statement: string, source_refs: string[], surfaces: string[], lens_ids: string[] }",
    "LensDisposition: { lens_id: string, status: 'covered' | 'not_applicable', reason: string, source_refs: string[] }",
    'Every source_refs array must be non-empty. Emit exactly one SourceFamily per required family and one LensDisposition per required lens.',
  ].join('\n')
  return [
    `Analyze ${featureId} evidence into a typed coverage brief before drafting any scenarios.`,
    frozenEvidence(snapshot),
    coverageSpineLine(spinePath),
    CLIENT_JOURNEY_RULE,
    `Required coverage lenses:\n${lenses}`,
    `Required JSON contract:\n${contract}`,
    'Assign stable sequential risk IDs RISK-001, RISK-002, and so on. Every risk and lens disposition must cite source_refs.',
    'Each lens status is covered or not_applicable. not_applicable requires a concrete reason and source references; never invent behavior to populate a lens.',
    `Write schema-version 1.0.0 JSON to ${outputJsonPath}.`,
    `Write the equivalent readable Markdown to ${outputMarkdownPath}.`,
  ].join('\n\n')
}

export function buildDraftPrompt({ snapshot, briefPath, templatePath, templateSha256, outputPath, featureId = 'BCIN-8194', spinePath }) {
  return [
    `Draft the final ${featureId} QA plan from the typed coverage brief and frozen evidence.`,
    frozenEvidence(snapshot),
    `Coverage brief: ${briefPath}`,
    coverageSpineLine(spinePath),
    `Coverage boilerplate: ${templatePath}`,
    `Coverage boilerplate SHA-256: ${templateSha256}`,
    `Include the exact binding comment near the title: <!-- template_sha256: ${templateSha256} -->`,
    'Preserve every RISK-### ID, lens disposition, source-family trace, canonical layer, and Journey Synthesis row required by the boilerplate.',
    CLIENT_JOURNEY_RULE,
    ITERATES_LOOP_ONLY_RULE,
    EXECUTABLE_SCENARIO_RULE,
    'When evidence does not support a scenario, write an explicit source-backed exclusion under Out of Scope / Assumptions; do not speculate.',
    'Write one descriptively titled behavioral covering per in-scope clarification claim; keep claim_key in a nearby trace comment, not in the title, and do not duplicate an existing product scenario.',
    'Each covering pair uses action = renderTriggerAction and expected = core renderExpected (`Label: relation referent`).',
    'When a Clarification covering occupancy table is prepended, copy those action/expected bytes exactly.',
    'Do not copy untyped other_payload onto expected. Do not replace product P0/P1 persist leaves with covering bytes.',
    `Write only the final plan to ${outputPath}.`,
  ].join('\n\n')
}

export function buildReviewPrompt({ briefPath, planPath, validationPath, outputPath, featureId = 'BCIN-8194' }) {
  return [
    `Review the ${featureId} candidate against its typed coverage brief and deterministic validation gaps.`,
    `Coverage brief: ${briefPath}`,
    `Candidate plan: ${planPath}`,
    `Deterministic validation: ${validationPath}`,
    'Every deterministic validation gap is blocking for this experiment. Emit one actionable line beginning `BLOCKING_FINDING` for each gap.',
    EXECUTABLE_SCENARIO_RULE,
    'Review every executable scenario for this semantic contract even when deterministic validation gaps are empty.',
    'The action "Exercise the source-backed change on the named product surface with the applicable fixture and supported user." is a generic anti-example, not a tester instruction.',
    'Emit `BLOCKING_FINDING execution gap` for any scenario missing its resolvable setup, concrete operation, or observable outcome.',
    'Do not dismiss parser-required serialization as a false positive. If a gap also exposes a validator defect, note it separately but still require contract-compatible output.',
    'Do not invent unsupported behavior.',
    `Write only the review findings to ${outputPath}.`,
  ].join('\n\n')
}

export function buildRefactorPrompt({ briefPath, planPath, validationPath, reviewPath, outputPath, featureId = 'BCIN-8194' }) {
  return [
    `Refactor the ${featureId} candidate only to resolve the supplied deterministic gaps and blocking findings.`,
    `Coverage brief: ${briefPath}`,
    `Candidate plan: ${planPath}`,
    `Deterministic validation: ${validationPath}`,
    `Review findings: ${reviewPath}`,
    'The deterministic contract is authoritative: clear every deterministic validation gap, even when the review disputes its representation.',
    'Preserve supported scenarios and source traceability. Resolve unsupported requirements with source-backed exclusions, never speculation.',
    CLIENT_JOURNEY_RULE,
    ITERATES_LOOP_ONLY_RULE,
    EXECUTABLE_SCENARIO_RULE,
    'Repair every reported execution gap while preserving supported behavior, exact clarification action/expected bytes, and authoritative coordinates.',
    `Write only the refactored final plan to ${outputPath}.`,
  ].join('\n\n')
}
