import { CANDIDATE_ROLES } from './ledger-contract.mjs'
import { qualifiesControlledProof } from './control-validation.mjs'
import {
  canonicalHypothesisId,
  evidenceSetsAreDistinct,
  hasEvidence,
  hasMechanismStage,
  hypothesisIdCounts,
  isSubstantive,
} from './ledger-evidence.mjs'

function validateEquivalence(ledger) {
  if (ledger.changeStatus !== 'proven-regression') return []
  const matrix = ledger.equivalenceMatrix ?? {}
  const completeStates = ['good', 'bad'].every((side) => {
    const state = matrix[side] ?? {}
    return ['build', 'deployment', 'outcome'].every((field) => isSubstantive(state[field]))
      && hasEvidence(state.evidence)
  })
  const equivalent = ['action', 'objectDataShape', 'flagsSettings', 'successCriterion']
    .every((field) => matrix.same?.[field] === true)
  const evidenceIsDistinct = evidenceSetsAreDistinct(matrix.good?.evidence, matrix.bad?.evidence)
  const comparedToContract = matrix.comparedTo === 'customer-complaint-contract'
  return [
    ...(!completeStates ? ['proven-regression requires exact good/bad build, deployment, outcome, and evidence'] : []),
    ...(!equivalent ? ['proven-regression requires equivalent good/bad action, object/data shape, flags/settings, and success criterion'] : []),
    ...(!evidenceIsDistinct ? ['proven-regression requires distinct good and bad evidence artifacts'] : []),
    ...(!comparedToContract ? ['proven-regression requires equivalenceMatrix.comparedTo customer-complaint-contract'] : []),
  ]
}

function establishedHypotheses(ledger) {
  const idCounts = hypothesisIdCounts(ledger.hypotheses)
  const hasValidId = (item) => idCounts.get(canonicalHypothesisId(item?.id)) === 1
  const evidenced = (status) => new Set((ledger.hypotheses ?? [])
    .filter((item) => hasValidId(item) && item.status === status && hasEvidence(item.evidence))
    .map((item) => item.id))
  return { falsifiedIds: evidenced('falsified'), supportedIds: evidenced('supported') }
}

function hasDiscriminatingTest(ledger, { falsifiedIds, supportedIds }, requireControls = true) {
  return ledger.discriminatingTests?.some((item) => {
    const ids = (item?.hypothesisIds ?? []).map(canonicalHypothesisId).filter(Boolean)
    const linksAlternatives = ids.some((supportedId) => (
      supportedIds.has(supportedId)
        && ids.some((falsifiedId) => falsifiedId !== supportedId && falsifiedIds.has(falsifiedId))
    ))
    return linksAlternatives
      && isSubstantive(item.outcome)
      && hasEvidence(item.evidence)
      && (!requireControls || qualifiesControlledProof(item))
  })
}

function hypothesisEvidence(ledger, status) {
  return (ledger.hypotheses ?? [])
    .filter((item) => item.status === status)
    .flatMap((item) => item.evidence ?? [])
}

function validateEstablishedCause(ledger) {
  if (ledger.causalStatus !== 'established') return []
  const hypotheses = establishedHypotheses(ledger)
  const distinctEvidence = evidenceSetsAreDistinct(
    hypothesisEvidence(ledger, 'supported'),
    hypothesisEvidence(ledger, 'falsified'),
  )
  const hasLinkedTest = hasDiscriminatingTest(ledger, hypotheses, false)
  return [
    ...(hypotheses.supportedIds.size === 0
      ? ['established root cause requires a supported hypothesis with evidence']
      : []),
    ...(!hasLinkedTest
      ? ['established root cause requires a discriminating test linking distinct valid supported and falsified hypotheses']
      : []),
    ...(hasLinkedTest && !hasDiscriminatingTest(ledger, hypotheses)
      ? ['established root cause requires one fully qualifying controlled-comparison or observational-trace; supply real control evidence or deliberately reassess causalStatus']
      : []),
    ...(!distinctEvidence
      ? ['established root cause requires distinct supported and falsified evidence artifacts']
      : []),
    ...(!hasMechanismStage(ledger, 'trigger')
      ? ['established root cause requires a trigger mechanism step']
      : []),
    ...(!hasMechanismStage(ledger, 'guard-business-logic')
      ? ['established root cause requires a guard/business-logic mechanism step']
      : []),
    ...(!hasMechanismStage(ledger, 'persistence-output-consumer')
      ? ['established root cause requires a persistence/output-consumer mechanism step']
      : []),
  ]
}

function validateProximalMechanism(ledger) {
  if (ledger.causalStatus !== 'proximal-mechanism') return []
  return [
    ...(!hasMechanismStage(ledger, 'trigger')
      ? ['proximal mechanism requires an evidenced trigger mechanism step']
      : []),
    ...(!hasMechanismStage(ledger, 'guard-business-logic')
      ? ['proximal mechanism requires an evidenced guard/business-logic mechanism step']
      : []),
  ]
}

function isStrictIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
}

function validateIntroducingCandidate(candidate) {
  if (candidate?.role !== 'introducing') return []
  return [
    ...(!isSubstantive(candidate.url) ? ['introducing candidate requires a URL'] : []),
    ...(!isStrictIsoDate(candidate.mergeDate) ? ['introducing candidate requires mergeDate in strict YYYY-MM-DD format'] : []),
    ...(candidate.withinFirstBadWindow !== true ? ['introducing candidate requires temporal evidence inside the first-bad window'] : []),
    ...(!hasEvidence(candidate.firstBadWindowEvidence) ? ['introducing candidate requires first-bad-window evidence'] : []),
    ...(!hasEvidence(candidate.parentDiffEvidence) ? ['introducing candidate requires parent diff evidence'] : []),
    ...(!hasEvidence(candidate.deployedEvidence) ? ['introducing candidate requires deployment evidence'] : []),
    ...(!hasEvidence(candidate.mechanismEvidence) ? ['introducing candidate requires mechanism evidence'] : []),
    ...(!hasEvidence(candidate.propagationEvidence) ? ['introducing candidate requires end-to-end propagation evidence'] : []),
    ...(!hasEvidence(candidate.counterfactualEvidence) ? ['introducing candidate requires counterfactual/differential evidence'] : []),
  ]
}

function validateCandidates(ledger) {
  return (ledger.candidateChanges ?? []).flatMap((candidate) => [
    ...(!CANDIDATE_ROLES.includes(candidate?.role)
      ? [`invalid candidate role: ${candidate?.role ?? '<missing>'}`]
      : []),
    ...(candidate?.role === 'introducing' && ledger.changeStatus !== 'proven-regression'
      ? ['introducing candidate requires changeStatus proven-regression']
      : []),
    ...(candidate?.role === 'introducing' && ledger.causalStatus !== 'established'
      ? ['introducing candidate requires causalStatus established']
      : []),
    ...validateIntroducingCandidate(candidate),
  ])
}

export function validateCausalProof(ledger) {
  return [
    ...validateEquivalence(ledger),
    ...validateProximalMechanism(ledger),
    ...validateEstablishedCause(ledger),
    ...validateCandidates(ledger),
  ]
}
