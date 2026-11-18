// Run-folder reads for resume: JSON files and the case files. I/O edge.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { listNames } from './runFolder.mjs'

/** Parsed JSON, or null when the file is missing or not JSON. */
export const readJsonOrNull = async (path) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

/** Parsed JSON; a missing or invalid file throws (the run's own files are broken). */
export const readJson = async (path) => {
  const value = await readJsonOrNull(path)
  if (value === null) throw new Error(`${path} is missing or not JSON`)
  return value
}

/** Every cases/<slug>.json of the run (full form), in file-name order. */
export const readCases = async (runDir) => {
  const names = (await listNames(join(runDir, 'cases'))).filter((n) => n.endsWith('.json')).sort()
  return Promise.all(names.map((n) => readJson(join(runDir, 'cases', n))))
}
