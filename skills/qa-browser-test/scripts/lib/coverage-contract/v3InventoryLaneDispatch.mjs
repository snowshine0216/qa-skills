import { prepareRequiredLibraryDispatch } from '../browser-session/requiredLibraryDispatch.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { executionAuthentication } from '../dispatch-control/executionAuthenticationEffects.mjs'

const laneNumbers = (count) => Array.from({ length: count }, (_, index) => index + 1)
const unitId = (unit) => unit?.id ?? unit?.unit_id
const allAuthed = (result, expectedLanes) => expectedLanes.every((expected) => (
  (result?.lanes ?? []).some((lane) => lane.lane === expected && lane.status === 'authed')
))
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

function unavailableInventoryLane({ onlyLanes, selectedUnits, selection, availableLanes }) {
  if (!onlyLanes) return false
  if (onlyLanes.some((lane) => lane > availableLanes)) return true
  if (!selection) return false
  const assignments = new Map((selection.assignments ?? []).map((row) => [row.lane, row.unit_id]))
  return onlyLanes.some((lane) => assignments.get(lane) !== unitId(selectedUnits[lane - 1]))
}

async function prepareLegacyV3InventoryLaneDispatch({
  runDir,
  envInfo,
  requestedLanes,
  selectedUnits,
  reservations,
  onlyLanes,
  repoRoot = resolveRepoRoot(),
  runtimeConfig = mergeConfig(process.env, loadDotenv()),
  authenticate, sessionOwnerDir, authenticationBoundary, selectionIdentity,
}) {
  const dependencies = await loadLaneDependencies()
  const combinedEnv = { ...runtimeConfig, ...envInfo }
  const defaults = await dependencies.applyInventoryLaneDefaults({
    runDir, envInfo: combinedEnv, lanes: requestedLanes, repoRoot,
    runnableUnits: selectedUnits, reservations,
  })
  const availableLanes = dependencies.effectiveInventoryLaneCount(requestedLanes, defaults.selection)
  const laneCount = Math.min(selectedUnits.length, availableLanes)
  if (unavailableInventoryLane({ onlyLanes, selectedUnits, selection: defaults.selection, availableLanes })) {
    throw new Error('coverage-contract v3 requested an unavailable authenticated lane')
  }
  if (laneCount < 2) {
    if (onlyLanes) throw new Error('coverage-contract v3 lane authentication failed; refusing staggered shared-session fallback')
    return { envInfo: defaults.envInfo, laneCount: 1, authentication: null }
  }

  const authenticationLanes = onlyLanes ?? laneNumbers(laneCount)

  const authentication = await executionAuthentication(authenticationBoundary, {
    runDir,
    envInfo: defaults.envInfo,
    lanes: laneCount,
    onlyLanes: authenticationLanes,
    repoRoot,
    runnableUnits: selectedUnits,
    reservations,
    sessionOwnerDir,
  }, authenticate ?? dependencies.ensureLanesAuthed, selectionIdentity)
  if (authentication.mode !== 'parallel') {
    if (onlyLanes) throw new Error('coverage-contract v3 lane authentication failed; refusing staggered shared-session fallback')
    await persistSerialFallback(runDir, defaults.selection, authentication)
    return { envInfo: defaults.envInfo, laneCount: 1, authentication }
  }
  if (!allAuthed(authentication, authenticationLanes)) {
    throw new Error('coverage-contract v3 lane authentication failed; refusing parallel dispatch')
  }
  return { envInfo: defaults.envInfo, laneCount: onlyLanes?.length ?? laneCount, authentication }
}

export async function prepareV3InventoryLaneDispatch(input) {
  const required = await prepareRequiredLibraryDispatch({ ...input, laneCount: input.requestedLanes,
    runnableUnits: input.selectedUnits })
  if (required) return { ...required, laneCount: input.onlyLanes?.length ?? Math.min(input.selectedUnits.length, 5) }
  return prepareLegacyV3InventoryLaneDispatch(input)
}
