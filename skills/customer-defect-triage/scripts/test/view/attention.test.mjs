import { describe, expect, it } from 'vitest'
import reviewedPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { humanLookedIn, needsAttention, rowHumanLookedIn } from '../../lib/view/attention.mjs'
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

  it('ignores the automatic supportsnow link note and still counts a real later comment', () => {
    const supportsnow = {
      accountId: '712020:c545fd1f-ab0a-436a-a3d7-166a8f45d54f',
      displayName: 'supportsnow',
      accountType: 'atlassian',
    }
    const link = 'Linked to Strategy Service case CS10001416. Case details are on this ticket\'s fields'
    const note = { author: supportsnow, excerpt: link }
    const reproduced = { author: supportsnow, excerpt: 'I reproduced this' }
    const human = {
      author: { accountId: 'person-xiaoning', displayName: 'Xiaoning Cui', accountType: 'atlassian' },
    }
    expect(humanLookedIn([note], reviewedPolicy)).toBe(false)
    expect(humanLookedIn([reproduced], reviewedPolicy)).toBe(true)
    expect(humanLookedIn([note, human], reviewedPolicy)).toBe(true)
    expect(humanLookedIn([note, reproduced], reviewedPolicy)).toBe(true)
    const hourNote = {
      comments: [{ author: supportsnow }],
      latestComment: { authorDisplayName: 'supportsnow', excerpt: link },
    }
    expect(rowHumanLookedIn(hourNote, reviewedPolicy)).toBe(false)
    expect(needsAttention(hourNote, reviewedPolicy)).toBe(true)
    expect(rowHumanLookedIn({
      ...hourNote,
      latestComment: { authorDisplayName: 'supportsnow', excerpt: 'I reproduced this' },
    }, reviewedPolicy)).toBe(false)
    expect(rowHumanLookedIn({
      comments: [note, human],
      latestComment: { authorDisplayName: 'Xiaoning Cui', excerpt: 'Already looked' },
    }, reviewedPolicy)).toBe(true)
  })

  it('treats two comments inside ten minutes as unseen and a later pair as a look-in', () => {
    const supportsnow = {
      accountId: '712020:c545fd1f-ab0a-436a-a3d7-166a8f45d54f',
      displayName: 'supportsnow',
      accountType: 'atlassian',
    }
    const human = {
      accountId: '61a94874ebce470067964ca7',
      displayName: 'Prerna Mishra',
      accountType: 'atlassian',
    }
    const at = (offsetMs) => new Date(Date.parse('2026-10-16T17:46:06.432Z') + offsetMs).toISOString()
    const pair = (offsetMs) => ({
      comments: [
        { author: supportsnow, created: at(0) },
        { author: human, created: at(offsetMs) },
      ],
      latestComment: {
        authorDisplayName: 'Prerna Mishra',
        excerpt: 'Customer cannot delete the login',
        at: at(offsetMs),
      },
    })
    const close = pair(6 * 60 * 1000)
    const exact = pair(10 * 60 * 1000)
    const later = pair(10 * 60 * 1000 + 1)
    expect(rowHumanLookedIn(close, reviewedPolicy)).toBe(false)
    expect(needsAttention(close, reviewedPolicy)).toBe(true)
    expect(rowHumanLookedIn(exact, reviewedPolicy)).toBe(false)
    expect(needsAttention(exact, reviewedPolicy)).toBe(true)
    expect(rowHumanLookedIn(later, reviewedPolicy)).toBe(true)
    expect(needsAttention(later, reviewedPolicy)).toBe(false)
    expect(needsAttention({ ...close, escalated: true }, reviewedPolicy)).toBe(false)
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
