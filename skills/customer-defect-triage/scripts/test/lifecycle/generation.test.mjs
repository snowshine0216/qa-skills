import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { reduceLifecycle } from '../../lib/lifecycle/generation.mjs'
import { sha256 } from '../../lib/sha256.mjs'

const ISSUE_KEY = 'BCDA-10700'
const ENTERED_AT = Date.parse('2026-08-01T00:00:00.000Z')

const TIMELINE = Object.freeze([
  Object.freeze({
    issueKey: ISSUE_KEY,
    enteredAt: ENTERED_AT,
    createdAt: ENTERED_AT,
    fetchAt: ENTERED_AT + 60 * 60 * 1000,
    inTriage: true,
  }),
  Object.freeze({
    at: ENTERED_AT + 60 * 60 * 1000,
    kind: 'scheduler_fetch',
  }),
])
const HOUR_336 = TIMELINE[0].enteredAt + 14 * 24 * 60 * 60 * 1000

const reduce = ({ sourceHistory, observations = [], commands = [], now }) =>
  reduceLifecycle({ sourceHistory, observations, commands, now })

const expectedGenerationId = (issueKey, enteredAt) => sha256(canonicalJson({ issueKey, enteredAt }))

describe('reduceLifecycle', () => {
  it('first entry reconstructs enteredAt and generation id', () => {
    const result = reduce({ sourceHistory: TIMELINE, now: ENTERED_AT })
    const rebuilt = reduce({ sourceHistory: TIMELINE, now: HOUR_336 })

    expect(result.issueKey).toBe(ISSUE_KEY)
    expect(result.enteredAt).toBe(TIMELINE[0].enteredAt)
    expect(result.exitedAt).toBeNull()
    expect(result.lifecycleGeneration).toBe(1)
    expect(result.generationId).toBe(expectedGenerationId(ISSUE_KEY, TIMELINE[0].enteredAt))
    expect(result.generationId).toBe(rebuilt.generationId)
    expect(result.generations).toEqual([
      expect.objectContaining({
        generationId: result.generationId,
        lifecycleGeneration: 1,
        enteredAt: TIMELINE[0].enteredAt,
        exitedAt: null,
      }),
    ])
  })

  it('exit then re-entry starts a new generation and new baseline', () => {
    const exitedAt = ENTERED_AT + 3 * 24 * 60 * 60 * 1000
    const reenteredAt = ENTERED_AT + 5 * 24 * 60 * 60 * 1000
    const sourceHistory = [
      { issueKey: ISSUE_KEY, enteredAt: ENTERED_AT, createdAt: ENTERED_AT, inTriage: true },
      { at: exitedAt, inTriage: false },
      { at: reenteredAt, inTriage: true },
    ]

    const result = reduce({ sourceHistory, now: reenteredAt })
    const firstGenerationId = expectedGenerationId(ISSUE_KEY, ENTERED_AT)

    expect(result.enteredAt).toBe(reenteredAt)
    expect(result.exitedAt).toBeNull()
    expect(result.lastMeaningfulProgressAt).toBe(reenteredAt)
    expect(result.lifecycleGeneration).toBe(2)
    expect(result.generationId).toBe(expectedGenerationId(ISSUE_KEY, reenteredAt))
    expect(result.generationId).not.toBe(firstGenerationId)
    expect(result.generations).toEqual([
      { generationId: firstGenerationId, lifecycleGeneration: 1, enteredAt: ENTERED_AT, exitedAt },
      { generationId: result.generationId, lifecycleGeneration: 2, enteredAt: reenteredAt, exitedAt: null },
    ])
  })

  it('unreconstructable already-qualifying backfill uses later of issue creation and earliest retained qualifying Jira event — never fetch time', () => {
    const createdAt = Date.parse('2026-01-15T08:00:00.000Z')
    const qualifyingAt = Date.parse('2026-02-01T12:00:00.000Z')
    const fetchAt = Date.parse('2026-08-01T00:00:00.000Z')
    const createdLater = Date.parse('2026-03-01T00:00:00.000Z')

    const result = reduce({
      sourceHistory: [
        { issueKey: ISSUE_KEY, createdAt, fetchAt, inTriage: true },
        { at: qualifyingAt, kind: 'status_transition' },
        { at: fetchAt, kind: 'scheduler_fetch' },
      ],
      now: fetchAt,
    })
    expect(result.enteredAt).toBe(qualifyingAt)
    expect(result.enteredAt).not.toBe(fetchAt)
    expect(result.generationId).toBe(expectedGenerationId(ISSUE_KEY, qualifyingAt))

    const createdAfterEvent = reduce({
      sourceHistory: [
        { issueKey: ISSUE_KEY, createdAt: createdLater, fetchAt, inTriage: true },
        { at: qualifyingAt, kind: 'status_transition' },
      ],
      now: fetchAt,
    })
    expect(createdAfterEvent.enteredAt).toBe(createdLater)
    expect(createdAfterEvent.enteredAt).not.toBe(fetchAt)
    expect(createdAfterEvent.generationId).toBe(expectedGenerationId(ISSUE_KEY, createdLater))
  })

  it('exact 14 * 24 * 60 * 60 * 1000 boundary: at equality, noProgress14Days is true', () => {
    const sourceHistory = [{ issueKey: ISSUE_KEY, enteredAt: ENTERED_AT, createdAt: ENTERED_AT, inTriage: true }]
    const boundary = ENTERED_AT + 14 * 24 * 60 * 60 * 1000

    expect(reduce({ sourceHistory, now: boundary - 1 }).noProgress14Days).toBe(false)
    expect(reduce({ sourceHistory, now: boundary }).noProgress14Days).toBe(true)
  })

  it('weekend elapsed time counts (no business-day skip)', () => {
    const friday = Date.parse('2026-08-07T17:00:00.000Z')
    const monday = Date.parse('2026-08-10T17:00:00.000Z')
    const fourteenCalendarDays = friday + 14 * 24 * 60 * 60 * 1000
    const sourceHistory = [{ issueKey: ISSUE_KEY, enteredAt: friday, createdAt: friday, inTriage: true }]

    const spanningWeekend = reduce({ sourceHistory, now: monday })
    expect(spanningWeekend.lastMeaningfulProgressAt).toBe(friday)
    expect(spanningWeekend.noProgress14Days).toBe(false)

    // 14 calendar days from Friday include two weekends; a business-day clock would still be at 10 days.
    expect(reduce({ sourceHistory, now: fourteenCalendarDays }).noProgress14Days).toBe(true)
  })

  it('does not reset no-progress age on an unchanged scheduler fetch', () => {
    const result = reduceLifecycle({
      sourceHistory: TIMELINE, observations: [], commands: [], now: HOUR_336,
    })
    expect(result.lastMeaningfulProgressAt).toBe(TIMELINE[0].enteredAt)
    expect(result.noProgress14Days).toBe(true)
  })

  it('does not use post-exit qualifying Jira events as a backfill enteredAt', () => {
    const T0 = Date.parse('2026-01-01T00:00:00.000Z')
    const T1 = Date.parse('2026-01-10T00:00:00.000Z')
    const T2 = Date.parse('2026-01-20T00:00:00.000Z')
    const result = reduceLifecycle({
      sourceHistory: [
        { issueKey: 'BCDA-10700', createdAt: T0, inTriage: true },
        { at: T1, inTriage: false },
        { at: T2, kind: 'status_transition' },
      ],
      observations: [], commands: [], now: T2,
    })

    expect(result.enteredAt).toBe(T0)
    expect(result.enteredAt).not.toBe(T2)
    expect(result.exitedAt).toBe(T1)
    expect(result.lifecycleGeneration).toBe(1)
    expect(result.generations).toEqual([
      {
        generationId: expectedGenerationId(ISSUE_KEY, T0),
        lifecycleGeneration: 1,
        enteredAt: T0,
        exitedAt: T1,
      },
    ])
  })

  it('keeps explicit inTriage when a nested issue has no complete policy', () => {
    const result = reduce({
      sourceHistory: [{
        issueKey: ISSUE_KEY,
        enteredAt: ENTERED_AT,
        createdAt: ENTERED_AT,
        inTriage: true,
        issue: { key: ISSUE_KEY, fields: { project: { key: 'BCDA' } } },
      }],
      now: ENTERED_AT,
    })

    expect(result.enteredAt).toBe(ENTERED_AT)
    expect(result.exitedAt).toBeNull()
    expect(result.lifecycleGeneration).toBe(1)
    expect(result.generations).toHaveLength(1)
  })
})
