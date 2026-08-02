import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { credentialValues, isCredentialKey } from './credentialExposure.mjs'

const jsonFiles = (root) => {
  if (!root || !existsSync(root)) return []
  try {
    if (statSync(root).isFile()) return extname(root).toLowerCase() === '.json' ? [root] : []
    return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
      const path = join(root, entry.name)
      return entry.isDirectory() ? jsonFiles(path) : entry.isFile() && extname(path).toLowerCase() === '.json' ? [path] : []
    })
  } catch {
    return []
  }
}

const fileCredentialValues = (path) => {
  try {
    return credentialValues(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return []
  }
}

export function discoverCredentialValues({ roots = [], env = process.env } = {}) {
  const environmentValues = Object.entries(env ?? {})
    .filter(([key, value]) => isCredentialKey(key) && String(value ?? '').trim())
    .map(([, value]) => String(value))
  const persistedValues = roots.flatMap(jsonFiles).flatMap(fileCredentialValues)
  return [...new Set([...environmentValues, ...persistedValues])]
}
