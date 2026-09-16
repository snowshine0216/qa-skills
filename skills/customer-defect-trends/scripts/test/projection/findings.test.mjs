import { describe, expect, it } from 'vitest'

const snapshot = (value) => JSON.stringify(value)

const readiness = (status, reason = null) => ({
  status,
  reason,
  sourceDigests: [],
})

describe('projectFindings', () => {
  it('projectFindings adapts a legacy contrast-only artifact without inventing observations or mechanisms', async () => {
    const golden = Object.freeze({
      claimKind: 'association',
      scopeDigest: 'golden-scope',
      table: Object.freeze({
        n11: 6, n10: 14, n01: 4, n00: 76,
        riskDifference: 25, riskRatio: 6,
      }),
    })
    const legacy = Object.freeze({ twoByTwo: golden })
    const absent = Object.freeze({ availability: 'not-collected', digests: Object.freeze([]) })
    const envelope = Object.freeze({
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: Object.freeze({
        sourceObservations: readiness('captured'),
        associations: readiness('captured'),
        caseMechanisms: readiness('captured'),
      }),
      sourceObservations: Object.freeze([{ findingId: 'source-observation:one' }]),
      associations: Object.freeze([{ findingId: 'association:one', claimKind: 'association' }]),
      caseMechanisms: Object.freeze([{
        findingId: 'introduction:FAM-1',
        familyId: 'FAM-1',
        claimKind: 'introduction',
      }]),
    })
    const before = snapshot({ legacy, absent, envelope })
    const { projectFindings } = await import('../../lib/projection/findings.mjs')

    const adapted = projectFindings({ artifact: legacy })
    expect(adapted.findings).toEqual([
      expect.objectContaining({
        findingId: 'association:golden-scope',
        claimKind: 'association',
        table: golden.table,
      }),
    ])
    expect(adapted.sourceObservations).toEqual([])
    expect(adapted.caseMechanisms).toEqual([])
    expect(adapted.claimReadiness.associations.status).toBe('legacy-metadata-missing')
    expect(projectFindings({ artifact: absent })).toMatchObject({
      findings: [],
      sourceObservations: [],
      caseMechanisms: [],
      claimReadiness: {
        associations: { status: 'legacy-metadata-missing' },
      },
    })
    expect(projectFindings({ artifact: envelope })).toEqual({
      sourceObservations: envelope.sourceObservations,
      findings: envelope.associations,
      caseMechanisms: envelope.caseMechanisms,
      claimReadiness: envelope.readiness,
    })
    expect(snapshot({ legacy, absent, envelope })).toBe(before)
  })
})
