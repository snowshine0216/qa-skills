import { archiveFailedRoundOutputs } from '../postValidate/roundArchival.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { reviewRoundPaths } from './reviewRoundPaths.mjs'
import { fileExists } from '../../../../../lib/json-io.mjs'

async function assertCachedSentinelsMoved(paths) {
  const remaining = []
  for (const path of paths) {
    if (await fileExists(path)) remaining.push(path)
  }
  if (remaining.length > 0) {
    throw new Error(`ROUND_ARCHIVE_INCOMPLETE: cached outputs remain: ${remaining.join(', ')}`)
  }
}

export async function archiveCachedAgentOutput({
  outputPath,
  phaseId,
  runDir,
  timestamp = nowCompactTimestamp(),
}) {
  const archived = await archiveFailedRoundOutputs(
    [outputPath],
    timestamp,
    { phaseId, runDir }
  )
  await assertCachedSentinelsMoved([outputPath])
  return archived
}

export async function archiveReviewRoundMaterials({
  phaseId,
  featureId,
  runDir,
  round,
  timestamp = nowCompactTimestamp(),
}) {
  const paths = reviewRoundPaths({ phaseId, featureId, runDir, round })
  const archived = await archiveFailedRoundOutputs(
    Object.values(paths),
    timestamp,
    { phaseId, runDir }
  )
  await assertCachedSentinelsMoved([paths.reviewOutput, paths.refactorOutput])
  return archived
}
