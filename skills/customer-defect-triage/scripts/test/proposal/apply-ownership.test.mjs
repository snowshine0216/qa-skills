import { describe, expect, it } from 'vitest'
import liveRoster from '../../../config/live-eligible-roster.json' with { type: 'json' }
import {
  LIVE_ACCOUNT_IDS,
  loadLiveEligibleRoster,
  toPresentationRoster,
} from '../../lib/owner/liveRoster.mjs'
import { applyOwnershipToProjection } from '../../lib/proposal/apply-ownership.mjs'
import { rankOwnership } from '../../lib/proposal/ownership-rank.mjs'
import { CANDIDATE_ACCOUNT_IDS } from '../owner/fixtures.mjs'

const livePolicy = () => loadLiveEligibleRoster(liveRoster)

const row = (overrides = {}) => ({
  issueKey: 'BCDA-1',
  summary: '',
  latestComment: null,
  latestStatus: null,
  currentAssignee: null,
  escalated: false,
  disposition: 'human_review_required',
  proposedQePOC: null,
  proposalConfidence: 0.12,
  abstentionReason: 'below_threshold',
  ranking: null,
  processedBy: [],
  company: 'Acme',
  ...overrides,
})

const apply = (rows, extras = {}) => applyOwnershipToProjection({
  rows,
  health: { freshness: '2026-08-15T00:00:00.000Z' },
  revision: 'rev-test',
  roster: [],
  ...extras,
}, {
  roster: livePolicy(),
  rankOwnership,
})

describe('applyOwnershipToProjection', () => {
  it('proposes yaolli for a Xiaoning fixture row and does not rewrite currentAssignee', () => {
    const xiaoning = row({
      issueKey: 'BCDA-200',
      currentAssignee: { accountId: 'css-xiaoning', displayName: 'Xiaoning Cui' },
      summary: 'Report dashboard fails to render',
    })
    const next = apply([xiaoning])
    expect(next.rows[0].proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.yaolli,
      displayName: 'yaolli',
    })
    expect(next.rows[0].proposalConfidence).toBe(0.82)
    expect(next.rows[0].disposition).toBe('human_review_required')
    expect(next.rows[0].currentAssignee).toEqual(xiaoning.currentAssignee)
    expect(next.rows[0].company).toBe('Acme')
  })

  it('hard-routes Jing Sun to lizhu with unmapped_css', () => {
    const next = apply([row({
      issueKey: 'BCDA-201',
      currentAssignee: { accountId: 'css-jing', displayName: 'Jing Sun' },
      summary: 'PDF Export pages fail',
    })])
    expect(next.rows[0].proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.lizhu,
      displayName: 'lizhu',
    })
    expect(next.rows[0].abstentionReason).toBe('unmapped_css')
    expect(next.rows[0].fallbackReason).toBe('unmapped_css')
  })

  it('leaves processed, escalated, and policy-exception rows unchanged', () => {
    const processed = row({
      issueKey: 'BCDA-10857',
      processedBy: [{ accountId: CANDIDATE_ACCOUNT_IDS.xuyin }],
      proposedQePOC: { accountId: CANDIDATE_ACCOUNT_IDS.xuyin, displayName: 'xuyin' },
      proposalConfidence: 0.71,
      abstentionReason: 'missing_evidence',
      currentAssignee: { accountId: 'css-xiaoning', displayName: 'Xiaoning Cui' },
    })
    const escalated = row({
      issueKey: 'BCFR-5847',
      escalated: true,
      disposition: 'human_review_required',
      proposedQePOC: null,
      proposalConfidence: null,
      abstentionReason: 'missing_evidence',
    })
    const exception = row({
      issueKey: 'BCFR-11',
      disposition: 'qe_poc_not_applicable_policy_exception',
      proposedQePOC: null,
      proposalConfidence: null,
    })
    const ineligible = row({
      issueKey: 'BCDA-9',
      disposition: 'not_proposal_eligible',
      proposedQePOC: null,
      proposalConfidence: 0.4,
    })
    const next = apply([processed, escalated, exception, ineligible])
    expect(next.rows[0]).toEqual(processed)
    expect(next.rows[1]).toEqual(escalated)
    expect(next.rows[2]).toEqual(exception)
    expect(next.rows[3]).toEqual(ineligible)
  })

  it('replaces roster with the live presentation roster including nwang and does not mutate input', () => {
    const input = {
      rows: [row({
        currentAssignee: { accountId: 'css-xiaoning', displayName: 'Xiaoning Cui' },
      })],
      roster: [{ accountId: CANDIDATE_ACCOUNT_IDS.xuyin, displayName: 'xuyin' }],
      health: { freshness: '2026-08-15T00:00:00.000Z' },
    }
    const snapshot = structuredClone(input)
    const next = applyOwnershipToProjection(input, { roster: livePolicy(), rankOwnership })
    expect(input).toEqual(snapshot)
    expect(next.roster).toEqual(toPresentationRoster(livePolicy()))
    expect(next.roster.some((item) => (
      item.accountId === LIVE_ACCOUNT_IDS.nwang && item.displayName === 'nwang'
    ))).toBe(true)
    expect(next.rows[0].currentAssignee).toEqual(input.rows[0].currentAssignee)
    expect(next).not.toBe(input)
    expect(next.rows).not.toBe(input.rows)
  })
})
