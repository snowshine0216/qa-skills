import { link, open } from 'node:fs/promises'
import { newClaim, proofPath, removeArtifact } from './namedGateClaim.mjs'
import { collectFences, reclaimCanonical, retireClaim } from './namedGateArtifacts.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function timeoutError(gatePath, timeoutMs) {
  const error = new Error(`LOCK_TIMEOUT: could not acquire ${gatePath} within ${timeoutMs}ms`)
  error.code = 'LOCK_TIMEOUT'
  return error
}

async function publish(gate, holder) {
  const prepared = proofPath(gate, holder)
  const handle = await open(prepared, 'wx')
  try {
    await handle.writeFile(JSON.stringify(holder))
    await handle.close()
    await link(prepared, gate)
    return true
  } catch (error) {
    await handle.close().catch(() => {})
    await removeArtifact(prepared)
    if (error.code === 'EEXIST') return false
    throw error
  }
}

async function tryAcquire(gate, hooks) {
  if (await collectFences(gate, undefined, hooks)) return null
  const holder = newClaim()
  if (!await publish(gate, holder)) {
    await reclaimCanonical(gate, hooks)
    return null
  }
  try {
    if (!await collectFences(gate, holder, hooks)) return holder
  } catch (error) {
    await retireClaim(gate, holder)
    throw error
  }
  await retireClaim(gate, holder)
  return null
}

export async function withNamedLockGate(lockPath, operation, {
  retryMs, timeoutMs, _afterGateStaleDecision, _beforeGateStamp,
}) {
  const gate = `${lockPath}.reclaim`
  const deadline = Date.now() + timeoutMs
  const hooks = { _afterGateStaleDecision, _beforeGateStamp }
  while (true) {
    const holder = await tryAcquire(gate, hooks)
    if (holder) {
      try { return await operation() } finally { await retireClaim(gate, holder) }
    }
    if (Date.now() > deadline) throw timeoutError(gate, timeoutMs)
    await sleep(retryMs)
  }
}
