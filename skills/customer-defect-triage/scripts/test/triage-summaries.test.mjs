import { describe, expect, it } from 'vitest'
import { deriveTriageSummaries } from '../lib/lifecycle/summaries.mjs'

const ENTERED_AT = Date.parse('2026-08-01T00:00:00.000Z')
const HOUR_336 = ENTERED_AT + 14 * 24 * 60 * 60 * 1000
const SUMMARY_KEYS = Object.freeze([
  'Escalated',
  'Unscheduled · AI proposed',
  'Unscheduled · Needs human review',
  'No progress ≥14 days',
])

const row = (overrides = {}) => ({
  inTriage: true,
  processedBy: [],
  ...overrides,
})

const counts = (summaries) => Object.fromEntries(
  SUMMARY_KEYS.map((key) => [key, summaries[key].count]),
)

describe('deriveTriageSummaries', () => {
  it('exactly four keys', () => {
    const summaries = deriveTriageSummaries([
      row({ issueKey: 'BCDA-E', escalated: true }),
      row({
        issueKey: 'BCDA-A', escalated: false, unscheduled: true,
        disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
      }),
      ...['invalid', 'conflict', 'missing_roster', 'below_gate', 'budget'].map((disposition, index) =>
        row({ issueKey: `BCDA-H${index}`, escalated: false, unscheduled: true, disposition })),
    ])

    expect(Object.keys(summaries)).toEqual([...SUMMARY_KEYS])
    expect(counts(summaries)).toEqual({
      Escalated: 1,
      'Unscheduled · AI proposed': 1,
      'Unscheduled · Needs human review': 5,
      'No progress ≥14 days': 0,
    })
    expect(summaries['Escalated'].rows[0].processedBy).toEqual([])
    expect(summaries['Escalated'].rows[0]).not.toHaveProperty('processed')
  })

  it('no-progress overlap', () => {
    const summaries = deriveTriageSummaries([
      row({ issueKey: 'BCDA-E', escalated: true, noProgress14Days: true }),
      row({
        issueKey: 'BCDA-A', escalated: false, unscheduled: true,
        disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
        sourceHistory: [{
          issueKey: 'BCDA-A', enteredAt: ENTERED_AT, createdAt: ENTERED_AT, inTriage: true,
        }],
        now: HOUR_336,
      }),
      row({ issueKey: 'BCDA-H', escalated: false, unscheduled: true, disposition: 'human_review_required' }),
    ])

    expect(Object.keys(summaries)).toEqual([...SUMMARY_KEYS])
    expect(summaries.Escalated.issueKeys).toEqual(['BCDA-E'])
    expect(summaries['Unscheduled · AI proposed'].issueKeys).toEqual(['BCDA-A'])
    expect(summaries['Unscheduled · Needs human review'].issueKeys).toEqual(['BCDA-H'])
    expect(summaries['No progress ≥14 days'].issueKeys).toEqual(['BCDA-E', 'BCDA-A'])
  })

  it('escalated-plus-unscheduled policy exception', () => {
    const summaries = deriveTriageSummaries([
      row({
        issueKey: 'BCDA-X', escalated: true, unscheduled: true, supportOnly: true,
        disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
        noProgress14Days: true,
      }),
    ])
    const classified = summaries.Escalated.rows[0]

    expect(summaries.Escalated.issueKeys).toEqual(['BCDA-X'])
    expect(classified.disposition).toBe('qe_poc_not_applicable_policy_exception')
    expect(classified.ordinaryProposal).toBe(false)
    expect(classified.ordinaryAssignment).toBe(false)
    expect(summaries['Unscheduled · AI proposed'].count).toBe(0)
    expect(summaries['Unscheduled · Needs human review'].count).toBe(0)
    expect(summaries['No progress ≥14 days'].issueKeys).toEqual(['BCDA-X'])
  })

  it('escalated scheduled accepted is still a policy exception', () => {
    const summaries = deriveTriageSummaries([
      row({
        issueKey: 'BCFR-5847', escalated: true, unscheduled: false,
        disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
      }),
    ])
    const classified = summaries.Escalated.rows[0]

    expect(summaries.Escalated.issueKeys).toEqual(['BCFR-5847'])
    expect(classified.ordinaryAssignment).toBe(false)
    expect(classified.ordinaryProposal).toBe(false)
    expect(classified.disposition).toBe('qe_poc_not_applicable_policy_exception')
    expect(summaries['Unscheduled · AI proposed'].count).toBe(0)
    expect(summaries['Unscheduled · Needs human review'].count).toBe(0)
  })

  it('already-processed unscheduled accepted is not assignment eligible', () => {
    const summaries = deriveTriageSummaries([
      row({
        issueKey: 'BCDA-P', escalated: false, unscheduled: true,
        disposition: 'accepted', processedBy: [{ accountId: 'qe-1' }],
      }),
    ])
    const classified = summaries['Unscheduled · AI proposed'].rows[0]

    expect(classified.ordinaryAssignment).toBe(false)
    expect(classified.ordinaryProposal).toBe(false)
    expect(classified.disposition).toBe('not_proposal_eligible')
  })

  it('active-summary exclusion after either write', () => {
    const assigned = row({
      issueKey: 'BCDA-W', escalated: false, unscheduled: true, supportOnly: true,
      disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
      noProgress14Days: true,
      command: {
        commandId: 'cmd-w', actionKind: 'assign', state: 'partial',
        remoteWrites: { assignee: true, serviceComment: false },
      },
      receipts: [],
      now: ENTERED_AT,
    })
    const summaries = deriveTriageSummaries([assigned])

    expect(Object.keys(summaries)).toEqual([...SUMMARY_KEYS])
    expect(counts(summaries)).toEqual({
      Escalated: 0,
      'Unscheduled · AI proposed': 0,
      'Unscheduled · Needs human review': 0,
      'No progress ≥14 days': 0,
    })
  })

  it('drops unscheduled HRR from Needs review when a human already commented', () => {
    const summaries = deriveTriageSummaries([
      row({
        issueKey: 'BCFR-5851', inTriage: true, escalated: false, unscheduled: true,
        disposition: 'human_review_required',
        comments: [{
          author: {
            accountId: 'person-xiaoning',
            displayName: 'Xiaoning Cui',
            accountType: 'atlassian',
          },
        }],
      }),
    ])
    expect(summaries['Unscheduled · Needs human review'].count).toBe(0)
  })

  it('keeps unscheduled HRR on Needs review when only Jira Integration commented', () => {
    const summaries = deriveTriageSummaries([
      row({
        issueKey: 'BCSA-5409', inTriage: true, escalated: false, unscheduled: true,
        disposition: 'human_review_required',
        comments: [{
          author: {
            accountId: '712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c',
            displayName: 'Jira Integration',
            accountType: 'app',
          },
        }],
      }),
    ])
    expect(summaries['Unscheduled · Needs human review'].count).toBe(1)
  })

  it('keeps unscheduled accepted on AI proposed when a human also commented', () => {
    const summaries = deriveTriageSummaries([
      row({
        issueKey: 'BCIN-8640', inTriage: true, escalated: false, unscheduled: true,
        disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
        comments: [{
          author: {
            accountId: 'person-xiaoning',
            displayName: 'Xiaoning Cui',
            accountType: 'atlassian',
          },
        }],
      }),
    ])
    expect(summaries['Unscheduled · AI proposed'].count).toBe(1)
    expect(summaries['Unscheduled · Needs human review'].count).toBe(0)
  })
})
