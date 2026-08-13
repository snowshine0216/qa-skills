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

export const claimFenceToken = async ({ outputDir, token, ownerId, pid, deps }, retried = false) => {
  const path = guardedPath(outputDir, fenceClaimPath(outputDir, token))
  try {
    await writeExclusiveClaim(path, { ownerId, pid, fenceToken: token }, deps)
    return path
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    if (retried) throw new Error('Projection lease is held by a live owner')
    const claim = parseClaim(await readText(path, deps))
    if (liveClaim(claim, deps)) throw new Error('Projection lease is held by a live owner')
    await deps.unlink(path)
    return claimFenceToken({ outputDir, token, ownerId, pid, deps }, true)
  }
}
