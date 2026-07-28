// Pure: review rubrics for test plan evaluation.
//
// The strategy-test preamble (Preflight block) flows in via the optional
// `preamble` arg. buildPreamble() from strategyTestPreamble.mjs produces it.
//
// 8 criteria, weights sum to 100%.
// Score >= 7 → PASS, < 7 → FAIL.
// Reviewer reads test_progress.md (markdown) directly.
//
// Task 5 (ADR 0024 decision 10): structural completeness — every manifest unit/check/
// fixture/dependency/count present, exactly, in the projection — is a deterministic,
// non-waivable gate (coverageValidator.mjs) that runs BEFORE the reviewer is ever
// dispatched. The LLM reviewer therefore never scores "coverage_completeness" (removed);
// it scores only qualitative judgment the deterministic gate cannot make: whether each
// check's action is mode-appropriate and would actually exercise its declared value
// (`iteration_execution_quality`), and whether the Markdown projection faithfully
// communicates the manifest's master/secondary distinction in human terms
// (`mode_projection_quality`).
//
// Task 14 (Increment 3 — "Add structured per-shard qualitative review") adds
// `appliesTo` to every rubric — the SAME master weight table now also backs the
// coverage-contract v2 sharded review (shardReviewResult.mjs / shardedReviewStage.mjs),
// which reviews `header.md` and each progress shard as SEPARATE targets. Applicability
// is grounded in what each artifact actually contains (progressScaffold.mjs):
//   - shards hold ALL per-unit content — Setup steps, Checks, Coverage depth, Depends
//     on — so every rubric that requires unit/check-level judgment is 'local' only.
//   - header.md holds ONLY the exact-name Prerequisites summary and the Environment
//     Pool table — no units, no steps — so only the three rubrics that judge THOSE
//     blocks are 'header' applicable. `object_inventory`/`environment_accuracy`/
//     `env_slot_specificity` apply to BOTH: header judges its own global summary/pool
//     table, a shard judges whether ITS Setup steps reference the same prerequisites/
//     slots by exact name.
// v1 (buildRubrics/scoreReview/formatReviewPrompt/parseReviewResult/buildRewriteFeedback)
// is completely unaffected — `appliesTo` is an additive field these functions never read.
import { PASSING_SCORE, failingRubricIds } from './reviewScoring.mjs'

const RUBRICS = [
  {
    id: 'iteration_execution_quality',
    name: 'Iteration execution quality',
    weight: 15,
    description: 'Each check\'s Setup steps describe a mode-appropriate action that would actually exercise its declared dimension/value member — not generic prose that could apply to any value.',
    appliesTo: ['local'],
  },
  {
    id: 'mode_projection_quality',
    name: 'Mode projection quality',
    weight: 10,
    description: 'The Markdown projection faithfully communicates the manifest\'s master vs. secondary coverage distinction and fixture-group parity in human-readable terms (structural presence/counts are already deterministically validated — judge clarity and fidelity of the write-up, not completeness).',
    appliesTo: ['local'],
  },
  {
    id: 'skip_justification',
    name: 'Skip justification',
    weight: 15,
    description: 'Each scenario marked as not testable has a specific, reasonable reason in its Notes or Steps',
    appliesTo: ['local'],
  },
  {
    id: 'object_inventory',
    name: 'Object inventory',
    weight: 20,
    description: 'All prerequisites from objects_to_create.json must be listed by their exact names in the Prerequisites section. No vague "Prepare a file" steps — every reference uses the exact name (e.g., test_prompt_3col.csv, QA-AttrQual-Category-Dashboard).',
    appliesTo: ['local', 'header'],
  },
  {
    id: 'step_specificity',
    name: 'Step specificity',
    weight: 20,
    description: 'Each step has enough detail for a browser agent to execute (selector hints, expected outcomes)',
    appliesTo: ['local'],
  },
  {
    id: 'dependency_ordering',
    name: 'Dependency ordering',
    weight: 10,
    description: 'Scenarios that depend on prerequisites reference them correctly; no circular or missing deps',
    appliesTo: ['local'],
  },
  {
    id: 'environment_accuracy',
    name: 'Environment accuracy',
    weight: 5,
    description: 'URLs, login flows, and navigation paths match the test environment',
    appliesTo: ['local', 'header'],
  },
  {
    id: 'env_slot_specificity',
    name: 'Environment slot specificity',
    weight: 5,
    description: 'When an Environment Pool table is present, every step that touches a URL or a user references a specific `{role.slot.url}` / `{role.slot.user}` slot by name — never a vague phrase like "the admin console" or "the user". If no Environment Pool is configured (legacy single-env runs), score 10 (n/a).',
    appliesTo: ['local', 'header'],
  },
]

export function buildRubrics() {
  return RUBRICS.map((r) => ({ ...r, appliesTo: [...r.appliesTo] }))
}

// Task 14: the rubric subset applicable to a coverage-contract v2 LOCAL (shard)
// review — every rubric currently applies locally (see the module comment above).
export function localApplicableRubrics() {
  return buildRubrics().filter((r) => r.appliesTo.includes('local'))
}

// Task 14: the rubric subset applicable to a coverage-contract v2 HEADER review —
// only the rubrics that judge header.md's own Prerequisites summary / Environment
// Pool table content.
export function headerApplicableRubrics() {
  return buildRubrics().filter((r) => r.appliesTo.includes('header'))
}

// Pure: weighted-average score (normalized by the SUPPLIED rubric list's own weight
// sum, never a fixed 100) + PASS/FAIL verdict, plus a per-criterion breakdown.
// `rubrics` defaults to the full v1 8-rubric table (byte-identical pre-Task-14
// behavior for every existing caller); Task 14's computeReviewScore
// (shardReviewResult.mjs) is the one that passes a NARROWER applicable subset.
export function scoreReview(criterionScores, rubrics = buildRubrics()) {
  let totalWeighted = 0
  let totalWeight = 0
  const breakdown = rubrics.map((r) => {
    const score = Number(criterionScores[r.id] ?? 0)
    const weighted = (score * r.weight) / 100
    totalWeighted += weighted
    totalWeight += r.weight
    return { id: r.id, name: r.name, score, weight: r.weight, weighted }
  })

  const score = totalWeight > 0 ? Math.round((totalWeighted / (totalWeight / 100)) * 100) / 100 : 0
  const verdict = score >= PASSING_SCORE ? 'PASS' : 'FAIL'

  return { score, verdict, breakdown }
}

export function formatReviewPrompt(rubrics, testPlanText, objectsToCreate = null, preamble = '', groundTruth = '') {
  const rubricTable = rubrics
    .map((r) => `| ${r.id} | ${r.name} | ${r.weight}% | ${r.description} |`)
    .join('\n')

  const prereqSection = objectsToCreate && (
    (objectsToCreate.standalone_files || []).length > 0 ||
    (objectsToCreate.strategy_objects || []).length > 0
  )
    ? `\n## Dependency Reference (objects_to_create.json)

The following items were identified in Stage 3. Verify that test_progress.md references them by their EXACT names.

**Standalone files:** ${(objectsToCreate.standalone_files || []).map((f) => f.name).join(', ') || 'none'}
**Strategy objects:** ${(objectsToCreate.strategy_objects || []).map((o) => o.name).join(', ') || 'none'}

When scoring object_inventory, verify that the test plan steps reference these prerequisites by their exact names (not as vague "Prepare a file" steps).
`
    : ''

  const scoreFieldLines = rubrics.map(r => `    "${r.id}": <0-10>`).join(',\n')
  const findingFieldLines = rubrics.map(r => `    "${r.id}": "..."`).join(',\n')

  const preambleBlock = preamble ? `\n${preamble}\n` : ''
  const groundTruthBlock = groundTruth ? `\n${groundTruth}\n` : ''

  return `# QA Test Review

${preambleBlock}${groundTruthBlock}
## Rubrics

| ID | Criterion | Weight | Description |
|----|-----------|--------|-------------|
${rubricTable}
${prereqSection}
## Scoring Instructions

Score each criterion from 0-10.
- Overall score is a weighted average.
- PASS if overall score >= 7, FAIL if < 7.
- For each criterion, provide specific findings and evidence.

## Output Format

Return a JSON object:
\`\`\`json
{
  "scores": {
${scoreFieldLines}
  },
  "findings": {
${findingFieldLines}
  }
}
\`\`\`

## Test Plan (test_progress.md)

\`\`\`markdown
${testPlanText}
\`\`\``
}

// Pure: extract review result from markdown output using multi-strategy parsing.
// Strategy 1: extract ```json block. Strategy 2: find raw JSON with "scores" key.
// Returns { scores, findings, rawScore, verdict } or null.
export function parseReviewResult(markdown) {
  if (!markdown) return null

  let parsed = null

  // Strategy 1: extract ```json ... ``` block
  const jsonBlockMatch = markdown.match(/```json\s*([\s\S]*?)```/)
  if (jsonBlockMatch) {
    try {
      parsed = JSON.parse(jsonBlockMatch[1].trim())
    } catch { /* fall through to strategy 2 */ }
  }

  // Strategy 2: find raw JSON object with "scores" key
  if (!parsed) {
    const rawJsonMatch = markdown.match(/\{[\s\S]*"scores"[\s\S]*\}/)
    if (rawJsonMatch) {
      try {
        parsed = JSON.parse(rawJsonMatch[0].trim())
      } catch { /* not valid JSON */ }
    }
  }

  if (!parsed || !parsed.scores) return null

  // Compute score and verdict using scoreReview
  const { score, verdict } = scoreReview(parsed.scores)

  return {
    scores: parsed.scores,
    findings: parsed.findings || {},
    rawScore: score,
    verdict,
  }
}

// Pure: build rewrite feedback from review result, including only failing criteria.
export function buildRewriteFeedback(reviewResult) {
  const rubrics = buildRubrics()
  const failing = new Set(failingRubricIds(reviewResult, rubrics))
  const failingCriteria = rubrics.filter((r) => failing.has(r.id))

  const lines = [
    `## Review Feedback (Score: ${reviewResult.rawScore} — ${reviewResult.verdict})`,
    '',
    '### Failing Criteria',
    '',
  ]

  for (const criterion of failingCriteria) {
    const score = reviewResult.scores[criterion.id] ?? 0
    const finding = reviewResult.findings[criterion.id] || 'No details provided'
    lines.push(`**${criterion.id}** (score: ${score}/10): ${finding}`)
  }

  return lines.join('\n')
}
