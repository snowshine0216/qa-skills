import { describeTwoByTwo } from '../../../lib/analytics/findings.mjs'
import { buildMetricRecord } from '../../../lib/analytics/metric.mjs'
import { buildDriverDossier } from '../../../lib/investigation/dossier.mjs'
import { approveAction } from '../../../lib/prevention/approval.mjs'
import { assemblePrevention } from '../../../lib/prevention/assemble.mjs'
import { withdrawClaim } from '../../../lib/prevention/withdraw.mjs'
import { freezeContrastRows, goldenTwoByTwoRows } from '../../analytics/fixtures/contrasts.mjs'
import { approvalInput, trendsProposal } from '../../prevention/fixtures/proposal.mjs'

export const FIXTURE_CURRENT = Object.freeze({
  snapshotId: 'snap-fixture',
  reviewRevision: 1,
  refreshStatus: 'complete',
  fullRefreshComplete: true,
  publishedAt: '2026-09-07T12:00:00.000Z',
})

const ratioIds = Object.freeze({
  numeratorIds: Object.freeze(['chg-1', 'fam-t1', 'fam-t2']),
  denominatorIds: Object.freeze(['fam-c1', 'fam-c2']),
})

const ratioMetric = () => buildMetricRecord({
  metricId: 'test-customer-defect-ratio',
  snapshotId: FIXTURE_CURRENT.snapshotId,
  unit: 'ratio',
  status: 'computed',
  value: 4,
  numerator: { ids: [...ratioIds.numeratorIds], count: ratioIds.numeratorIds.length },
  denominator: { ids: [...ratioIds.denominatorIds], count: ratioIds.denominatorIds.length },
})

const withheldMetric = () => buildMetricRecord({
  metricId: 'observed-escape-share',
  snapshotId: FIXTURE_CURRENT.snapshotId,
  unit: 'share',
  status: 'withheld',
  value: null,
  reason: 'empty-union',
  numerator: { ids: [], count: 0 },
  denominator: { ids: [], count: 0 },
})

const associationFinding = () => ({
  ...describeTwoByTwo({ rows: goldenTwoByTwoRows(), interval: 'wilson' }),
  familyId: 'fam-width',
  counterexamples: {
    factorPresentNoEscape: ['chg-present-no-escape'],
    factorAbsentEscape: ['chg-absent-escape'],
  },
})

const sparseFinding = () => ({
  ...describeTwoByTwo({
    rows: freezeContrastRows([
      { id: 'chg-sparse-1', factor: true, outcome: true },
      { id: 'chg-sparse-2', factor: true, outcome: false },
    ]),
  }),
  familyId: 'fam-sparse',
})

const PREVENTION_BUDGET = Object.freeze({
  scope: Object.freeze({ artifacts: Object.freeze(['lib-a']) }),
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})

export const PREVENTION_COSTS = Object.freeze({
  executionTime: 4,
  falseAlarms: 1,
  maintenance: 2,
  reviewDelay: 3,
})

const approvedPrevention = (overrides = {}) => {
  const { trialStatus, budget, verification, ...proposalOverrides } = overrides
  const proposal = trendsProposal(proposalOverrides)
  return {
    ...approveAction({ proposal, approval: approvalInput(proposal) }).action,
    ...(trialStatus !== undefined ? { trialStatus } : {}),
    ...(budget !== undefined ? { budget } : {}),
    ...(verification !== undefined ? { verification } : {}),
  }
}

export function fixturePrevention() {
  const active = approvedPrevention({
    proposalId: 'prev-active',
    digest: 'digest-active',
    evidenceDigest: 'evidence-active',
    trialStatus: 'active',
    budget: PREVENTION_BUDGET,
    verification: { status: 'unverified', kind: 'detection-replay' },
  })
  const waiting = approvedPrevention({
    proposalId: 'prev-waiting',
    digest: 'digest-waiting',
    evidenceDigest: 'evidence-waiting',
  })
  const withdrawn = withdrawClaim({
    action: approvedPrevention({
      proposalId: 'prev-withdrawn',
      digest: 'digest-withdrawn',
      evidenceDigest: 'evidence-withdrawn',
    }),
    reason: 'contradictory-replay',
    evidence: { note: 'replay failed' },
  }).action
  const repair = {
    actionId: 'prev-repair',
    actionType: 'evidence-repair',
    state: 'approved',
    reviewKind: 'self-review',
    independentAudit: { satisfied: false, reason: 'self-review-not-independent-audit' },
    verification: { status: 'unverified', kind: 'evidence-repair' },
  }
  const exposure = {
    actionId: 'prev-exposure',
    actionType: 'detection',
    state: 'implemented',
    implemented: true,
    verification: { status: 'verified', kind: 'detection-replay' },
    adoption: {
      status: 'computed',
      numerator: { count: 4 },
      denominator: { count: 4 },
    },
    outcomes: { recurrence: { reason: 'insufficient-exposure', status: 'inconclusive' } },
    costs: PREVENTION_COSTS,
  }
  return assemblePrevention({
    prevention: { actions: [active, repair, waiting, exposure, withdrawn] },
  })
}

export function fixtureAnalytics() {
  const association = associationFinding()
  const sparse = sparseFinding()
  return {
    snapshotId: FIXTURE_CURRENT.snapshotId,
    metrics: [ratioMetric(), withheldMetric()],
    memberships: {
      'test-customer-defect-ratio': {
        numeratorIds: [...ratioIds.numeratorIds],
        denominatorIds: [...ratioIds.denominatorIds],
      },
      'observed-escape-share': { numeratorIds: [], denominatorIds: [] },
    },
    findings: { twoByTwo: association, sparse },
    investigation: {
      findings: { twoByTwo: association, sparse },
      batch: {
        selected: [{ familyId: 'fam-width' }],
        cases: [{ familyId: 'fam-width', status: 'inconclusive' }],
      },
      dossiers: [
        buildDriverDossier({ familyId: 'fam-width', finding: association }),
        buildDriverDossier({ familyId: 'fam-sparse', finding: sparse }),
      ],
    },
    prevention: fixturePrevention(),
    sourceFailures: [],
  }
}
