import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { INTRODUCTION_SCHEMA_VERSION, validateIntroduction } from './schema.mjs'

export { INTRODUCTION_SCHEMA_VERSION, validateIntroduction }

export function introductionDraftPath(outputRoot, key) {
  if (typeof key !== 'string' || key.includes('/') || key.includes('\\') || key.includes('..')) {
    throw new Error(`unsafe draft key: ${key}`)
  }
  return join(outputRoot, 'drafts', 'introductions', `${key}.json`)
}

export async function writeIntroductionDraft(outputRoot, draft) {
  const valid = validateIntroduction(draft)
  const path = introductionDraftPath(outputRoot, valid.key)
  await writeJsonAtomic(path, valid)
  return path
}

export async function readIntroductionDraft(outputRoot, key) {
  const value = await readJson(introductionDraftPath(outputRoot, key), null)
  return value ? validateIntroduction(value) : null
}

const byKey = (left, right) => left.key.localeCompare(right.key)

const readListedDraft = async (path) => {
  try {
    const value = await readJson(path, null)
    return value ? validateIntroduction(value) : null
  } catch {
    return null
  }
}

export async function listIntroductionDrafts(outputRoot) {
  const dir = join(outputRoot, 'drafts', 'introductions')
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const drafts = await Promise.all(files.map((entry) => readListedDraft(join(dir, entry.name))))
  return drafts.filter(Boolean).toSorted(byKey)
}
