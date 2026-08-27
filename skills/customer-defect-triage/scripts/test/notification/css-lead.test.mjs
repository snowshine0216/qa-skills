import { describe, expect, it } from 'vitest'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import mentionDirectory from '../../../config/teams-mention-directory.json' with { type: 'json' }
import { cssLeadName } from '../../lib/notification/css-lead.mjs'
import {
  mentionApprovalMatches,
  mentionDirectoryVersion,
  resolveAttentionMentions,
  validateMentionDirectory,
} from '../../lib/notification/mention-directory.mjs'
import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'

describe('cssLeadName', () => {
  it.each([
    ['Qiong Wu', 'sxiong'],
    ['qiong', 'sxiong'],
    ['wjiang', 'sxiong'],
    ['Irene', 'sxiong'],
    ['Xia Menglu', 'sxiong'],
    ['Menglu', 'sxiong'],
    ['Lulu', 'sxiong'],
  ])('maps %s to sxiong', (displayName, lead) => {
    expect(cssLeadName({ displayName })).toBe(lead)
    expect(cssLeadName(displayName)).toBe(lead)
  })

  it.each([
    ['Xiaoning Cui', 'yaolli'],
    ['xiaoning', 'yaolli'],
    ['Mengyuan Guan', 'yaolli'],
    ['mengyuan', 'yaolli'],
    ['Nshen', 'yaolli'],
    ['Season Shen', 'yaolli'],
    ['Ni (Season)', 'yaolli'],
  ])('maps %s to yaolli', (displayName, lead) => {
    expect(cssLeadName({ displayName })).toBe(lead)
  })

  it.each([
    'Jing Sun',
    'Jian Li',
    'Cheng Qi',
    'Unassigned',
    'Sergio',
    '',
    null,
    undefined,
  ])('has no CSS-lead for %s', (displayName) => {
    expect(cssLeadName({ displayName })).toBeNull()
    expect(cssLeadName(displayName)).toBeNull()
  })

  it('has no CSS-lead when the assignee has no account', () => {
    expect(cssLeadName({ accountId: null, displayName: null })).toBeNull()
    expect(cssLeadName({})).toBeNull()
  })
})

const approval = { decision: 'approved', version: mentionDirectory.version }

const row = (overrides = {}) => ({
  issueKey: 'BCDA-1',
  needsAttention: true,
  currentAssignee: { displayName: 'Qiong Wu' },
  disposition: 'human_review_required',
  proposedQePOC: null,
  proposalConfidence: null,
  ...overrides,
})

const emailsOf = (mentions) => mentions.map((mention) => mention.mentioned.id)

describe('teams mention directory', () => {
  it('validates the live roster including nwang and no operator-directory emails', () => {
    const loaded = validateMentionDirectory(mentionDirectory)
    expect(loaded.schemaVersion).toBe('customer-defect-triage/teams-mention-directory/v1')
    expect(loaded.version).toBe(mentionDirectoryVersion(loaded.entries))
    expect(loaded.entries.map((entry) => entry.displayName)).toEqual([
      'sxiong', 'yaolli', 'lizhu', 'pchen', 'xuyin', 'xuezhang', 'bxu',
      'yatong', 'yihu', 'miyan', 'bizhu', 'shuanwang', 'nwang',
    ])
    expect(loaded.entries.find((entry) => entry.displayName === 'nwang')).toMatchObject({
      accountId: LIVE_ACCOUNT_IDS.nwang,
      corpEmail: 'nwang@microstrategy.com',
    })
    expect(JSON.stringify(directory)).not.toMatch(/email/i)
    expect(JSON.stringify(directory)).not.toMatch(/@microstrategy\.com/)
  })

  it('mentions Qiong plus sxiong at 82% once', () => {
    const mentions = resolveAttentionMentions({
      row: row({
        disposition: 'accepted',
        proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.sxiong, displayName: 'sxiong' },
        proposalConfidence: 0.82,
      }),
      directory: mentionDirectory,
      approval,
    })
    expect(emailsOf(mentions)).toEqual(['sxiong@microstrategy.com'])
  })

  it('mentions Mengyuan CSS-lead yaolli and miyan at 82%', () => {
    const mentions = resolveAttentionMentions({
      row: row({
        currentAssignee: { displayName: 'Mengyuan Guan' },
        disposition: 'accepted',
        proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.miyan, displayName: 'miyan' },
        proposalConfidence: 0.82,
      }),
      directory: mentionDirectory,
      approval,
    })
    expect(emailsOf(mentions)).toEqual([
      'yaolli@microstrategy.com',
      'miyan@microstrategy.com',
    ])
  })

  it('treats a missing approval as a match and rejects unapproved or stale versions', () => {
    expect(mentionApprovalMatches(mentionDirectory, null)).toBe(true)
    expect(mentionApprovalMatches(mentionDirectory, undefined)).toBe(true)
    expect(mentionApprovalMatches(mentionDirectory, approval)).toBe(true)
    expect(mentionApprovalMatches(mentionDirectory, {
      decision: 'rejected', version: mentionDirectory.version,
    })).toBe(false)
    expect(mentionApprovalMatches(mentionDirectory, {
      decision: 'approved', version: 'stale',
    })).toBe(false)
  })

  it('mentions when approval is missing and omits them when rejected or mismatched', () => {
    const input = {
      row: row({ currentAssignee: { displayName: 'Xiaoning Cui' } }),
      directory: mentionDirectory,
    }
    expect(emailsOf(resolveAttentionMentions({ ...input, approval: null })))
      .toEqual(['yaolli@microstrategy.com'])
    expect(emailsOf(resolveAttentionMentions({ ...input })))
      .toEqual(['yaolli@microstrategy.com'])
    expect(resolveAttentionMentions({
      ...input, approval: { decision: 'rejected', version: mentionDirectory.version },
    })).toEqual([])
    expect(resolveAttentionMentions({
      ...input, approval: { decision: 'approved', version: 'stale' },
    })).toEqual([])
  })

  it('skips a CSS-lead with no directory email and still returns other mentions', () => {
    const entries = mentionDirectory.entries.filter((entry) => entry.displayName !== 'yaolli')
    const partial = {
      schemaVersion: mentionDirectory.schemaVersion,
      version: mentionDirectoryVersion(entries),
      entries,
    }
    const mentions = resolveAttentionMentions({
      row: row({
        currentAssignee: { displayName: 'Mengyuan Guan' },
        disposition: 'accepted',
        proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.miyan, displayName: 'miyan' },
        proposalConfidence: 0.82,
      }),
      directory: partial,
      approval: { decision: 'approved', version: partial.version },
    })
    expect(emailsOf(mentions)).toEqual(['miyan@microstrategy.com'])
  })
})

