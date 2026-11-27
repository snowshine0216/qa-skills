// The qa-test-run stage list and the human-effort activity list (SPEC-plan-run-metrics M3). Pure data.
import { describe, expect, it } from 'vitest'
import {
  QA_TEST_RUN_EFFORT_ACTIVITIES, QA_TEST_RUN_GATE_STAGES, QA_TEST_RUN_STAGES, isQaTestRunActivity, isQaTestRunStage,
} from '../lib/stages.mjs'

describe('QA_TEST_RUN_STAGES', () => {
  it('has one stage, the owner wait, and it is the gate', () => {
    expect(QA_TEST_RUN_STAGES).toEqual(['owner-wait'])
    expect(QA_TEST_RUN_GATE_STAGES).toEqual(['owner-wait'])
    expect(QA_TEST_RUN_GATE_STAGES.every(isQaTestRunStage)).toBe(true)
  })

  it('is frozen, and so is the gate list', () => {
    expect(Object.isFrozen(QA_TEST_RUN_STAGES)).toBe(true)
    expect(Object.isFrozen(QA_TEST_RUN_GATE_STAGES)).toBe(true)
  })

  it('accepts only names in the list', () => {
    expect(isQaTestRunStage('owner-wait')).toBe(true)
    expect(isQaTestRunStage('Owner-Wait')).toBe(false)
    expect(isQaTestRunStage('owner-review')).toBe(false)
    expect(isQaTestRunStage('constructor')).toBe(false)
    expect(isQaTestRunStage(undefined)).toBe(false)
  })
})

describe('QA_TEST_RUN_EFFORT_ACTIVITIES', () => {
  it('lists the owner activities in run order, then other', () => {
    expect(QA_TEST_RUN_EFFORT_ACTIVITIES).toEqual(['start-approval', 'unblock', 'candidate-review', 'upload-confirm', 'other'])
  })

  it('is frozen', () => {
    expect(Object.isFrozen(QA_TEST_RUN_EFFORT_ACTIVITIES)).toBe(true)
  })

  it('accepts only activities in the list', () => {
    expect(isQaTestRunActivity('candidate-review')).toBe(true)
    expect(isQaTestRunActivity('other')).toBe(true)
    expect(isQaTestRunActivity('review')).toBe(false)
    expect(isQaTestRunActivity('owner-wait')).toBe(false)
    expect(isQaTestRunActivity(undefined)).toBe(false)
  })
})
