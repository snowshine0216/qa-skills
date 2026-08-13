import { join } from 'node:path'
import { fsyncFile, guardedPath, readText } from './io.mjs'

export const fenceClaimPath = (outputDir, token) => join(outputDir, `lease.fence.${token}`)

const parseClaim = (text) => {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

const liveClaim = (claim, deps) => Boolean(claim?.pid && deps.isProcessAlive(claim.pid))

const writeExclusiveClaim = async (path, claim, deps) => {
  await deps.writeFile(path, `${JSON.stringify(claim)}\n`, { encoding: 'utf8', flag: 'wx' })
  await fsyncFile(path, deps)
}

const nextToken = (token) => String(Number(token) + 1)

export const claimFenceToken = async ({ outputDir, token, ownerId, pid, deps }) => {
  const path = guardedPath(outputDir, fenceClaimPath(outputDir, token))
  try {
    await writeExclusiveClaim(path, { ownerId, pid, fenceToken: token }, deps)
    return token
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const claim = parseClaim(await readText(path, deps))
    if (claim?.pid === pid) return token
    if (liveClaim(claim, deps)) throw new Error('Projection lease is held by a live owner')
    return claimFenceToken({ outputDir, token: nextToken(token), ownerId, pid, deps })
  }
}
