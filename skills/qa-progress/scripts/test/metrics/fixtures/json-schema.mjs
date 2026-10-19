// Test-only validator for the JSON Schema (draft 2020-12) keywords fix-attempt.schema.json uses.
// An unsupported keyword throws, so a schema change cannot pass unchecked.
const ANNOTATIONS = ['$schema', '$defs', 'title', 'description', 'format', 'then', 'else']

const typeOf = value => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return Number.isInteger(value) ? 'integer' : typeof value
}
const hasType = (value, type) => typeOf(value) === type || (type === 'number' && typeOf(value) === 'integer')
const isObject = value => typeOf(value) === 'object'
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const resolve = (root, ref) => ref.replace(/^#\//, '').split('/').reduce((node, key) => node[key], root)

const KEYWORDS = {
  type: ({ rule, value, path }) => ([rule].flat().some(type => hasType(value, type)) ? [] : [`${path}: not ${rule}`]),
  enum: ({ rule, value, path }) => (rule.some(option => same(option, value)) ? [] : [`${path}: not one of ${JSON.stringify(rule)}`]),
  const: ({ rule, value, path }) => (same(rule, value) ? [] : [`${path}: not ${JSON.stringify(rule)}`]),
  minimum: ({ rule, value, path }) => (typeof value !== 'number' || value >= rule ? [] : [`${path}: below ${rule}`]),
  maxLength: ({ rule, value, path }) => (typeof value !== 'string' || value.length <= rule ? [] : [`${path}: longer than ${rule}`]),
  required: ({ rule, value, path }) => (isObject(value) ? rule.filter(key => !Object.hasOwn(value, key)).map(key => `${path}/${key}: required`) : []),
  properties: ({ root, rule, value, path }) => (isObject(value) ? Object.entries(rule).filter(([key]) => Object.hasOwn(value, key))
    .flatMap(([key, schema]) => errorsAt(root, schema, value[key], `${path}/${key}`)) : []),
  additionalProperties: ({ root, schema, rule, value, path }) => (isObject(value) ? Object.keys(value)
    .filter(key => !Object.hasOwn(schema.properties ?? {}, key)).flatMap(key => errorsAt(root, rule, value[key], `${path}/${key}`)) : []),
  items: ({ root, rule, value, path }) => (Array.isArray(value)
    ? value.flatMap((item, index) => errorsAt(root, rule, item, `${path}/${index}`)) : []),
  allOf: ({ root, rule, value, path }) => rule.flatMap(schema => errorsAt(root, schema, value, path)),
  not: ({ root, rule, value, path }) => (errorsAt(root, rule, value, path).length === 0 ? [`${path}: matches a forbidden schema`] : []),
  if: ({ root, schema, rule, value, path }) => {
    const branch = errorsAt(root, rule, value, path).length === 0 ? schema.then : schema.else
    return branch === undefined ? [] : errorsAt(root, branch, value, path)
  },
  $ref: ({ root, rule, value, path }) => errorsAt(root, resolve(root, rule), value, path),
}

function errorsAt(root, schema, value, path) {
  if (typeof schema === 'boolean') return schema ? [] : [`${path}: not allowed`]
  return Object.entries(schema).filter(([keyword]) => !ANNOTATIONS.includes(keyword)).flatMap(([keyword, rule]) => {
    if (!Object.hasOwn(KEYWORDS, keyword)) throw new Error(`unsupported schema keyword: ${keyword}`)
    return KEYWORDS[keyword]({ root, schema, rule, value, path })
  })
}

// Every violation as "<path>: <message>"; an empty list means the value is valid.
export const schemaErrors = (schema, value) => errorsAt(schema, schema, value, '')
