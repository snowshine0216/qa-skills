import { describe, expect, it } from 'vitest'
import { buildCodeEvidence } from '../../lib/investigation/codeEvidence.mjs'
import { readContainment } from '../../lib/investigation/containment.mjs'
import { buildComplaintContext } from '../../lib/evidence/complaint.mjs'

const PR = Object.freeze({
  host: 'github.example.com',
  owner: 'mstr-kiai',
  repo: 'web-dossier',
  number: 20507,
  url: 'https://github.com/mstr-kiai/web-dossier/pull/20507',
})

const DIGEST = 'a'.repeat(64)
const PLAN = 'http://127.0.0.1:4173/view?key=BCIN-1'

const comment = (id, body) => Object.freeze({ id: String(id), body })

const commentsOf = (items, extra = {}) => Object.freeze({
  items: Object.freeze(items),
  complete: extra.complete ?? true,
  truncated: extra.truncated ?? false,
  pageCount: extra.pageCount ?? 2,
  total: extra.total ?? items.length,
})

const record = (key, extra = {}) => Object.freeze({
  key,
  reportBuild: extra.reportBuild ?? 'MicroStrategy ONE December 2025',
  project: key.split('-')[0],
})

const issueOf = (key, extra = {}) => Object.freeze({
  key,
  fields: Object.freeze({
    summary: extra.summary ?? `${key} customer visible failure`,
    description: extra.description ?? extra.observed ?? 'observed: dossier blank',
    featureKey: extra.featureKey ?? 'BCIN-9999',
    configuration: extra.configuration,
    surface: extra.surface,
    ...extra.fields,
  }),
})

const lineageOf = (key, source) => Object.freeze({
  key,
  source: Object.freeze(source),
  decision: 'accepted',
})

describe('complaint context', () => {
  it('complaint context preserves non Feature source and complete comment provenance', () => {
    const items = [
      ...Array.from({ length: 100 }, (_, index) => comment(index + 1, `noise ${index + 1}`)),
      comment(101, `historical plan ${PLAN}`),
    ]
    const complaint = buildComplaintContext({
      record: record('BCDA-9507'),
      issue: issueOf('BCDA-9507', {
        observed: 'observed: iframe never paints the selected dossier',
        featureKey: 'BCIN-9999',
      }),
      comments: commentsOf(items, { complete: true, pageCount: 2, total: 101 }),
      lineage: lineageOf('BCDA-9507', { kind: 'defect', id: 'DE332316', release: '25.08' }),
      sourceRefs: Object.freeze({ sourceDigest: DIGEST }),
    })
    expect(complaint.schemaVersion).toBe('customer-defect-trends-complaint/v1')
    expect(complaint.key).toBe('BCDA-9507')
    expect(complaint.key).not.toBe('DE332316')
    expect(complaint.sourceKind).toBe('defect')
    expect(complaint.sourceKind).not.toBe('feature')
    expect(complaint.sourceId).toBe('DE332316')
    expect(complaint.sourceRelease).toBe('25.08')
    expect(complaint.reportBuild).toBe('MicroStrategy ONE December 2025')
    expect(complaint.sourceRelease).not.toBe(complaint.reportBuild)
    expect(complaint.planLinks).toEqual([
      expect.objectContaining({ href: PLAN, provenance: expect.objectContaining({ commentId: '101' }) }),
    ])
    expect(complaint.provenance.comments).toMatchObject({
      complete: true, truncated: false, pageCount: 2, itemCount: 101,
    })
    expect(complaint.provenance.sourceKind).toMatchObject({
      sourceDigest: DIGEST, locator: expect.stringMatching(/lineage|source/),
    })
    expect(complaint.behaviorContract.observed).toMatch(/iframe never paints/)
  })

  it('PR link alone leaves artifact applicability unresolved', () => {
    const complaint = buildComplaintContext({
      record: record('BCIN-6936'),
      issue: issueOf('BCIN-6936', { observed: 'observed: filter chip does not apply' }),
      comments: commentsOf([
        comment(1, `candidate change ${PR.url}`),
      ], { complete: true, pageCount: 1, total: 1 }),
      lineage: lineageOf('BCIN-6936', { kind: 'feature', id: 'BCIN-9122', release: '25.12' }),
      sourceRefs: Object.freeze({ prs: [PR], sourceDigest: DIGEST }),
    })
    expect(complaint.planLinks ?? []).not.toEqual(undefined)
    expect(complaint.affectedArtifact).toBeNull()
    expect(complaint.provenance.affectedArtifact).toMatchObject({
      reason: 'pr-link-is-not-affected-artifact',
    })
    expect(complaint.surface ?? null)
    expect(complaint.configuration).toBeNull()
    const fields = complaint.discovery?.resultingFields ?? complaint.resultingFields ?? []
    expect(fields).not.toContain('affectedArtifact')
    expect(fields).not.toContain('causalProof')
  })

  it('fix record is not automatically introducing code', () => {
    const fixRecord = Object.freeze({
      hops: Object.freeze([
        Object.freeze({
          repo: 'mstr-kiai/web-dossier', kind: 'automated', merged: true,
          sha: '6be12ea0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        }),
      ]),
      terminal: Object.freeze({
        war: Object.freeze({ result: 'SUCCESS', warVersion: '11.6.0700.12345' }),
        image: Object.freeze({ result: 'SUCCESS', dockerTag: 'm2021-11.6.0700.12345' }),
      }),
    })
    const containment = readContainment(fixRecord)
    const evidence = buildCodeEvidence({
      pr: PR,
      diff: Object.freeze({
        files: Object.freeze([]),
        revisions: Object.freeze({ head: 'head-sha' }),
        measurementKind: 'captured-pr-sum',
      }),
      relations: Object.freeze([
        Object.freeze({
          role: 'fixing',
          pr: Object.freeze({ host: PR.host, owner: PR.owner, repo: PR.repo, number: PR.number }),
          revision: 'head-sha',
          evidenceIds: Object.freeze(['sha256:fix']),
        }),
      ]),
      containment,
    })
    const complaint = buildComplaintContext({
      record: record('BCIN-6936'),
      issue: issueOf('BCIN-6936', { observed: 'observed: export csv truncates' }),
      comments: commentsOf([comment(1, 'fix landed')], { complete: true, pageCount: 1, total: 1 }),
      lineage: lineageOf('BCIN-6936', { kind: 'other', id: 'NDE-iframe', release: '26.02' }),
      sourceRefs: Object.freeze({ fixRecord, containment, sourceDigest: DIGEST }),
    })
    expect(complaint.sourceKind).toBe('other')
    expect(complaint.sourceKind).not.toBe('feature')
    expect(containment.introduction).toMatchObject({
      status: 'unknown', reason: 'containment-is-not-introduction',
    })
    expect(evidence.role.role).toBe('fixing')
    expect(evidence.role.role).not.toBe('introducing')
    expect(evidence.affectedArtifact).toMatchObject({
      status: 'unknown', reason: 'fixing-artifact-is-not-affected-artifact',
    })
    expect(complaint.affectedArtifact).toBeNull()
    expect(complaint.introducingChange ?? null).toBeFalsy()
    expect(complaint.codeRole ?? 'unknown').not.toBe('introducing')
  })

  it('comment101 portal link preserves DE332316 without Jira key coercion', () => {
    const href = 'https://qa.example/view?key=DE332316'
    const complaint = buildComplaintContext({
      record: record('BCDA-9507'),
      issue: issueOf('BCDA-9507', { featureKey: null }),
      comments: commentsOf([
        ...Array.from({ length: 100 }, (_, index) => comment(index + 1, `noise ${index + 1}`)),
        comment(101, `portal ${href}`),
      ], { complete: true, pageCount: null, total: 101 }),
      lineage: lineageOf('BCDA-9507', { kind: 'defect', id: 'DE332316', release: '25.08' }),
    })
    expect(complaint.planLinks).toEqual([
      expect.objectContaining({
        href,
        provenance: expect.objectContaining({ commentId: '101', locator: 'comment:101' }),
      }),
    ])
    expect(complaint.planLinks[0].href).not.toContain('DE-332316')
    expect(complaint.planLinks[0].href).not.toMatch(/[A-Z]+-[A-Z0-9]+$/)
    expect(complaint.sourceId).toBe('DE332316')
    expect(complaint.sourceKind).toBe('defect')
    const bcin = buildComplaintContext({
      record: record('BCIN-6936'),
      issue: issueOf('BCIN-6936'),
      comments: commentsOf([
        comment(7, 'https://qa.example/view?key=BCIN-6936'),
      ], { complete: true, pageCount: 1, total: 1 }),
      lineage: lineageOf('BCIN-6936', { kind: 'feature', id: 'BCIN-9122', release: '25.12' }),
    })
    expect(bcin.planLinks).toEqual([
      expect.objectContaining({
        href: 'https://qa.example/view?key=BCIN-6936',
        provenance: expect.objectContaining({ commentId: '7' }),
      }),
    ])
  })
})
