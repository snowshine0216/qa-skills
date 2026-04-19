import { buildRubrics, formatReviewPrompt } from './reviewRubrics.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

/**
 * Pure: build the review prompt string for the qa-test-reviewer subagent.
 *
 * For the real call site, pass { testPlanText, objectsToCreate, wikiKnowledge }.
 * The `rubrics` param is accepted for test overrides (e.g. plain string array);
 * when omitted, the full rubric objects from buildRubrics() are used.
 *
 * Always appends USAGE_REPORTING_INSTRUCTION so the reviewer subagent
 * writes a ## Usage block that the cost tracker can parse.
 *
 * @param {{ testPlanText: string, scenarioResults?: unknown[], rubrics?: unknown[], objectsToCreate?: object|null, wikiKnowledge?: string }} opts
 * @returns {string}
 */
export function buildReviewPrompt({
  testPlanText = '',
  rubrics = null,
  objectsToCreate = null,
  wikiKnowledge = '',
} = {}) {
  const resolvedRubrics = rubrics ?? buildRubrics()

  // formatReviewPrompt handles full rubric objects. When a plain string/value
  // array is passed (e.g. from tests), convert each entry to a minimal rubric
  // object so the formatter can work with it.
  const rubricObjects = resolvedRubrics.map((r) =>
    typeof r === 'object' && r !== null && 'id' in r
      ? r
      : { id: String(r), name: String(r), weight: 0, description: String(r) }
  )

  const base = formatReviewPrompt(rubricObjects, testPlanText, objectsToCreate, wikiKnowledge)
  return `${base}\n\n${USAGE_REPORTING_INSTRUCTION}\n`
}
