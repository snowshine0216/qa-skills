import { digestOf } from '../delivery/digest.mjs'
import { buildSourceObservation } from './observations.mjs'
import { FINDINGS_ENVELOPE_VERSION } from './schema.mjs'

const COLLECTIONS = Object.freeze(['sourceObservations', 'associations', 'caseMechanisms'])
const READINESS_STATUSES = new Set(['captured', 'not-collected', 'legacy-metadata-missing'])
const object = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const copyArray = (value) => Array.isArray(value) ? [...value] : []
const observationNumber = (produced, name) => produced.status === 'unavailable'
  ? null
  : (produced[name] ?? null)

function sourceDigestsOf(rows) {
  return [...new Set(rows.flatMap((row) => copyArray(row?.sourceDigests)))].toSorted()
}

function readiness(status, reason, sourceDigests = []) {
  return { status, reason, sourceDigests: [...sourceDigests] }
}

function observationScope(produced) {
  const declared = object(produced.scope) ? { ...produced.scope } : { label: produced.scope ?? null }
  const reportBuild = declared.reportBuild ?? declared.reportBuildState ?? 'all'
  const origin = declared.origin ?? 'declared'
  const population = produced.populationRef == null
    ? { populationIds: copyArray(produced.populationIds) }
    : { populationRef: produced.populationRef }
  return {
    ...declared,
    kind: declared.kind ?? 'declared',
    reportBuild,
    origin,
    bucketDefinition: declared.bucketDefinition ?? null,
    ...population,
  }
}

function sourceObservationOf(input) {
  if (input == null || input.status === 'no-input') return null
  const produced = buildSourceObservation(input)
  const scope = observationScope(produced)
  const id = `source-observation:${scope.reportBuild}:${scope.origin}`
  return {
    id,
    findingId: `source-observation:${id}`,
    claimKind: 'source-observation',
    status: produced.status,
    reason: produced.reason,
    scope,
    contributorIds: copyArray(produced.contributorIds),
    unknownIds: copyArray(produced.unknownIds),
    supportedCount: observationNumber(produced, 'supportedCount'),
    unknownCount: observationNumber(produced, 'unknownCount'),
    knownOrigin: observationNumber(produced, 'knownOrigin'),
    reviewed: observationNumber(produced, 'reviewed'),
    total: observationNumber(produced, 'total'),
    sourceDigests: copyArray(produced.sourceDigests),
    supportingEvidence: copyArray(produced.supportingEvidence),
    contradictingEvidence: copyArray(produced.contradictingEvidence),
    limitations: copyArray(produced.limitations),
    nextCheck: produced.nextCheck ?? null,
  }
}

function findingTarget(row, sourceKey) {
  if (row.scopeDigest != null) return row.scopeDigest
  if (row.familyId != null) return row.familyId
  if (row.id != null) return row.id
  return digestOf({ sourceKey, table: row.table ?? null, hypothesisId: row.hypothesisId ?? null })
}

function associationOf(row, sourceKey) {
  const claimKind = 'association'
  const scopeDigest = row.scopeDigest ?? findingTarget(row, sourceKey)
  return {
    ...row,
    claimKind,
    scopeDigest,
    findingId: `${claimKind}:${scopeDigest}`,
  }
}

function associationEntries(value, prefix) {
  if (Array.isArray(value)) return value.filter(object).map((row, index) => [`${prefix}:${index}`, row])
  if (!object(value)) return []
  if (object(value.table) || value.claimKind === 'association') return [[prefix, value]]
  return Object.entries(value)
    .filter(([, row]) => object(row) && (object(row.table) || row.claimKind === 'association'))
    .map(([key, row]) => [`${prefix}:${key}`, row])
}

function associationsOf(findings, hypothesisTables) {
  return [
    ...associationEntries(findings, 'findings'),
    ...associationEntries(hypothesisTables, 'hypothesis-tables'),
  ].map(([key, row]) => associationOf(row, key))
}

function caseMechanismOf(row) {
  const claimKind = row.claimKind ?? 'association'
  const target = findingTarget(row, 'case-mechanism')
  return { ...row, claimKind, findingId: `${claimKind}:${target}` }
}

function mechanismsOf(value) {
  return Array.isArray(value) ? value.filter(object).map(caseMechanismOf) : []
}

function collectionReadiness(rows, reason) {
  return rows.length > 0
    ? readiness('captured', null, sourceDigestsOf(rows))
    : readiness('not-collected', reason)
}

export function buildFindingsEnvelope(input = {}) {
  const observation = sourceObservationOf(input.sourceObservation)
  const sourceObservations = observation == null ? [] : [observation]
  const associations = associationsOf(input.findings, input.hypothesisTables)
  const caseMechanisms = mechanismsOf(input.classifiedMechanisms)
  return {
    schemaVersion: FINDINGS_ENVELOPE_VERSION,
    readiness: {
      sourceObservations: collectionReadiness(sourceObservations, 'no-input'),
      associations: collectionReadiness(associations, 'no-contrast-input'),
      caseMechanisms: collectionReadiness(caseMechanisms, 'no-classified-mechanisms'),
    },
    sourceObservations,
    associations,
    caseMechanisms,
  }
}

function legacyReadiness(sourceDigests) {
  const state = readiness('legacy-metadata-missing', 'legacy-completeness-unknown', sourceDigests)
  return Object.fromEntries(COLLECTIONS.map((name) => [name, { ...state, sourceDigests: [...sourceDigests] }]))
}

export function adaptLegacyFindings(artifact = {}) {
  if (artifact?.schemaVersion === FINDINGS_ENVELOPE_VERSION) return artifact
  const isNotCollected = artifact?.availability === 'not-collected'
  const associations = isNotCollected ? [] : associationsOf(artifact, null)
  const sourceDigests = copyArray(artifact?.digests)
  return {
    schemaVersion: FINDINGS_ENVELOPE_VERSION,
    readiness: legacyReadiness(sourceDigests),
    sourceObservations: [],
    associations,
    caseMechanisms: [],
    legacy: {
      adaptedFrom: isNotCollected ? 'not-collected' : 'contrast-object',
      completeness: 'unknown',
    },
  }
}

function duplicateErrors(name, rows) {
  const ids = rows.map((row) => row?.findingId).filter((id) => typeof id === 'string')
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))]
  return duplicates.map((id) => `duplicate-finding-id:${name}:${id}`)
}

function readinessErrors(value) {
  if (!object(value)) return ['invalid-readiness']
  return COLLECTIONS.flatMap((name) => {
    const state = value[name]
    if (!object(state)) return [`invalid-readiness:${name}`]
    return [
      ...(READINESS_STATUSES.has(state.status) ? [] : [`invalid-readiness-status:${name}`]),
      ...(Array.isArray(state.sourceDigests) ? [] : [`non-array-source-digests:${name}`]),
    ]
  })
}

export function validateFindingsEnvelope(envelope) {
  if (!object(envelope)) return { valid: false, errors: ['findings-envelope-not-object'] }
  const collectionErrors = COLLECTIONS.flatMap((name) => {
    const rows = envelope[name]
    if (!Array.isArray(rows)) return [`non-array-collection:${name}`]
    return duplicateErrors(name, rows)
  })
  const errors = [
    ...(envelope.schemaVersion === FINDINGS_ENVELOPE_VERSION
      ? [] : [`unsupported-schema-version:${envelope.schemaVersion ?? 'missing'}`]),
    ...readinessErrors(envelope.readiness),
    ...collectionErrors,
  ]
  return { valid: errors.length === 0, errors }
}

export function validateFindingsArtifact(artifact) {
  const envelope = object(artifact) && artifact.schemaVersion == null
    ? adaptLegacyFindings(artifact)
    : artifact
  return validateFindingsEnvelope(envelope)
}
