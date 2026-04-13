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
    description: 'All required test objects are listed with creation instructions',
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

export function formatReviewPrompt(rubrics, testPlanText) {
  const rubricTable = rubrics
    .map((r) => `| ${r.id} | ${r.name} | ${r.weight}% | ${r.description} |`)
    .join('\n')

  return `You are a QA test plan reviewer. Review the test plan below against these rubrics.

## Rubrics

| ID | Criterion | Weight | Description |
|----|-----------|--------|-------------|
${rubricTable}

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
