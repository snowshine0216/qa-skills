import { isPlainObject } from './canonicalize.mjs'
import { exactKeyErrors } from './validateKeys.mjs'
import { declaredPathError, wdioPathError } from './validatePaths.mjs'

const CHANGE_ACTIONS = Object.freeze(['create', 'modify', 'delete'])
const CASE_KEYS = Object.freeze(['id', 'spec_path', 'purpose', 'objects'])
const GUID_NAME = /^[0-9A-Fa-f]{32}$/

function objectNameErrors(objects, prefix) {
  if (!Array.isArray(objects)) return [`${prefix}.objects must be an array`]
  return objects.flatMap((name, index) => {
    const field = `${prefix}.objects[${index}]`
    if (typeof name !== 'string' || name.trim() === '') {
      return [`${field} must be a non-empty string`]
    }
    if (GUID_NAME.test(name.trim())) return [`${field} must not be a GUID`]
    return []
  })
}

function caseItemErrors(item, index, specSet, caseKeys) {
  const prefix = `selected_cases[${index}]`
  if (!isPlainObject(item)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(item, caseKeys, prefix)
  if (typeof item.id !== 'string' || item.id.trim() === '') {
    errors.push(`${prefix}.id must be a non-empty string`)
  }
  if (typeof item.purpose !== 'string' || item.purpose.trim() === '') {
    errors.push(`${prefix}.purpose must be a non-empty string`)
  }
  errors.push(...objectNameErrors(item.objects, prefix))
  const pathError = wdioPathError(item.spec_path, `${prefix}.spec_path`)
  if (pathError) return [...errors, pathError]
  if (!specSet.has(item.spec_path)) {
    errors.push(`${prefix}.spec_path is not listed in spec_paths`)
  }
  return errors
}

export function selectedCaseErrors(cases, specPaths, caseKeys = CASE_KEYS) {
  if (!Array.isArray(cases) || cases.length === 0) {
    return ['selected_cases must be a non-empty array']
  }
  const specSet = new Set(Array.isArray(specPaths) ? specPaths : [])
  return cases.flatMap((item, index) => caseItemErrors(item, index, specSet, caseKeys))
}

export function specPathErrors(specPaths) {
  if (!Array.isArray(specPaths) || specPaths.length === 0) {
    return ['spec_paths must be a non-empty array of unique repo-relative paths']
  }
  const pathMsgs = specPaths.flatMap((path, index) => {
    const error = wdioPathError(path, `spec_paths[${index}]`)
    return error ? [error] : []
  })
  if (new Set(specPaths).size === specPaths.length) return pathMsgs
  return [...pathMsgs, 'spec_paths must be unique']
}

function changeItemErrors(item, index) {
  const prefix = `declared_changes[${index}]`
  if (!isPlainObject(item)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(item, ['path', 'action'], prefix)
  const pathError = declaredPathError(item.path, `${prefix}.path`)
  if (pathError) errors.push(pathError)
  if (!CHANGE_ACTIONS.includes(item.action)) {
    errors.push(`${prefix}.action must be create, modify, or delete`)
  }
  return errors
}

export function declaredChangeErrors(changes) {
  if (!Array.isArray(changes)) return ['declared_changes must be an array']
  return changes.flatMap((item, index) => changeItemErrors(item, index))
}

function caseIdMatchErrors(caseIds, selectedCases) {
  const selectedIds = (Array.isArray(selectedCases) ? selectedCases : [])
    .map((item) => item?.id)
    .filter((id) => typeof id === 'string')
  const listedSet = new Set(caseIds)
  const selectedSet = new Set(selectedIds)
  const unknown = caseIds.filter((id) => !selectedSet.has(id))
  const missing = selectedIds.filter((id) => !listedSet.has(id))
  if (unknown.length === 0 && missing.length === 0) return []
  return ['local_command.case_ids must match selected_cases ids']
}

export function localCommandErrors(command, configPath, selectedCases) {
  if (!isPlainObject(command)) return ['local_command must be an object']
  const errors = exactKeyErrors(command, ['config_path', 'case_ids'], 'local_command')
  if (command.config_path !== configPath) {
    errors.push('local_command.config_path must equal config_path')
  }
  if (!Array.isArray(command.case_ids) || command.case_ids.length === 0) {
    errors.push('local_command.case_ids must be a non-empty array')
    return errors
  }
  return [...errors, ...caseIdMatchErrors(command.case_ids, selectedCases)]
}

export function prErrors(pr, repository, base) {
  if (!isPlainObject(pr)) return ['pr must be an object']
  const errors = exactKeyErrors(pr, ['repository', 'base', 'title'], 'pr')
  if (pr.repository !== repository) errors.push('pr.repository must equal repository')
  if (pr.base !== base) errors.push('pr.base must equal base')
  if (typeof pr.title !== 'string' || pr.title.trim() === '') {
    errors.push('pr.title must be a non-empty string')
  }
  return errors
}

// Pure: Jenkins resolves `--xml=<script config root>/${ConfigFile}`, and the root differs by
// Jenkinsfile (specs/regression/config/ vs .../config/reportEditor/), so ConfigFile is any
// whole-segment trailing path of config_path: the basename or a subfolder-relative path.
export function isTrailingConfigPath(configPath, configFile) {
  if (typeof configPath !== 'string' || typeof configFile !== 'string') return false
  const file = configFile.trim()
  if (!file || file !== configFile || file.startsWith('/')) return false
  if (file.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) return false
  return configPath === file || configPath.endsWith(`/${file}`)
}

export function ciErrors(ci, configPath, base, head) {
  if (!isPlainObject(ci)) return ['ci must be an object']
  const errors = exactKeyErrors(ci, ['config_file', 'script_path', 'base', 'head'], 'ci')
  if (!isTrailingConfigPath(configPath, ci.config_file)) {
    errors.push('ci.config_file must be a trailing path of config_path (relative to the CI config root)')
  }
  if (typeof ci.script_path !== 'string' || ci.script_path.trim() === '') {
    errors.push('ci.script_path must be a non-empty string')
  }
  if (ci.base !== base) errors.push('ci.base must equal base')
  if (ci.head !== head) errors.push('ci.head must equal head')
  return errors
}
