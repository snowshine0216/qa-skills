import { readdir, rename } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import {
  artifactState, claimState, encodedActorState, isClaim, proofPath,
  readHolder, removeArtifact, sameClaim, processState,
} from './namedGateClaim.mjs'

async function artifacts(gate) {
  let names
  try { names = await readdir(dirname(gate)) } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const prefix = `${basename(gate)}.`
  return names.filter((name) => name.startsWith(prefix)).sort()
    .map((name) => join(dirname(gate), name))
}
const isDetached = (gate, path) => ['detached-', 'owner-']
  .some((kind) => path.startsWith(`${gate}.${kind}`))

async function collectInactive(gate, path, holder) {
  await removeArtifact(path)
  if (isClaim(holder)) await removeArtifact(proofPath(gate, holder))
}

async function collectOrphan(path) {
  const state = encodedActorState(path, 'claim') ?? encodedActorState(path, 'prepare')
  if (state !== 'inactive') return
  const holder = await readHolder(path)
  if (processState(holder) === 'active') return
  await removeArtifact(path)
}

export async function collectFences(gate, ownClaim, hooks = {}) {
  let blocked = false
  for (const path of await artifacts(gate)) {
    if (!isDetached(gate, path)) { await collectOrphan(path); continue }
    const holder = await readHolder(path)
    if (holder === undefined) continue
    if (await artifactState(gate, path, holder) === 'active') {
      if (!sameClaim(holder, ownClaim)) blocked = true
      continue
    }
    await hooks._afterGateStaleDecision?.({ gatePath: path, holder })
    await hooks._beforeGateStamp?.({ gatePath: path, holder })
    await collectInactive(gate, path, holder)
  }
  return blocked
}

export async function detachCanonical(gate, hooks = {}) {
  const moved = `${gate}.detached-${randomUUID()}`
  try { await rename(gate, moved) } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  await hooks._beforeGateStamp?.({ gatePath: moved })
  const holder = await readHolder(moved)
  if (await artifactState(gate, moved, holder) === 'inactive') {
    await collectInactive(gate, moved, holder)
  }
}

export async function reclaimCanonical(gate, hooks) {
  const holder = await readHolder(gate)
  if (holder === undefined || await claimState(gate, holder) === 'active') return
  await hooks._afterGateStaleDecision?.({ gatePath: gate, holder })
  await detachCanonical(gate, hooks)
}

export async function retireClaim(gate, holder) {
  // Retire before observing canonical: later classification can never revive this token.
  await removeArtifact(proofPath(gate, holder))
  if (sameClaim(await readHolder(gate), holder)) await detachCanonical(gate)
  await collectFences(gate)
}
