import { markdownSection } from './comment-structure.mjs'
import { validateComplaintLock } from '../intake/complaint-lock.mjs'

const PHRASES = Object.freeze([
  Object.freeze({ class: 'not-proven', pattern: /\bnot a proven regression\b/i }),
  Object.freeze({ class: 'suspected', pattern: /\bsuspected regression\b/i }),
  Object.freeze({ class: 'proven', pattern: /\bproven regression\b/i }),
])

const INTRODUCING_CLAIM = /\bintroduced by\b|\bintroducing (?:pr|commit|change)\b|https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+/i

function stripHtmlComments(text) {
  return String(text ?? '').replace(/<!--[\s\S]*?-->/g, '')
}

export function regressionPhraseForChangeStatus(changeStatus) {
  if (changeStatus === 'proven-regression') return 'proven'
  if (changeStatus === 'suspected-regression') return 'suspected'
  if (changeStatus === 'no-regression-evidence' || changeStatus === 'unresolved') return 'not-proven'
  return null
}

function investigationBody(markdown) {
  return stripHtmlComments(markdownSection(markdown, '## Investigation result').body)
}

function extractRegressionPhrase(body) {
  const match = PHRASES.find((item) => item.pattern.test(body))
  if (!match) return { class: null, unique: true }
  const remaining = body.replace(match.pattern, '')
  return {
    class: match.class,
    unique: PHRASES.every((item) => !item.pattern.test(remaining)),
  }
}

function namesIntroducingChange(body) {
  return INTRODUCING_CLAIM.test(body)
}

function hasIntroducingCandidate(ledger) {
  return (ledger?.candidateChanges ?? []).some((item) => item?.role === 'introducing')
}

export function investigationResultClaimErrors({ markdown, ledger, lock }) {
  const body = investigationBody(markdown)
  const extracted = extractRegressionPhrase(body)
  const expected = regressionPhraseForChangeStatus(ledger?.changeStatus)
  return [
    ...(!extracted.unique
      ? ['Investigation result must contain exactly one regression clarification']
      : []),
    ...(extracted.unique && extracted.class !== expected
      ? ['Investigation result regression phrase must match changeStatus']
      : []),
    ...(namesIntroducingChange(body) && !hasIntroducingCandidate(ledger)
      ? ['Investigation result cannot name an introducing change without a validated introducing candidate']
      : []),
    ...lockRestatementErrors(body, lock),
  ]
}

function lockRestatementErrors(body, lock) {
  if (lock == null || !validateComplaintLock(lock).valid) return []
  return [
    ...missingPrimaryErrors(body, lock.primary),
    ...secondaryAsDefectErrors(body, lock),
  ]
}

function missingPrimaryErrors(body, primary) {
  return [
    ['surface', primary.surface],
    ['objectKind', primary.objectKind],
    ['symptom', primary.symptom],
  ].flatMap(([field, value]) => (
    containsInsensitive(body, value)
      ? []
      : [`Investigation result first paragraph must restate lock.primary.${field}`]
  ))
}

function secondaryAsDefectErrors(body, lock) {
  if (containsInsensitive(body, lock.primary.symptom)) return []
  const treatsSecondary = (lock.secondary ?? []).some((entry) => (
    typeof entry?.symptom === 'string' && containsInsensitive(body, entry.symptom)
  ))
  return treatsSecondary
    ? ['Investigation result first paragraph cannot treat lock.secondary as the defect']
    : []
}

function containsInsensitive(haystack, needle) {
  return String(haystack).toLowerCase().includes(String(needle).toLowerCase())
}
