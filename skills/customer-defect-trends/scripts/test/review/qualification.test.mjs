import { describe, expect, it } from 'vitest'
import { scoreOriginalProposal } from '../../lib/review/adjudication.mjs'
import { partitionCohorts } from '../../lib/review/family.mjs'
import { reportQueue } from '../../lib/review/metrics.mjs'
import { qualifyCampaign, rareClassStatus } from '../../lib/review/qualification.mjs'

const correct = () => Object.freeze({ originalCorrect: true })
const allCorrect = (n) => Array.from({ length: n }, correct)

describe('qualifyCampaign', () => {
  it('QNT-10 Family-separated development/calibration/audit prevent leakage; proposal weights/dependence and all-group confidence/retest accounting are valid; original eligibility errors and unresolved judgments cannot inflate correctness; purposive CDA cases cannot estimate population accuracy', () => {
    expect(() => partitionCohorts({
      proposals: [{ key: 'BCIN-1', familyId: 'shared' }],
      alignmentFamilies: ['shared'],
      calibrationFamilies: ['shared'],
      auditFamilies: [],
    })).toThrow(/leak/i)

    const scored = [
      scoreOriginalProposal({
        originalProposed: 'missed-test',
        reviewedValue: 'missed-test',
      }),
      scoreOriginalProposal({
        originalProposed: 'missed-test',
        reviewedValue: 'missed-test',
        unresolved: true,
      }),
      scoreOriginalProposal({
        originalProposed: 'no-test',
        reviewedValue: 'no-test',
        eligibilityError: true,
      }),
    ]
    expect(scored.map((row) => row.originalCorrect)).toEqual([true, false, false])

    const campaign = qualifyCampaign({
      groups: [
        {
          id: 'rca:common',
          field: 'rca',
          claimId: 'rca:common',
          outcomes: allCorrect(59),
          design: { method: 'independent-binomial' },
        },
        {
          id: 'rca:weighted',
          field: 'rca',
          claimId: 'rca:weighted',
          outcomes: allCorrect(59),
          design: { method: 'weighted', dependence: 'clustered' },
        },
        {
          id: 'rca:failed',
          field: 'rca',
          claimId: 'rca:failed',
          outcomes: scored,
          design: { method: 'independent-binomial' },
        },
      ],
    })
    expect(campaign.reports).toHaveLength(3)
    expect(campaign.qualifiedGroupIds).toEqual([])
    expect(campaign.reports[0].bound).toBeLessThan(0.95)
    expect(campaign.reports[1]).toMatchObject({ qualified: false, reason: 'no-valid-bound' })
    expect(campaign.reports[2].successes).toBe(1)
    expect(campaign.reports[2].n).toBe(3)

    expect(() => qualifyCampaign({
      groups: [{
        id: 'rca:common',
        field: 'rca',
        claimId: 'rca:common',
        outcomes: allCorrect(59),
        design: { method: 'independent-binomial' },
      }],
      attempts: [
        { claimId: 'rca:common', version: 'prompt-v1', freshHoldout: true },
        { claimId: 'rca:common', version: 'prompt-v2', freshHoldout: false, usedAuditAsDevelopment: true },
      ],
    })).toThrow(/holdout/i)

    const cdaQueue = reportQueue({
      selected: [{ key: 'CDA-1', routingReasons: ['purposive-cda'] }],
      pending: [],
      automationCoverage: { count: 0, denominator: 1 },
      sourceUnknownShare: { count: 0, denominator: 1 },
      conflictShare: { count: 0, denominator: 1 },
      samplingDesign: { method: 'purposive-cda' },
    })
    expect(cdaQueue.populationAccuracy).toBeNull()
  })

  it('REV-04 Audit cases used to tune prompts → require fresh independent holdout for the new version', () => {
    const groups = [{
      id: 'capability:export',
      field: 'capability',
      claimId: 'capability:export',
      outcomes: allCorrect(59),
      design: { method: 'independent-binomial' },
    }]
    expect(() => qualifyCampaign({
      groups,
      attempts: [
        { claimId: 'capability:export', version: 'prompt-v1' },
        { claimId: 'capability:export', version: 'prompt-v2', usedAuditAsDevelopment: true },
      ],
    })).toThrow(/holdout/i)
    const heldOut = qualifyCampaign({
      groups,
      attempts: [
        { claimId: 'capability:export', version: 'prompt-v1' },
        { claimId: 'capability:export', version: 'prompt-v2', freshHoldout: true },
      ],
    })
    expect(heldOut.qualifiedGroupIds).toEqual(['capability:export'])
  })

  it('REV-05 Rare class has inadequate calibration data → uncalibrated; do not borrow another class\'s bound', () => {
    const sibling = qualifyCampaign({
      groups: [{
        id: 'rca:missed-test',
        field: 'rca',
        calibrationGroup: 'rca:missed-test',
        sampleCount: 59,
        outcomes: allCorrect(59),
        design: { method: 'independent-binomial', minimum: 40 },
      }],
    })
    const siblingBound = sibling.reports[0].bound
    expect(sibling.qualifiedGroupIds).toEqual(['rca:missed-test'])

    const rare = rareClassStatus({
      sampleCount: 3,
      calibrationGroup: null,
      design: { minimum: 40 },
      siblingBound,
    })
    expect(rare.auditTargetStatus).toBe('uncalibrated')
    expect(rare.bound).toBeNull()
    expect(rare.qualified).toBe(false)

    const campaign = qualifyCampaign({
      groups: [
        {
          id: 'rca:missed-test',
          field: 'rca',
          calibrationGroup: 'rca:missed-test',
          sampleCount: 59,
          outcomes: allCorrect(59),
          design: { method: 'independent-binomial', minimum: 40 },
        },
        {
          id: 'rca:unsupported',
          field: 'rca',
          calibrationGroup: null,
          sampleCount: 3,
          outcomes: allCorrect(3),
          design: { method: 'independent-binomial', minimum: 40 },
          siblingBound,
        },
      ],
    })
    const rareReport = campaign.reports.find((row) => row.id === 'rca:unsupported')
    expect(rareReport.auditTargetStatus).toBe('uncalibrated')
    expect(rareReport.bound).toBeNull()
    expect(rareReport.qualified).toBe(false)
    expect(campaign.qualifiedGroupIds).toEqual([])
  })
})
