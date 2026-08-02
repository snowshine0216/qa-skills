const trimmed = (value) => String(value ?? '').trim()
const nonEmpty = (value) => typeof value === 'string' && trimmed(value) !== ''
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const FIELD_TYPES = Object.freeze(['string', 'number', 'boolean', 'object', 'array'])
const ROOT_KEYS = Object.freeze(['name', 'type', 'required', 'enum', 'items', 'minItems', 'minLength', 'format'])
const NESTED_KEYS = Object.freeze(['type', 'enum', 'items', 'minItems', 'minLength', 'format'])

const valueMatchesType = (value, type) => ({
  string: typeof value === 'string', number: typeof value === 'number' && Number.isFinite(value),
  boolean: typeof value === 'boolean', object: isObject(value), array: Array.isArray(value),
}[type] === true)

function constraintFailures(field, path) {
  const enumFailures = field.enum == null || (Array.isArray(field.enum) && field.enum.length > 0
    && field.enum.every((value) => valueMatchesType(value, field.type)))
    ? [] : [`${path}.enum must be a non-empty array of ${field.type} values`]
  const minItemsFailures = field.minItems == null || (field.type === 'array'
    && Number.isInteger(field.minItems) && field.minItems >= 0)
    ? [] : [`${path}.minItems must be a non-negative integer for an array field`]
  const minLengthFailures = field.minLength == null || (field.type === 'string'
    && Number.isInteger(field.minLength) && field.minLength >= 0)
    ? [] : [`${path}.minLength must be a non-negative integer for a string field`]
  const formatFailures = field.format == null || (field.type === 'string' && field.format === 'date-time')
    ? [] : [`${path}.format must be date-time on a string field`]
  return [...enumFailures, ...minItemsFailures, ...minLengthFailures, ...formatFailures]
}

function descriptorFailures(field, path, allowedKeys) {
  if (!isObject(field)) return [`${path} must be an object`]
  const typeFailures = FIELD_TYPES.includes(field.type)
    ? [] : [`${path}.type must be one of ${FIELD_TYPES.join('/')}`]
  const unsupportedFailures = Object.keys(field).filter((key) => !allowedKeys.includes(key))
    .map((key) => `${path}.${key} is not supported`)
  const itemShapeFailures = field.items == null || (field.type === 'array' && isObject(field.items))
    ? [] : [`${path}.items must be a typed object schema for an array field`]
  const nestedFailures = field.items != null && itemShapeFailures.length === 0
    ? descriptorFailures(field.items, `${path}.items`, NESTED_KEYS)
    : []
  return [...typeFailures, ...unsupportedFailures, ...itemShapeFailures,
    ...constraintFailures(field, path), ...nestedFailures]
}

export function validateRequiredField(field) {
  const base = 'evidence_schema.required_fields'
  if (!isObject(field)) return [`${base} entries must be objects`]
  const name = nonEmpty(field.name) ? field.name : '<unnamed>'
  const nameFailures = nonEmpty(field.name) ? [] : [`${base}.name is required`]
  const requiredFailures = field.required === true ? [] : [`${base}.required for ${name} must be true`]
  return [...nameFailures, ...requiredFailures, ...descriptorFailures(field, `${base}.${name}`, ROOT_KEYS)]
}
