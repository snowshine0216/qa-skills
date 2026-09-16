import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../../lib/analytics/summarize.mjs'
import { simultaneousRiskBounds } from '../../lib/analytics/uncertainty.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { describeTwoByTwo } from '../../lib/analytics/findings.mjs'
import { summarizeBatch } from '../../lib/investigation/batch.mjs'
import { buildDriverDossier } from '../../lib/investigation/dossier.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { projectQuantitative } from '../../lib/projection/quantitative.mjs'
import { approvalInput, freeze, trendsProposal } from '../prevention/fixtures/proposal.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const CAUSAL = /caused|causal-savings|100%-prevented/i
const snapshot = (value) => JSON.stringify(value)

describe('projectQuantitative', () => {
  it('keeps findings claimKind association unless the input already has another kind and never upgrades to causal wording', () => {
    const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
    const introduction = freeze({
      familyId: 'fam-intro',
      hypothesisId: 'hyp-intro',
      claimKind: 'introduction',
      proofStatus: 'proven',
      nEligible: 4,
      table: { riskDifference: 10, riskRatio: 2 },
    })
    const bundle = {
      findings: { twoByTwo: finding },
      investigation: {
        dossiers: [
          buildDriverDossier({
            familyId: 'fam-width',
            finding,
            names: ['Acme Fixture Co'],
          }),
          introduction,
        ],
      },
    }
    const before = snapshot(bundle)
    const quantitative = projectQuantitative(bundle)
    expect(quantitative.findings.every((row) => row.claimKind !== 'causal')).toBe(true)
    expect(quantitative.findings.find((row) => row.familyId === 'fam-width').claimKind).toBe('association')
    expect(quantitative.findings.find((row) => row.familyId === 'fam-intro').claimKind).toBe('introduction')
    expect(snapshot(quantitative)).not.toMatch(CAUSAL)
    expect(snapshot(quantitative)).not.toMatch(LEAKAGE)
    expect(snapshot(bundle)).toBe(before)
  })

  it('summarizes metrics and overlap, omits empty investigation/prevention, and pins prevention clearance false', () => {
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId: 'snap-q',
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    })
    const empty = projectQuantitative(analytics)
    expect(empty.metrics).toEqual(summarizeMetrics(analytics.metrics))
    expect(empty.overlap).toEqual(summarizeOverlapForExport(analytics.overlap))
    expect(empty.investigation).toBeNull()
    expect(empty.prevention).toBeNull()
    const proposal = trendsProposal()
    const action = approveAction({ proposal, approval: approvalInput(proposal) }).action
    const batch = {
      selected: freeze([{ familyId: 'fam-width' }]),
      cases: freeze([{ familyId: 'fam-width', status: 'inconclusive' }]),
    }
    const filled = projectQuantitative({
      metrics: analytics.metrics,
      overlap: analytics.overlap,
      investigation: {
        batch,
        dossiers: [buildDriverDossier({ familyId: 'fam-width' })],
      },
      prevention: {
        actions: [action],
        trials: { active: null, backlog: [action] },
        metrics: [{
          metricId: 'control-adoption',
          status: 'computed',
          value: 0.4,
          numerator: { count: 2 },
          denominator: { count: 5 },
        }],
      },
    })
    expect(filled.investigation).toMatchObject(summarizeBatch(batch))
    expect(filled.prevention.automaticReleaseClearance).toBe(false)
    expect(filled.prevention.recommendations).toHaveLength(1)
    expect(filled.prevention.trial).toEqual({
      activeId: null,
      backlogIds: [action.actionId],
    })
    expect(snapshot(filled)).not.toMatch(LEAKAGE)
  })

  it('comparison projection preserves exact cells exclusions and interval endpoint kinds', () => {
    const cells = Object.freeze({
      n11: Object.freeze({ ids: Object.freeze(['n11']), count: 1 }),
      n10: Object.freeze({ ids: Object.freeze(['n10']), count: 1 }),
      n01: Object.freeze({ ids: Object.freeze([]), count: 0 }),
      n00: Object.freeze({ ids: Object.freeze(['n00a', 'n00b']), count: 2 }),
    })
    const exclusions = Object.freeze([
      Object.freeze({ id: 'immature-1', reason: 'immature' }),
      Object.freeze({ id: 'unresolved-1', reason: 'unresolved' }),
    ])
    const missingness = Object.freeze({ ids: Object.freeze(['m1']), count: 1, reason: 'unknown-factor' })
    const scopeDigest = 'ab'.repeat(32)
    const eligibility = Object.freeze({ status: 'not-evaluable', reason: 'inference-not-eligible' })
    const bounds = simultaneousRiskBounds({ n11: 1, n10: 1, n01: 0, n00: 2 }, {
      familywiseAlpha: 0.05,
      armCount: 2,
    })
    const sourceObservation = {
      scope: { kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release' },
      context: {
        snapshotId: 'snap-q-compare', reviewRevision: 1, lineageRevision: 'origin-q',
        featureRelease: '25.12', bundleVersion: 'bundle-a', caseRevision: null,
        definitionVersion: 'customer-origins/v1',
      },
      populationIds: ['n11'], contributors: ['n11'], unknownIds: [],
      knownOrigin: 1, reviewed: 1, total: 1,
      limitations: ['accepted source linkage is not CDA proof'],
      supportingEvidence: ['sha256:containment'], contradictingEvidence: [],
    }
    const batch = {
      selected: freeze([{ familyId: 'fam-compare' }]),
      cases: freeze([{ familyId: 'fam-compare', status: 'inconclusive', mechanism: 'missing-contract' }]),
    }
    const before = snapshot({ sourceObservation, batch })
    const projected = projectQuantitative({
      findings: [{
        familyId: 'fam-compare',
        hypothesisId: 'missing-contract-validation',
        claimKind: 'association',
        nEligible: 4,
        table: { n11: 1, n10: 1, n01: 0, n00: 2, riskDifference: 50, riskRatio: null, status: 'computed' },
        comparison: {
          cells,
          exclusions,
          missingness,
          scopeDigest,
          eligibility,
          uncertainty: { ...bounds, eligibility },
        },
      }],
      investigation: { batch, sourceObservation },
    })
    const finding = projected.findings.find((row) => row.familyId === 'fam-compare')
    expect(finding.comparison.cells).toEqual(cells)
    expect(finding.comparison.exclusions).toEqual(exclusions)
    expect(finding.exclusions).toEqual(exclusions)
    expect(finding.comparison.missingness).toEqual(missingness)
    expect(finding.comparison.scopeDigest).toBe(scopeDigest)
    expect(finding.comparison.uncertainty.riskRatio.hiKind).toBe('unbounded')
    expect(finding.comparison.uncertainty.riskRatio.loKind).toBe('finite')
    expect(finding.comparison.uncertainty.eligibility).toEqual(eligibility)
    expect(finding.comparison.uncertainty.familywiseAlpha).toBe(0.05)
    expect(finding.comparison.uncertainty.method).toBe(bounds.method)
    expect(projected.sourceObservations.length).toBeGreaterThan(0)
    expect(projected.sourceObservations.every((row) => row.claimKind === 'source-observation')).toBe(true)
    expect(projected.investigation).toMatchObject(summarizeBatch(batch))
    expect(snapshot({ sourceObservation, batch })).toBe(before)
    expect(snapshot(projected)).not.toMatch(CAUSAL)
  })
})
