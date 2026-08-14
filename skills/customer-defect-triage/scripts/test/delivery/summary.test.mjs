import { describe, expect, it } from 'vitest'
import {
  correctnessKey, deriveDeliverySummary, processorKey,
} from '../../lib/delivery/summary.mjs'
import {
  PCHEN, WED_WINDOW, XUYIN, YAOLLI, action, assignment, campaignAssignments,
  campaignIssues, comment, expectedCampaignCounts, issue,
} from './fixtures.mjs'

const summarize = (overrides = {}) => deriveDeliverySummary({
  issues: campaignIssues(),
  assignments: campaignAssignments(),
  actions: [
    action({ at: Date.parse('2026-08-12T03:00:00.000Z') }),
    action({ actionId: 'act-late-prev', at: Date.parse('2026-08-11T15:00:00.000Z') }),
    action({ actionId: 'act-after', at: Date.parse('2026-08-12T10:30:00.000Z') }),
  ],
  window: WED_WINDOW,
  ...overrides,
})

describe('deriveDeliverySummary', () => {
  it('counts distinct assigned tickets separately from assignment actions', () => {
    const summary = summarize()
    expect(summary.assignedTicketCount).toBe(2)
    expect(summary.assignmentActionCount).toBe(3)
    expect(summary.assignedTicketCount).not.toBe(summary.assignmentActionCount)
    expect(summarize({
      assignments: [assignment(), assignment({ actionId: 'assign-2' })],
    })).toMatchObject({ assignedTicketCount: 1, assignmentActionCount: 2 })
  })

  it('keeps processor and correctness keys distinct', () => {
    const row = issue({ proposedAccountId: XUYIN, lifecycleGeneration: 2 })
    expect(processorKey(row)).toBe('BCDA-3401\u00002')
    expect(correctnessKey(row)).toBe(`BCDA-3401\u00002\u0000${XUYIN}`)
    expect(processorKey(row)).not.toBe(correctnessKey(row))
    const summary = summarize()
    expect(summary.processorKeys).toEqual(expect.arrayContaining([
      'BCDA-3401\u00001', 'BCDA-3401\u00002', 'BCDA-10700\u00001',
    ]))
    expect(summary.correctnessKeys).toEqual(expect.arrayContaining([
      correctnessKey(issue({ issueKey: 'BCDA-3405', proposedAccountId: XUYIN })),
    ]))
    expect(summary.processorKeys).not.toEqual(summary.correctnessKeys)
  })

  it('counts each lifecycle generation separately and does not union processors', () => {
    const first = issue({
      issueKey: 'BCDA-3410', lifecycleGeneration: 1,
      processedBy: [{ accountId: XUYIN }], comments: [comment(XUYIN, 'g1')],
    })
    const second = issue({
      issueKey: 'BCDA-3410', lifecycleGeneration: 2,
      processedBy: [{ accountId: PCHEN }], comments: [comment(PCHEN, 'g2')],
    })
    expect(processorKey(first)).not.toBe(processorKey(second))
    expect(summarize({ issues: [first, second], assignments: [] })).toMatchObject({
      processedIssueCount: 2,
      multiQeProcessedCount: 0,
      perQeProcessedCounts: { [XUYIN]: 1, [PCHEN]: 1 },
    })
  })

  it('counts overall processed issues once per issue across repeated comments', () => {
    const summary = summarize()
    expect(summary.processedIssueCount).toBe(expectedCampaignCounts.processedIssueCount)
    expect(summarize({
      issues: [issue({ comments: [comment(XUYIN, 'c1'), comment(XUYIN, 'c2')] })],
      assignments: [],
    }).processedIssueCount).toBe(1)
  })

  it('attributes one processed issue to each distinct QE and isolates multi-QE', () => {
    const summary = summarize()
    expect(summary.perQeProcessedCounts).toEqual(expectedCampaignCounts.perQeProcessedCounts)
    expect(summary.multiQeProcessedCount).toBe(2)
    expect(summarize({
      issues: [issue({
        processedBy: [{ accountId: XUYIN }, { accountId: XUYIN }, { accountId: PCHEN }],
        comments: [comment(XUYIN, 'a'), comment(XUYIN, 'b'), comment(PCHEN, 'c')],
      })],
      assignments: [],
    })).toMatchObject({
      processedIssueCount: 1,
      multiQeProcessedCount: 1,
      perQeProcessedCounts: { [XUYIN]: 1, [PCHEN]: 1 },
    })
  })

  it('keeps unresolved and no-processing-observed out of processed counts', () => {
    const summary = summarize()
    expect(summary.unresolvedCount).toBe(1)
    expect(summary.noProcessingObservedCount).toBe(1)
    expect(summary.processedIssueCount + summary.unresolvedCount + summary.noProcessingObservedCount)
      .toBe(campaignIssues().length)
  })

  it('includes non-triage source issues in processed counts', () => {
    const summary = summarize()
    expect(summary.processorKeys).toContain('BCDA-10700\u00001')
    expect(summary.perQeProcessedCounts[YAOLLI]).toBe(1)
    expect(summarize({
      issues: [issue({
        issueKey: 'BCDA-10700', inTriage: false, processedBy: [{ accountId: YAOLLI }],
        comments: [comment(YAOLLI, 'c5')],
      })],
      assignments: [],
    }).processedIssueCount).toBe(1)
  })

  it('scores any-match correctness and keeps null denominators null', () => {
    const summary = summarize()
    expect(summary.correctness).toMatchObject({
      decidedCount: 2,
      correctCount: 1,
      incorrectCount: 1,
      pendingCount: 6,
    })
    expect(summary.correctness.accuracy).toEqual({
      value: 0.5, numerator: 1, denominator: 2, sampleSize: 2,
    })
    const empty = summarize({
      issues: [issue({ processedBy: [], comments: [], proposedAccountId: null })],
      assignments: [],
    })
    expect(empty.correctness.accuracy.value).toBeNull()
    expect(empty.correctness.accuracy.denominator).toBe(0)
    expect(JSON.stringify(empty.correctness)).not.toMatch(/"value":0/)
  })

  it('separates 00:00-18:00 primary actions from carried-forward actions', () => {
    const summary = summarize()
    expect(summary.primaryWindowCount).toBe(1)
    expect(summary.carriedForwardCount).toBe(1)
    expect(summarize({
      actions: [
        action({ at: Date.parse('2026-08-12T03:00:00.000Z') }),
        action({ actionId: 'act-2', at: Date.parse('2026-08-12T04:00:00.000Z') }),
        action({ actionId: 'act-late-prev', at: Date.parse('2026-08-11T15:00:00.000Z') }),
      ],
    })).toMatchObject({ primaryWindowCount: 2, carriedForwardCount: 1 })
  })
})
