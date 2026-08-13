import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { renderLifecycleReview } from '../../lib/lifecycle/review.mjs'

const fixture = JSON.parse(readFileSync(new URL('../fixtures/multi-generation-timeline.json', import.meta.url), 'utf8'))
const here = dirname(fileURLToPath(import.meta.url))
const journals = fixture.journals
const allEventIds = Object.values(journals).flat().map((event) => event.eventId)
const cited = (markdown) => [...markdown.matchAll(/journal:\s+(\S+)/g)].map((match) => match[1])

const commit = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const projection = {
  generationId: 'replay-gen-1',
  candidateCommit: commit,
  candidateTree: tree,
  summaries: {
    Escalated: { count: 1, journalEventId: 'life-3101-escalated' },
    'Unscheduled · AI proposed': { count: 1, journalEventId: 'life-3102-proposed' },
    'Unscheduled · Needs human review': { count: 1, journalEventId: 'life-3103-review' },
    'No progress ≥14 days': { count: 1, journalEventId: 'prog-3104-stale' },
  },
  rows: [
    { issueKey: 'BCDA-3101', category: 'Escalated', processedBy: [], assignment: null, journalEventId: 'life-3101-escalated' },
    { issueKey: 'BCDA-3201', category: 'Recently human assigned', processedBy: ['qe-1'], assignment: { accountId: 'assignee-1' }, journalEventId: 'cmd-3201-assign' },
  ],
  warnings: [{ issueKey: 'BCDA-3104', kind: 'no-progress-14d', journalEventId: 'warn-3104' }],
  recoveries: [{ issueKey: 'BCDA-3006', kind: 'qualifying-progress', journalEventId: 'prog-3006-status' }],
}

const deltas = [
  { kind: 'lifecycle-enter', issueKey: 'BCDA-3001', material: true, journalEventId: 'delta-3001-enter' },
  { kind: 'cosmetic-text', issueKey: 'BCDA-3019', material: false, journalEventId: 'delta-3019-cosmetic' },
]
const outbox = {
  carryForward: [{ actionId: 'act-3022', journalEventId: 'carry-3022-late' }],
  receipts: [
    { channel: 'teams', actionId: 'act-3201', journalEventId: 'rcpt-3201-teams' },
    { channel: 'feishu', actionId: 'act-3201', journalEventId: 'rcpt-3201-feishu' },
  ],
}

describe('renderLifecycleReview', () => {
  it('cites a supplied journal event for every count, row, warning, recovery, delta, carry-forward, and receipt', () => {
    const markdown = renderLifecycleReview({
      fixture, projection, journals, highWaterMarks: fixture.segmentHighWaterMarks, deltas, outbox,
      candidateCommit: commit, candidateTree: tree,
    })
    const ids = cited(markdown)
    expect(markdown.startsWith('# Lifecycle Replay Review')).toBe(true)
    expect(markdown).toContain('## Journal Traceability')
    expect(markdown).toContain('## High-water Marks')
    expect(markdown).toContain(`candidateCommit: ${commit}`)
    expect(markdown).toContain(`candidateTree: ${tree}`)
    expect(markdown).toMatch(/status:\s*green\b/)
    expect(markdown).toContain('Escalated')
    expect(markdown).toContain('Unscheduled · AI proposed')
    expect(markdown).toContain('Unscheduled · Needs human review')
    expect(markdown).toContain('No progress ≥14 days')
    expect(markdown).toContain('processedBy=[]')
    expect(markdown).toContain('assignment=assignee-1')
    expect(markdown).not.toMatch(/\bprocessed:\s*(true|false)\b/)
    expect(markdown).toContain('lifecycle: 22')
    expect(ids.length).toBeGreaterThanOrEqual(12)
    expect(ids.every((id) => allEventIds.includes(id))).toBe(true)
    expect(ids).toEqual(expect.arrayContaining([
      'life-3101-escalated', 'life-3102-proposed', 'life-3103-review', 'prog-3104-stale',
      'cmd-3201-assign', 'warn-3104', 'prog-3006-status', 'delta-3001-enter', 'delta-3019-cosmetic',
      'carry-3022-late', 'rcpt-3201-teams', 'rcpt-3201-feishu',
    ]))
    expect(here.includes('/output/customer-defect-triage')).toBe(false)
  })

  it('fails closed when a review item does not name a supplied journal event', () => {
    expect(() => renderLifecycleReview({
      fixture, journals, deltas, outbox,
      projection: { ...projection, warnings: [{ issueKey: 'BCDA-3104', kind: 'no-progress-14d' }] },
      highWaterMarks: fixture.segmentHighWaterMarks,
    })).toThrow(/journal event/)
  })
})
