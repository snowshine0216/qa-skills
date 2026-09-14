import { assessRecord } from '../../../lib/classification/assess.mjs'
import {
  createPersistedAssessment,
} from '../../../lib/classification/decisionContext.mjs'
import { trendsRecord } from '../../projection/fixtures/record.mjs'
import { adjacentCoverageLookup, matchingCitation, sourceIdentity } from './lookup.mjs'

export const FIRST_ACCEPTED = '2026-08-01T00:00:00.000Z'
export const INVALIDATED = '2026-09-01T00:00:00.000Z'
export const REACCEPTED = '2026-09-02T00:00:00.000Z'
const VERSIONS = Object.freeze({
  classifierVersion: 'classifier/v1', promptVersion: 'prompt/v1',
  rubricVersion: 'rubric/v1', policyVersion: 'policy/v1',
})

export function decisionContextFixture() {
  const lookupFor = (digest) => adjacentCoverageLookup({
    complaintKey: 'BCFR-T001',
    identity: sourceIdentity({ digest }),
  })
  const assessmentFor = (snapshotId, digest, previousAssessment = null) => {
    const lookup = lookupFor(digest)
    const identity = lookup.sources[0].identity
    return assessRecord({
      key: 'BCFR-T001',
      snapshotId,
      lookup,
      proposal: {
        deliverySurface: { values: ['Library-Report'], evidenceIds: [identity.id] },
        capability: { values: ['export'], evidenceIds: [identity.id] },
        rca: {
          value: 'missed-test',
          gist: 'Adjacent export coverage omitted a filter permutation.',
          alternatives: [],
          evidenceIds: [identity.id],
        },
        citations: [matchingCitation(identity)],
        supportedClasses: ['missed-test'],
      },
      versions: VERSIONS,
      previousAssessment,
    })
  }
  const acceptedRecord = (overrides = {}) => trendsRecord({
    key: 'BCFR-T001',
    deliverySurface: ['Library-Report'],
    capability: ['export'],
    rcaClass: 'missed-test',
    rcaGist: 'Human accepted missed-test.',
    overlay: {
      deliverySurfaceAcceptedAt: FIRST_ACCEPTED,
      capabilityAcceptedAt: FIRST_ACCEPTED, rcaAcceptedAt: FIRST_ACCEPTED,
    },
    ...overrides,
  })
  const changedPair = () => {
    const first = assessmentFor('snap-1', 'a'.repeat(64))
    const second = assessmentFor('snap-2', 'b'.repeat(64), first)
    return { first, second }
  }
  const conflictedAssessment = (record = acceptedRecord()) => {
    const { first, second } = changedPair()
    return createPersistedAssessment({
      assessment: second, previousAssessment: first, record, at: INVALIDATED,
    })
  }
  const withContext = (assessment, changes) => ({
    ...assessment,
    decisionContext: { ...assessment.decisionContext, ...changes },
  })
  const withRcaContext = (assessment, changes) => withContext(assessment, {
    fields: {
      ...assessment.decisionContext.fields,
      rca: { ...assessment.decisionContext.fields.rca, ...changes },
    },
  })
  const tamperedVariants = (assessment) => [
    { ...assessment, key: 'BCFR-T999' },
    { ...assessment, snapshotId: 'snap-other' },
    { ...assessment, sourceBundleDigest: 'c'.repeat(64) },
    withContext(assessment, { assessmentDigest: 'd'.repeat(64) }),
    withRcaContext(assessment, { acceptedValue: 'process-gap' }),
    withRcaContext(assessment, { acceptedAt: REACCEPTED }),
    withContext(assessment, { integrityDigest: 'e'.repeat(64) }),
  ]
  return {
    assessmentFor, acceptedRecord, changedPair, conflictedAssessment, tamperedVariants,
  }
}
