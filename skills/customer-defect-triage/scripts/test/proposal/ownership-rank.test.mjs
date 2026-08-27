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
const lizhu = () => ({
  accountId: LIVE_ACCOUNT_IDS.lizhu,
  displayName: 'lizhu',
})

const both = (name) => ({
  accountId: LIVE_ACCOUNT_IDS[name],
  displayName: name,
})

describe('rankOwnership', () => {
  it('falls back to lizhu at 0.40 when Xiaoning CSS has no domain', () => {
    const ranked = rank({ currentAssignee: assignee('Xiaoning Cui') })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_only')
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Xiaoning (mapped to: bizhu or yaolli), but no matching domain; fallback lizhu.',
    )
  })

  it('proposes yaolli at 0.82 when Xiaoning CSS and selector/RWD agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Xiaoning Cui'),
      summary: 'SelectorBackend RWD dashboard fails to render',
    })
    expect(ranked.proposedQePOC).toEqual(both('yaolli'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.disposition).toBe('accepted')
    expect(ranked.abstentionReason).toBeNull()
    expect(ranked.fallbackReason).toBeNull()
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Xiaoning (mapped to: yaolli), so proposed to yaolli. Domain falls into selector/RWD.',
    )
    expect(ranked.proposalWhy).toMatchObject({
      case: 'both',
      cssDisplayName: 'Xiaoning',
      cssQe: 'yaolli',
      domainLabel: 'selector/RWD',
      domainQe: 'yaolli',
    })
    expect(rank({
      currentAssignee: assignee('Xiaoning Cui'),
      summary: 'RWD dashboard fails to render',
    })).toMatchObject({
      proposedQePOC: both('yaolli'),
      proposalConfidence: 0.82,
      proposalWhy: { cssQe: 'yaolli', domainLabel: 'selector/RWD', domainQe: 'yaolli' },
    })
  })

  it('proposes bizhu at 0.82 when Xiaoning CSS and workflow/promptbackend agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Xiaoning Cui'),
      summary: 'workflow promptbackend timeout',
    })
    expect(ranked.proposedQePOC).toEqual(both('bizhu'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.proposalWhy).toMatchObject({
      case: 'both',
      cssQe: 'bizhu',
      domainLabel: 'workflow',
      domainQe: 'bizhu',
    })
  })

  it('falls back to lizhu at 0.40 when Xiaoning CSS conflicts with report domain', () => {
    const ranked = rank({
      currentAssignee: assignee('Xiaoning Cui'),
      summary: 'Report dashboard fails to render',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_domain_conflict')
    expect(ranked.fallbackReason).toBe('css_domain_conflict')
    expect(ranked.disposition).toBe('human_review_required')
    expect(ranked.proposalWhy).toEqual({
      case: 'css_domain_conflict',
      sentence: 'Current assignee is Xiaoning (mapped to: bizhu or yaolli), but domain falls into report (xuyin); fallback lizhu.',
      cssDisplayName: 'Xiaoning',
      cssQe: 'bizhu or yaolli',
      domainLabel: 'report',
      domainQe: 'xuyin',
    })
  })

  it('maps Mengyuan with no domain to the declared OR list', () => {
    const ranked = rank({ currentAssignee: assignee('Mengyuan Guan') })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_only')
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Mengyuan (mapped to: miyan, xuezhang or yaolli), but no matching domain; fallback lizhu.',
    )
  })

  it('uses Mengyuan plus panel stack as css_domain_conflict', () => {
    const ranked = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'panel stack theme fails',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_domain_conflict')
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Mengyuan (mapped to: miyan, xuezhang or yaolli), but domain falls into panel stack (yatong); fallback lizhu.',
    )
  })

  it('proposes miyan when Mengyuan CSS and liquid glass / cache agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'liquid glass cache miss',
    })
    expect(ranked.proposedQePOC).toEqual(both('miyan'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.proposalWhy.cssQe).toBe('miyan')
  })

  it('proposes pchen when Nshen CSS and Mapbox agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Nshen'),
      summary: 'Mapbox layer fails',
    })
    expect(ranked.proposedQePOC).toEqual(both('pchen'))
    expect(rank({
      currentAssignee: assignee('Ni (Season) Shen'),
      summary: 'Mapbox layer fails',
    }).proposedQePOC).toEqual(both('pchen'))
  })

  it('proposes yihu when Nshen CSS and PDF Export / FTP agree', () => {
    expect(rank({
      currentAssignee: assignee('Nshen'),
      summary: 'PDF Export FTP pages',
    }).proposedQePOC).toEqual(both('yihu'))
  })

  it('names the agreed QE domain, not an earlier haystack hit, in the both sentence', () => {
    const ranked = rank({
      currentAssignee: assignee('Ni (Season) Shen'),
      summary: 'Export to Excel from cube-based dashboard grid fails with Report cache',
    })
    expect(ranked.proposedQePOC).toEqual(both('yihu'))
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Nshen (mapped to: yihu), so proposed to yihu. Domain falls into export.',
    )
    expect(ranked.proposalWhy.domainQe).toBe('yihu')
    expect(ranked.proposalWhy.domainLabel).toBe('export')
  })

  it('proposes xuyin when Wei (Irene) Jiang or wjiang CSS and report agree', () => {
    expect(rank({
      currentAssignee: assignee('Wei (Irene) Jiang'),
      summary: 'Report dashboard fails to render',
    }).proposedQePOC).toEqual(both('xuyin'))
    expect(rank({
      currentAssignee: assignee('wjiang'),
      summary: 'Report dashboard fails to render',
    }).proposedQePOC).toEqual(both('xuyin'))
  })

  it('proposes yatong when Wei (Irene) Jiang CSS and panel stack agree', () => {
    expect(rank({
      currentAssignee: assignee('Wei (Irene) Jiang'),
      summary: 'panel stack theme fails',
    }).proposedQePOC).toEqual(both('yatong'))
  })

  it('maps Qiong to sxiong and Menglu or Lulu to nwang with no domain as lizhu css_only', () => {
    const qiong = rank({ currentAssignee: assignee('Qiong Wu') })
    expect(qiong).toMatchObject({
      proposedQePOC: lizhu(),
      proposalConfidence: 0.4,
      abstentionReason: 'css_only',
    })
    expect(qiong.proposalWhy.sentence).toBe(
      'Current assignee is Qiong (mapped to: sxiong), but no matching domain; fallback lizhu.',
    )
    const menglu = rank({ currentAssignee: assignee('Menglu') })
    expect(menglu.proposedQePOC).toEqual(lizhu())
    expect(menglu.proposalConfidence).toBe(0.4)
    expect(menglu.abstentionReason).toBe('css_only')
    expect(menglu.proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), but no matching domain; fallback lizhu.',
    )
    const lulu = rank({ currentAssignee: assignee('Lulu') })
    expect(lulu.proposedQePOC).toEqual(lizhu())
    expect(lulu.proposalConfidence).toBe(0.4)
    expect(lulu.abstentionReason).toBe('css_only')
    expect(lulu.proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), but no matching domain; fallback lizhu.',
    )
    expect(rank({ currentAssignee: assignee('Shen') }).abstentionReason).toBe('below_60_unmapped')
    expect(rank({ currentAssignee: assignee('Ni') }).abstentionReason).toBe('below_60_unmapped')
  })

  it('hard-routes Jing Sun to lizhu as unmapped CSS and ignores export domain', () => {
    const ranked = rank({
      currentAssignee: assignee('Jing Sun'),
      summary: 'PDF Export pages fail for the customer',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('unmapped_css')
    expect(ranked.fallbackReason).toBe('unmapped_css')
    expect(ranked.proposedQePOC.accountId).not.toBe(LIVE_ACCOUNT_IDS.yihu)
    expect(ranked.disposition).toBe('human_review_required')
    expect(ranked.proposalWhy.sentence)
      .toBe('Current assignee is Jing Sun (unmapped CSS); fallback lizhu.')
  })

  it('falls back to lizhu below 0.60 when the assignee and text are unknown', () => {
    const ranked = rank({ currentAssignee: assignee('Unknown Person') })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBeLessThan(0.6)
    expect(ranked.abstentionReason).toBe('below_60_unmapped')
    expect(ranked.fallbackReason).toBe('below_60_unmapped')
    expect(ranked.proposalWhy.sentence)
      .toBe('No CSS map and no matching domain; fallback lizhu.')
  })

  it('falls back to lizhu at 0.40 for domain-only PDF Export pages', () => {
    const ranked = rank({ summary: 'PDF Export pages' })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('domain_only')
    expect(ranked.fallbackReason).toBe('domain_only')
    expect(ranked.proposalWhy.sentence)
      .toBe('Domain falls into export (yihu), but no CSS map; fallback lizhu.')
    expect(ranked.proposalWhy).toMatchObject({
      case: 'domain_only',
      domainLabel: 'export',
      domainQe: 'yihu',
    })
  })

  it('cannot let historyPriors beat 0.60 so falls to lizhu', () => {
    const ranked = rank({
      historyPriors: [{ accountId: LIVE_ACCOUNT_IDS.yaolli, count: 20 }],
    })
    expect(ranked.proposalConfidence).toBe(0.55)
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.abstentionReason).toBe('below_60_unmapped')
    expect(ranked.fallbackReason).toBe('below_60_unmapped')
  })

  it('never proposes nwang even when library-web-mobile is the only domain hit', () => {
    const ranked = rank({ summary: 'library server timeout' })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposedQePOC.displayName).not.toBe('nwang')
    expect(ranked.abstentionReason).toBe('domain_only')
    expect(ranked.proposalWhy).toMatchObject({
      case: 'domain_only',
      domainLabel: 'library-web-mobile',
      domainQe: 'nwang',
    })
  })

  it('proposes nwang at 0.82 when Menglu CSS and login agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Menglu'),
      summary: 'login fails for the customer',
    })
    expect(ranked.proposedQePOC).toEqual(both('nwang'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.disposition).toBe('accepted')
    expect(ranked.abstentionReason).toBeNull()
    expect(ranked.fallbackReason).toBeNull()
    expect(ranked.proposalWhy).toMatchObject({
      case: 'both',
      cssDisplayName: 'Menglu',
      cssQe: 'nwang',
      domainLabel: 'auth/login',
      domainQe: 'nwang',
    })
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into auth/login.',
    )
  })

  it('proposes nwang at 0.82 when Menglu CSS and BCSA project agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Menglu'),
      project: 'BCSA',
    })
    expect(ranked.proposedQePOC).toEqual(both('nwang'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.disposition).toBe('accepted')
    expect(ranked.abstentionReason).toBeNull()
    expect(ranked.fallbackReason).toBeNull()
    expect(ranked.proposalWhy).toMatchObject({
      case: 'both',
      cssQe: 'nwang',
      domainLabel: 'sec auth',
      domainQe: 'nwang',
    })
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into sec auth.',
    )
  })

  it('proposes nwang at 0.82 when Menglu CSS and sec auth agree', () => {
    const ranked = rank({
      currentAssignee: assignee('Menglu'),
      summary: 'sec auth handshake fails',
    })
    expect(ranked.proposedQePOC).toEqual(both('nwang'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.disposition).toBe('accepted')
    expect(ranked.abstentionReason).toBeNull()
    expect(ranked.proposalWhy.domainLabel).toBe('sec auth')
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into sec auth.',
    )
  })

  it('proposes sxiong at 0.82 when Qiong CSS and grid or dashboard agree', () => {
    const grid = rank({
      currentAssignee: assignee('Qiong Wu'),
      summary: 'grid layout fails',
    })
    expect(grid.proposedQePOC).toEqual(both('sxiong'))
    expect(grid.proposalConfidence).toBe(0.82)
    expect(grid.proposalWhy).toMatchObject({
      case: 'both',
      cssQe: 'sxiong',
      domainLabel: 'grids/dashboard',
      domainQe: 'sxiong',
    })
    expect(grid.proposalWhy.sentence).toBe(
      'Current assignee is Qiong (mapped to: sxiong), so proposed to sxiong. Domain falls into grids/dashboard.',
    )
    expect(rank({
      currentAssignee: assignee('Qiong Wu'),
      summary: 'dashboard widget fails',
    }).proposedQePOC).toEqual(both('sxiong'))
  })

  it('falls back to lizhu when Qiong CSS conflicts with login domain', () => {
    const ranked = rank({
      currentAssignee: assignee('Qiong Wu'),
      summary: 'login fails for the customer',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_domain_conflict')
    expect(ranked.proposalWhy).toMatchObject({
      case: 'css_domain_conflict',
      cssQe: 'sxiong',
      domainLabel: 'auth/login',
      domainQe: 'nwang',
    })
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Qiong (mapped to: sxiong), but domain falls into auth/login (nwang); fallback lizhu.',
    )
  })

  it('falls back to lizhu at 0.40 for domain-only login', () => {
    const ranked = rank({ summary: 'login fails for the customer' })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('domain_only')
    expect(ranked.proposalWhy).toMatchObject({
      case: 'domain_only',
      domainLabel: 'auth/login',
      domainQe: 'nwang',
    })
    expect(ranked.proposalWhy.sentence).toBe(
      'Domain falls into auth/login (nwang), but no CSS map; fallback lizhu.',
    )
  })

  it('does not treat AutoDev "the reported bug" as an xuyin report domain for Mengyuan', () => {
    const ranked = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'General GUI issue',
      latestComment: 'the reported bug',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_only')
    expect(ranked.fallbackReason).toBe('css_only')
    expect(ranked.disposition).toBe('human_review_required')
    expect(ranked.proposalWhy.case).toBe('css_only')
    expect(ranked.proposalWhy.case).not.toBe('css_domain_conflict')
    expect(ranked.proposalWhy.domainQe).not.toBe('xuyin')
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Mengyuan (mapped to: miyan, xuezhang or yaolli), but no matching domain; fallback lizhu.',
    )
  })

  it('proposes yaolli at 0.82 when Mengyuan CSS and Calendar filter or Filter related agree', () => {
    const calendar = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'Calendar filter fails to apply',
    })
    expect(calendar.proposedQePOC).toEqual(both('yaolli'))
    expect(calendar.proposalConfidence).toBeGreaterThanOrEqual(0.8)
    expect(calendar.disposition).toBe('accepted')
    expect(calendar.abstentionReason).toBeNull()
    expect(calendar.fallbackReason).toBeNull()
    expect(calendar.proposalWhy).toMatchObject({
      case: 'both',
      cssQe: 'yaolli',
      domainQe: 'yaolli',
    })
    const related = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'Filter related',
    })
    expect(related.proposedQePOC).toEqual(both('yaolli'))
    expect(related.proposalConfidence).toBeGreaterThanOrEqual(0.8)
    expect(related.disposition).toBe('accepted')
    expect(related.proposalWhy.cssQe).toBe('yaolli')
    const filters = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'Calendar filters fail to apply',
    })
    expect(filters.proposedQePOC).toEqual(both('yaolli'))
    expect(filters.disposition).toBe('accepted')
  })

  it('keeps Jing Sun unmapped lizhu even when chapter filter is in the haystack', () => {
    const ranked = rank({
      currentAssignee: assignee('Jing Sun'),
      summary: 'chapter filter does not apply',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('unmapped_css')
    expect(ranked.fallbackReason).toBe('unmapped_css')
    expect(ranked.disposition).toBe('human_review_required')
    expect(ranked.proposalWhy.case).toBe('unmapped_css')
    expect(ranked.proposalWhy.domainQe).toBeNull()
    expect(ranked.proposalWhy.sentence)
      .toBe('Current assignee is Jing Sun (unmapped CSS); fallback lizhu.')
  })

  it('does not inject nwang domain for Cheng Qi BCSA without auth words', () => {
    const ranked = rank({
      issueKey: 'BCSA-4944',
      currentAssignee: assignee('Cheng Qi'),
      project: 'BCSA',
      summary: 'crash dump without a stack',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBeLessThan(0.6)
    expect(ranked.proposedQePOC.displayName).not.toBe('nwang')
    expect(ranked.abstentionReason).toBe('below_60_unmapped')
    expect(ranked.fallbackReason).toBe('below_60_unmapped')
    expect(ranked.disposition).toBe('human_review_required')
    expect(ranked.proposalWhy.case).toBe('below_60_unmapped')
    expect(ranked.proposalWhy.domainQe).not.toBe('nwang')
    expect(ranked.proposalWhy.sentence).not.toMatch(/sec auth/)
    expect(ranked.proposalWhy.sentence).toBe(
      'No CSS map and no matching domain; fallback lizhu.',
    )
  })

  it('still both-hits nwang for Menglu BCSA without auth words (shi_allocSmall2.cold)', () => {
    const ranked = rank({
      issueKey: 'BCSA-5619',
      currentAssignee: assignee('Menglu'),
      project: 'BCSA',
      summary: 'shi_allocSmall2.cold',
    })
    expect(ranked.proposedQePOC).toEqual(both('nwang'))
    expect(ranked.proposalConfidence).toBe(0.82)
    expect(ranked.disposition).toBe('accepted')
    expect(ranked.abstentionReason).toBeNull()
    expect(ranked.fallbackReason).toBeNull()
    expect(ranked.proposalWhy).toMatchObject({
      case: 'both',
      cssDisplayName: 'Menglu',
      cssQe: 'nwang',
      domainLabel: 'sec auth',
      domainQe: 'nwang',
    })
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into sec auth.',
    )
  })

  it('keeps css_only and multi-name OR-sets as lizhu at 0.40 without picking mappedQes[0]', () => {
    const ranked = rank({
      currentAssignee: assignee('Mengyuan Guan'),
      summary: 'Formatting related GUI issue',
    })
    expect(ranked.proposedQePOC).toEqual(lizhu())
    expect(ranked.proposalConfidence).toBe(0.4)
    expect(ranked.abstentionReason).toBe('css_only')
    expect(ranked.disposition).toBe('human_review_required')
    expect(ranked.proposedQePOC.displayName).not.toBe('miyan')
    expect(ranked.proposalWhy.cssQe).toBe('miyan, xuezhang or yaolli')
    expect(ranked.proposalWhy.sentence).toBe(
      'Current assignee is Mengyuan (mapped to: miyan, xuezhang or yaolli), but no matching domain; fallback lizhu.',
    )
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
    expect(ranked.proposedQePOC.displayName).not.toBe('nwang')
  })
})
