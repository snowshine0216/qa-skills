// Pure: review rubrics for test plan evaluation.
//
// 6 criteria from the design doc, weights sum to 100%.
// Score >= 7 → PASS, < 7 → FAIL.

const RUBRICS = [
  {
    id: 'coverage_completeness',
    name: 'Coverage completeness',
    weight: 25,
    description: 'Every scenario in QA plan has a corresponding test plan entry',
  },
  {
    id: 'skip_justification',
    name: 'Skip justification',
    weight: 15,
    description: 'Each testable:false scenario has a specific, reasonable reason',
  },
  {
    id: 'object_inventory',
    name: 'Object inventory',
    weight: 20,
    description: 'All required test objects are listed with creation instructions. Prerequisites from prerequisites.json are referenced by name, not as vague "Prepare file" steps.',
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
    description: 'depends_on relationships are correct; no circular deps',
  },
  {
    id: 'environment_accuracy',
    name: 'Environment accuracy',
    weight: 10,
    description: 'URLs, login flows, and navigation paths match the test environment',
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

export function formatReviewPrompt(rubrics, testPlanText, prerequisiteInventory = null) {
  const rubricTable = rubrics
    .map((r) => `| ${r.id} | ${r.name} | ${r.weight}% | ${r.description} |`)
    .join('\n')

  const prereqSection = prerequisiteInventory && prerequisiteInventory.summary.total > 0
    ? `\n## Available Prerequisites

The following prerequisites were prepared by the prerequisite analysis stage. The test plan should reference these by name, not with vague "Prepare file" steps.

**Standalone files:** ${prerequisiteInventory.standalone.map((p) => p.object_name).join(', ') || 'none'}
**Platform objects:** ${prerequisiteInventory.platform.map((p) => p.object_name).join(', ') || 'none'}

When scoring object_inventory, verify that the test plan references these prerequisites by their actual names.
`
    : ''

  return `You are a QA test plan reviewer. Review the test plan below against these rubrics.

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
    "coverage_completeness": <0-10>,
    "skip_justification": <0-10>,
    "object_inventory": <0-10>,
    "step_specificity": <0-10>,
    "dependency_ordering": <0-10>,
    "environment_accuracy": <0-10>
  },
  "findings": {
    "coverage_completeness": "...",
    "skip_justification": "...",
    "object_inventory": "...",
    "step_specificity": "...",
    "dependency_ordering": "...",
    "environment_accuracy": "..."
  }
}
\`\`\`

## Test Plan

${testPlanText}
`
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
