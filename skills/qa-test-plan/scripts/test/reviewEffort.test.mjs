// skills/qa-test-plan/scripts/lib/reviewEffort.mjs: the owner-review close → one plan-review effort entry.
// Pure: the round id counts the owner-review close records already in the trace.
import { describe, expect, it } from 'vitest'
import { buildEffortEntry } from '../../../../lib/task-metrics/effort.mjs'
import { ownerReviewCloses, reviewEffortArgs, reviewRoundOf } from '../lib/reviewEffort.mjs'

const AT = '2026-11-24T01:20:00.000Z'
const stage = (name, lifecycle) => ({ kind: 'stage', stage: name, lifecycle })
const TRACE = Object.freeze([
  stage('owner-review', 'open'), stage('owner-review', 'close'),
  stage('draft', 'close'), { kind: 'step', stage: 'owner-review', name: 'owner-decision', status: 'ok' },
  stage('owner-review', 'open'), stage('owner-review', 'close'),
])

describe('reviewEffort', () => {
  it('counts only the owner-review stage close records', () => {
    expect(ownerReviewCloses(TRACE)).toBe(2)
    expect(ownerReviewCloses([])).toBe(0)
  })

  it('names the round r<k> after the k-th owner-review close', () => {
    expect(reviewRoundOf(TRACE.slice(0, 2))).toBe('r1')
    expect(reviewRoundOf(TRACE)).toBe('r2')
  })

  it('builds the plan-review effort arguments, which make a valid entry', () => {
    const args = reviewEffortArgs({ records: TRACE, minutes: 12, at: AT })
    expect(args).toEqual({ at: AT, skill: 'qa-test-plan', activity: 'plan-review', minutes: 12, round: 'r2', note: null })
    expect(buildEffortEntry(args).errors).toEqual([])
  })

  it('does not mutate the trace records', () => {
    const before = JSON.stringify(TRACE)
    reviewEffortArgs({ records: TRACE, minutes: 3, at: AT })
    expect(JSON.stringify(TRACE)).toBe(before)
  })
})
