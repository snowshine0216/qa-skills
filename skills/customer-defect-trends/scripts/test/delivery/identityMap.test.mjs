import { describe, expect, it } from 'vitest'
import {
  mapArtifactIdentity,
  mapFindingAliases,
} from '../../lib/delivery/identityMap.mjs'

const BUILD = Object.freeze({
  component: 'Library',
  version: '25.12',
  digest: 'sha256:build-1',
  sourceRevision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
})

const finding = (id, extra = {}) => Object.freeze({
  id,
  channel: extra.channel ?? 'test',
  aliases: Object.freeze(extra.aliases ?? []),
})

const snapshotOf = (value) => JSON.parse(JSON.stringify(value))

describe('mapFindingAliases', () => {
  it('merges supported alias pairs and keeps unresolved pairs separate without mutating findings', () => {
    const findings = Object.freeze([
      finding('TEST-1', { aliases: ['QA-1'] }),
      finding('QA-1', { aliases: ['TEST-1'] }),
      finding('U-TEST', { channel: 'test', aliases: ['U-CUST'] }),
      finding('U-CUST', { channel: 'customer', aliases: ['U-TEST'] }),
      finding('SOLO'),
    ])
    const aliasPairs = Object.freeze([
      Object.freeze({ left: 'TEST-1', right: 'QA-1', evidence: 'supported' }),
      Object.freeze({ left: 'U-TEST', right: 'U-CUST', evidence: 'unresolved' }),
    ])
    const before = snapshotOf(findings)
    const mapped = mapFindingAliases({ findings, aliasPairs })
    expect(mapped.groups).toEqual([
      { ids: ['QA-1', 'TEST-1'], status: 'supported' },
      { ids: ['SOLO'], status: 'unmapped' },
      { ids: ['U-CUST'], status: 'unresolved' },
      { ids: ['U-TEST'], status: 'unresolved' },
    ])
    expect(findings).toEqual(before)
    expect(findings[0].aliases).toEqual(['QA-1'])
  })
})

const PROOF_DIGEST = 'c'.repeat(64)
const DELIVERED = Object.freeze({ ...BUILD, digest: 'sha256:build-2' })
const EQUIVALENCE_PROOF = Object.freeze({
  equivalent: true,
  method: 'checked-content-equivalence',
  testedDigest: BUILD.digest,
  deliveredDigest: DELIVERED.digest,
  relevantIdentities: Object.freeze(['Library']),
  evidenceDigest: PROOF_DIGEST,
  evidenceIds: Object.freeze(['eq-1']),
})

describe('mapArtifactIdentity', () => {
  it('wraps resolveArtifactApplicability and retains documented equivalence evidenceDigest', () => {
    expect(mapArtifactIdentity({ tested: BUILD, delivered: BUILD }).status).toBe('applicable')

    const equivalent = mapArtifactIdentity({
      tested: BUILD,
      delivered: DELIVERED,
      equivalence: EQUIVALENCE_PROOF,
    })
    expect(equivalent.status).toBe('applicable_equivalent')
    expect(equivalent.evidenceDigest).toBe(PROOF_DIGEST)

    const incomplete = mapArtifactIdentity({
      tested: BUILD,
      delivered: DELIVERED,
      equivalence: Object.freeze({
        equivalent: true,
        kind: 'backport',
        evidenceDigest: 'sha256:eq-1',
      }),
    })
    expect(incomplete.status).toBe('unknown')
    expect(incomplete.reason).toBe('equivalence-proof-missing')

    const similar = mapArtifactIdentity({
      tested: BUILD,
      delivered: DELIVERED,
      equivalence: Object.freeze({ similarPatch: true }),
    })
    expect(similar.status).toBe('unknown')
    expect(similar.reason).toBe('equivalence-proof-missing')
    expect(similar.status).not.toBe('artifact_gap')
    expect(similar.status).not.toBe('applicable')
    expect(similar.status).not.toBe('applicable_equivalent')
  })
})
