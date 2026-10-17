import { commentFormat } from './format-adapter.mjs'
import { inlineClaimText } from './inline-claim-text.mjs'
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
  const view = commentFormat(markdown)
  const body = stripHtmlComments(view.format === 'compact'
    ? [view.summary, view.body('code'), view.body('assessment')].join('\n')
    : markdownSection(markdown, '## Investigation result').body)
  return view.format === 'compact' ? inlineClaimText(body) : body
}

function extractRegressionPhrase(body) {
  const classes = [...body.matchAll(/\b(not a proven regression|suspected regression|proven regression)\b/gi)]
    .map(([phrase]) => PHRASES.find((item) => item.pattern.test(phrase)).class)
  return { class: classes[0] ?? null, unique: new Set(classes).size <= 1 }
}

function namesIntroducingChange(body) {
  return INTRODUCING_CLAIM.test(body)
}

function hasIntroducingCandidate(ledger) {
  return (ledger?.candidateChanges ?? []).some((item) => item?.role === 'introducing')
}

export function investigationResultClaimErrors({ markdown, ledger, lock }) {
  const body = investigationBody(markdown)
  const compact = commentFormat(markdown).format === 'compact'
  const extracted = extractRegressionPhrase(compact ? body : body.replace(/[*_]/g, ''))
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
    ...(compact
      ? [...establishedClaimErrors(body, ledger), ...compactIntroducingErrors(body, ledger)] : lockRestatementErrors(body, lock)),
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

function establishedClaimErrors(body, ledger) {
  const affirmative = body.replace(/\b(?:not|never|no)\s+(?:yet\s+)?(?:a |an )?(?:established|proven|confirmed) (?:root )?caus(?:e|ation)\b/gi, '')
    .replace(/\b(?:root )?caus(?:e|ation) (?:is|was|has been) (?:not|never) (?:yet )?(?:established|proven|confirmed)\b/gi, '')
    .replace(/\b(?:root )?caus(?:e|ation) (?:is|was|has been) (?:still )?(?:unknown|unverified|under investigation)\b/gi, '')
    .replace(/\bno (?:root )?caus(?:e|ation) (?:is|was|has been) (?:established|proven|confirmed)\b/gi, '')
  const established = /\b(?:root cause (?:is|was)|(?:root )?caus(?:e|ation) (?:is |was |has been )?(?:established|proven|confirmed)|(?:established|proven|confirmed) (?:root )?caus(?:e|ation))\b/i
  return ledger?.causalStatus !== 'established' && established.test(affirmative)
    ? ['compact established-cause claims require a validated established causalStatus'] : []
}

function compactIntroducingErrors(body, ledger) {
  if (!namesIntroducingChange(body) || !hasIntroducingCandidate(ledger)) return []
  const urls = [...body.matchAll(/https?:\/\/[^\s<>`"'\[\])]+/gi)].map(([url]) => url.replace(/[.,;:]+$/, ''))
    .filter((url) => /\/(?:pull|pr)\/\d+|\/commit\/[a-f\d]+/i.test(url))
  const candidates = ledger.candidateChanges.filter((candidate) => candidate.role === 'introducing')
  const namedNumbers = [...body.matchAll(/(?:introduced by|introducing)\s+(?:PR|pull request|change)?\s*#?(\d+)/gi)]
    .map(([, number]) => number)
  const namedCommits = [...body.matchAll(/\b(?:introduced by|introducing)\s+commit\s+[*_`]*([a-f\d]+)\b/gi)]
    .map(([, hash]) => hash.toLowerCase())
  const introducingHashes = candidates.flatMap((candidate) => {
    const hash = candidate.url?.match(/\/commit\/([a-f\d]+)\/?$/i)?.[1]
    return hash ? [hash.toLowerCase()] : []
  })
  const mismatch = urls.some((url) => !candidates.some((candidate) => candidate.url === url))
    || namedNumbers.some((number) => !candidates.some((candidate) => candidate.url?.endsWith(`/${number}`)))
    || namedCommits.some((hash) => !introducingHashes.includes(hash))
  return mismatch ? ['compact introducing claims must match a validated introducing candidate'] : []
}
