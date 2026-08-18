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

const lizhu = () => ({
  accountId: LIVE_ACCOUNT_IDS.lizhu,
  displayName: 'lizhu',
})

describe('applyOwnershipToProjection', () => {
  it('copies conflict why for Xiaoning plus report and does not rewrite currentAssignee', () => {
    const xiaoning = row({
      issueKey: 'BCDA-200',
      currentAssignee: { accountId: 'css-xiaoning', displayName: 'Xiaoning Cui' },
      summary: 'Report dashboard fails to render',
    })
    const next = apply([xiaoning])
    expect(next.rows[0].proposedQePOC).toEqual(lizhu())
    expect(next.rows[0].proposalConfidence).toBe(0.4)
    expect(next.rows[0].abstentionReason).toBe('css_domain_conflict')
    expect(next.rows[0].disposition).toBe('human_review_required')
    expect(next.rows[0].currentAssignee).toEqual(xiaoning.currentAssignee)
    expect(next.rows[0].company).toBe('Acme')
    expect(next.rows[0].proposalWhy).toEqual({
      case: 'css_domain_conflict',
      sentence: 'Current assignee is Xiaoning (mapped to: bizhu or yaolli), but domain falls into report (xuyin); fallback lizhu.',
      cssDisplayName: 'Xiaoning',
      cssQe: 'bizhu or yaolli',
      domainLabel: 'report',
      domainQe: 'xuyin',
    })
  })

  it('copies both-hit why when Xiaoning CSS and selector/RWD agree', () => {
    const next = apply([row({
      issueKey: 'BCDA-202',
      currentAssignee: { accountId: 'css-xiaoning', displayName: 'Xiaoning Cui' },
      summary: 'SelectorBackend RWD dashboard fails to render',
    })])
    expect(next.rows[0].proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.yaolli,
      displayName: 'yaolli',
    })
    expect(next.rows[0].proposalConfidence).toBe(0.82)
    expect(next.rows[0].disposition).toBe('accepted')
    expect(next.rows[0].abstentionReason).toBeNull()
    expect(next.rows[0].proposalWhy.sentence)
      .toBe('Current assignee is Xiaoning (mapped to: yaolli), so proposed to yaolli. Domain falls into selector/RWD.')
    expect(next.rows[0].currentAssignee).toEqual({
      accountId: 'css-xiaoning',
      displayName: 'Xiaoning Cui',
    })
  })

  it('hard-routes Jing Sun to lizhu with unmapped_css', () => {
    const next = apply([row({
      issueKey: 'BCDA-201',
      currentAssignee: { accountId: 'css-jing', displayName: 'Jing Sun' },
      summary: 'PDF Export pages fail',
    })])
    expect(next.rows[0].proposedQePOC).toEqual(lizhu())
    expect(next.rows[0].abstentionReason).toBe('unmapped_css')
    expect(next.rows[0].fallbackReason).toBe('unmapped_css')
    expect(next.rows[0].proposalWhy.sentence)
      .toBe('Current assignee is Jing Sun (unmapped CSS); fallback lizhu.')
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
    expect(next.rows.every((item) => item.proposalWhy === undefined)).toBe(true)
  })

  it('proposes nwang when Menglu CSS meets a BCSA project key object', () => {
    const next = apply([row({
      issueKey: 'BCSA-1',
      currentAssignee: { accountId: 'css-menglu', displayName: 'Menglu' },
      project: { key: 'BCSA' },
    })])
    expect(next.rows[0].proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.nwang,
      displayName: 'nwang',
    })
    expect(next.rows[0].proposalConfidence).toBe(0.82)
    expect(next.rows[0].disposition).toBe('accepted')
    expect(next.rows[0].abstentionReason).toBeNull()
    expect(next.rows[0].fallbackReason).toBeNull()
    expect(next.rows[0].proposalWhy).toMatchObject({
      case: 'both',
      cssDisplayName: 'Menglu',
      cssQe: 'nwang',
      domainLabel: 'sec auth',
      domainQe: 'nwang',
    })
    expect(next.rows[0].proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into sec auth.',
    )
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
