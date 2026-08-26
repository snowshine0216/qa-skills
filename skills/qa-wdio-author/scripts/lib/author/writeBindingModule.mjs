// I/O: write a declared .js binding module from run-dir bind_map.json.
import { join } from 'node:path'
import { readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { bindMapDest } from '../bind/confirmBind.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function quoted(value) {
  return JSON.stringify(String(value ?? ''))
}

function renderObjectIdName(value) {
  return `{ id: ${quoted(value?.id)}, name: ${quoted(value?.name)} }`
}

function renderStringArray(value) {
  const items = Array.isArray(value) ? value.map((item) => quoted(item)) : []
  return `[${items.join(', ')}]`
}

function renderBindingValue(kind, value) {
  if (kind === 'object_id_name') return renderObjectIdName(value)
  return renderStringArray(value)
}

export function renderBindingModule(bindMap, requirements) {
  const lines = listed(requirements).map((req) => (
    `export const ${req.key} = ${renderBindingValue(req.kind, bindMap?.[req.key])};`
  ))
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`
}

function declaredBindingPath(contract) {
  const specs = new Set(listed(contract?.spec_paths))
  return listed(contract?.declared_changes)
    .map((change) => change?.path)
    .find((path) => (
      typeof path === 'string'
      && path.endsWith('.js')
      && !specs.has(path)
    )) ?? null
}

export async function writeBindingModule({ worktreePath, runDir, contract } = {}) {
  const requirements = listed(contract?.binding_requirements)
  if (requirements.length === 0) return { path: null, written: false }
  const relative = declaredBindingPath(contract)
  if (!relative) return { path: null, written: false }
  const bindMap = await readJson(bindMapDest(runDir), {})
  const dest = join(worktreePath, relative)
  await writeFileAtomic(dest, renderBindingModule(bindMap, requirements))
  return { path: dest, written: true }
}
