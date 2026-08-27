// I/O: write a declared .js binding module from run-dir bind_map.json.
import { join } from 'node:path'
import { fileExists, readJsonOrFailure, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { bindMapDest } from '../bind/confirmBind.mjs'
import { validateBindMap } from '../bind/validateBindMap.mjs'
import { declaredBindingJsPaths } from '../contract/validateBindings.mjs'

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

function emptyResult(errors = []) {
  return { written: false, path: null, errors }
}

function bindingPathOf(contract) {
  const paths = declaredBindingJsPaths({
    declaredChanges: contract?.declared_changes,
    specPaths: contract?.spec_paths,
  })
  if (paths.length === 1) return { path: paths[0], errors: [] }
  return {
    path: null,
    errors: [
      'binding_requirements requires exactly one declared_changes .js path under tests/wdio/ that is not listed in spec_paths',
    ],
  }
}

async function loadBindMap(runDir, requirements) {
  const dest = bindMapDest(runDir)
  if (!await fileExists(dest)) return { errors: ['bind_map.json is missing'] }
  const { value, failure } = await readJsonOrFailure(dest, {})
  if (failure) return { errors: [failure] }
  const result = validateBindMap(value ?? {}, requirements)
  if (!result.ok) return { errors: result.errors }
  return { value: result.value, errors: [] }
}

async function writeDeclaredBinding({ worktreePath, runDir, contract }) {
  const requirements = listed(contract?.binding_requirements)
  if (requirements.length === 0) return emptyResult()
  const relative = bindingPathOf(contract)
  if (relative.errors.length > 0) return emptyResult(relative.errors)
  const loaded = await loadBindMap(runDir, requirements)
  if (loaded.errors.length > 0) return emptyResult(loaded.errors)
  const dest = join(worktreePath, relative.path)
  await writeFileAtomic(dest, renderBindingModule(loaded.value, requirements))
  return { written: true, path: dest, errors: [] }
}

export async function writeBindingModule({ worktreePath, runDir, contract } = {}) {
  try {
    return await writeDeclaredBinding({ worktreePath, runDir, contract })
  } catch (error) {
    return emptyResult([String(error?.message ?? error)])
  }
}
