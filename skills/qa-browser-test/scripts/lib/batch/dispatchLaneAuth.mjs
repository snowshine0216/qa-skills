import { prepareRequiredLibraryDispatch } from '../browser-session/requiredLibraryDispatch.mjs'
import { hasRequiredLibraryPolicy, librarySetupBlocked } from '../environment/libraryExecutionPolicy.mjs'
import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'

export async function assertDispatchLaneAuthentication({ record, runDir, laneCount, ensureAuth, onlyLanes, envConfig, sessionOwnerDir, repoRoot, authenticationBoundary, runnableUnits, effect_id }) {
  await assertProgressRecoveryClear(runDir)
  if (hasRequiredLibraryPolicy(envConfig)) {
    if (record.lane_mode !== 'parallel') throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_PARALLEL_BATCH' })
    return prepareRequiredLibraryDispatch({ runDir, envInfo: envConfig, laneCount,
      authenticate: ensureAuth, runtimeConfig: {}, sessionOwnerDir, repoRoot, authenticationBoundary,
      runnableUnits, selectionIdentity: effect_id })
  }
  if (record.lane_mode !== 'parallel') return
  const result = await ensureAuth({ runDir, envInfo: envConfig, lanes: laneCount, onlyLanes, sessionOwnerDir })
  const failed = (result.lanes || []).filter((l) => l.status !== 'authed')
  if (failed.length === 0) return
  const detail = failed.map((l) => `lane ${l.lane}${l.session ? ` (${l.session})` : ''}: ${l.error ?? l.status}`).join('; ')
  const err = new Error(`LANE_AUTH_FAILED: dispatch aborted before any attempt was spent — ${detail}`)
  err.code = 'LANE_AUTH_FAILED'
  err.lanes = failed
  throw err
}
