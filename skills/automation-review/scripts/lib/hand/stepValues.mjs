// Step values in the hand task (SPEC-hand-check F1f), pure. The case's `stepValues` (the literal
// values its actions take from spec / constants objects, resolve/stepValues.mjs) are written into
// the context Steps after their expression (`consts.testedDossier.name = "1.Dossier…"`) and listed
// in a Values block; an unresolvable one stays as written in the steps and is listed as unresolved
// with its reason. The Actions list keeps the exact script text (the scope audit matches it).
import { isResolved } from '../../../../../lib/qa-review/index.mjs'

const VALUES_HEADER = 'Values the script passes (literal constants from the spec sources at the failing commit; use them exactly, never guess another):'

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const shown = (field) => JSON.stringify(field.value)

// The whole expression only: not followed by another identifier character or member.
const exprPattern = (expr) => new RegExp(`${escapeRegExp(expr)}(?![\\w$]|\\.[\\w$]|\\s*=)`, 'g')

const withValue = (step, { expr, value }) => step.replace(exprPattern(expr), `${expr} = ${shown(value)}`)

/** The steps with each resolved value written after its expression. */
export const stepsWithValues = (steps, values) => {
  const known = (values ?? []).filter((v) => isResolved(v.value))
  return steps.map((step) => known.reduce(withValue, String(step)))
}

/** The task's Values block: [] when there is nothing to list. */
export const valueLines = (values) => {
  if (!Array.isArray(values) || values.length === 0) return []
  return [VALUES_HEADER, ...values.map(({ expr, value }) => (isResolved(value) ? `- ${expr} = ${shown(value)}` : `- ${expr}: unresolved (${value.unresolved})`))]
}
