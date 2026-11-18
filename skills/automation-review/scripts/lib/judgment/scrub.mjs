// Defense in depth for the judge input. Pure. toPublic removes every field marked
// secret; this also removes a secret's VALUE wherever else it was copied (a console
// excerpt, a spec line), so no password reaches a prompt even when it leaked into text.
// Values shorter than MIN_SECRET_LENGTH are not scrubbed from text: replacing a 1–3
// character string everywhere would garble the input; the field itself is still removed.

export const MIN_SECRET_LENGTH = 4
export const SECRET_MARK = '(secret)'

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Every string value of an object marked `secret: true`, at any depth. */
export const secretValues = (value) => {
  if (Array.isArray(value)) return value.flatMap(secretValues)
  if (!isPlainObject(value)) return []
  if (value.secret === true) return typeof value.value === 'string' ? [value.value] : []
  return Object.values(value).flatMap(secretValues)
}

const scrubText = (text, secrets) => secrets.reduce((t, s) => t.split(s).join(SECRET_MARK), text)

/** A deep copy of `value` with every listed secret replaced in every string (keys included). */
export const scrubStrings = (value, secrets) => {
  const list = [...new Set(secrets)].filter((s) => s.length >= MIN_SECRET_LENGTH).sort((a, b) => b.length - a.length)
  const walk = (v) => {
    if (typeof v === 'string') return scrubText(v, list)
    if (Array.isArray(v)) return Object.freeze(v.map(walk))
    if (!isPlainObject(v)) return v
    return Object.freeze(Object.fromEntries(Object.entries(v).map(([k, child]) => [scrubText(k, list), walk(child)])))
  }
  return walk(value)
}
