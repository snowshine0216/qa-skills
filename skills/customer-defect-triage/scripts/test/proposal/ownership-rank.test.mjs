import { describe, expect, it } from 'vitest'
import {
  LIVE_ACCOUNT_IDS,
  LIVE_CANDIDATE_ORDER,
} from '../../lib/owner/liveRoster.mjs'
import { rankOwnership } from '../../lib/proposal/ownership-rank.mjs'

const liveCandidates = () => LIVE_CANDIDATE_ORDER.map((candidateName) => ({
  candidateName,
  accountId: LIVE_ACCOUNT_IDS[candidateName],
}))

const rank = (overrides = {}) => rankOwnership({
  issueKey: 'BCDA-1',
  summary: '',
  latestComment: '',
  latestStatus: '',
  currentAssignee: null,
  historyPriors: [],
  candidates: liveCandidates(),
  ...overrides,
})

const assignee = (displayName, accountId = 'css-account') => ({ accountId, displayName })

describe('rankOwnership', () => {
  it('proposes yaolli at 0.82 for Xiaoning Cui even when report domain also hits xuyin', () => {
    const ranked = rank({
      currentAssignee: assignee('Xiaoning Cui'),
      summary: 'Report dashboard fails to render',
    })
    expect(ranked.proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.yaolli,
      displayName: 'yaolli',
    })
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.proposedQePOC.accountId).not.toBe(LIVE_ACCOUNT_IDS.xuyin)
    expect(ranked.abstentionReason).toBe('below_threshold')
    expect(ranked.fallbackReason).toBeNull()
    expect(ranked.disposition).toBe('human_review_required')
  })

  it('maps Mengyuan Guan and Ni (Season) Shen to yaolli', () => {
    expect(rank({ currentAssignee: assignee('Mengyuan Guan') }).proposedQePOC.displayName)
      .toBe('yaolli')
    expect(rank({ currentAssignee: assignee('Ni (Season) Shen') }).proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.yaolli,
      displayName: 'yaolli',
    })
    expect(rank({ currentAssignee: assignee('Nshen') }).proposalConfidence).toBe(0.82)
    expect(rank({ currentAssignee: assignee('Shen') }).proposedQePOC.displayName).not.toBe('yaolli')
    expect(rank({ currentAssignee: assignee('Ni') }).proposedQePOC.displayName).not.toBe('yaolli')
  })

  it('maps Qiong Wu, Wei (Irene) Jiang, and Menglu to sxiong', () => {
    expect(rank({ currentAssignee: assignee('Qiong Wu') }).proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.sxiong,
      displayName: 'sxiong',
    })
    expect(rank({ currentAssignee: assignee('Wei (Irene) Jiang') }).proposalConfidence).toBe(0.82)
    expect(rank({ currentAssignee: assignee('Menglu') }).proposedQePOC.displayName).toBe('sxiong')
  })

  it('hard-routes Jing Sun to lizhu as unmapped CSS and ignores export domain', () => {
    const ranked = rank({
      currentAssignee: assignee('Jing Sun'),
      summary: 'PDF Export pages fail for the customer',
    })
    expect(ranked.proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.lizhu,
      displayName: 'lizhu',
    })
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('unmapped_css')
    expect(ranked.fallbackReason).toBe('unmapped_css')
    expect(ranked.proposedQePOC.accountId).not.toBe(LIVE_ACCOUNT_IDS.yihu)
    expect(ranked.disposition).toBe('human_review_required')
  })

  it('falls back to lizhu below 0.60 when the assignee and text are unknown', () => {
    const ranked = rank({ currentAssignee: assignee('Unknown Person') })
    expect(ranked.proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.lizhu,
      displayName: 'lizhu',
    })
    expect(ranked.proposalConfidence).toBeLessThan(0.6)
    expect(ranked.abstentionReason).toBe('below_60_unmapped')
    expect(ranked.fallbackReason).toBe('below_60_unmapped')
  })

  it('scores domain-only PDF Export pages to yihu at 0.64', () => {
    const ranked = rank({ summary: 'PDF Export pages' })
    expect(ranked.proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.yihu,
      displayName: 'yihu',
    })
    expect(ranked.proposalConfidence).toBe(0.64)
    expect(ranked.abstentionReason).toBe('below_threshold')
    expect(ranked.fallbackReason).toBeNull()
  })

  it('cannot let historyPriors beat 0.60 so falls to lizhu', () => {
    const ranked = rank({
      historyPriors: [{ accountId: LIVE_ACCOUNT_IDS.yaolli, count: 20 }],
    })
    expect(ranked.proposalConfidence).toBe(0.55)
    expect(ranked.proposedQePOC).toEqual({
      accountId: LIVE_ACCOUNT_IDS.lizhu,
      displayName: 'lizhu',
    })
    expect(ranked.abstentionReason).toBe('below_60_unmapped')
    expect(ranked.fallbackReason).toBe('below_60_unmapped')
  })

  it('returns a frozen ranking without probability labels', () => {
    const ranked = rank({ summary: 'PDF Export pages' })
    expect(Object.isFrozen(ranked)).toBe(true)
    expect(Object.isFrozen(ranked.ranking)).toBe(true)
    expect(Object.isFrozen(ranked.ranking.candidates)).toBe(true)
    expect(ranked.ranking).toMatchObject({ status: 'valid', reason: null })
    expect(ranked.ranking.candidates[0]).not.toHaveProperty('probability')
    expect(JSON.stringify(ranked)).not.toMatch(/probabilit/i)
  })

  it('takes eligible account IDs from the live roster argument including nwang', () => {
    const ranked = rank()
    expect(ranked.ranking.candidates.map((row) => row.accountId).toSorted()).toEqual(
      liveCandidates().map((row) => row.accountId).toSorted(),
    )
    expect(ranked.ranking.candidates.some((row) => row.accountId === LIVE_ACCOUNT_IDS.nwang))
      .toBe(true)
    const withoutNwang = rank({
      candidates: liveCandidates().filter((row) => row.candidateName !== 'nwang'),
    })
    expect(withoutNwang.ranking.candidates.every((row) => row.accountId !== LIVE_ACCOUNT_IDS.nwang))
      .toBe(true)
  })
})
