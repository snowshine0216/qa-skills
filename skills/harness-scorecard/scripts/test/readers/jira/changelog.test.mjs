import { describe, expect, it } from 'vitest'
import { firstReopenAfterResolution, labelAddedAt, normalizeHistories, reopenedWithin, resolutionEvents, summarizeHistory } from '../../../lib/readers/jira/changelog.mjs'
import { fixture } from './scenario.mjs'

const DONE = new Set(['Done'])
const h = (created, ...items) => ({ created, items: items.map(([field, fromString, toString]) => ({ field, fromString, toString })) })
const RESOLVED = h('2026-10-10T10:00:00.000+0000', ['resolution', null, 'Done'], ['status', 'In Progress', 'Done'])
const reopenAt = (created) => h(created, ['resolution', 'Done', null], ['status', 'Done', 'Reopened'])

describe('changelog history', () => {
  it('normalizes recorded histories oldest first and keeps only status/resolution/labels', () => {
    const histories = normalizeHistories(fixture('issue-BCIN-10478').changelog)
    expect(histories.map((x) => x.created)).toEqual([...histories.map((x) => x.created)].sort((a, b) => Date.parse(a) - Date.parse(b)))
    expect(histories.flatMap((x) => x.items.map((i) => i.field)).every((f) => ['status', 'resolution', 'labels'].includes(f))).toBe(true)
  })

  it('a changelog that is not a history list is malformed (null)', () => {
    expect(normalizeHistories({ histories: 'x' })).toBe(null)
    expect(normalizeHistories(undefined)).toBe(null)
  })

  it('recorded BCIN-10478: resolved once, never reopened', () => {
    const histories = normalizeHistories(fixture('issue-BCIN-10478').changelog)
    const events = resolutionEvents(histories, DONE)
    expect(events.map((e) => e.kind)).toEqual(['resolved'])
    expect(firstReopenAfterResolution(events)).toBe(null)
  })

  it('reopen = first transition out of done after the first resolution', () => {
    const events = resolutionEvents([RESOLVED, reopenAt('2026-10-20T10:00:00.000+0000'), reopenAt('2026-11-20T10:00:00.000+0000')], DONE)
    expect(firstReopenAfterResolution(events)).toBe('2026-10-20T10:00:00.000+0000')
  })

  it('a status leaving a done-category status counts even without a resolution item', () => {
    const events = resolutionEvents([RESOLVED, h('2026-10-12T00:00:00.000+0000', ['status', 'Done', 'To Do'])], DONE)
    expect(events.map((e) => e.kind)).toEqual(['resolved', 'reopened'])
  })

  it('reopened within 30 days of the label: inside vs after the window', () => {
    const label = '2026-10-10T12:00:00.000+0000'
    const within = resolutionEvents([RESOLVED, reopenAt('2026-11-05T00:00:00.000+0000')], DONE)
    const after = resolutionEvents([RESOLVED, reopenAt('2026-11-15T00:00:00.000+0000')], DONE)
    expect(reopenedWithin(within, label, 30)).toBe(true)
    expect(reopenedWithin(after, label, 30)).toBe(false)
  })

  it('label date = the history that added the label (recorded legacy ai-fix-confirmation)', () => {
    const histories = normalizeHistories(fixture('issue-BCIN-10478').changelog)
    expect(labelAddedAt(histories, 'ai-fix-confirmation')).toBe('2026-10-27T21:43:48.665-0400')
    expect(labelAddedAt(histories, 'ai-verify-pass')).toBe(null)
  })

  it('label date when the label joins existing labels (recorded ai-verify-pass)', () => {
    const histories = normalizeHistories(fixture('issue-BCIN-10776').changelog)
    expect(labelAddedAt(histories, 'ai-verify-pass')).toBe('2026-11-14T00:12:47.217-0500')
  })

  it('summarizeHistory reads the added date of every verify label, the real blocked and failed ones too', () => {
    const added = (label, created) => h(created, ['labels', 'ai-discovered', `ai-discovered ${label}`])
    const { labelDates } = summarizeHistory([RESOLVED, added('ai-verify-blocked', '2026-11-01T00:00:00.000+0000'), added('ai-verify-failed', '2026-11-02T00:00:00.000+0000')], DONE)
    expect(labelDates).toMatchObject({ 'ai-verify-blocked': '2026-11-01T00:00:00.000+0000', 'ai-verify-failed': '2026-11-02T00:00:00.000+0000', 'ai-verify-block': null })
  })
})
