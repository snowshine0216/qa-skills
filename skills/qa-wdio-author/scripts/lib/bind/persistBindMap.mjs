import { readFile } from 'node:fs/promises'
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { bindMapDest } from './confirmBind.mjs'
import { validateBindMap } from './validateBindMap.mjs'

const readSourceText = async (sourcePath) => {
  try {
    return await readFile(sourcePath, 'utf8')
  } catch {
    return null
  }
}

function objectIdKeys(requirements) {
  const declared = Array.isArray(requirements) ? requirements : []
  return declared.filter((item) => item.kind === 'object_id_name').map((item) => item.key)
}

/** Pure: copy original bytes only when every declared object_id_name id already matches canonical uppercase. */
export function shouldCopySourceBytes(sourceText, value, requirements = []) {
  try {
    const parsed = JSON.parse(sourceText)
    return objectIdKeys(requirements).every((key) => parsed?.[key]?.id === value?.[key]?.id)
  } catch {
    return false
  }
}

/** I/O: validate then write run-dir bind_map.json. Invalid does not write. */
export async function persistBindMap({ runDir, sourcePath, sourceText, requirements } = {}) {
  const text = sourceText == null ? await readSourceText(sourcePath) : sourceText
  if (text == null) {
    return { ok: false, errors: ['--bind-map must exist and be readable'] }
  }
  const declared = Array.isArray(requirements) ? requirements : []
  const result = validateBindMap(text, declared)
  if (!result.ok) return result
  const dest = bindMapDest(runDir)
  if (shouldCopySourceBytes(text, result.value, declared)) {
    await writeFileAtomic(dest, text)
  } else {
    await writeJsonAtomic(dest, result.value)
  }
  return { ok: true, path: dest, value: result.value }
}
