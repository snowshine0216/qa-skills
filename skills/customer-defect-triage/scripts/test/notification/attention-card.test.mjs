import { describe, expect, it } from 'vitest'
import mentionDirectory from '../../../config/teams-mention-directory.json' with { type: 'json' }
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'
import { buildAttentionCard } from '../../lib/notification/attention-card.mjs'
import { ATTENTION, NO_COMMENTS } from '../../lib/view/constants.mjs'
import { assignmentPolicyOf } from '../../lib/view/assignment.mjs'

const approval = { decision: 'approved', version: mentionDirectory.version }
const JIRA = 'https://strategyagile.atlassian.net'

const row = (overrides = {}) => ({
  issueKey: 'BCFR-6150',
  summary: 'Library Applications crash on open',
  company: 'Contoso',
  affectedCustomers: 'Northwind',
  inTriage: true,
  unscheduled: true,
  category: 'Unscheduled · Needs human review',
  membershipLabel: null,
  priority: { name: 'High' },
  status: { name: 'In Progress' },
  latestStatus: 'waiting CSS',
  currentAssignee: { accountId: 'css-1', displayName: 'Xiaoning Cui' },
  latestComment: {
    excerpt: 'Jira Integration — automated watch added',
    authorDisplayName: 'Jira Integration',
    at: '2026-08-27T02:12:00.000Z',
  },
  updatedAt: '2026-08-27T02:12:00.000Z',
  disposition: 'human_review_required',
  proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.lizhu, displayName: 'lizhu' },
  proposalConfidence: 0.4,
  abstentionReason: 'css_only',
  proposalWhy: { sentence: 'Xiaoning maps to bizhu or yaolli; no domain hit.' },
  needsAttention: true,
  ...overrides,
})

const build = (overrides = {}, options = {}) => buildAttentionCard({
  row: row(overrides),
  directory: options.directory ?? mentionDirectory,
  approval: options.approval === undefined ? approval : options.approval,
  jiraBaseUrl: JIRA,
})

const cardOf = (built) => built.payload.attachments[0].content
const blobOf = (built) => JSON.stringify(built.payload)
const emailsOf = (built) => (cardOf(built).msteams?.entities ?? []).map((entity) => entity.mentioned.id)

describe('buildAttentionCard', () => {
  it('matches live-row fields without an Assign action', () => {
    const built = build()
    const blob = blobOf(built)
    expect(blob).toContain(`${ATTENTION} · entered`)
    expect(blob).toContain('BCFR-6150')
    expect(blob).toContain(`${JIRA}/browse/BCFR-6150`)
    expect(blob).toContain('Contoso')
    expect(blob).toContain('Library Applications crash on open')
    expect(blob).toContain('Unscheduled · Needs human review')
    expect(blob).toContain('Northwind')
    expect(blob).toContain('High')
    expect(blob).toContain('In Progress')
    expect(blob).toContain('waiting CSS')
    expect(blob).toContain('Xiaoning Cui')
    expect(blob).toContain('Jira Integration — automated watch added')
    expect(blob).toContain('Jira Integration')
    expect(blob).toContain('2026-08-27T02:12:00.000Z')
    expect(blob).toContain('No proposal · lizhu · 40% · css_only')
    expect(blob).toContain('Xiaoning maps to bizhu or yaolli; no domain hit.')
    expect(built.actions).toEqual([])
    expect(blob).not.toMatch(/Action\.(Submit|OpenUrl)/)
    expect(cardOf(built).actions).toBeUndefined()
    expect(emailsOf(built)).toEqual(['yaolli@microstrategy.com'])
    expect(blob).toContain('<at>yaolli@microstrategy.com</at>')
  })

  it('mentions sxiong once when CSS-lead and proposed QE are the same account', () => {
    const built = build({
      issueKey: 'BCED-6593',
      summary: 'Dashboard grid export hang',
      currentAssignee: { displayName: 'Qiong Wu' },
      latestComment: null,
      disposition: 'accepted',
      proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.sxiong, displayName: 'sxiong' },
      proposalConfidence: 0.82,
      abstentionReason: null,
      proposalWhy: { sentence: 'Qiong maps to sxiong; domain grids/dashboard agrees.' },
    })
    expect(blobOf(built)).toContain(NO_COMMENTS)
    expect(blobOf(built)).toContain('sxiong · 82%')
    expect(emailsOf(built)).toEqual(['sxiong@microstrategy.com'])
  })

  it('mentions yaolli and miyan for Mengyuan with an accepted 82% proposal', () => {
    const built = build({
      issueKey: 'BCDA-11406',
      currentAssignee: { displayName: 'Mengyuan Guan' },
      disposition: 'accepted',
      proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.miyan, displayName: 'miyan' },
      proposalConfidence: 0.82,
      abstentionReason: null,
      proposalWhy: { sentence: 'Mengyuan maps to miyan; domain search box agrees.' },
    })
    expect(emailsOf(built)).toEqual([
      'yaolli@microstrategy.com',
      'miyan@microstrategy.com',
    ])
  })

  it('withholds mapped-project delivery when mandatory mention approval is missing', () => {
    const missing = build({}, { approval: null })
    expect(cardOf(missing).type).toBe('AdaptiveCard')
    expect(missing.deliveryBlocked).toBe(true)
    expect(emailsOf(missing)).toEqual([])
    expect(blobOf(missing)).toContain('project lead mention unavailable')
    const unset = buildAttentionCard({
      row: row(), directory: mentionDirectory, jiraBaseUrl: JIRA,
    })
    expect(unset.deliveryBlocked).toBe(true)
    expect(emailsOf(unset)).toEqual([])
  })

  it('sends a card without mentions when approval is rejected or version-mismatched', () => {
    const rejected = build({}, { approval: { decision: 'rejected', version: mentionDirectory.version } })
    expect(cardOf(rejected).type).toBe('AdaptiveCard')
    expect(rejected.deliveryBlocked).toBe(true)
    expect(blobOf(rejected)).toContain('BCFR-6150')
    expect(blobOf(rejected)).not.toContain('<at>')
    const stale = build({}, { approval: { decision: 'approved', version: 'stale' } })
    expect(stale.deliveryBlocked).toBe(true)
    expect(blobOf(stale)).not.toContain('<at>')
  })

  it('sends a Story to the channel with no mention and no assignment', () => {
    const built = build({ issueType: 'Story', customerIssueKind: 'enhancement', escalated: false })
    expect(built.body[0]).toMatchObject({ text: 'Story', weight: 'Bolder', size: 'ExtraLarge', color: 'Attention' })
    expect(emailsOf(built)).toEqual([])
    expect(blobOf(built)).not.toContain('<at>')
    expect(blobOf(built)).not.toContain('AI proposal')
    expect(assignmentPolicyOf(row({ issueType: 'Story' }))).toMatchObject({
      allowed: false, code: 'story_channel_only',
    })
  })

  it('keeps an escalated mapped Defect tagged with its project lead and no assignment', () => {
    const built = build({ issueType: 'Defect', escalated: true })
    expect(built.body[0]).toMatchObject({ text: 'Defect', weight: 'Bolder', size: 'ExtraLarge', color: 'Attention' })
    expect(emailsOf(built)).toEqual(['yaolli@microstrategy.com'])
    expect(blobOf(built)).toContain('<at>yaolli@microstrategy.com</at>')
    expect(blobOf(built)).not.toContain('lizhu')
    expect(assignmentPolicyOf(row({ escalated: true }))).toMatchObject({ allowed: false })
  })

  it('keeps a conflicting CSS alias from adding a second lead to an accepted QE overlap', () => {
    const built = build({
      issueKey: 'BCVE-91',
      currentAssignee: { displayName: 'Qiong Wu' },
      disposition: 'accepted',
      proposedQePOC: { accountId: LIVE_ACCOUNT_IDS.yaolli, displayName: 'yaolli' },
      proposalConfidence: 0.82,
    })
    expect(emailsOf(built)).toEqual(['yaolli@microstrategy.com'])
  })

  it('returns a payload that matches buildAdaptiveCardPayload', () => {
    const built = build()
    expect(built.payload).toEqual(
      buildAdaptiveCardPayload(built.body, built.actions, built.mentions),
    )
  })
})
