import { extractAppObjectIds, extractDocumentIds } from './reconstruction-fingerprint.mjs'

const AUTHORING_PHRASES = Object.freeze([
  'transaction conditions',
  'filter on',
  'configuration editor',
  'advanced expression',
])
const CONSUMPTION_PHRASES = Object.freeze([
  'presentation mode',
  'submit',
  'highlight',
])
const GRID_PHRASES = Object.freeze(['grid'])
const FIELD_GROUP_PHRASES = Object.freeze([
  'field-group',
  'field group',
  'fieldgroup',
])
const STEPS_HEADING = /(?:^|\n)(?:#{1,6}\s*|\*\*|__)?steps\s+to\s+reproduce:?\*?\*?[ \t]*/i

export function detectNarrativeSplit(input = {}) {
  const corpora = narrativeCorpora(input)
  const objectIds = uniqueIds([
    ...extractDocumentIds(corpora.whole),
    ...extractAppObjectIds(corpora.whole),
  ])
  const authoring = containsAny(corpora.primary, AUTHORING_PHRASES)
  const consumption = containsAny(corpora.steps, CONSUMPTION_PHRASES)
  const grid = containsAny(corpora.primary, GRID_PHRASES)
  const fieldGroup = containsAny(corpora.steps, FIELD_GROUP_PHRASES)
  const reasons = splitReasons({
    multipleIds: objectIds.length >= 2,
    surfaceClash: authoring && consumption,
    kindClash: grid && fieldGroup,
  })
  return Object.freeze({
    split: reasons.length > 0,
    reasons: Object.freeze(reasons),
    objectIds: Object.freeze(objectIds),
    surfaces: Object.freeze({ authoring, consumption }),
    objectKinds: Object.freeze({ grid, fieldGroup }),
  })
}

function narrativeCorpora(input) {
  const derived = splitAtStepsHeading(input.description)
  const steps = nonempty(input.stepsToReproduce) ? String(input.stepsToReproduce) : derived.after
  const primary = [
    input.summary,
    input.expected,
    derived.before,
    ...(Array.isArray(input.attachmentReviewSummaries) ? input.attachmentReviewSummaries : []),
  ].map(asText).join('\n')
  const whole = [primary, steps, input.commentsText].map(asText).join('\n')
  return { primary, steps, whole }
}

function splitAtStepsHeading(description) {
  const text = asText(description)
  const match = text.match(STEPS_HEADING)
  if (!match) return { before: text, after: '' }
  const index = match.index ?? 0
  return {
    before: text.slice(0, index).trim(),
    after: text.slice(index + match[0].length).trim(),
  }
}

function splitReasons({ multipleIds, surfaceClash, kindClash }) {
  return [
    ...(multipleIds ? ['multiple-object-ids'] : []),
    ...(surfaceClash ? ['authoring-vs-consumption'] : []),
    ...(kindClash ? ['grid-vs-field-group'] : []),
  ].sort()
}

function containsAny(text, phrases) {
  return phrases.some((phrase) => containsPhrase(text, phrase))
}

function containsPhrase(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\ /g, '\\s+')
  return new RegExp(`\\b${escaped}\\b`, 'i').test(asText(text))
}

function uniqueIds(values) {
  return [...new Set(values)].sort()
}

function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function asText(value) {
  return typeof value === 'string' ? value : ''
}
