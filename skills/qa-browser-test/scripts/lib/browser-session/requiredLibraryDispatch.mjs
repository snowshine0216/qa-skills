import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { executionAuthentication } from '../dispatch-control/executionAuthenticationEffects.mjs'
import { readRequiredLibraryReservations } from './requiredLibraryAuthReservations.mjs'
import { hasRequiredLibraryPolicy, requiredLibraryAccounts, librarySetupBlocked, requiredLibraryRuntimeEnvironment,
  assertRequiredLibraryAuthentication } from '../environment/libraryExecutionPolicy.mjs'

// Persisted policy wins over runtime defaults. Credentials remain transient here.
export async function prepareRequiredLibraryDispatch({
  runDir, envInfo, laneCount = 5, authenticate, runtimeConfig = mergeConfig(process.env, loadDotenv()),
  onlyLanes, reservations, runnableUnits, sessionOwnerDir, repoRoot,
  authenticationBoundary, selectionIdentity,
}) {
  const combined = requiredLibraryRuntimeEnvironment({ ...runtimeConfig, ...envInfo })
  if (!hasRequiredLibraryPolicy(combined)) return null
  const decision = requiredLibraryAccounts(combined, laneCount)
  if (decision.mode === 'setup-blocked') throw librarySetupBlocked(decision.reason)
  const auth = authenticate ?? (await import('./ensureLanesAuthed.mjs')).ensureLanesAuthed
  const authentication = await executionAuthentication(authenticationBoundary,
    { runDir, envInfo: combined, lanes: 5, onlyLanes,
      reservations, runnableUnits, sessionOwnerDir, ...(repoRoot ? { repoRoot } : {}) }, auth,
    { selectionIdentity, reservations: await readRequiredLibraryReservations(runDir) })
  assertRequiredLibraryAuthentication(authentication)
  return { envInfo: requiredLibraryRuntimeEnvironment(envInfo, runtimeConfig), authentication }
}
