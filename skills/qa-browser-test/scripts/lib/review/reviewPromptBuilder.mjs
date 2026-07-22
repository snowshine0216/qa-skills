import { buildRubrics, formatReviewPrompt } from './reviewRubrics.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'

// Pure: render the frozen coverage_execution_manifest as ground truth for the
// reviewer (Task 5 / ADR 0024 decision 10). Structural presence is already proven by
// the deterministic gate before this prompt is ever built — this block exists so the
// reviewer can judge mode-appropriateness and projection fidelity AGAINST the exact
// contract, instead of only against the Markdown's own internal consistency.
function formatManifestGroundTruth(manifest) {
  if (!manifest) return ''
  const units = (manifest.execution_units || [])
    .map((u) => `- \`${u.id}\` (${u.coverage_depth ?? u.kind}) — source ${u.source_scenario_id}, ${u.surface}/${u.mode}`)
    .join('\n') || '(none)'
  const checks = (manifest.checks || [])
    .map((c) => `- \`${c.check_id}\` on \`${c.unit_id}\`: ${c.dimension} = ${c.value} (fixture: ${c.fixture_name ?? 'none'})`)
    .join('\n') || '(none)'
  return `## Coverage Execution Manifest (Ground Truth, content_hash ${manifest.content_hash ?? '(unfrozen)'})

Structural completeness (every unit/check/fixture/dependency/count below is present in
test_progress.md) has ALREADY been proven deterministically before you were dispatched —
do not re-judge it and do not score it. Judge only whether each check's projected action
is mode-appropriate for its declared value, and whether the projection faithfully
communicates this manifest's master/secondary distinction.

**Execution units:**
${units}

**Checks:**
${checks}`
}

// Pure: render the raw source-plan declarations (Applies to:/Iterates: lines and
// their surrounding scenario text) as ground truth, so the reviewer can compare the
// projection's actions/oracles against what the QA plan actually declared.
function formatSourceDeclarations(sourcePlanText) {
  if (!sourcePlanText) return ''
  return `## Source Plan Declarations (Ground Truth)

\`\`\`
${sourcePlanText}
\`\`\``
}

export function buildReviewPrompt({
  testPlanText = '',
  rubrics = null,
  objectsToCreate = null,
  strategyTestRunDir,
  manifest = null,
  sourcePlanText = null,
} = {}) {
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildReviewPrompt: strategyTestRunDir is required')
  }
  const resolvedRubrics = rubrics ?? buildRubrics()
  const rubricObjects = resolvedRubrics.map((r) =>
    typeof r === 'object' && r !== null && 'id' in r
      ? r
      : { id: String(r), name: String(r), weight: 0, description: String(r) }
  )
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const groundTruth = [formatManifestGroundTruth(manifest), formatSourceDeclarations(sourcePlanText)]
    .filter(Boolean)
    .join('\n\n')
  return formatReviewPrompt(rubricObjects, testPlanText, objectsToCreate, preamble, groundTruth)
}
