import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { introductionStampPath, validateIntroduction } from './schema.mjs'

export async function writeIntroductionStamp(publishedRoot, stamp) {
  const valid = validateIntroduction(stamp)
  const path = introductionStampPath(publishedRoot, valid.release, valid.key)
  await writeJsonAtomic(path, valid)
  return path
}

export async function readIntroductionStamp(publishedRoot, release, key) {
  const value = await readJson(introductionStampPath(publishedRoot, release, key), null)
  return value ? validateIntroduction(value) : null
}

const byKey = (left, right) => left.key.localeCompare(right.key)

const readListedStamp = async (path) => {
  try {
    const value = await readJson(path, null)
    return value ? validateIntroduction(value) : null
  } catch {
    return null
  }
}

export async function listIntroductionStamps(publishedRoot, release) {
  const dir = dirname(introductionStampPath(publishedRoot, release, 'AA-1'))
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const stamps = await Promise.all(files.map((entry) => readListedStamp(join(dir, entry.name))))
  return stamps.filter(Boolean).toSorted(byKey)
}
