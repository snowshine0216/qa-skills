// Field rules for one judge result (SPEC-judgment "Judge output"; the agent file's schema).
// Pure: each rule returns error strings without the result prefix. Error text never echoes
// an angle bracket or a double brace raw (safeText), so a G4 note quoting an error stays a
// valid Case value and leaves no token for the renderer.
import { isKnownRef } from '../../../../../lib/qa-review/index.mjs'
import { JUDGE_FIELD_LIMITS as L } from './limits.mjs'

export const CONFIDENCE = Object.freeze(['high', 'medium', 'low'])
export const SCRIPT_REASONS = Object.freeze(['selector-changed', 'flaky-retries', 'element-visible', 'hand-pass'])
const VISUAL_KEYS = Object.freeze(['baseline', 'test', 'difference'])
const PROSE_LIMITS = Object.freeze([['title', L['prose.title']], ['notes', L['prose.notes']], ['expect', L['prose.expect']], ['actual', L['prose.actual']]])

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Text quoted in an error: angle brackets and double braces neutralized, cut at `max` characters. */
export const safeText = (text, max = 80) => String(text).slice(0, max)
  .replaceAll('<', '‹').replaceAll('>', '›').replaceAll('{{', '{ {').replaceAll('}}', '} }')

const tooLong = (path, value, max) => (typeof value === 'string' && value.length > max ? [`${path}: ${value.length} characters, max ${max}`] : [])
const str = (path, value, max) => (typeof value === 'string' ? tooLong(path, value, max) : [`${path}: must be a string`])

// A judge KNOWN is not offered (allowedClasses) but passes validation: guardrail G5 turns it into
// its alternative or POSSIBLE PROD and keeps the suggested ref as a registry note.
export const JUDGE_KNOWN = 'KNOWN'
export const isJudgeClass = (cls, allowed) => allowed.includes(cls) || cls === JUDGE_KNOWN

const classErrors = (r, allowed) => [
  ...(isJudgeClass(r.class, allowed) ? [] : [`class: must be one of ${allowed.join(', ')}`]),
  ...(r.alternative === null || allowed.includes(r.alternative) ? [] : [`alternative: must be null or one of ${allowed.join(', ')}`]),
  ...(r.alternative !== null && r.alternative === r.class ? ['alternative: must differ from class'] : []),
  ...(CONFIDENCE.includes(r.confidence) ? [] : [`confidence: must be one of ${CONFIDENCE.join(', ')}`]),
]

const rationaleErrors = (r) => (typeof r.rationale === 'string' && r.rationale.trim() !== ''
  ? tooLong('rationale', r.rationale, L.rationale) : ['rationale: must be a non-empty string'])

const productCorrectErrors = (r) => {
  if (r.class === 'IMAGE') return typeof r.productCorrect === 'boolean' ? [] : ['productCorrect: must be true or false for IMAGE']
  return [true, false, null].includes(r.productCorrect) ? [] : ['productCorrect: must be true, false or null']
}

const scriptReasonErrors = (r) =>
  (r.scriptReason === null || SCRIPT_REASONS.includes(r.scriptReason) ? [] : [`scriptReason: must be null or one of ${SCRIPT_REASONS.join(', ')}`])

const suggestKnownErrors = (r) => {
  if (r.suggestKnown === null) return []
  if (!isObject(r.suggestKnown)) return ['suggestKnown: must be { ref, reason } or null']
  return [
    ...(isKnownRef(r.suggestKnown.ref) ? [] : ['suggestKnown.ref: must be a Jira key or K-dddd']),
    ...str('suggestKnown.reason', r.suggestKnown.reason, L['suggestKnown.reason']),
  ]
}

// A case with images must say what each image shows (the policy: read baseline vs test
// before classifying a screenshot mismatch); a case without images may keep visual null.
const visualErrors = (r, hasImages) => {
  if (r.visual === null) return hasImages ? ['visual: required for a case with images: { baseline, test, difference }'] : []
  if (!isObject(r.visual)) return ['visual: must be { baseline, test, difference } or null']
  return VISUAL_KEYS.flatMap((k) => {
    const value = r.visual[k]
    if (hasImages && typeof value === 'string' && value.trim() === '') return [`visual.${k}: must be a non-empty string for a case with images`]
    return str(`visual.${k}`, value, L['visual.*'])
  })
}

const stepsErrors = (steps) => {
  if (!Array.isArray(steps) || !steps.every((s) => typeof s === 'string')) return ['prose.steps: must be an array of strings']
  return [
    ...(steps.length > L['prose.steps'] ? [`prose.steps: ${steps.length} steps, max ${L['prose.steps']}`] : []),
    ...steps.flatMap((s, i) => tooLong(`prose.steps[${i}]`, s, L['prose.steps[]'])),
  ]
}

const proseShapeErrors = (r) => {
  if (!isObject(r.prose)) return ['prose: must be an object']
  return [...PROSE_LIMITS.flatMap(([k, max]) => str(`prose.${k}`, r.prose[k], max)), ...stepsErrors(r.prose.steps)]
}

/** Schema and length errors of one result (paths relative to the result); hasImages = the input lists images for the case. */
export const fieldErrors = (r, allowed, { hasImages = false } = {}) => [
  ...classErrors(r, allowed),
  ...rationaleErrors(r),
  ...productCorrectErrors(r),
  ...scriptReasonErrors(r),
  ...suggestKnownErrors(r),
  ...(typeof r.couldBeProduct === 'boolean' ? [] : ['couldBeProduct: must be a boolean']),
  ...visualErrors(r, hasImages),
  ...proseShapeErrors(r),
]
