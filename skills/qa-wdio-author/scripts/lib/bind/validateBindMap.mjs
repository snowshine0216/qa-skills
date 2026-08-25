const ROLE_KEYS = Object.freeze([
  'project',
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
])

export const BIND_MAP_KEYS = Object.freeze([...ROLE_KEYS, 'folderPath'])

const ROLE_FIELDS = Object.freeze(['id', 'name'])
const FORBIDDEN_KEYS = Object.freeze(['password', 'username', 'token'])
const HEX_ID = /^[0-9A-Fa-f]{32}$/

const emptyRole = () => Object.freeze({ id: '', name: '' })

export const BIND_MAP_SKELETON = Object.freeze({
  project: emptyRole(),
  homeDashboard: emptyRole(),
  homeReport: emptyRole(),
  folderDocument: emptyRole(),
  folderReport: emptyRole(),
  folderPath: Object.freeze(['']),
})

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const fail = (errors) => ({ ok: false, errors })

const parseInput = (input) => {
  if (typeof input !== 'string') return { ok: true, value: input }
  try {
    return { ok: true, value: JSON.parse(input) }
  } catch {
    return fail(['bind-map is not valid JSON'])
  }
}

const collectForbidden = (object, path, errors) => {
  if (!isPlainObject(object)) return
  for (const key of Object.keys(object)) {
    if (!FORBIDDEN_KEYS.includes(key)) continue
    const where = path ? `${path}.${key}` : key
    errors.push(`${where} is forbidden`)
  }
}

const collectRootErrors = (input, errors) => {
  collectForbidden(input, '', errors)
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.includes(key)) continue
    if (!BIND_MAP_KEYS.includes(key)) errors.push(`unexpected key ${key}`)
  }
  for (const key of BIND_MAP_KEYS) {
    if (!Object.hasOwn(input, key)) errors.push(`missing required key ${key}`)
  }
}

const validateRole = (roleName, role, errors) => {
  if (!isPlainObject(role)) {
    errors.push(`${roleName} must be an object with id and name`)
    return
  }
  collectForbidden(role, roleName, errors)
  for (const key of Object.keys(role)) {
    if (FORBIDDEN_KEYS.includes(key)) continue
    if (!ROLE_FIELDS.includes(key)) {
      errors.push(`${roleName}.${key} is not a bind-map field`)
    }
  }
  const id = typeof role.id === 'string' ? role.id.trim() : ''
  if (typeof role.id !== 'string' || !HEX_ID.test(id)) {
    errors.push(`${roleName}.id must be a 32-character hex string`)
  }
  if (typeof role.name !== 'string' || role.name.trim() === '') {
    errors.push(`${roleName}.name must be a non-empty string`)
  }
}

const validateFolderPath = (folderPath, errors) => {
  if (!Array.isArray(folderPath) || folderPath.length === 0) {
    errors.push('folderPath must be a non-empty array of non-empty strings')
    return
  }
  folderPath.forEach((segment, index) => {
    if (typeof segment !== 'string' || segment.trim() === '') {
      errors.push(`folderPath[${index}] must be a non-empty string`)
    }
  })
}

const canonicalize = (input) => {
  const value = {}
  for (const roleName of ROLE_KEYS) {
    const role = input[roleName]
    value[roleName] = {
      id: role.id.trim().toUpperCase(),
      name: role.name.trim(),
    }
  }
  value.folderPath = input.folderPath.map((segment) => segment.trim())
  return value
}

export function validateBindMap(input) {
  const parsed = parseInput(input)
  if (parsed.ok === false) return parsed
  const candidate = parsed.value
  if (!isPlainObject(candidate)) return fail(['bind-map must be a JSON object'])
  const errors = []
  collectRootErrors(candidate, errors)
  for (const roleName of ROLE_KEYS) {
    if (Object.hasOwn(candidate, roleName)) {
      validateRole(roleName, candidate[roleName], errors)
    }
  }
  if (Object.hasOwn(candidate, 'folderPath')) {
    validateFolderPath(candidate.folderPath, errors)
  }
  if (errors.length > 0) return fail(errors)
  return { ok: true, value: canonicalize(candidate) }
}
