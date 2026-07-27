import { readFile } from 'node:fs/promises'

export async function readManifestJson(manifestPathAbs) {
  let raw
  try {
    raw = await readFile(manifestPathAbs, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'absent', value: null, error: null }
    return { status: 'error', value: null, error: err.message }
  }
  try {
    return { status: 'ok', value: JSON.parse(raw), error: null }
  } catch (err) {
    return { status: 'error', value: null, error: `not valid JSON: ${err.message}` }
  }
}
