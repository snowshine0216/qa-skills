import { describe, expect, it } from 'vitest'
import { mapArtifactIdentity } from '../../lib/delivery/identityMap.mjs'
import { interpretContainment, readContainment } from '../../lib/investigation/containment.mjs'
import { buildCodeEvidence, enumerateCasePrInventory } from '../../lib/investigation/codeEvidence.mjs'

const PR = Object.freeze({
  host: 'github.example.com',
  owner: 'mstr-kiai',
  repo: 'web-dossier',
  number: 20507,
  url: 'https://github.com/mstr-kiai/web-dossier/pull/20507',
})

const DIFF = Object.freeze({
  additions: 2,
  deletions: 1,
  files: Object.freeze([
    Object.freeze({
      path: 'src/a.js',
      sha: 'file-sha',
      status: 'modified',
      kind: 'source',
      additions: 2,
      deletions: 1,
    }),
  ]),
  revisions: Object.freeze({
    base: 'base',
    head: 'head-sha',
    merge: 'merge-sha',
    mergedAt: '2026-09-01T00:00:00.000Z',
    state: 'MERGED',
  }),
  completeness: Object.freeze({ status: 'complete', reason: null, pagination: 'fixture' }),
})

const relation = (role, extra = {}) => Object.freeze({
  role,
  pr: Object.freeze({ host: PR.host, owner: PR.owner, repo: PR.repo, number: PR.number }),
  revision: 'head-sha',
  complaintKey: extra.complaintKey ?? 'BCIN-6936',
  evidenceIds: Object.freeze(extra.evidenceIds ?? [`sha256:${role}`]),
})

const containedFix = () => Object.freeze({
  hops: Object.freeze([
    Object.freeze({
      repo: 'mstr-kiai/web-dossier',
      kind: 'automated',
      merged: true,
      sha: '6be12ea0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    }),
  ]),
  terminal: Object.freeze({
    war: Object.freeze({ result: 'SUCCESS', warVersion: '11.6.0700.12345' }),
    image: Object.freeze({ result: 'SUCCESS', dockerTag: 'm2021-11.6.0700.12345' }),
  }),
})

describe('buildCodeEvidence', () => {
  it('typed role evidence distinguishes introducing fixing and exposing changes', () => {
    const introducing = buildCodeEvidence({
      pr: { ...PR, title: 'fix everything' },
      diff: DIFF,
      relations: [relation('introducing')],
    })
    expect(introducing.role).toEqual({
      role: 'introducing',
      status: 'supported',
      evidenceIds: ['sha256:introducing'],
      reason: null,
    })
    const fixing = buildCodeEvidence({ pr: PR, diff: DIFF, relations: [relation('fixing')] })
    const exposing = buildCodeEvidence({ pr: PR, diff: DIFF, relations: [relation('exposing')] })
    expect(fixing.role.role).toBe('fixing')
    expect(exposing.role.role).toBe('exposing')
    expect(fixing.role.status).toBe('supported')
    expect(exposing.role.status).toBe('supported')
    const untitled = buildCodeEvidence({
      pr: { ...PR, title: 'introduces BCIN-6936', mergedAt: '2026-09-01T00:00:00.000Z' },
      diff: DIFF,
      relations: [],
    })
    expect(untitled.role).toEqual({
      role: 'unknown',
      status: 'unknown',
      evidenceIds: [],
      reason: 'role-not-captured',
    })
    const conflict = buildCodeEvidence({
      pr: PR,
      diff: DIFF,
      relations: [relation('introducing'), relation('fixing')],
    })
    expect(conflict.role.status).toBe('conflict')
    expect(conflict.role.role).toBe('unknown')
    const otherPr = buildCodeEvidence({
      pr: PR,
      diff: DIFF,
      relations: [relation('fixing', { evidenceIds: ['sha256:other'] })].map(() => (
        Object.freeze({
          role: 'fixing',
          pr: Object.freeze({ host: PR.host, owner: PR.owner, repo: PR.repo, number: 1 }),
          revision: 'head-sha',
          complaintKey: 'BCIN-6936',
          evidenceIds: Object.freeze(['sha256:other']),
        })
      )),
    })
    expect(otherPr.role.role).toBe('unknown')
  })

  it('artifact inclusion does not establish customer deployment or activation', () => {
    const fixRecord = containedFix()
    const containment = readContainment(fixRecord)
    expect(containment.introduction).toMatchObject({
      status: 'unknown',
      reason: 'containment-is-not-introduction',
    })
    expect(containment.affectedArtifact).toMatchObject({
      status: 'unknown',
      reason: 'fixing-artifact-is-not-affected-artifact',
    })
    const evidence = buildCodeEvidence({
      pr: PR,
      diff: DIFF,
      relations: [relation('fixing')],
      containment,
      artifactInclusion: {
        identity: containment.artifact,
        relation: 'artifact-inclusion',
        evidenceIds: ['sha256:fix-image'],
      },
      identityMapping: mapArtifactIdentity({
        manifest: { coverage_contract_version: 3, plan_sha256: 'plan-aaa', feature_id: 'feat-1' },
        delivered: { component: 'Library', version: '25.12', digest: 'sha256:build-1' },
      }),
    })
    expect(evidence.role).toMatchObject({ role: 'fixing', status: 'supported' })
    expect(evidence.role.role).not.toBe('introducing')
    expect(evidence.artifact).toMatchObject({
      status: 'supported',
      relation: 'artifact-inclusion',
      evidenceIds: ['sha256:fix-image'],
    })
    expect(evidence.deployment).toMatchObject({
      status: 'unknown',
      reason: 'artifact-inclusion-is-not-deployment',
    })
    expect(evidence.activation).toMatchObject({
      status: 'unknown',
      reason: 'artifact-inclusion-is-not-activation',
    })
    expect(evidence.affectedArtifact).toMatchObject({
      status: 'unknown',
      reason: 'fixing-artifact-is-not-affected-artifact',
    })
    expect(evidence.identityMapping).toMatchObject({
      status: 'unknown',
      reason: 'missing-product-identity',
    })
    expect(interpretContainment(fixRecord)).toMatchObject({
      deployed: false,
      status: 'unknown',
      reason: 'containment-not-deployment',
    })
  })
})

describe('enumerateCasePrInventory', () => {
  it('Feature PR inventory records every exclusion and deduplicates shared captures', () => {
    const shared = Object.freeze({
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
      url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
    })
    const inventory = enumerateCasePrInventory({
      sourceManifest: Object.freeze({
        host: 'github.example.com',
        owner: 'mstr-kiai',
        repo: 'web-dossier',
      }),
      maxUniquePrs: 2,
      sidecarDigest: 'sha256:sidecar',
      release: '25.12',
      features: [
        { key: 'FEAT-1', prs: [{ ...shared, number: 1 }, shared] },
        { key: 'FEAT-2', prs: [shared, { ...shared, number: 2 }, { ...shared, number: 3 }] },
      ],
      caseKeysByFeature: {
        'FEAT-1': ['BCIN-6936'],
        'FEAT-2': ['BCDA-9507'],
      },
      unmappedReleases: [{ release: '25.08', reason: 'release-not-in-approved-manifest' }],
    })
    const included = inventory.rows.filter((row) => row.disposition === 'included')
    expect(included).toHaveLength(2)
    const sharedRow = included.find((row) => row.pr.number === 42)
    expect(sharedRow.pr).toMatchObject({
      host: 'github.example.com',
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
      url: 'https://github.example.com/mstr-kiai/web-dossier/pull/42',
    })
    expect(sharedRow.pr.url).not.toBe(shared.url)
    expect(sharedRow.dependentFeatureKeys).toEqual(['FEAT-1', 'FEAT-2'])
    expect(sharedRow.dependentCaseKeys).toEqual(['BCIN-6936', 'BCDA-9507'])
    expect(inventory.exclusions).toEqual(expect.arrayContaining([
      expect.objectContaining({ disposition: 'duplicate', reason: 'shared-canonical-pr', pr: expect.objectContaining({ number: 42 }) }),
      expect.objectContaining({ disposition: 'excluded', reason: 'unique-pr-ceiling', pr: expect.objectContaining({ number: 2 }) }),
      expect.objectContaining({ disposition: 'excluded', reason: 'unique-pr-ceiling', pr: expect.objectContaining({ number: 3 }) }),
      expect.objectContaining({ disposition: 'deferred', reason: 'release-not-in-approved-manifest', release: '25.08' }),
    ]))
    expect(inventory.exclusions).toHaveLength(4)
    expect(inventory.artifactCensus).toMatchObject({
      status: 'unknown',
      reason: 'manifest-not-attempted',
    })
    expect(inventory.sidecarDigest).toBe('sha256:sidecar')
    expect(inventory.release).toBe('25.12')
  })
})
