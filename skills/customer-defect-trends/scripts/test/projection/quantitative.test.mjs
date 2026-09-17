import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../../lib/analytics/summarize.mjs'
import { simultaneousRiskBounds } from '../../lib/analytics/uncertainty.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { describeTwoByTwo } from '../../lib/analytics/findings.mjs'
import { summarizeBatch } from '../../lib/investigation/batch.mjs'
import { buildDriverDossier } from '../../lib/investigation/dossier.mjs'
import {
  buildAnalyticsFindingsEnvelope,
  caseMechanismsOf,
  claimsOf,
} from '../../lib/investigation/assemble.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { projectQuantitative } from '../../lib/projection/quantitative.mjs'
import { provenRegressionLedger } from '../investigation/fixtures/cda.mjs'
import { approvalInput, freeze, trendsProposal } from '../prevention/fixtures/proposal.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const CAUSAL = /caused|causal-savings|100%-prevented/i
const snapshot = (value) => JSON.stringify(value)
const readiness = (status, reason = null) => ({ status, reason, sourceDigests: [] })

describe('projectQuantitative', () => {
  it('carries classified claim identity into the envelope and joins only the equal-family dossier', () => {
    const claims = claimsOf({
      investigation: {
        ledgers: [{
          finding: { familyId: 'FAM-1', claimKind: 'association' },
          ledger: provenRegressionLedger({ caseKey: 'CASE-1' }),
        }],
      },
    }, {})
    const dossier = { familyId: 'FAM-1', evidenceRefs: ['sha256:proof-one'] }
    const envelope = buildAnalyticsFindingsEnvelope({ claims, dossiers: [dossier] })

    expect(claims).toEqual([
      expect.objectContaining({ caseKey: 'CASE-1', familyId: 'FAM-1', proofStatus: 'proven' }),
    ])
    expect(envelope.caseMechanisms).toEqual([
      expect.objectContaining({
        findingId: `${claims[0].claimKind}:CASE-1`,
        familyId: 'FAM-1',
        caseKey: 'CASE-1',
        dossier,
      }),
    ])
    expect(() => caseMechanismsOf({
      claims: [{ claimKind: 'association', proofStatus: 'unverified' }],
      dossiers: [],
    })).toThrow('mechanism-identity-required')
  })

  it('one observation one association and one proven case coexist as separate typed collections with exact members', () => {
    const cells = Object.freeze({
      n11: Object.freeze({ count: 1, ids: Object.freeze(['BCFR-A001']) }),
      n10: Object.freeze({ count: 1, ids: Object.freeze(['BCFR-A002']) }),
      n01: Object.freeze({ count: 1, ids: Object.freeze(['BCFR-A003']) }),
      n00: Object.freeze({ count: 1, ids: Object.freeze(['BCFR-A004']) }),
    })
    const association = Object.freeze({
      findingId: 'association:golden-scope',
      familyId: 'FAM-ASSOCIATION',
      claimKind: 'association',
      nEligible: 4,
      table: Object.freeze({ n11: 1, n10: 1, n01: 1, n00: 1, riskDifference: 0, riskRatio: 1 }),
      comparison: Object.freeze({ cells }),
      memberRefs: Object.freeze(['BCFR-A001', 'BCFR-A002', 'BCFR-A003', 'BCFR-A004']),
    })
    const mechanism = Object.freeze({
      findingId: 'introduction:CASE-1',
      familyId: 'FAM-1',
      caseKey: 'CASE-1',
      claimKind: 'introduction',
      proofStatus: 'proven',
      evidenceRefs: Object.freeze(['sha256:proof-one']),
    })
    const sourceObservation = Object.freeze({
      findingId: 'source-observation:25.12:earlier-release',
      claimKind: 'source-observation',
      supportedCount: 6,
      total: 67,
      contributorIds: Object.freeze(['BCFR-O001']),
    })
    const envelope = Object.freeze({
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: Object.freeze({
        sourceObservations: Object.freeze({ status: 'captured', reason: null, sourceDigests: Object.freeze([]) }),
        associations: Object.freeze({ status: 'captured', reason: null, sourceDigests: Object.freeze([]) }),
        caseMechanisms: Object.freeze({ status: 'captured', reason: null, sourceDigests: Object.freeze([]) }),
      }),
      sourceObservations: Object.freeze([sourceObservation]),
      associations: Object.freeze([association]),
      caseMechanisms: Object.freeze([mechanism]),
    })
    const bundle = Object.freeze({
      investigation: Object.freeze({
        sourceObservation: Object.freeze({
          scope: Object.freeze({ reportBuild: '25.12', origin: 'earlier-release' }),
          populationIds: Object.freeze(Array.from({ length: 67 }, (_, index) => `BCFR-P${index + 1}`)),
          contributorIds: Object.freeze(Array.from({ length: 6 }, (_, index) => `BCFR-O${index + 1}`)),
          unknownIds: Object.freeze([]),
          knownOrigin: 6,
          reviewed: 67,
          total: 67,
        }),
        findings: Object.freeze({ twoByTwo: association }),
        dossiers: Object.freeze([mechanism]),
      }),
    })

    const quantitative = projectQuantitative(bundle, envelope)
    expect(quantitative.findings).toEqual([
      expect.objectContaining({ claimKind: 'association', comparison: expect.objectContaining({ cells }) }),
    ])
    expect(quantitative.caseMechanisms).toEqual([
      expect.objectContaining({
        familyId: 'FAM-1',
        claimKind: 'introduction',
        proofStatus: 'proven',
        evidenceRefs: ['sha256:proof-one'],
      }),
    ])
    expect(quantitative.sourceObservations).toEqual([
      expect.objectContaining({ claimKind: 'source-observation', supportedCount: 6 }),
    ])
    expect(quantitative.findings.every((row) => row.claimKind === 'association')).toBe(true)
    expect(quantitative.caseMechanisms.every((row) => row.claimKind === 'introduction')).toBe(true)
    expect(quantitative.sourceObservations.every((row) => row.claimKind === 'source-observation')).toBe(true)
  })

  it('empty findings artifact keeps origins observations and dossier comparison surfaces without shadowing envelope associations', () => {
    const cells = Object.freeze({
      n11: Object.freeze({ count: 1, ids: Object.freeze(['BCFR-O001']) }),
      n10: Object.freeze({ count: 0, ids: Object.freeze([]) }),
      n01: Object.freeze({ count: 0, ids: Object.freeze([]) }),
      n00: Object.freeze({ count: 1, ids: Object.freeze(['BCFR-O002']) }),
    })
    const bundle = Object.freeze({
      origins: Object.freeze({
        context: Object.freeze({ snapshotId: 'snap-origins' }),
        buckets: Object.freeze([
          Object.freeze({ id: 'earlier-release', memberIds: Object.freeze(['BCFR-O001']) }),
        ]),
      }),
      investigation: Object.freeze({
        sourceObservation: Object.freeze({
          scope: Object.freeze({ reportBuild: '25.12', origin: 'earlier-release' }),
          populationIds: Object.freeze(['BCFR-O001', 'BCFR-O002']),
          contributorIds: Object.freeze(['BCFR-O001']),
          unknownIds: Object.freeze([]),
          knownOrigin: 1,
          reviewed: 2,
          total: 2,
        }),
        dossiers: Object.freeze([Object.freeze({
          familyId: 'hermetic-eligible',
          hypothesisId: 'missing-contract-validation',
          claimKind: 'association',
          comparison: Object.freeze({
            cells,
            demonstrationKind: 'hermetic-demonstration',
          }),
        })]),
      }),
    })
    const envelopeObservation = Object.freeze({
      findingId: 'source-observation:envelope',
      claimKind: 'source-observation',
      supportedCount: 1,
      total: 1,
    })
    const envelopeAssociation = Object.freeze({
      findingId: 'association:envelope',
      familyId: 'envelope-association',
      claimKind: 'association',
      comparison: Object.freeze({ cells }),
    })
    const capturedEnvelope = Object.freeze({
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: Object.freeze({
        sourceObservations: readiness('captured'),
        associations: readiness('captured'),
        caseMechanisms: readiness('not-collected', 'no-classified-mechanisms'),
      }),
      sourceObservations: Object.freeze([envelopeObservation]),
      associations: Object.freeze([envelopeAssociation]),
      caseMechanisms: Object.freeze([]),
    })

    for (const artifact of [{ availability: 'not-collected' }, {}]) {
      const projected = projectQuantitative(bundle, artifact)
      expect(projected.sourceObservations).toEqual([
        expect.objectContaining({ contributorIds: ['BCFR-O001'], total: 2 }),
      ])
      expect(projected.findings).toEqual([
        expect.objectContaining({
          familyId: 'hermetic-eligible',
          comparison: expect.objectContaining({
            cells,
            demonstrationKind: 'hermetic-demonstration',
          }),
        }),
      ])
    }

    const projected = projectQuantitative(bundle, capturedEnvelope)
    expect(projected.sourceObservations).toEqual([envelopeObservation])
    expect(projected.findings).toEqual([
      expect.objectContaining({ familyId: 'envelope-association', comparison: expect.objectContaining({ cells }) }),
    ])
    expect(projected.findings.some((row) => row.familyId === 'hermetic-eligible')).toBe(false)
  })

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
        claims: [introduction],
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
    expect(quantitative.findings).toEqual([
      expect.objectContaining({ claimKind: 'association', riskDifference: 25, riskRatio: 6 }),
    ])
    expect(quantitative.findings.some((row) => row.familyId === 'fam-intro')).toBe(false)
    expect(quantitative.caseMechanisms).toEqual([
      expect.objectContaining({ familyId: 'fam-intro', claimKind: 'introduction' }),
    ])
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
