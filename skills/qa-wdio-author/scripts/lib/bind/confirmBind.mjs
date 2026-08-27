import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { readOperatorFile, OPERATOR_FILE_MAX_BYTES } from '../inputs/readOperatorFile.mjs'
import { validateBindMap } from './validateBindMap.mjs'

export const BIND_MAP_REQUIRED = '--bind-map is required (no default)'
export const BIND_MAP_UNREADABLE = '--bind-map must exist and be readable'
export const BIND_MAP_OVERSIZE = '--bind-map exceeds the size limit'
export const BIND_MAP_FILENAME = 'bind_map.json'

const present = (value) => String(value ?? '').trim()

export function bindMapDest(runDir) {
  return join(runDir, BIND_MAP_FILENAME)
}

function declaredRequirements(requirements) {
  return Array.isArray(requirements) ? requirements : []
}

/** Missing vs validate vs already-persisted vs not-applicable. Clash before path-check; does not write. */
export async function confirmBind({
  task, bindMap, runDir, requirements, maxBytes = OPERATOR_FILE_MAX_BYTES,
} = {}) {
  const declared = declaredRequirements(requirements)
  if (declared.length === 0) return { status: 'not_applicable' }
  const cli = present(bindMap)
  const persisted = present(task?.bind_map)
  if (persisted && cli && cli !== persisted) applyFirstWins(task, { bind_map: cli })
  const destExists = await fileExists(bindMapDest(runDir))
  if (persisted && destExists && (!cli || cli === persisted)) {
    return { status: 'complete' }
  }
  if (!cli) return { status: 'missing', errors: [BIND_MAP_REQUIRED] }
  const loaded = await readOperatorFile(cli, { maxBytes })
  if (!loaded.ok) {
    const error = loaded.reason === 'oversize' ? BIND_MAP_OVERSIZE : BIND_MAP_UNREADABLE
    return { status: 'invalid', errors: [error], sourcePath: cli }
  }
  const result = validateBindMap(loaded.text, declared)
  if (!result.ok) return { status: 'invalid', errors: result.errors, sourcePath: cli }
  return { status: 'valid', sourcePath: cli, sourceText: loaded.text, value: result.value }
}
