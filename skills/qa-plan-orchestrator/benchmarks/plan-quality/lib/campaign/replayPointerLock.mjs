import { readFile as defaultReadFile, writeFile as defaultWriteFile } from 'node:fs/promises'
import { join } from 'node:path'

const SOURCE_CAMPAIGN = 'golden-backtest-v1'
const failure = message => { throw new Error(`REPLAY_POINTER_LOCK: ${message}`) }

export const REPLAY_SOURCE_CAMPAIGN = SOURCE_CAMPAIGN

export const buildReplayPointerLock = (sourceLock, campaignId) => {
  if (!sourceLock || typeof sourceLock !== 'object') failure('source lock is required')
  if (typeof campaignId !== 'string' || campaignId.length === 0) failure('campaign id is required')
  return Object.freeze({ ...structuredClone(sourceLock), campaign_id: campaignId, source_campaign: SOURCE_CAMPAIGN })
}

export const pointerLockBytes = lock => Buffer.from(`${JSON.stringify(lock, null, 2)}\n`)

export const ensureReplayPointerLock = async ({
  outputRoot, campaignId, readSourceLock, writeFile = defaultWriteFile, readFile = defaultReadFile,
}) => {
  if (typeof readSourceLock !== 'function') failure('readSourceLock is required')
  const expected = pointerLockBytes(buildReplayPointerLock(await readSourceLock(), campaignId))
  const path = join(outputRoot, 'inputs.lock.json')
  try {
    await writeFile(path, expected, { flag: 'wx' })
    return Object.freeze({ path, created: true })
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
  }
  const existing = await readFile(path)
  if (!Buffer.from(existing).equals(expected)) failure('existing lock bytes drifted')
  return Object.freeze({ path, created: false })
}
