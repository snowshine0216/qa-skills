// The custom-app body's recorded assignments (SPEC-hand-check F1h, coordinator decision 2), pure:
// the script's own plain `body.a.b = <literal>` lines between the body's declaration and its create
// call, as the resolver recorded them on the setup step's body ({ path, value, source }). Applied in
// order to a deep copy of the body web-dossier's getCustomAppBody gave. A path segment must be an
// identifier (never __proto__ / constructor / prototype) and a value JSON; a path through a missing
// object fails like the script would (nothing is created on the way).
const KEY = /^[A-Za-z_$][\w$]*$/
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])
const INVALID = Object.freeze({ ok: false, status: 'body assignments invalid' })

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isJson = (v) => v !== undefined && JSON.stringify(v) !== undefined
const isPath = (p) => Array.isArray(p) && p.length > 0 && p.every((k) => typeof k === 'string' && KEY.test(k) && !FORBIDDEN.has(k))
const isAssignment = (a) => isObject(a) && isPath(a.path) && isJson(a.value)

// Returns the copy with path set, or the dotted prefix that is not an object.
const setPath = (target, [key, ...rest], value, seen = []) => {
  if (rest.length === 0) return { value: { ...target, [key]: structuredClone(value) } }
  const next = target[key]
  if (!isObject(next)) return { missing: [...seen, key].join('.') }
  const inner = setPath(next, rest, value, [...seen, key])
  return inner.missing ? inner : { value: { ...target, [key]: inner.value } }
}

/** @returns {{ ok: true, value } | { ok: false, status }} */
export const applyAssignments = (body, assignments) => {
  if (assignments === undefined) return { ok: true, value: body }
  if (!Array.isArray(assignments) || !assignments.every(isAssignment)) return INVALID
  return assignments.reduce((acc, a) => {
    if (!acc.ok) return acc
    const out = setPath(acc.value, a.path, a.value)
    return out.missing ? { ok: false, status: `body assignment path missing: ${out.missing}` } : { ok: true, value: out.value }
  }, { ok: true, value: structuredClone(body) })
}
