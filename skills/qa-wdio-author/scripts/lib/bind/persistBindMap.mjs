import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { BIND_MAP_KEYS, validateBindMap } from './validateBindMap.mjs'

const ROLE_KEYS = BIND_MAP_KEYS.filter((key) => key !== 'folderPath')

const readSourceText = async (sourcePath) => {
  try {
    return await readFile(sourcePath, 'utf8')
  } catch {
    return null
  }
}

/** Pure: copy original bytes only when every role id already matches canonical uppercase. */
export function shouldCopySourceBytes(sourceText, value) {
  try {
    const parsed = JSON.parse(sourceText)
    return ROLE_KEYS.every((role) => parsed?.[role]?.id === value?.[role]?.id)
  } catch {
    return false
  }
}

/** I/O: validate then write run-dir bind_map.json. Invalid does not write. */
export async function persistBindMap({ runDir, sourcePath, sourceText } = {}) {
  const text = sourceText == null ? await readSourceText(sourcePath) : sourceText
  if (text == null) {
    return { ok: false, errors: ['--bind-map must exist and be readable'] }
  }
  const result = validateBindMap(text)
  if (!result.ok) return result
  const dest = join(runDir, 'bind_map.json')
  if (shouldCopySourceBytes(text, result.value)) {
    await writeFileAtomic(dest, text)
  } else {
    await writeJsonAtomic(dest, result.value)
  }
  return { ok: true, path: dest, value: result.value }
}
