import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { hasRequiredLibraryPolicy, requiredLibraryAccounts, librarySetupBlocked, requiredLibraryRuntimeEnvironment,
  assertRequiredLibraryAuthentication } from '../environment/libraryExecutionPolicy.mjs'

// Persisted policy wins over runtime defaults. Credentials remain transient here.
export async function prepareRequiredLibraryDispatch({
  runDir, envInfo, laneCount = 5, authenticate, runtimeConfig = mergeConfig(process.env, loadDotenv()),
  onlyLanes, reservations, runnableUnits, sessionOwnerDir, repoRoot,
}) {
  const combined = requiredLibraryRuntimeEnvironment({ ...runtimeConfig, ...envInfo })
  if (!hasRequiredLibraryPolicy(combined)) return null
  const decision = requiredLibraryAccounts(combined, laneCount)
  if (decision.mode === 'setup-blocked') throw librarySetupBlocked(decision.reason)
  const auth = authenticate ?? (await import('./ensureLanesAuthed.mjs')).ensureLanesAuthed
  const authentication = await auth({ runDir, envInfo: combined, lanes: 5, onlyLanes,
    reservations, runnableUnits, sessionOwnerDir, ...(repoRoot ? { repoRoot } : {}) })
  assertRequiredLibraryAuthentication(authentication)
  return { envInfo: combined, authentication }
}
