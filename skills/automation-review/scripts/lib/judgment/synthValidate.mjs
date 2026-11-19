// Synth output validation (SPEC-judgment "Synthesis (L5)"). Pure. The output is
// { patternNotes: [{ letter, text, caseIds }], headline }: letters A, B, C… in order, text at most
// 400 characters, every caseId a case of this run, no angle-bracket placeholder or {{…}} token,
// headline at most 200 characters. validateSynthOutput lists every error (the repair round quotes
// them, synthRepair.mjs); synthesisOf turns any failure into status 'unavailable' with its first error. Error text goes through
// safeText, so no raw placeholder reaches the page.
import { PLACEHOLDER_PATTERN } from '../../../../../lib/qa-review/index.mjs'
import { isObject, safeText } from './resultRules.mjs'

export const SYNTH_LIMITS = Object.freeze({ note: 400, headline: 200, notes: 26 })

const BRACES = /\{\{[^{}]*\}\}|\{\{|\}\}/

const placeholderOf = (text) => PLACEHOLDER_PATTERN.exec(text)?.[0] ?? BRACES.exec(text)?.[0] ?? null

const textErrors = (path, value, max) => {
  if (typeof value !== 'string' || value.trim() === '') return [`${path}: must be a non-empty string`]
  const found = placeholderOf(value)
  return [
    ...(value.length > max ? [`${path}: ${value.length} characters, max ${max}`] : []),
    ...(found ? [`${path}: contains a placeholder "${safeText(found)}"`] : []),
  ]
}

const caseIdsErrors = (path, ids, known) => {
  if (!Array.isArray(ids) || ids.length === 0) return [`${path}: must be a non-empty array of caseIds`]
  return ids.flatMap((id, i) => (typeof id === 'string' && known.has(id) ? [] : [`${path}[${i}]: "${safeText(id)}" is not a case of this run`]))
}

const letterAt = (i) => String.fromCharCode(65 + i)

const noteErrors = (known) => (note, i) => {
  const path = `patternNotes[${i}]`
  if (!isObject(note)) return [`${path}: must be { letter, text, caseIds }`]
  return [
    ...(note.letter === letterAt(i) ? [] : [`${path}.letter: must be "${letterAt(i)}"`]),
    ...textErrors(`${path}.text`, note.text, SYNTH_LIMITS.note),
    ...caseIdsErrors(`${path}.caseIds`, note.caseIds, known),
  ]
}

const notesErrors = (notes, known) => {
  if (!Array.isArray(notes)) return ['patternNotes: must be an array']
  if (notes.length > SYNTH_LIMITS.notes) return [`patternNotes: ${notes.length} notes, max ${SYNTH_LIMITS.notes}`]
  return notes.flatMap(noteErrors(known))
}

/** @param {Set<string>} caseIds every caseId of the run @returns {{ ok, errors: string[] }} */
export const validateSynthOutput = (output, caseIds) => {
  if (!isObject(output)) return { ok: false, errors: ['output: must be an object { patternNotes, headline }'] }
  const errors = [...notesErrors(output.patternNotes, caseIds), ...textErrors('headline', output.headline, SYNTH_LIMITS.headline)]
  return { ok: errors.length === 0, errors }
}

/** The page text when synthesis failed. */
export const unavailableText = (error) => `Pattern notes unavailable (synthesis output invalid: ${safeText(error, 300)})`

const unavailable = (error) => ({ status: 'unavailable', patternNotes: [], headline: null, error })

/**
 * The synthesis result the render uses. output = the parsed output, or null with `missing` (the
 * run-relative file) or `parseError` naming why there is none.
 */
export const synthesisOf = (output, caseIds, { missing = null, parseError = null } = {}) => {
  if (output === null) return unavailable(parseError ?? `output: missing (${missing})`)
  const check = validateSynthOutput(output, caseIds)
  if (!check.ok) return unavailable(check.errors[0])
  return { status: 'ok', patternNotes: output.patternNotes.map((n) => ({ letter: n.letter, text: n.text, caseIds: [...n.caseIds] })), headline: output.headline, error: null }
}
