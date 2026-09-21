import { BINDING_REQUIREMENT_KINDS } from './schema.mjs'
import { isPlainObject } from './canonicalize.mjs'
import { exactKeyErrors } from './validateKeys.mjs'
import { wdioPathError } from './validatePaths.mjs'

const BINDING_KEY = /^[A-Za-z][A-Za-z0-9_]*$/
const BINDING_ROOT = 'tests/wdio/specs/'
const BINDING_ACTIONS = Object.freeze(['create', 'modify'])

export const BINDING_DESTINATION_ERROR =
  'binding_requirements requires exactly one declared_changes create/modify .js path under tests/wdio/specs/ that is not a spec file'

function roleItemErrors(item, index) {
  const prefix = `user_roles[${index}]`
  if (!isPlainObject(item)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(item, ['role', 'username'], prefix)
  if (typeof item.role !== 'string' || item.role.trim() === '') {
    errors.push(`${prefix}.role must be a non-empty string`)
  }
  if (typeof item.username !== 'string' || item.username.trim() === '') {
    errors.push(`${prefix}.username must be a non-empty string`)
  }
  return errors
}

function duplicateRoleErrors(roles) {
  const seen = new Set()
  return roles.flatMap((item) => {
    const name = item?.role
    if (typeof name !== 'string' || name.trim() === '') return []
    if (seen.has(name)) return [`user_roles has duplicate role: ${name}`]
    seen.add(name)
    return []
  })
}

export function userRoleErrors(roles) {
  if (!Array.isArray(roles) || roles.length === 0) {
    return ['user_roles must be a non-empty array']
  }
  const itemErrors = roles.flatMap((item, index) => roleItemErrors(item, index))
  const hasPrimary = roles.some((item) => item?.role === 'primary')
  const primary = hasPrimary ? [] : ['user_roles must include a primary role']
  return [...itemErrors, ...duplicateRoleErrors(roles), ...primary]
}

function bindingItemErrors(item, index) {
  const prefix = `binding_requirements[${index}]`
  if (!isPlainObject(item)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(item, ['key', 'kind'], prefix)
  if (typeof item.key !== 'string' || !BINDING_KEY.test(item.key)) {
    errors.push(`${prefix}.key must match /^[A-Za-z][A-Za-z0-9_]*$/`)
  }
  if (!BINDING_REQUIREMENT_KINDS.includes(item.kind)) {
    errors.push(`${prefix}.kind must be object_id_name or string_array`)
  }
  return errors
}

export function bindingRequirementErrors(requirements) {
  if (!Array.isArray(requirements)) return ['binding_requirements must be an array']
  return requirements.flatMap((item, index) => bindingItemErrors(item, index))
}

function isBindingDestination(item, specs) {
  const path = item?.path
  return typeof path === 'string'
    && BINDING_ACTIONS.includes(item?.action)
    && path.startsWith(BINDING_ROOT)
    && path.endsWith('.js')
    && !path.endsWith('.spec.js')
    && !specs.has(path)
    && !wdioPathError(path, 'path')
}

export function declaredBindingJsPaths({ declaredChanges, specPaths } = {}) {
  const specs = new Set(Array.isArray(specPaths) ? specPaths : [])
  const paths = (Array.isArray(declaredChanges) ? declaredChanges : [])
    .filter((item) => isBindingDestination(item, specs))
    .map((item) => item.path)
  return [...new Set(paths)]
}

export function bindingDeclaredPathErrors(requirements, declaredChanges, specPaths) {
  if (!Array.isArray(requirements) || requirements.length === 0) return []
  if (declaredBindingJsPaths({ declaredChanges, specPaths }).length === 1) return []
  return [BINDING_DESTINATION_ERROR]
}
