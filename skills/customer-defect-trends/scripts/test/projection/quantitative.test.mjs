import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../../lib/analytics/summarize.mjs'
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
})
