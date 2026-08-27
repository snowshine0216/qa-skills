export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function cloneSorted(value) {
  if (Array.isArray(value)) return value.map(cloneSorted)
  if (!isPlainObject(value)) return value
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, cloneSorted(value[key])]),
  )
}

export function freezeDeep(value) {
  if (Array.isArray(value)) {
    for (const item of value) freezeDeep(item)
    return Object.freeze(value)
  }
  if (!isPlainObject(value)) return value
  for (const key of Object.keys(value)) freezeDeep(value[key])
  return Object.freeze(value)
}

export function canonicalJson(value) {
  return `${JSON.stringify(cloneSorted(value), null, 2)}\n`
}
