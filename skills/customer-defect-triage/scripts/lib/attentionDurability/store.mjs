import { readFile } from 'node:fs/promises'
import { atomicJson } from '../biIntake/store.mjs'

export async function readNoticeQueue(path) {
  if (!path) return null
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

export const persistNoticeQueue = (path, outbox, io) => path
  ? atomicJson(path, outbox, io) : Promise.resolve()
