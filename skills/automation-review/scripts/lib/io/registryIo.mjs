// Known-issue registry file I/O (SPEC-review-run "Data-root registries"):
// <dataRoot>/output/automation-review/registry/known-issues.json, never in the repo.
// A missing file is an empty registry; an invalid file is an error (the caller stops
// with exit 1); any other read failure throws (an environment error). Writes are
// validated first, then atomic (temp file + rename, 0600).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { emptyRegistry, loadRegistry, validateRegistry } from '../rules/knownRegistry.mjs'
import { writeTextAtomic } from '../runstate/runFolder.mjs'

export const registryPath = (dataRoot) => join(dataRoot, 'output', 'automation-review', 'registry', 'known-issues.json')

const EMPTY_LOADED = Object.freeze({ ok: true, errors: [], registry: Object.freeze(emptyRegistry()), compiled: Object.freeze({}) })

const readText = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** @returns {Promise<{ ok: true, exists, path, loaded } | { ok: false, path, errors }>} */
export const readRegistryFile = async (dataRoot) => {
  const path = registryPath(dataRoot)
  const text = await readText(path)
  if (text === null) return { ok: true, exists: false, path, loaded: EMPTY_LOADED }
  const loaded = loadRegistry(text)
  return loaded.ok ? { ok: true, exists: true, path, loaded } : { ok: false, path, errors: loaded.errors }
}

/** @returns {Promise<{ ok: true, path } | { ok: false, path, errors }>} */
export const writeRegistryFile = async (dataRoot, registry) => {
  const path = registryPath(dataRoot)
  const check = validateRegistry(registry)
  if (!check.ok) return { ok: false, path, errors: check.errors.map((e) => `registry: ${e}`) }
  await writeTextAtomic(path, `${JSON.stringify(registry, null, 2)}\n`)
  return { ok: true, path }
}
