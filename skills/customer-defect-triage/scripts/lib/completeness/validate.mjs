import { deepFreeze } from '../observation/schema.mjs'
import {
  artifactGaps, decisionGaps, dispatchGaps, highWaterGaps, lifecycleGaps, oracleGaps,
  reportGaps, residualGaps, receiptGaps, traceGaps,
} from './checks.mjs'

export { completenessPipeline } from './pipeline.mjs'

const IN_PROGRESS = new Set(['in_progress', 'running', 'awaiting_outer_orchestrator'])

const collectGaps = (input) => [
  ...oracleGaps(input),
  ...lifecycleGaps(input),
  ...traceGaps(input),
  ...artifactGaps(input),
  ...dispatchGaps(input),
  ...decisionGaps(input),
  ...receiptGaps(input),
  ...highWaterGaps(input),
  ...reportGaps(input),
  ...residualGaps(input),
]

const verdict = (status, extra = {}) => deepFreeze({
  status,
  evaluated: extra.evaluated ?? status !== 'not_yet_evaluated',
  candidatePublishable: extra.candidatePublishable ?? status === 'green',
  health: extra.health ?? (status === 'incomplete' ? 'degraded' : 'ok'),
  missingEvidence: extra.missingEvidence ?? [],
})

export const validateCompleteness = (input = {}) => {
  if (IN_PROGRESS.has(input.runStatus)) {
    return verdict('not_yet_evaluated', { evaluated: false, candidatePublishable: false })
  }
  const missingEvidence = collectGaps(input)
  return missingEvidence.length === 0
    ? verdict('green', { evaluated: true, candidatePublishable: true })
    : verdict('incomplete', {
      evaluated: true, candidatePublishable: false, health: 'degraded', missingEvidence,
    })
}
