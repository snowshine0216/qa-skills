import { lstat } from 'node:fs/promises'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { assertProgressRecoveryClear } from './progressRecovery.mjs'

async function directoryIdentity(directory) {
  const stat = await lstat(directory, { bigint: true }).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (!stat) return null
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  return `${stat.dev}:${stat.ino}:${stat.birthtimeNs}:${stat.ctimeNs}`
}

// Publication renames the old directory into its retained archive and installs a
// different directory. Bind context, header, sidecar and every shard to that same
// directory identity; marker absence alone cannot detect a completed publication.
// No lock is acquired: callers may already own the reentrant run commit claim.
export async function readCanonicalGeneration(runDir, directory, read, operationId) {
  const before = await directoryIdentity(directory)
  let result, failure
  try { result = await read() } catch (error) { failure = error }
  await assertProgressRecoveryClear(runDir, operationId)
  if (before !== await directoryIdentity(directory)) throw checkpointError('CHECKPOINT_GENERATION_STALE')
  if (failure) throw failure
  return result
}
