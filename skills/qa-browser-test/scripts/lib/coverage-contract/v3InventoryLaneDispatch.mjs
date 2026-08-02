import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

const laneNumbers = (count) => Array.from({ length: count }, (_, index) => index + 1)
const allAuthed = (result) => (result?.lanes ?? []).every((lane) => lane.status === 'authed')
const fallbackReason = (authentication) => authentication?.reason
  ?? authentication?.fallback_reason
  ?? 'lane authentication requested serial fallback'

async function persistSerialFallback(runDir, selection, authentication) {
  const fallback = {
    ...(selection ?? { schema_version: 1, assignments: [] }),
    mode: 'serial-fallback',
    effective_lane_count: 1,
    fallback_reason: fallbackReason(authentication),
    assignments: (selection?.assignments ?? []).slice(0, 1),
  }
  await writeJsonAtomic(`${runDir}/context/lane_account_selection.json`, fallback)
  return fallback
}

// Only v3 execution needs the inventory skill. Keeping these imports behind that
// boundary lets unrelated stages run from their deliberately reduced fixtures.
const loadLaneDependencies = async () => {
  const [defaults, authentication] = await Promise.all([
    import('../browser-session/inventoryLaneDefaults.mjs'),
    import('../browser-session/ensureLanesAuthed.mjs'),
  ])
  return { ...defaults, ensureLanesAuthed: authentication.ensureLanesAuthed }
}

export async function prepareV3InventoryLaneDispatch({
  runDir,
  envInfo,
  requestedLanes,
  selectedUnits,
  repoRoot = resolveRepoRoot(),
  runtimeConfig = mergeConfig(process.env, loadDotenv()),
  authenticate,
}) {
  const dependencies = await loadLaneDependencies()
  const combinedEnv = { ...runtimeConfig, ...envInfo }
  const defaults = await dependencies.applyInventoryLaneDefaults({
    runDir, envInfo: combinedEnv, lanes: requestedLanes, repoRoot, runnableUnits: selectedUnits,
  })
  const availableLanes = dependencies.effectiveInventoryLaneCount(requestedLanes, defaults.selection)
  const laneCount = Math.min(selectedUnits.length, availableLanes)
  if (laneCount < 2) return { envInfo: defaults.envInfo, laneCount: 1, authentication: null }

  const authentication = await (authenticate ?? dependencies.ensureLanesAuthed)({
    runDir,
    envInfo: defaults.envInfo,
    lanes: laneCount,
    onlyLanes: laneNumbers(laneCount),
  })
  if (authentication.mode !== 'parallel') {
    await persistSerialFallback(runDir, defaults.selection, authentication)
    return { envInfo: defaults.envInfo, laneCount: 1, authentication }
  }
  if (!allAuthed(authentication)) {
    throw new Error('coverage-contract v3 lane authentication failed; refusing parallel dispatch')
  }
  return { envInfo: defaults.envInfo, laneCount, authentication }
}
