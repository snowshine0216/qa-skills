import { archiveFailedRoundOutputs } from '../postValidate/roundArchival.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { resolvePhase5aSeedPaths, reviewRoundPaths } from './reviewRoundPaths.mjs'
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

/** Phase-gated seed archival — never call for phase5b via Object.values(reviewRoundPaths). */
export async function archivePhase5aSeedMaterials({
  runDir,
  round,
  timestamp = nowCompactTimestamp(),
}) {
  const seedPaths = resolvePhase5aSeedPaths({ runDir, round })
  const candidates = [seedPaths.markdown, seedPaths.manifest, seedPaths.state]
  const archived = await archiveFailedRoundOutputs(
    candidates,
    timestamp,
    { phaseId: 'phase5a', runDir },
  )
  await assertCachedSentinelsMoved(candidates)
  return archived
}

export async function archiveReviewRoundMaterials({
  phaseId,
  featureId,
  runDir,
  round,
  timestamp = nowCompactTimestamp(),
  includePhase5aSeeds = false,
}) {
  const paths = reviewRoundPaths({ phaseId, featureId, runDir, round })
  const seedArchived = includePhase5aSeeds && phaseId === 'phase5a'
    ? await archivePhase5aSeedMaterials({ runDir, round, timestamp })
    : []
  const archived = await archiveFailedRoundOutputs(
    Object.values(paths),
    timestamp,
    { phaseId, runDir }
  )
  await assertCachedSentinelsMoved([paths.reviewOutput, paths.refactorOutput])
  return [...seedArchived, ...archived]
}
