// Rule note templates: `{var}` from a fixed variable list. Pure.
// A variable with no value is an error (never a leftover `{var}` in rendered text).

export const NOTE_VARS = Object.freeze([
  'job', 'build', 'tcId', 'jobState', 'retry', 'signal.id', 'signal.evidence', 'unresolved.console', 'children',
])

const VAR = /\{([A-Za-z][\w.]*)\}/g

/** Distinct variable names used by `template`, in first-use order. */
export const noteVariables = (template) => [...new Set([...String(template).matchAll(VAR)].map((m) => m[1]))]

export const unknownVariables = (template) => noteVariables(template).filter((v) => !NOTE_VARS.includes(v))

const hasValue = (v) => v !== null && v !== undefined && v !== ''

/** @returns {{ ok: true, text } | { ok: false, error }} */
export const fillNote = (template, vars) => {
  const missing = noteVariables(template).find((v) => !hasValue(vars[v]))
  if (missing) return { ok: false, error: `note variable {${missing}} has no value` }
  return { ok: true, text: String(template).replace(VAR, (_, v) => String(vars[v])) }
}
