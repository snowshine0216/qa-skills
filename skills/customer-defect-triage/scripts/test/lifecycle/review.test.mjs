import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { reduceFixtureProjection } from '../../lib/lifecycle/fixtureReduce.mjs'
import { renderLifecycleReview } from '../../lib/lifecycle/review.mjs'

const fixture = JSON.parse(readFileSync(new URL('../fixtures/multi-generation-timeline.json', import.meta.url), 'utf8'))
const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: here, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
}).trim()
const repoRelativeTestDirectory = relative(repoRoot, here)
const copiedRuntimeTestDirectory = relative(repoRoot, resolve(
  repoRoot, 'output/customer-defect-triage', repoRelativeTestDirectory,
))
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
    expect(repoRelativeTestDirectory).toBe('skills/customer-defect-triage/scripts/test/lifecycle')
    expect(copiedRuntimeTestDirectory).toBe(
      'output/customer-defect-triage/skills/customer-defect-triage/scripts/test/lifecycle',
    )
    expect(copiedRuntimeTestDirectory).not.toBe(repoRelativeTestDirectory)
    expect(markdown).toContain('## Identity map')
    expect(markdown).toMatch(/\|\s*qe-1\s*\|\s*qe-1\s*\|/)
    expect(markdown).toMatch(/\|\s*assignee-1\s*\|\s*assignee-1\s*\|/)
  })

  it('prints the E1 recapture bar from the fixture projection and A5 marks', () => {
    const reduced = reduceFixtureProjection(fixture)
    const markdown = renderLifecycleReview({
      fixture, projection: reduced, journals, deltas: reduced.deltas, outbox: reduced.outbox,
      highWaterMarks: [
        { path: '/tmp/journals/lifecycle.jsonl', lineCount: 21 },
        { path: '/tmp/journals/progress.jsonl', lineCount: 10 },
        { path: '/tmp/journals/delivery.jsonl', lineCount: 9 },
      ],
      candidateCommit: commit, candidateTree: tree,
    })
    const rows = markdown.split('## Rows')[1]?.split('\n## ')[0] ?? ''
    const materials = [...markdown.matchAll(/material=(\S+)/g)].map((match) => match[1])
    expect(rows).not.toMatch(/\bnull\b/)
    expect(rows).toContain('Not active triage')
    expect(materials.length).toBeGreaterThan(0)
    expect(materials.every((value) => value === 'true' || value === 'false')).toBe(true)
    expect(markdown).toContain('## Identity map')
    expect(markdown).toMatch(/\|\s*qe-1\s*\|\s*qe-1\s*\|/)
    expect(markdown).toMatch(/\|\s*assignee-progress\s*\|\s*assignee-progress\s*\|/)
    expect(markdown).toContain('lifecycle: 21')
    expect(markdown).toContain('progress: 10')
    expect(markdown).toContain('delivery: 9')
    expect(markdown).not.toContain('lifecycle: 22')
    expect(markdown).not.toMatch(/processedBy=\[[^\]]*(yaolli|xuyin)/)
  })

  it('fails closed when a review item does not name a supplied journal event', () => {
    expect(() => renderLifecycleReview({
      fixture, journals, deltas, outbox,
      projection: { ...projection, warnings: [{ issueKey: 'BCDA-3104', kind: 'no-progress-14d' }] },
      highWaterMarks: fixture.segmentHighWaterMarks,
    })).toThrow(/journal event/)
  })
})
