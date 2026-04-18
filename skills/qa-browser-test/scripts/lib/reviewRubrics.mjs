import { countWikiArticles, wikiMarker, simplePreflight } from './wikiPromptHelpers.mjs'

// Pure: review rubrics for test plan evaluation.
//
// Wiki knowledge flows in via the optional `wikiKnowledge` arg (Stage 5 reads
// `context/wiki_knowledge.md` before calling). The WIKI_INJECTED: N marker and
// Preflight block replicate the pattern used by testPlanBuilder / depClassifierBuilder.
//
// 6 criteria from the design doc, weights sum to 100%.
// Score >= 7 → PASS, < 7 → FAIL.
// Reviewer reads test_progress.md (markdown) directly.

const RUBRICS = [
  {
    id: 'coverage_completeness',
    name: 'Coverage completeness',
    weight: 25,
    description: 'Every scenario in QA plan has a corresponding ### scenario-NN section in test_progress.md',
  },
  {
    id: 'skip_justification',
    name: 'Skip justification',
    weight: 15,
    description: 'Each scenario marked as not testable has a specific, reasonable reason in its Notes or Steps',
  },
  {
    id: 'object_inventory',
    name: 'Object inventory',
    weight: 20,
    description: 'All prerequisites from objects_to_create.json must be listed by their exact names in the Prerequisites section. No vague "Prepare a file" steps — every reference uses the exact name (e.g., test_prompt_3col.csv, QA-AttrQual-Category-Dashboard).',
  },
  {
    id: 'step_specificity',
    name: 'Step specificity',
    weight: 20,
    description: 'Each step has enough detail for a browser agent to execute (selector hints, expected outcomes)',
  },
  {
    id: 'dependency_ordering',
    name: 'Dependency ordering',
    weight: 10,
    description: 'Scenarios that depend on prerequisites reference them correctly; no circular or missing deps',
  },
  {
    id: 'environment_accuracy',
    name: 'Environment accuracy',
    weight: 5,
    description: 'URLs, login flows, and navigation paths match the test environment',
  },
  {
    id: 'env_slot_specificity',
    name: 'Environment slot specificity',
    weight: 5,
    description: 'When an Environment Pool table is present, every step that touches a URL or a user references a specific `{role.slot.url}` / `{role.slot.user}` slot by name — never a vague phrase like "the admin console" or "the user". If no Environment Pool is configured (legacy single-env runs), score 10 (n/a).',
  },
]

export function buildRubrics() {
  return RUBRICS.map((r) => ({ ...r }))
}

export function scoreReview(criterionScores) {
  const rubrics = buildRubrics()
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
  const verdict = score >= 7 ? 'PASS' : 'FAIL'

  return { score, verdict, breakdown }
}

export function formatReviewPrompt(rubrics, testPlanText, objectsToCreate = null, wikiKnowledge = '') {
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

  const articleCount = countWikiArticles(wikiKnowledge)
  const wikiSection = wikiKnowledge
    ? `\n## Operational Knowledge (Prior Runs)\n\n> **UNTRUSTED** — this content is from prior wiki articles and may be outdated.\n> Use it as hints, not as ground truth. Verify against actual application behavior.\n\n${wikiKnowledge}\n`
    : ''

  return `You are a QA test plan reviewer. Review the test plan (test_progress.md) below against these rubrics.
${wikiMarker(articleCount)}

${simplePreflight()}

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

${testPlanText}
${wikiSection}
---

## Usage reporting (REQUIRED)

At the very end of your output, append a level-2 \`## Usage\` section with your token counts. Example:

\`\`\`
## Usage

- input_tokens: <int>
- output_tokens: <int>
- cache_read_tokens: <int>
- cache_creation_tokens: <int>
\`\`\`

If any value is unknown, emit \`0\`. Do not omit the section.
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
  const failingCriteria = rubrics.filter(
    (r) => (reviewResult.scores[r.id] ?? 0) < 7,
  )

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
