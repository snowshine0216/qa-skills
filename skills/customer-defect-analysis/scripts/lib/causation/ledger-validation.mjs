import { CHANGE_STATUSES, SCOPE_DOMAINS } from './classification.mjs'
import { hasEvidenceLocator, isEvidenceLocator } from './evidence-values.mjs'
import {
  CAUSAL_STATUSES,
  CLAIM_VOCABULARY,
  FAILURE_LAYERS,
  HYPOTHESIS_STATUSES,
  REQUIRED_ARRAYS,
  SCOPE_PROOF_REQUIREMENTS,
} from './ledger-contract.mjs'
import {
  canonicalHypothesisId,
  hypothesisIdCounts,
  isSubstantive,
} from './ledger-evidence.mjs'
import { validateCausalProof } from './proof-validation.mjs'

function validateVocabulary(ledger) {
  return [
    ...(!SCOPE_DOMAINS.includes(ledger.scopeDomain)
      ? [`invalid scopeDomain: ${ledger.scopeDomain ?? '<missing>'}`]
      : []),
    ...(!CHANGE_STATUSES.includes(ledger.changeStatus)
      ? [`invalid changeStatus: ${ledger.changeStatus ?? '<missing>'}`]
      : []),
    ...(!CAUSAL_STATUSES.includes(ledger.causalStatus)
      ? [`invalid causalStatus: ${ledger.causalStatus ?? '<missing>'}`]
      : []),
    ...(ledger.schemaVersion === 1 && ledger.failureLayer !== undefined && ledger.failureLayer !== 'unresolved'
      ? ['schemaVersion 1 failureLayer must be unresolved when present']
      : []),
    ...(ledger.schemaVersion === 2 && !FAILURE_LAYERS.includes(ledger.failureLayer)
      ? [`invalid failureLayer: ${ledger.failureLayer ?? '<missing>'}`]
      : []),
  ]
}

function validateArrays(ledger) {
  return REQUIRED_ARRAYS.flatMap((field) => (
    Array.isArray(ledger[field]) ? [] : [`${field} must be an array`]
  ))
}

function evidenceFields(value) {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([name, child]) => (
    name === 'failureLayerEvidence' && child && typeof child === 'object' && !Array.isArray(child)
      ? evidenceFields(child)
      : /evidence$/i.test(name) ? [child] : evidenceFields(child)
  ))
}

function layerEvidenceErrors(ledger) {
  if (ledger.schemaVersion !== 2) return []
  const evidence = ledger.failureLayerEvidence
  const has = (name) => hasEvidenceLocator(evidence?.[name])
  const layerSpecific = {
    'frontend-client': 'clientFailureEvidence',
    'backend-server': 'serverFailureEvidence',
    'cross-layer': 'crossLayerEvidence',
  }[ledger.failureLayer]
  return [
    ...(!evidence || typeof evidence !== 'object' || Array.isArray(evidence)
      ? ['schemaVersion 2 requires failureLayerEvidence']
      : []),
    ...(layerSpecific && !has('runtimeEvidence') ? ['resolved failureLayer requires runtimeEvidence locators'] : []),
    ...(layerSpecific && !has('discriminatingEvidence')
      ? ['resolved failureLayer requires discriminatingEvidence locators']
      : []),
    ...(layerSpecific && !has(layerSpecific)
      ? ['resolved failureLayer requires layer-specific evidence locators']
      : []),
  ]
}

function validateEvidenceFields(ledger) {
  const malformed = evidenceFields(ledger).some((field) => (
    !Array.isArray(field) || field.some((entry) => !isEvidenceLocator(entry))
  ))
  return malformed
    ? ['all evidence fields must be arrays of valid string evidence locators']
    : []
}

function isSafeRenderedText(value) {
  return isSubstantive(value)
    && !/[\u0000-\u001f\u007f]/.test(value)
    && !/^\s*#{1,6}(?:\s|$)/.test(value)
}

function displayedTextValues(ledger) {
  return [
    ...(ledger.observedFacts ?? []).flatMap((item) => [item?.id, item?.statement]),
    ...(ledger.hypotheses ?? []).map((item) => item?.statement),
    ...(ledger.discriminatingTests ?? []).flatMap((item) => [item?.id, item?.outcome]),
    ...(ledger.mechanismChain ?? []).flatMap((item) => [item?.stage, item?.statement]),
    ...(ledger.unknowns ?? []).map((item) => item?.statement ?? item),
  ]
}

function unknownIsQuestion(value) {
  const statement = value?.statement ?? value
  return isSafeRenderedText(statement)
    && (/^(?:whether|which|what|how|if)\b/i.test(statement.trim()) || /\?\s*$/.test(statement))
}

function isHttpUrl(value) {
  if (!isSafeRenderedText(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function validateRendererInputs(ledger) {
  return [
    ...(displayedTextValues(ledger).some((value) => !isSafeRenderedText(value))
      ? ['rendered statements and gaps must be single-line text without heading or control injection']
      : []),
    ...((ledger.unknowns ?? []).some((unknown) => !unknownIsQuestion(unknown))
      ? ['unknowns must be unresolved questions rather than affirmative claims']
      : []),
    ...((ledger.observedFacts ?? []).some((fact) => CLAIM_VOCABULARY.test(fact?.statement ?? ''))
      ? ['observed facts cannot contain causal, regression, or change-attribution claims']
      : []),
    ...((ledger.candidateChanges ?? []).some((candidate) => !isHttpUrl(candidate?.url))
      ? ['candidate URL must be an absolute http(s) URL']
      : []),
    ...(ledger.hypotheses ?? []).flatMap((hypothesis) => (
      HYPOTHESIS_STATUSES.includes(hypothesis?.status)
        ? []
        : [`invalid hypothesis status: ${hypothesis?.status ?? '<missing>'}`]
    )),
  ]
}

function observedFactExists(ledger) {
  return Array.isArray(ledger.observedFacts) && ledger.observedFacts.some((fact) => (
    isSubstantive(fact?.statement) && hasEvidenceLocator(fact?.evidence)
  ))
}

function validateResolvedScope(ledger) {
  if (ledger.scopeDomain === 'unresolved') return []
  const [proofField, proofError] = SCOPE_PROOF_REQUIREMENTS[ledger.scopeDomain] ?? []
  const observedError = ledger.scopeDomain === 'product-code'
    ? 'product-code scope requires an observed fact with a substantive statement and evidence'
    : 'resolved scope requires an observed fact with a substantive statement and evidence locator'
  return [
    ...(!proofField || !hasEvidenceLocator(ledger[proofField])
      ? [proofError ?? 'resolved scope requires domain-specific evidence locators']
      : []),
    ...(!observedFactExists(ledger) ? [observedError] : []),
  ]
}

function validateHypotheses(ledger) {
  const hypotheses = ledger.hypotheses ?? []
  const counts = hypothesisIdCounts(hypotheses)
  return [
    ...(hypotheses.some((item) => !canonicalHypothesisId(item?.id))
      ? ['hypothesis id must use canonical lowercase hyphenated grammar']
      : []),
    ...([...counts.values()].some((count) => count > 1)
      ? ['hypothesis ids must be unique']
      : []),
  ]
}

function validateDiscriminatingReferences(ledger) {
  const existingIds = new Set((ledger.hypotheses ?? [])
    .map((item) => canonicalHypothesisId(item?.id))
    .filter(Boolean))
  const invalid = (ledger.discriminatingTests ?? []).some((test) => (
    !Array.isArray(test?.hypothesisIds)
      || test.hypothesisIds.some((id) => !canonicalHypothesisId(id) || !existingIds.has(id))
  ))
  return invalid
    ? ['discriminating test hypothesisIds must reference canonical existing hypothesis ids']
    : []
}

export function validateCausationLedger(ledger) {
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) {
    return { valid: false, errors: ['causation ledger must be an object'] }
  }
  const errors = [
    ...(![1, 2].includes(ledger.schemaVersion) ? ['schemaVersion must be 1 or 2'] : []),
    ...validateVocabulary(ledger),
    ...layerEvidenceErrors(ledger),
    ...validateArrays(ledger),
    ...validateEvidenceFields(ledger),
    ...validateResolvedScope(ledger),
    ...validateHypotheses(ledger),
    ...validateDiscriminatingReferences(ledger),
    ...validateRendererInputs(ledger),
    ...validateCausalProof(ledger),
  ]
  return { valid: errors.length === 0, errors }
}
