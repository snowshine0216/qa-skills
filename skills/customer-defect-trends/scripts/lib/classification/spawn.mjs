import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildAssessmentTask } from './assessmentTask.mjs'

export const ASSESSMENT_DRAFTER_AGENT = 'customer-defect-trends-assessment-drafter'

export function assessmentSpawnManifestPath(outputRoot) {
  return join(outputRoot, 'spawn', 'assessment-drafter.json')
}

export async function writeAssessmentSpawnManifest({
  outputRoot,
  snapshotId,
  keys = [],
  lookups = {},
} = {}) {
  const request = buildDispatchRequest({
    agentName: ASSESSMENT_DRAFTER_AGENT,
    args: {
      task: buildAssessmentTask({ snapshotId, keys, lookups }),
      label: `assessment-${snapshotId}`,
      mode: 'run',
      runtime: 'subagent',
      output_file: 'work/assessments.json',
      output_format: 'json',
      keys,
    },
  })
  const manifestPath = assessmentSpawnManifestPath(outputRoot)
  await writeJsonAtomic(manifestPath, {
    version: 1,
    source_kind: 'customer-defect-trends-assessment',
    count: 1,
    requests: [request],
  })
  return { manifestPath }
}
