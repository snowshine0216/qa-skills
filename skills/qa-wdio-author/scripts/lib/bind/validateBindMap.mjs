import { isPlainObject } from '../contract/canonicalize.mjs'
import { bindMapKeys } from './bindSkeleton.mjs'

const FORBIDDEN_KEYS = Object.freeze(['password', 'username', 'token'])
const OBJECT_FIELDS = Object.freeze(['id', 'name'])
const HEX_ID = /^[0-9A-Fa-f]{32}$/

const fail = (errors) => ({ ok: false, errors })

function parseInput(input) {
  if (typeof input !== 'string') return { ok: true, value: input }
  try {
    return { ok: true, value: JSON.parse(input) }
  } catch {
    return fail(['bind-map is not valid JSON'])
  }
}

function collectForbidden(value, path, errors) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectForbidden(item, `${path}[${index}]`, errors)
    })
    return
  }
  if (!isPlainObject(value)) return
  for (const key of Object.keys(value)) {
    const where = path ? `${path}.${key}` : key
    if (FORBIDDEN_KEYS.includes(key)) errors.push(`${where} is forbidden`)
    collectForbidden(value[key], where, errors)
  }
}

function collectRootErrors(input, keys, errors) {
  collectForbidden(input, '', errors)
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.includes(key)) continue
    if (!keys.includes(key)) errors.push(`unexpected key ${key}`)
  }
  for (const key of keys) {
    if (!Object.hasOwn(input, key)) errors.push(`missing required key ${key}`)
  }
}

function validateObjectIdName(key, role, errors) {
  if (!isPlainObject(role)) {
    errors.push(`${key} must be an object with id and name`)
    return
  }
  for (const field of Object.keys(role)) {
    if (FORBIDDEN_KEYS.includes(field)) continue
    if (!OBJECT_FIELDS.includes(field)) {
      errors.push(`${key}.${field} is not a bind-map field`)
    }
  }
  const id = typeof role.id === 'string' ? role.id.trim() : ''
  if (typeof role.id !== 'string' || !HEX_ID.test(id)) {
    errors.push(`${key}.id must be a 32-character hex string`)
  }
  if (typeof role.name !== 'string' || role.name.trim() === '') {
    errors.push(`${key}.name must be a non-empty string`)
  }
}

function validateStringArray(key, value, errors) {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${key} must be a non-empty array of non-empty strings`)
    return
  }
  value.forEach((segment, index) => {
    if (typeof segment !== 'string' || segment.trim() === '') {
      errors.push(`${key}[${index}] must be a non-empty string`)
    }
  })
}

function validateDeclared(input, requirements, errors) {
  for (const { key, kind } of requirements) {
    if (!Object.hasOwn(input, key)) continue
    if (kind === 'object_id_name') validateObjectIdName(key, input[key], errors)
    if (kind === 'string_array') validateStringArray(key, input[key], errors)
  }
}

function canonicalize(input, requirements) {
  const value = {}
  for (const { key, kind } of requirements) {
    if (kind === 'object_id_name') {
      const role = input[key]
      value[key] = { id: role.id.trim().toUpperCase(), name: role.name.trim() }
    }
    if (kind === 'string_array') {
      value[key] = input[key].map((segment) => segment.trim())
    }
  }
  return value
}

export function validateBindMap(input, requirements = []) {
  const parsed = parseInput(input)
  if (parsed.ok === false) return parsed
  const candidate = parsed.value
  if (!isPlainObject(candidate)) return fail(['bind-map must be a JSON object'])
  const declared = Array.isArray(requirements) ? requirements : []
  const errors = []
  collectRootErrors(candidate, bindMapKeys(declared), errors)
  validateDeclared(candidate, declared, errors)
  if (errors.length > 0) return fail(errors)
  return { ok: true, value: canonicalize(candidate, declared) }
}
