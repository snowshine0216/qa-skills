import {
  hasEvidenceLocator,
  isSubstantiveEvidenceValue,
} from './evidence-values.mjs'

const HYPOTHESIS_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

export function isSubstantive(value) {
  return isSubstantiveEvidenceValue(value)
}

export function isSafeCausalText(value) {
  return isSubstantive(value)
    && !/[\u0000-\u001f\u007f]/.test(value)
    && !/^\s*#{1,6}(?:\s|$)/.test(value)
}

export function hasEvidence(value) {
  return hasEvidenceLocator(value)
}

export function canonicalHypothesisId(value) {
  return typeof value === 'string' && HYPOTHESIS_ID.test(value) ? value : null
}

export function hypothesisIdCounts(hypotheses = []) {
  return hypotheses.reduce((counts, hypothesis) => {
    const id = canonicalHypothesisId(hypothesis?.id)
    if (!id) return counts
    return new Map([...counts, [id, (counts.get(id) ?? 0) + 1]])
  }, new Map())
}

function evidenceIdentity(locator) {
  if (typeof locator !== 'string') return null
  if (!/^https?:\/\//i.test(locator)) {
    return locator.trim().replace(/#.*$/, '').replace(/:\d+(?:-\d+)?$/, '')
  }
  try {
    const url = new URL(locator)
    url.hash = ''
    return url.href
  } catch {
    return locator
  }
}

export function evidenceSetsAreDistinct(first = [], second = []) {
  const firstIds = new Set(first.map(evidenceIdentity).filter(Boolean))
  return second.map(evidenceIdentity).filter(Boolean).every((id) => !firstIds.has(id))
}

export function hasMechanismStage(ledger, stage) {
  return ledger.mechanismChain?.some((step) => (
    step?.stage === stage && isSubstantive(step.statement) && hasEvidence(step.evidence)
  ))
}
