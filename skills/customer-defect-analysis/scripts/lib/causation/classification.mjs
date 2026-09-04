import {
  hasEvidenceLocator,
  hasSubstantiveEvidence,
  isSubstantiveEvidenceValue,
} from './evidence-values.mjs'

export const SCOPE_DOMAINS = Object.freeze([
  'product-code',
  'upgrade-migration',
  'environment-config',
  'unsupported-capability',
  'unresolved',
])

export const CHANGE_STATUSES = Object.freeze([
  'proven-regression',
  'suspected-regression',
  'no-regression-evidence',
  'unresolved',
])

function isCompleteState(state = {}) {
  return ['build', 'deployment', 'outcome']
    .every((field) => isSubstantiveEvidenceValue(state[field]))
    && hasSubstantiveEvidence(state.evidence)
}

function isEquivalentComparison(comparison = {}) {
  const same = ['action', 'objectDataShape', 'flagsSettings', 'successCriterion']
    .every((field) => comparison.same?.[field] === true)
  return comparison.comparedTo === 'customer-complaint-contract'
    && comparison.equivalent === true
    && isCompleteState(comparison.good)
    && isCompleteState(comparison.bad)
    && same
}

function evidencedDomains(evidence) {
  const hasUnsupportedEvidence = hasEvidenceLocator(evidence.unsupportedCapabilityEvidence)
  const hasProductEvidence = hasEvidenceLocator(evidence.expectedContractEvidence)
    || hasEvidenceLocator(evidence.supportedBehaviorEvidence)
  return [
    ...(hasUnsupportedEvidence ? ['unsupported-capability'] : []),
    ...(hasEvidenceLocator(evidence.migrationEvidence) ? ['upgrade-migration'] : []),
    ...(evidence.customerOnly === true && hasEvidenceLocator(evidence.environmentEvidence)
      ? ['environment-config']
      : []),
    ...(hasProductEvidence ? ['product-code'] : []),
  ]
}

function scopeDomain(evidence) {
  const environmentClaimed = evidence.customerOnly === true
    && hasEvidenceLocator(evidence.environmentEvidence)
  if (evidence.inhouseReproduced && environmentClaimed) return 'unresolved'
  const domains = [...new Set(evidencedDomains(evidence))]
  return domains.length === 1 ? domains[0] : 'unresolved'
}

function changeStatus(evidence) {
  if (isEquivalentComparison(evidence.goodBadComparison)) return 'proven-regression'
  if (evidence.regressionAlleged) return 'suspected-regression'
  if (scopeDomain(evidence) !== 'unresolved') return 'no-regression-evidence'
  return 'unresolved'
}

export function classifyEvidence(evidence = {}) {
  return {
    scopeDomain: scopeDomain(evidence),
    changeStatus: changeStatus(evidence),
  }
}
