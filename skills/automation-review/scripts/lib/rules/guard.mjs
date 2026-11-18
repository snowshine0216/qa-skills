// L4 guardrails G1–G5 (SPEC-rule-engine "Guardrails (L4)"). Pure.
// guard() takes one validated judge result and returns the final class, the guardrails that
// fired ({ id, from, to, reason }, in order), couldBeProduct and extra notes. Order: G5 first
// (a judge KNOWN becomes its alternative or POSSIBLE PROD), then G1, G2, G3 on the class so far.
// A guardrail fires only when it changes the class. G1–G4 only ever move a call to POSSIBLE
// PROD or NOT ASSESSED; nothing moves a call away from POSSIBLE PROD (property test). G4 (judge
// output invalid after the repair round) is invalidOutputGuard: it has no usable result.

export const SCRIPT_REASONS_FOR_MISSING = Object.freeze(['selector-changed', 'flaky-retries', 'element-visible', 'hand-pass'])
const IMAGE_ROLES = Object.freeze(['baseline', 'test', 'diff'])
const PROD = 'POSSIBLE PROD'
const NA = 'NOT ASSESSED'
const CLASSES = Object.freeze([PROD, 'SCRIPT', 'IMAGE', 'ENV', NA])

const g5 = ({ result }, cls) => {
  if (cls !== 'KNOWN') return null
  const to = CLASSES.includes(result.alternative) ? result.alternative : PROD
  return { id: 'G5', to, reason: 'only rules may decide KNOWN' }
}

const g1 = ({ result, imageRoles }, cls) => {
  if (cls !== 'IMAGE') return null
  const missing = IMAGE_ROLES.filter((role) => !imageRoles.includes(role))
  if (missing.length > 0) return { id: 'G1', to: PROD, reason: `IMAGE needs baseline, test and diff; missing ${missing.join(', ')}` }
  if (result.productCorrect !== true) return { id: 'G1', to: PROD, reason: `IMAGE needs productCorrect true (got ${result.productCorrect})` }
  // Policy: IMAGE only when the change is clearly intended; any doubt is POSSIBLE PROD (first live run).
  if (result.confidence !== 'high') return { id: 'G1', to: PROD, reason: `IMAGE needs high confidence that the change is intended (got ${result.confidence})` }
  return null
}

const g2 = ({ result }, cls) => {
  if (cls === PROD) return null
  if (result.confidence === 'low') return { id: 'G2', to: PROD, reason: 'judge confidence low' }
  if (result.alternative === PROD) return { id: 'G2', to: PROD, reason: 'judge named POSSIBLE PROD as its alternative' }
  return null
}

const g3 = ({ result, signals }, cls) => {
  if (cls !== 'SCRIPT' || !signals.includes('element-not-found')) return null
  if (SCRIPT_REASONS_FOR_MISSING.includes(result.scriptReason)) return null
  return { id: 'G3', to: PROD, reason: `SCRIPT on element-not-found without a reason (${SCRIPT_REASONS_FOR_MISSING.slice(0, -1).join(', ')} or hand-pass)` }
}

const ORDER = Object.freeze([g5, g1, g2, g3])

const apply = (ctx) => ORDER.reduce((acc, rule) => {
  const hit = rule(ctx, acc.class)
  if (!hit || hit.to === acc.class) return acc
  return { class: hit.to, guardrails: [...acc.guardrails, { id: hit.id, from: acc.class, to: hit.to, reason: hit.reason }] }
}, { class: ctx.result.class, guardrails: [] })

/** The judge may say SCRIPT/ENV on a POSSIBLE PROD prior; the doubt stays on the decision. */
export const couldBeProductOf = ({ cls, judgeFlag, prior }) =>
  cls === PROD || judgeFlag === true || (prior === PROD && ['SCRIPT', 'ENV'].includes(cls))

const suggestionNotes = (suggestKnown) => (suggestKnown?.ref ? [`possibly KNOWN (${suggestKnown.ref}): add to registry?`] : [])

/**
 * @param {{ result, prior: string|null, signals: string[], imageRoles: string[] }} ctx
 *   result = a validated judge result; signals = the case's signal ids; imageRoles = roles of its images present
 * @returns {{ class, guardrails: { id, from, to, reason }[], couldBeProduct: boolean, notes: string[] }}
 */
export const guard = ({ result, prior = null, signals = [], imageRoles = [] }) => {
  const out = apply({ result, signals, imageRoles })
  return {
    class: out.class,
    guardrails: out.guardrails,
    couldBeProduct: couldBeProductOf({ cls: out.class, judgeFlag: result.couldBeProduct, prior }),
    notes: suggestionNotes(result.suggestKnown),
  }
}

/** G4: the judge output still fails the schema after the repair round. */
export const invalidOutputGuard = ({ judgeClass, prior = null, error }) => {
  const from = CLASSES.includes(judgeClass) ? judgeClass : (CLASSES.includes(prior) ? prior : NA)
  return {
    class: NA,
    couldBeProduct: prior === PROD,
    guardrails: [{ id: 'G4', from, to: NA, reason: `judge output invalid: ${error}` }],
  }
}
