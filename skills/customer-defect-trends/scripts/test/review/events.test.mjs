import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  REVIEW_EVENT_KEYS,
  REVIEW_EVENT_SCHEMA_VERSION,
} from '../../lib/review/schema.mjs'
import {
  appendReviewEvent,
  buildReviewEvent,
  hasBlindJudgment,
  listReviewEvents,
  reviewEventsPath,
} from '../../lib/review/events.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-review-events-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('review events jsonl', () => {
  it('appends events under outputRoot/reviews/events.jsonl with schema keys', async () => {
    const outputRoot = tempRoot()
    const event = buildReviewEvent({
      key: 'BCFR-T001',
      field: 'rca',
      outcome: 'accept',
      snapshotId: 'snap-1',
      reviewedAt: '2026-09-05T12:00:00.000Z',
      originalProposed: 'missed-test',
      reviewedValue: 'missed-test',
    })
    await appendReviewEvent(outputRoot, event)
    const path = reviewEventsPath(outputRoot)
    expect(path.replace(/\\/g, '/')).toMatch(/\/reviews\/events\.jsonl$/)
    const row = JSON.parse(readFileSync(path, 'utf8').trim())
    expect(row.schemaVersion).toBe(REVIEW_EVENT_SCHEMA_VERSION)
    expect(row.outcome).toBe('accept')
    expect(row.key).toBe('BCFR-T001')
    for (const key of REVIEW_EVENT_KEYS) {
      expect(row).toHaveProperty(key)
    }
    await appendReviewEvent(outputRoot, buildReviewEvent({
      key: 'BCFR-T001',
      outcome: 'positive-unchanged',
      reviewedAt: '2026-09-05T13:00:00.000Z',
      adjudicationState: 'recorded',
    }))
    const listed = await listReviewEvents(outputRoot)
    expect(listed).toHaveLength(2)
    expect(listed[1].outcome).toBe('positive-unchanged')
  })

  it('treats a blind-judgment event as revealing that key', async () => {
    const outputRoot = tempRoot()
    expect(hasBlindJudgment([], 'BCFR-B001')).toBe(false)
    await appendReviewEvent(outputRoot, buildReviewEvent({
      key: 'BCFR-B001',
      outcome: 'accept',
      adjudicationState: 'blind-judgment',
      reviewedValue: 'environment-bound',
      reviewedAt: '2026-09-05T12:00:00.000Z',
    }))
    const events = await listReviewEvents(outputRoot)
    expect(hasBlindJudgment(events, 'BCFR-B001')).toBe(true)
    expect(hasBlindJudgment(events, 'BCFR-A001')).toBe(false)
  })
})
