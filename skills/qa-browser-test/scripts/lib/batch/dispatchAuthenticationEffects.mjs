import { assertDispatchLaneAuthentication } from './dispatchLaneAuth.mjs'
import { ensureLanesAuthed } from '../browser-session/ensureLanesAuthed.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { prepareScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'

const stale = () => Object.assign(new Error('EXECUTION_AUTHENTICATION_STALE: batch authentication authority changed'),
  { code: 'EXECUTION_AUTHENTICATION_STALE' })

const onlyLanes = (effect) => {
  const wanted = new Set(effect.pendingLaneSessions)
  return laneSessionNames(effect.runDir, effect.laneCount)
    .flatMap((session, index) => wanted.has(session) ? [index + 1] : [])
}

// The receipt remains transient. The shared execution boundary fingerprints the
// complete authentication input and captures source authority before browser I/O.
export async function performDispatchEffect(input, effect) {
  let authenticationReceipt
  const required = await assertDispatchLaneAuthentication({ ...effect, repoRoot: input.repoRoot,
    onlyLanes: effect.record.lane_mode === 'parallel' ? onlyLanes(effect) : [],
    ensureAuth: input.ensureAuth ?? ensureLanesAuthed,
    authenticationBoundary: async (identity, perform, _revalidate, validateSource) => {
      const authentication = await perform()
      authenticationReceipt = { identity, authentication, validateSource }
      return authentication
    } })
  await prepareScreenshotStages({ sessionOwnerDir: effect.sessionOwnerDir,
    runDir: effect.runDir, kind: 'scenario', unitIds: effect.unitIds,
    clearScreenshots: input.clearStagedScreenshots })
  return { ...effect, authentication: required?.authentication, authenticationReceipt }
}

export async function revalidateDispatchLaneAuthentication(effect, receipt, repoRoot) {
  const saved = receipt.authenticationReceipt
  await saved?.validateSource()
  if (!hasRequiredLibraryPolicy(effect.envConfig)) {
    if (saved) throw stale()
    return
  }
  return assertDispatchLaneAuthentication({ ...effect, repoRoot,
    authenticationBoundary: async (identity, _perform, revalidate) => {
      if (!saved || identity !== saved.identity) throw stale()
      await revalidate()
      return saved.authentication
    } })
}
