import { lstat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock, withNamedRunLock } from '../unit-commit/commitLock.mjs'

const claimPath = (runDir) => join(runDir, 'lane_auth_inflight.json')

// Called under the commit lock at the authoritative scenario-start boundary.
// A dead process is not evidence that its external browser effects ended safely.
export async function assertLaneAuthenticationIdle(runDir) {
  try { await lstat(claimPath(runDir)) } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  throw Object.assign(new Error('LANE_AUTHENTICATION_IN_PROGRESS: scenario admission is fenced; complete authentication or recover its interrupted claim'),
    { code: 'LANE_AUTHENTICATION_IN_PROGRESS' })
}

async function prepareClaim(runDir, prepare) {
  const absent = Symbol('absent')
  const previous = await readJson(claimPath(runDir), absent)
  if (previous !== absent && (previous?.schema_version !== 1 || previous?.state !== 'failed')) {
    throw Object.assign(new Error('LANE_AUTHENTICATION_RECOVERY_REQUIRED: verify outstanding browser effects have stopped before clearing lane_auth_inflight.json'),
      { code: 'LANE_AUTHENTICATION_RECOVERY_REQUIRED' })
  }
  const result = await prepare()
  await writeJsonAtomic(claimPath(runDir), { schema_version: 1, state: 'inflight' })
  return result
}

const recordFailedClaim = (runDir) => withCommitLock(runDir,
  () => writeJsonAtomic(claimPath(runDir), { schema_version: 1, state: 'failed' }))

export function withLaneAuthenticationClaim(runDir, prepare, authenticate) {
  return withNamedRunLock(runDir, '.lane-auth.lock', async () => {
    const prepared = await withCommitLock(runDir, () => prepareClaim(runDir, prepare))
    try {
      const result = await authenticate(prepared)
      if (result.lanes.every((lane) => lane.status === 'authed')) {
        await withCommitLock(runDir, () => unlink(claimPath(runDir)))
      } else await recordFailedClaim(runDir)
      return result
    } catch (error) {
      await recordFailedClaim(runDir)
      throw error
    }
  }, { timeoutMs: 250, preserveLiveOwner: true, maxAgeMs: Infinity })
}
