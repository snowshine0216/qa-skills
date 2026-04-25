import { buildRubrics, formatReviewPrompt } from './reviewRubrics.mjs'
import { buildPreamble } from './strategyTestPreamble.mjs'

export function buildReviewPrompt({
  testPlanText = '',
  rubrics = null,
  objectsToCreate = null,
  strategyTestRunDir,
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
  return formatReviewPrompt(rubricObjects, testPlanText, objectsToCreate, preamble)
}
