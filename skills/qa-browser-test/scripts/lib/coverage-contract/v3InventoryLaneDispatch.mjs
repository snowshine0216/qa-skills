import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { applyInventoryLaneDefaults, effectiveInventoryLaneCount } from '../browser-session/inventoryLaneDefaults.mjs'
import { ensureLanesAuthed } from '../browser-session/ensureLanesAuthed.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

const laneNumbers = (count) => Array.from({ length: count }, (_, index) => index + 1)
const allAuthed = (result) => (result?.lanes ?? []).every((lane) => lane.status === 'authed')

export async function prepareV3InventoryLaneDispatch({
  runDir,
  envInfo,
  requestedLanes,
  selectedCount,
  repoRoot = resolveRepoRoot(),
  runtimeConfig = mergeConfig(process.env, loadDotenv()),
  authenticate = ensureLanesAuthed,
}) {
  const combinedEnv = { ...runtimeConfig, ...envInfo }
  const defaults = await applyInventoryLaneDefaults({
    runDir, envInfo: combinedEnv, lanes: requestedLanes, repoRoot,
  })
  const availableLanes = effectiveInventoryLaneCount(requestedLanes, defaults.selection)
  const laneCount = Math.min(selectedCount, availableLanes)
  if (laneCount < 2) return { envInfo: defaults.envInfo, laneCount: 1, authentication: null }

  const authentication = await authenticate({
    runDir,
    envInfo: defaults.envInfo,
    lanes: laneCount,
    onlyLanes: laneNumbers(laneCount),
  })
  if (authentication.mode !== 'parallel') {
    return { envInfo: defaults.envInfo, laneCount: 1, authentication }
  }
  if (!allAuthed(authentication)) {
    throw new Error('coverage-contract v3 lane authentication failed; refusing parallel dispatch')
  }
  return { envInfo: defaults.envInfo, laneCount, authentication }
}
