import {
  ARTIFACT_ONLY_SCAFFOLD_HEADINGS,
  REPRODUCED_SCAFFOLD_HEADINGS,
} from '../../lib/draft/comment-structure.mjs'

function regressionClarification(changeStatus) {
  if (changeStatus === 'proven-regression') return 'This is a **proven regression**.'
  if (changeStatus === 'suspected-regression') return 'This is a **suspected regression**.'
  return 'This is **not a proven regression**.'
}

export function regressionAssessmentBody(ledger) {
  const axes = [
    `- \`scopeDomain\`: \`${ledger.scopeDomain}\``,
    `- \`changeStatus\`: \`${ledger.changeStatus}\``,
    `- \`causalStatus\`: \`${ledger.causalStatus}\``,
  ]
  if (ledger.schemaVersion === 2) {
    axes.push(`- \`failureLayer\`: \`${ledger.failureLayer}\``)
  }
  return axes.join('\n')
}

function investigationResult(ledger, result) {
  return result ?? `**Result:** Investigation finished. ${regressionClarification(ledger.changeStatus)}`
}

function scaffoldDraft(ledger, headings, overrides = {}) {
  const bodies = {
    'Environment and fixture': overrides.environment ?? 'Safe lab environment. Open the object.',
    'Detailed reproduction steps': overrides.steps ?? '1. Replay the reported action.',
    'In-house reproduction decision': overrides.decision ?? 'Skipped: the reported surface is mobile.',
    'Actual result': overrides.actualResult ?? 'Observed result.',
    'Expected result': overrides.expectedResult ?? 'Supported expected result.',
    'Network findings': overrides.network ?? 'No unique network delta.',
    'Discriminating control': overrides.control ?? 'Positive control passed.',
    'Code-path findings': overrides.codePath ?? 'No code-level clue was established.',
    'Deployment lineage': overrides.lineage ?? 'Not established.',
    'Regression assessment': [regressionAssessmentBody(ledger), overrides.assessmentSuffix].filter(Boolean).join('\n'),
    'Regression coverage gap': overrides.coverageGap ?? 'No automated coverage recorded.',
    'Recommended ownership': overrides.ownership ?? 'Team routing is recorded.',
    'Recommended next engineering checks': overrides.nextChecks ?? '1. Run the next discriminating check.',
  }
  return [
    '## Investigation result',
    investigationResult(ledger, overrides.result),
    ...headings.flatMap((title) => [`### ${title}`, bodies[title]]),
    overrides.suffix,
  ].filter((line) => line !== undefined).join('\n')
}

export function reproducedCommentDraft(ledger, overrides = {}) {
  return scaffoldDraft(ledger, REPRODUCED_SCAFFOLD_HEADINGS, overrides)
}

export function artifactOnlyCommentDraft(ledger, overrides = {}) {
  return scaffoldDraft(ledger, ARTIFACT_ONLY_SCAFFOLD_HEADINGS, overrides)
}
