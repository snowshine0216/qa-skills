import { createHash, randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { readFile, unlink } from 'node:fs/promises'
import { basename } from 'node:path'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const hostKey = (host) => createHash('sha256').update(host).digest('hex').slice(0, 12)
export const newClaim = () => ({
  protocol_version: 1, pid: process.pid, hostname: hostname(),
  token: randomUUID(), acquired_at: Date.now(),
})
export const isClaim = (holder) => holder?.protocol_version === 1
  && Number.isInteger(holder.pid) && holder.pid > 0
  && Number.isFinite(holder.acquired_at) && holder.acquired_at >= 0
  && typeof holder.hostname === 'string' && holder.hostname.length > 0
  && typeof holder.token === 'string' && UUID.test(holder.token)
export const proofPath = (gate, holder) =>
  `${gate}.claim-${hostKey(holder.hostname)}-${holder.pid}-${holder.token}`
export const sameClaim = (left, right) => isClaim(left) && isClaim(right)
  && ['token', 'pid', 'hostname', 'acquired_at'].every((key) => left[key] === right[key])

export function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (error) {
    if (error.code === 'ESRCH') return false
    if (error.code === 'EPERM') return true
    throw error
  }
}

export function processState(holder) {
  if (!holder || !Number.isInteger(holder.pid) || holder.pid < 1
    || typeof holder.token !== 'string') return 'inactive'
  if (holder.hostname !== hostname()) return 'active'
  return pidAlive(holder.pid) ? 'active' : 'inactive'
}

export function encodedActorState(path, kind) {
  const match = basename(path).match(new RegExp(`\\.${kind}-([0-9a-f]{12})-(\\d+)-([0-9a-f-]{36})$`))
  if (!match) return null
  if (match[1] !== hostKey(hostname())) return 'active'
  return pidAlive(Number(match[2])) ? 'active' : 'inactive'
}

export async function readHolder(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return undefined
    if (error instanceof SyntaxError) return null
    throw error
  }
}

export async function removeArtifact(path) {
  try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
}

export async function claimState(gate, holder) {
  if (!isClaim(holder)) return processState(holder)
  if (processState(holder) === 'inactive') return 'inactive'
  const proof = await readHolder(proofPath(gate, holder))
  // A mismatched or incomplete readable proof is conservative; only absence retires.
  return proof === undefined ? 'inactive' : 'active'
}

export async function artifactState(gate, path, holder) {
  if (encodedActorState(path, 'owner') === 'active') return 'active'
  return claimState(gate, holder)
}
