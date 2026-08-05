import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const PINNED_INPUTS_FILE = 'pinned_inputs.json'
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

export async function buildPinnedInputs(runDir, paths) {
  const files = await Promise.all([...new Set(paths)].sort((left, right) => left.localeCompare(right)).map(async (path) => ({
    path,
    sha256: sha256(await readFile(join(runDir, path))),
  })))
  return { pinned_inputs_schema_version: 1, files }
}

export async function validatePinnedInputs(runDir, run) {
  const violations = []
  let manifest
  let bytes
  try {
    bytes = await readFile(join(runDir, PINNED_INPUTS_FILE))
    manifest = JSON.parse(bytes)
  } catch {
    return ['pinned input manifest is missing or malformed']
  }
  if (manifest.pinned_inputs_schema_version !== 1 || !Array.isArray(manifest.files)) {
    violations.push('pinned input manifest schema is invalid')
  }
  if (sha256(bytes) !== run?.experiment?.pinned_inputs_sha256) violations.push('pinned input manifest digest mismatch')
  for (const row of manifest.files ?? []) {
    try {
      const actual = sha256(await readFile(join(runDir, row.path)))
      if (actual !== row.sha256) {
        const label = row.path === 'source_snapshot.json' ? 'source snapshot' : row.path
        violations.push(`${label} bytes digest mismatch`)
      }
    } catch {
      violations.push(`missing pinned input: ${row.path}`)
    }
  }
  if (stable(manifest.files) !== stable([...(manifest.files ?? [])].sort((left, right) => left.path.localeCompare(right.path)))) {
    violations.push('pinned input paths are not canonical')
  }
  return violations
}
