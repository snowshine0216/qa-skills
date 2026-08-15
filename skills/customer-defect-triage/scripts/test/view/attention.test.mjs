import { describe, expect, it } from 'vitest'
import reviewedPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { humanLookedIn, needsAttention } from '../../lib/view/attention.mjs'
import {
  JIRA_INTEGRATION, botOnlyRow, humanLookedRow, processor, sourceRow, XUYIN,
} from './fixtures.mjs'

describe('humanLookedIn', () => {
  it('treats classifyAuthor human as a look-in and integration or automation as not', () => {
    expect(humanLookedIn([{ author: JIRA_INTEGRATION }], reviewedPolicy)).toBe(false)
    expect(humanLookedIn([{
      author: {
        accountId: reviewedPolicy.automationAccountIds[0],
        displayName: 'Gamma AI',
        accountType: 'app',
      },
    }], reviewedPolicy)).toBe(false)
    expect(humanLookedIn([{
      author: {
        accountId: 'person-xiaoning',
        displayName: 'Xiaoning Cui',
        accountType: 'atlassian',
      },
    }], reviewedPolicy)).toBe(true)
  })
})

describe('needsAttention', () => {
  it('flags BCFR-5960-shaped bot-only rows and not BCVE-9909-shaped human comments', () => {
    expect(needsAttention(botOnlyRow(), reviewedPolicy)).toBe(true)
    expect(needsAttention(humanLookedRow(), reviewedPolicy)).toBe(false)
  })

  it('honors an explicit needsAttention boolean from ingest or overlay', () => {
    expect(needsAttention({ ...botOnlyRow(), needsAttention: false }, reviewedPolicy)).toBe(false)
    expect(needsAttention({ ...humanLookedRow(), needsAttention: true }, reviewedPolicy)).toBe(true)
  })

  it('stays false when escalated, moved, or already roster-processed', () => {
    expect(needsAttention(botOnlyRow({ escalated: true }), reviewedPolicy)).toBe(false)
    expect(needsAttention(botOnlyRow({ movedOutOfScope: true }), reviewedPolicy)).toBe(false)
    expect(needsAttention(botOnlyRow({ processedBy: [processor(XUYIN)] }), reviewedPolicy)).toBe(false)
  })

  it('treats latestComment display names as human unless they are integration or automation', () => {
    expect(needsAttention(sourceRow({
      comments: [],
      latestComment: { authorDisplayName: 'Jira Integration' },
    }), reviewedPolicy)).toBe(true)
    expect(needsAttention(sourceRow({
      comments: [],
      latestComment: { authorDisplayName: 'Automation for Jira' },
    }), reviewedPolicy)).toBe(true)
    expect(needsAttention(sourceRow({
      comments: [],
      latestComment: { authorDisplayName: 'Xiaoning Cui' },
    }), reviewedPolicy)).toBe(false)
  })
})
