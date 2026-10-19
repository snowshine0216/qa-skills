import { applyInventoryLaneDefaults, effectiveInventoryLaneCount } from './inventoryLaneDefaults.mjs'
import { resolveLaneAccounts, resolveSparseLaneAccounts, formatLaneFallbackWarning } from './laneAuth.mjs'
import { applyFixtureVisibility, formatFixtureVisibilityWarning } from './laneFixtureVisibility.mjs'
import { buildAuthPlan } from './ensureLanesAuthedPlan.mjs'
import { hasRequiredLibraryPolicy, librarySetupBlocked, requiredLibraryRuntimeEnvironment } from '../environment/libraryExecutionPolicy.mjs'
import { reservedRequiredAuthentication, readRequiredLibraryReservations } from './requiredLibraryAuthReservations.mjs'
import { requireConfig } from '../../../../../lib/env.mjs'
import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

function assertSparseCredentialsAvailable(accounts, onlyLanes) {
  if (!onlyLanes || accounts.mode === 'parallel') return
  const missing = accounts.reason?.detail
  const detail = Array.isArray(missing) ? missing.join(', ') : accounts.reason?.code ?? 'unknown reason'
  throw new Error(`ensureLanesAuthed: sparse lane credentials unavailable: ${detail}`)
}

export async function prepareLaneAuthentication({
  runDir, envInfo, lanes, repoRoot = resolveRepoRoot(), runnableUnits, reservations, onlyLanes,
}) {
  await assertProgressRecoveryClear(runDir)
  const inventoryDefaults = await applyInventoryLaneDefaults({
    runDir, envInfo, lanes, repoRoot, runnableUnits, reservations,
  })
  const effectiveEnv = requiredLibraryRuntimeEnvironment(inventoryDefaults.envInfo)
  const effectiveLanes = effectiveInventoryLaneCount(lanes, inventoryDefaults.selection)
  const appUrl = requireConfig(effectiveEnv, 'QA_APP_URL')
  const headless = effectiveEnv.QA_BROWSER_HEADLESS !== 'false'
  const required = hasRequiredLibraryPolicy(effectiveEnv)
  const accounts = onlyLanes && !required
    ? resolveSparseLaneAccounts(effectiveEnv, onlyLanes)
    : resolveLaneAccounts(effectiveEnv, effectiveLanes)
  if (accounts.mode === 'setup-blocked') throw librarySetupBlocked(accounts.reason)
  assertSparseCredentialsAvailable(accounts, onlyLanes)
  const decision = await applyFixtureVisibility(runDir, accounts, effectiveEnv)
  if (decision.mode === 'serial-fallback') {
    console.warn(decision.reason?.code === 'LANE_ACCOUNTS_CANNOT_SEE_FIXTURES'
      ? formatFixtureVisibilityWarning(decision.reason)
      : formatLaneFallbackWarning(decision.reason))
  }

  const reserved = required ? await reservedRequiredAuthentication(runDir,
    await readRequiredLibraryReservations(runDir)) : []
  const reservedLanes = new Set(reserved.map((row) => row.lane))
  const plan = buildAuthPlan(runDir, decision, effectiveEnv, required ? undefined : onlyLanes)
    .filter((target) => !reservedLanes.has(target.lane))
  return { effectiveEnv, appUrl, headless, required, decision, reserved, plan }
}
