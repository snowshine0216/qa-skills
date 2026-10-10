import { issueIdentityOf, isEnhancement } from './issue-identity.mjs'

const ARTIFACT_ONLY = 'artifact-only'
const REPRODUCE_AND_DIAGNOSE = 'reproduce-and-diagnose'

export function decideIntakeMode({ signals, issue }) {
  const { invalidEvidence, invalidShapes, normalizedSignals } = normalizeSignals(signals)
  if (invalidShapes.length > 0) throw new Error(`intake evidence is invalid:\n- ${invalidShapes.join('\n- ')}`)
  const issueIdentity = issueIdentityOf(issue)
  if (isEnhancement(issueIdentity)) return {
    mode: ARTIFACT_ONLY, issueIdentity, evidence: normalizedSignals,
    rationale: 'Customer enhancement Story requires artifact review; technical defect RCA is not started.',
    ambiguity: invalidEvidence,
  }
  const skipsInHouse = hasEvidence(normalizedSignals.configuration) || hasEvidence(normalizedSignals.mobile)
  return {
    ...(issueIdentity ? { issueIdentity } : {}),
    mode: skipsInHouse ? ARTIFACT_ONLY : REPRODUCE_AND_DIAGNOSE,
    evidence: normalizedSignals,
    rationale: rationaleFor(skipsInHouse),
    ambiguity: [...invalidEvidence, ...ambiguitiesFor(normalizedSignals, skipsInHouse)],
  }
}

export function validateCapturedEvidenceLocators({ signals }) {
  const { invalidEvidence, invalidShapes } = normalizeSignals(signals)
  const errors = [...invalidShapes, ...invalidEvidence]
  return { valid: errors.length === 0, errors }
}

function normalizeSignals(signals) {
  if (!isRecord(signals)) {
    return { normalizedSignals: {}, invalidEvidence: [], invalidShapes: ['signals must be an object keyed by evidence type'] }
  }
  const entries = Object.entries(signals)
  return entries.reduce((result, [name, evidence]) => {
    if (!Array.isArray(evidence)) {
      return {
        ...result,
        invalidShapes: [...result.invalidShapes, `${name} evidence must be an array of captured locators`],
      }
    }
    const values = evidence
    const valid = values.filter(isCapturedLocator)
    const invalid = values
      .filter((value) => !isCapturedLocator(value))
      .map((value) => `${name} evidence contains ${invalidEvidenceReason(value)}`)
    return {
      normalizedSignals: { ...result.normalizedSignals, [name]: valid },
      invalidEvidence: [...result.invalidEvidence, ...invalid],
      invalidShapes: result.invalidShapes,
    }
  }, { normalizedSignals: {}, invalidEvidence: [], invalidShapes: [] })
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function rationaleFor(skipsInHouse) {
  return skipsInHouse
    ? 'Configuration or mobile evidence is present, so in-house reproduction is skipped and artifacts are analyzed.'
    : 'No configuration or mobile evidence is present, so in-house reproduction and diagnosis are required.'
}

function ambiguitiesFor(signals, skipsInHouse) {
  if (!skipsInHouse || !hasEvidence(signals.web)) return []
  return ['configuration/mobile evidence conflicts with ordinary web reproduction evidence']
}

function hasEvidence(evidence) {
  return Array.isArray(evidence) && evidence.length > 0
}

function isCapturedLocator(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false
  const segments = value.split('/')
  return ['ticket', 'analysis', 'customer-env', 'inhouse'].includes(segments[0])
    && segments.length > 1
    && segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    && !/[\0-\x1f\\]/.test(value)
}

function invalidEvidenceReason(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return 'blank locator'
  if (/^(?:unknown|tbd|n\/a|none|null)$/i.test(value.trim())) return 'placeholder'
  if (isAbsoluteOrUrl(value)) return value.startsWith('/') ? 'absolute locator' : 'URL-only locator'
  if (value.split('/').includes('..') || value.split('/').includes('.')) return 'traversal locator'
  return 'uncaptured prose'
}

function isAbsoluteOrUrl(value) {
  return value.startsWith('/') || /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
}
