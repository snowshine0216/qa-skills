import { trendsRecord } from '../../projection/fixtures/record.mjs'

export const CLERK_KEYS = Object.freeze({
  exactTest: 'BCFR-E001',
  unknown: 'BCFR-U001',
  conflict: 'BCFR-C001',
  blind: 'BCFR-B001',
  coverageAbsence: 'BCFR-N001',
})

const classifiedRca = (subtype, value, score) => ({
  outcome: 'classified',
  sourceBundleDigest: 'd'.repeat(64),
  proposed: {
    rca: {
      value,
      gist: 'Coverage missed the export filter.',
      testingGapSubtype: subtype,
      confidence: { provisionalScore: score },
    },
  },
})

const lookup = (status, planned, executed, scenarios = [], extra = {}) => {
  const { planned: plannedExtra = {}, executed: executedExtra = {}, ...rest } = extra
  return {
    evidenceStatus: status,
    planned: { status: planned, scenarios, ...plannedExtra },
    executed: { status: executed, attempts: [], ...executedExtra },
    ...rest,
  }
}

export function clerkExtraRecords() {
  return [
    trendsRecord({ key: CLERK_KEYS.exactTest, defectRelease: 'Never', statusCategory: 'done' }),
    trendsRecord({ key: CLERK_KEYS.unknown, defectRelease: 'Never', statusCategory: 'done' }),
    trendsRecord({
      key: CLERK_KEYS.conflict,
      defectRelease: 'Never',
      statusCategory: 'done',
      rcaClass: 'spec-gap',
      rcaGist: 'Spec omitted the export filter.',
      overlay: { rcaAcceptedAt: '2026-08-01T00:00:00.000Z' },
    }),
    trendsRecord({ key: CLERK_KEYS.blind, defectRelease: 'Never', statusCategory: 'done' }),
    trendsRecord({ key: CLERK_KEYS.coverageAbsence, defectRelease: 'Never', statusCategory: 'done' }),
  ]
}

export function clerkAssessment(key) {
  if (key === CLERK_KEYS.exactTest) return classifiedRca('exact-test-not-run', 'process-gap', 0.6)
  if (key === CLERK_KEYS.unknown) {
    return {
      outcome: 'insufficient_evidence',
      sourceBundleDigest: 'u'.repeat(64),
      proposed: { rca: { value: null, gist: null, testingGapSubtype: null } },
    }
  }
  if (key === CLERK_KEYS.conflict) return classifiedRca('missed-test', 'missed-test', 0.5)
  if (key === CLERK_KEYS.blind) return classifiedRca('missed-test', 'missed-test', 0.81)
  if (key === CLERK_KEYS.coverageAbsence) return classifiedRca('no-test', 'no-test', 0.4)
  return null
}

export function clerkEvidence(key) {
  if (key === CLERK_KEYS.unknown) return lookup('unknown', 'unknown', 'unknown')
  if (key === CLERK_KEYS.exactTest) {
    return lookup('supported', 'supported', 'partial', [{ id: 's1' }], {
      failedGate: 'plan-identity',
      sourceVersion: 'plan-v3',
      testedIdentity: 'tested-lib-a',
      deliveredIdentity: 'delivered-lib-a',
      nextAction: 'rerun-exact-test',
      planned: { version: 'plan-v3' },
      executed: { artifactId: 'tested-lib-a' },
      delivered: { artifactId: 'delivered-lib-a' },
    })
  }
  if (key === CLERK_KEYS.coverageAbsence) return lookup('supported', 'supported', 'unknown')
  if (key === CLERK_KEYS.conflict || key === CLERK_KEYS.blind) {
    return lookup('supported', 'supported', 'partial', [{ id: 's1' }])
  }
  return null
}

export const clerkOverlayFlags = (key) => ({ blind: key === CLERK_KEYS.blind })

export const pausedCurrent = () => ({
  snapshotId: 'snap-paused',
  reviewRevision: 0,
  refreshStatus: 'awaiting_assessment',
  fullRefreshComplete: false,
})
