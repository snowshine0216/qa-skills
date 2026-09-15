import { describe, expect, it } from 'vitest'
import {
  resolveArtifactApplicability,
  resolveRevalidation,
} from '../../lib/delivery/artifact.mjs'

const BUILD = {
  component: 'Library',
  version: '25.12',
  digest: 'sha256:build-1',
  sourceRevision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
}

describe('resolveArtifactApplicability', () => {
  it('INT-01 v3 manifest without env_build_identity is unknown; v2 matching identity can apply', () => {
    const v3 = resolveArtifactApplicability({
      manifest: {
        coverage_contract_version: 3,
        plan_sha256: 'plan-aaa',
        feature_id: 'feat-1',
      },
      deliveredArtifact: BUILD,
    })
    expect(v3).toEqual({
      status: 'unknown',
      reason: 'missing-product-identity',
      tested: null,
      delivered: BUILD,
    })
    expect(v3).not.toHaveProperty('env_build_identity')

    const v3PlanOnly = resolveArtifactApplicability({
      manifest: {
        coverage_contract_version: 3,
        plan_sha256: 'plan-aaa',
        feature_id: 'feat-1',
      },
      deliveredArtifact: { ...BUILD, plan_sha256: 'plan-aaa' },
    })
    expect(v3PlanOnly.status).toBe('unknown')
    expect(v3PlanOnly.reason).toBe('missing-product-identity')

    const v2 = resolveArtifactApplicability({
      manifest: {
        coverage_contract_version: 2,
        env_build_identity: BUILD,
        plan_sha256: 'plan-aaa',
      },
      deliveredArtifact: BUILD,
    })
    expect(v2).toEqual({
      status: 'applicable',
      reason: null,
      tested: BUILD,
      delivered: BUILD,
    })
  })
})

describe('resolveRevalidation', () => {
  it('QNT-06 post-test relevant diff needs revalidation; equivalent backport applies; absent identity is unknown', () => {
    const unvalidated = resolveRevalidation({
      testedArtifact: BUILD,
      deliveredArtifact: { ...BUILD, digest: 'sha256:build-2' },
      testedAt: '2026-01-01T00:00:00.000Z',
      deliveredAt: '2026-01-10T00:00:00.000Z',
      relevantDiff: { relevant: true, similarPatch: true },
    })
    expect(unvalidated.status).toBe('unvalidated_change')
    expect(unvalidated.reason).toBe('relevant-post-test-diff')

    const incomplete = resolveRevalidation({
      testedArtifact: BUILD,
      deliveredArtifact: { ...BUILD, digest: 'sha256:build-2' },
      testedAt: '2026-01-01T00:00:00.000Z',
      deliveredAt: '2026-01-10T00:00:00.000Z',
      relevantDiff: { relevant: true },
      executionInventoryComplete: false,
    })
    expect(incomplete.status).toBe('unknown')
    expect(incomplete.reason).toBe('execution-inventory-incomplete')

    const backport = resolveRevalidation({
      testedArtifact: BUILD,
      deliveredArtifact: { ...BUILD, digest: 'sha256:build-2' },
      testedAt: '2026-01-01T00:00:00.000Z',
      deliveredAt: '2026-01-10T00:00:00.000Z',
      relevantDiff: { relevant: true },
      equivalence: {
        equivalent: true,
        method: 'checked-content-equivalence',
        testedDigest: BUILD.digest,
        deliveredDigest: 'sha256:build-2',
        relevantIdentities: ['Library'],
        evidenceDigest: 'c'.repeat(64),
        evidenceIds: ['eq-1'],
      },
    })
    expect(backport.status).toBe('applicable_equivalent')
    expect(backport.reason).toBe('checked-content-equivalence')

    const absent = resolveRevalidation({
      testedArtifact: null,
      deliveredArtifact: BUILD,
      relevantDiff: { relevant: true },
    })
    expect(absent.status).toBe('unknown')
    expect(absent.reason).toBe('absent-identity')
  })
})

const PROOF = {
  equivalent: true,
  method: 'checked-content-equivalence',
  testedDigest: BUILD.digest,
  deliveredDigest: 'sha256:build-2',
  relevantIdentities: ['Library'],
  evidenceDigest: 'c'.repeat(64),
  evidenceIds: ['eq-1'],
}

describe('S4.3 artifact equivalence proof', () => {
  it('bare equivalent flag cannot certify relevant artifact equivalence', () => {
    const delivered = { ...BUILD, digest: 'sha256:build-2' }
    const applicability = resolveArtifactApplicability({
      testedArtifact: BUILD,
      deliveredArtifact: delivered,
      equivalence: { equivalent: true },
    })
    const revalidation = resolveRevalidation({
      testedArtifact: BUILD,
      deliveredArtifact: delivered,
      equivalence: { equivalent: true },
    })
    expect(applicability.status).toBe('unknown')
    expect(applicability.reason).toBe('equivalence-proof-missing')
    expect(revalidation.status).toBe('unknown')
    expect(revalidation.reason).toBe('equivalence-proof-missing')

    const proved = resolveArtifactApplicability({
      testedArtifact: BUILD,
      deliveredArtifact: delivered,
      equivalence: PROOF,
    })
    const provedRevalidation = resolveRevalidation({
      testedArtifact: BUILD,
      deliveredArtifact: delivered,
      equivalence: PROOF,
    })
    expect(proved.status).toBe('applicable_equivalent')
    expect(provedRevalidation.status).toBe('applicable_equivalent')
  })
})
