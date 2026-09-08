import { emptyConfidence, withProvisionalScore } from './confidence.mjs'
import { assessmentIdentityDigest, sourceBundleDigest } from './digest.mjs'
import { evaluateEvidenceGates } from './evidenceRules.mjs'
import { assertAssessmentShape } from './assessmentValidate.mjs'
import { ASSESSMENT_SCHEMA_VERSION } from './schema.mjs'

const asList = (value) => (Array.isArray(value) ? [...value] : [])

function proposalRca(proposal = {}) {
  if (proposal.rca && typeof proposal.rca === 'object' && !Array.isArray(proposal.rca)) {
    return proposal.rca
  }
  return {
    value: proposal.rcaClass ?? null,
    gist: proposal.rcaGist ?? null,
    alternatives: proposal.alternatives ?? [],
    evidenceIds: proposal.evidenceIds ?? [],
  }
}

function listField(field, confidence) {
  const source = field && typeof field === 'object' && !Array.isArray(field) ? field : { values: field }
  return {
    values: asList(source.values),
    evidenceIds: asList(source.evidenceIds),
    confidence: withProvisionalScore(source.confidence ?? emptyConfidence(), confidence.provisionalScore),
  }
}

function unknownReasons(proposal, gates) {
  if (Array.isArray(proposal?.unknownReasons)) return [...proposal.unknownReasons]
  if (gates.outcome === 'insufficient_evidence') return [...gates.reasons]
  return []
}

function rcaOutcome(gates, proposal, confidence) {
  const classified = gates.outcome === 'classified'
  const value = classified ? gates.primaryClass : null
  const gist = value ? (proposalRca(proposal).gist ?? null) : null
  return {
    value,
    gist,
    testingGapSubtype: gates.testingGapSubtype,
    alternatives: asList(proposalRca(proposal).alternatives),
    evidenceIds: asList(proposalRca(proposal).evidenceIds),
    confidence,
  }
}

export function validateAssessment(assessment) {
  assertAssessmentShape(assessment)
  return assessment
}

export function assessRecord({
  key,
  snapshotId,
  lookup,
  proposal = {},
  versions = {},
  previousAssessment = null,
} = {}) {
  const gates = evaluateEvidenceGates({
    lookup,
    proposedClass: proposalRca(proposal).value ?? null,
    citations: proposal.citations ?? [],
    supportedClasses: proposal.supportedClasses ?? [],
  })
  const confidence = withProvisionalScore(emptyConfidence(), proposal.provisionalScore)
  return validateAssessment({
    schemaVersion: ASSESSMENT_SCHEMA_VERSION,
    key,
    snapshotId,
    sourceBundleDigest: sourceBundleDigest(lookup),
    historicalCutoff: lookup?.cutoffAt ?? null,
    classifierVersion: versions.classifierVersion,
    promptVersion: versions.promptVersion,
    rubricVersion: versions.rubricVersion,
    policyVersion: versions.policyVersion,
    outcome: gates.outcome,
    proposed: {
      deliverySurface: listField(proposal.deliverySurface, confidence),
      capability: listField(proposal.capability, confidence),
      rca: rcaOutcome(gates, proposal, confidence),
    },
    retrievalCompleteness: lookup?.search?.complete ?? false,
    unknownReasons: unknownReasons(proposal, gates),
    counterevidence: asList(proposal.counterevidence),
    supersedes: previousAssessment ? assessmentIdentityDigest(previousAssessment) : null,
  })
}
