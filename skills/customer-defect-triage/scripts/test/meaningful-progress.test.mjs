import { describe, expect, it } from 'vitest'
import { reduceLifecycle } from '../lib/lifecycle/generation.mjs'
import {
  deriveHydratedMeaningfulProgress,
  deriveMeaningfulProgress,
} from '../lib/lifecycle/progress.mjs'

const ISSUE_KEY = 'BCDA-10700'
const ENTERED_AT = Date.parse('2026-08-01T00:00:00.000Z')
const PROGRESS_AT = ENTERED_AT + 2 * 60 * 60 * 1000

const entry = Object.freeze({
  issueKey: ISSUE_KEY,
  enteredAt: ENTERED_AT,
  createdAt: ENTERED_AT,
  fetchAt: ENTERED_AT,
  inTriage: true,
})

describe('deriveMeaningfulProgress', () => {
  it('each qualifying progress type updates lastMeaningfulProgressAt', () => {
    expect(deriveMeaningfulProgress({
      enteredAt: ENTERED_AT, events: [], observations: [], commands: [],
    }).lastMeaningfulProgressAt).toBe(ENTERED_AT)

    const jiraEvents = [
      { at: PROGRESS_AT, kind: 'status_transition' },
      { at: PROGRESS_AT, kind: 'resolution_transition' },
      { at: PROGRESS_AT, kind: 'assignee_change' },
      { at: PROGRESS_AT, kind: 'processed_by_change', processedBy: ['qe-1'] },
      { at: PROGRESS_AT, kind: 'reproduction_transition' },
      { at: PROGRESS_AT, kind: 'information_request_transition' },
      { at: PROGRESS_AT, kind: 'blocker_transition' },
    ]
    for (const event of jiraEvents) {
      expect(deriveMeaningfulProgress({
        enteredAt: ENTERED_AT, events: [event], observations: [], commands: [],
      }).lastMeaningfulProgressAt).toBe(PROGRESS_AT)
    }

    const comments = [
      { at: PROGRESS_AT, authorKind: 'human', kind: 'progress_comment' },
      { at: PROGRESS_AT, authorKind: 'qe', kind: 'progress_comment' },
      {
        at: PROGRESS_AT, authorKind: 'automation', accepted: true,
        kind: 'progress_comment', outcome: 'information_requested',
      },
    ]
    for (const observation of comments) {
      expect(deriveMeaningfulProgress({
        enteredAt: ENTERED_AT, events: [], observations: [observation], commands: [],
      }).lastMeaningfulProgressAt).toBe(PROGRESS_AT)
    }

    const viaLifecycle = reduceLifecycle({
      sourceHistory: [entry, { at: PROGRESS_AT, kind: 'processed_by_change', processedBy: ['qe-1'] }],
      observations: [{ at: PROGRESS_AT, authorKind: 'human', kind: 'progress_comment' }],
      commands: [],
      now: PROGRESS_AT,
    })
    expect(viaLifecycle.lastMeaningfulProgressAt).toBe(PROGRESS_AT)
  })

  it('non-qualifying fetch/cosmetic/model/delivery/acknowledgement events do not reset the clock', () => {
    const later = ENTERED_AT + 6 * 60 * 60 * 1000
    const events = [
      { at: later, kind: 'scheduler_fetch' },
      { at: later, kind: 'jira_updated' },
      { at: later, kind: 'cosmetic' },
      { at: later, kind: 'unchanged_model_rerun' },
    ]
    const observations = [
      { at: later, authorKind: 'automation', accepted: false, outcome: 'confirmed' },
    ]
    const commands = [
      { at: later, kind: 'teams_delivery' },
      { at: later, kind: 'feishu_delivery' },
      { at: later, kind: 'warning_acknowledgement' },
    ]

    expect(deriveMeaningfulProgress({
      enteredAt: ENTERED_AT, events, observations, commands,
    }).lastMeaningfulProgressAt).toBe(ENTERED_AT)

    const viaLifecycle = reduceLifecycle({
      sourceHistory: [entry, ...events],
      observations,
      commands,
      now: later,
    })
    expect(viaLifecycle.lastMeaningfulProgressAt).toBe(ENTERED_AT)
    expect(viaLifecycle.noProgress14Days).toBe(false)
  })

  it('uses a QE progress comment and ignores cosmetic Jira updated', () => {
    const createdAt = '2026-07-01T00:00:00.000Z'
    const progressAt = '2026-07-30T16:00:00.000Z'
    const updatedAt = '2026-08-13T16:00:00.000Z'
    const classifyAuthorKind = (author) => author?.accountType === 'atlassian' ? 'qe' : 'automation'
    expect(deriveHydratedMeaningfulProgress({
      createdAt,
      comments: [{
        created: progressAt,
        author: { accountId: 'qe-1', accountType: 'atlassian' },
      }],
      changelog: [{ created: updatedAt, items: [{ field: 'updated' }] }],
      classifyAuthorKind,
    })).toBe(progressAt)
    expect(deriveHydratedMeaningfulProgress({
      createdAt,
      comments: [{
        created: updatedAt,
        author: { accountId: 'bot', accountType: 'app' },
      }],
      changelog: [{ created: updatedAt, items: [{ field: 'updated' }] }],
      classifyAuthorKind,
    })).toBe(createdAt)
  })
})
