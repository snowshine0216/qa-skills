import { loadDotenv, mergeConfig } from '../../../../../../lib/env.mjs'
import { REQUIRED_LIBRARY_POLICY, requiredLibraryAccounts } from '../../environment/libraryExecutionPolicy.mjs'
import { LIBRARY_ACCESS_HEADING } from '../../test-plan/planAccess.mjs'
import { resolvePlanAccessContext } from '../../test-plan/planAccessRuntime.mjs'
import { reject } from './diagnostics.mjs'

// Configuration validation only: authentication belongs to later execution setup.
export function syncPolicy(envInfo, header, options) {
  const mandatoryHeader = header.toString('utf8').split('\n').includes(LIBRARY_ACCESS_HEADING)
  const marked = envInfo.library_execution_policy === REQUIRED_LIBRARY_POLICY
  if (!mandatoryHeader && !marked && !options.requireLibraryPool) return { envInfo, planAccess: options.planAccess ?? null, upgrade: false }
  const runtime = options.runtimeConfig ?? mergeConfig(process.env, loadDotenv())
  if (mandatoryHeader && !marked && !options.requireLibraryPool && runtime.QA_LIBRARY_EXECUTION_POLICY !== REQUIRED_LIBRARY_POLICY) reject('SYNC_LIBRARY_POLICY_REQUIRED')
  const upgraded = options.requireLibraryPool ? { ...envInfo, library_execution_policy: REQUIRED_LIBRARY_POLICY } : envInfo
  const validation = requiredLibraryAccounts({ ...runtime, library_execution_policy: REQUIRED_LIBRARY_POLICY }, 5)
  if (validation.mode !== 'parallel') reject('SYNC_LIBRARY_POOL_INVALID')
  const planAccess = options.planAccess ?? resolvePlanAccessContext(upgraded, { env: runtime })
  return { envInfo: upgraded, planAccess, upgrade: options.requireLibraryPool && !marked }
}
