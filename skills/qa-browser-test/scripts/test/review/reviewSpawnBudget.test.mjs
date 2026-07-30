// Unit tests for review/reviewSpawnBudget.mjs — the review stage's spawn-attempt
// counting and its missing-output outcome, extracted from review/reviewStage.mjs's
// runReview. Both were inline expressions there and neither was directly testable.
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  reviewSpawnAttempts,
  reviewSpawnBudgetOutcome,
  assertReviewSpawnBudget,
} from '../../lib/review/reviewSpawnBudget.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'

const spawnEvent = (stage, subagent = 'qa-test-reviewer') => ({ kind: 'spawn', stage, subagent })

const dirs = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})
const freshRunDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'reviewSpawnBudget-test-'))
  dirs.push(d)
  return d
}

describe('reviewSpawnAttempts', () => {
  it('counts only spawn events, and only this stage\'s', () => {
    expect(reviewSpawnAttempts([
      spawnEvent('review'),
      spawnEvent('test_plan'),
      spawnEvent('final_report'),
      { kind: 'stage_started', stage: 'review' },
      { kind: 'review_rewrite_requested', stage: 'review' },
      spawnEvent('review'),
    ])).toBe(2)
  })

  it('is 0 for an empty event log', () => {
    expect(reviewSpawnAttempts([])).toBe(0)
  })

  it('does NOT count the operator-choice prompt, which shares the review stage name', () => {
    // reviewExhaustionHandlers.mjs's promptReviewExhaustion appends a spawn event
    // with stage 'review' and subagent 'orchestrator'. It used to consume reviewer
    // retry budget, because the filter was scoped to the stage name alone and the
    // review stage is the only stage with two emitters under one name. The product
    // decision (2026-07-30, docs/decisions/2026-07-30-six-open-product-questions.md
    // #448) narrowed it: an attempt counted here means "the reviewer did not answer
    // at all", and an operator answering a prompt is not that.
    expect(reviewSpawnAttempts([
      spawnEvent('review', 'qa-test-reviewer'),
      spawnEvent('review', 'orchestrator'),
    ])).toBe(1)
  })

  it('counts only the reviewer subagent, ignoring any other subagent on this stage', () => {
    expect(reviewSpawnAttempts([
      spawnEvent('review', 'orchestrator'),
      spawnEvent('review', 'orchestrator'),
    ])).toBe(0)
  })
})

describe('reviewSpawnBudgetOutcome', () => {
  it('is not exhausted below the cap, and reports the next attempt number', () => {
    const outcome = reviewSpawnBudgetOutcome(MAX_SPAWN_ATTEMPTS - 1)
    expect(outcome.exhausted).toBe(false)
    expect(outcome.problem).toContain(`review output missing after spawn attempt ${MAX_SPAWN_ATTEMPTS - 1}`)
    expect(outcome.remedy).toBe(`Re-emitting spawn manifest (attempt ${MAX_SPAWN_ATTEMPTS}/${MAX_SPAWN_ATTEMPTS}).`)
  })

  it('is exhausted AT the cap — the boundary is >=, not >', () => {
    expect(reviewSpawnBudgetOutcome(MAX_SPAWN_ATTEMPTS).exhausted).toBe(true)
    expect(reviewSpawnBudgetOutcome(MAX_SPAWN_ATTEMPTS + 1).exhausted).toBe(true)
  })

  it('names the artifact and the attempt count in the exhausted problem line', () => {
    const outcome = reviewSpawnBudgetOutcome(MAX_SPAWN_ATTEMPTS)
    expect(outcome.problem).toBe(`review stage failed after ${MAX_SPAWN_ATTEMPTS} spawn attempts. Missing: review_result.md`)
    expect(outcome.remedy).toContain('check absolute path and directory permissions')
  })

  it('is not exhausted at zero prior attempts', () => {
    expect(reviewSpawnBudgetOutcome(0).exhausted).toBe(false)
  })
})

// debugAppend writes <runDir>/debug.md, and is a deliberate no-op unless DEBUG_MODE
// is set — so these cases turn it on to observe what the budget records.
describe('assertReviewSpawnBudget', () => {
  let priorDebugMode
  beforeEach(() => {
    priorDebugMode = process.env.DEBUG_MODE
    process.env.DEBUG_MODE = 'true'
  })
  afterEach(() => {
    if (priorDebugMode === undefined) delete process.env.DEBUG_MODE
    else process.env.DEBUG_MODE = priorDebugMode
  })

  const debugText = (runDir) => readFileSync(join(runDir, 'debug.md'), 'utf8')

  it('returns normally below the cap, having recorded the re-emit note', async () => {
    const runDir = freshRunDir()
    await expect(assertReviewSpawnBudget(runDir, 1)).resolves.toBeUndefined()
    expect(existsSync(join(runDir, 'debug.md'))).toBe(true)
    expect(debugText(runDir)).toContain('review output missing after spawn attempt 1')
  })

  it('throws AT the cap with the same message it wrote to the debug log', async () => {
    const runDir = freshRunDir()
    const expected = reviewSpawnBudgetOutcome(MAX_SPAWN_ATTEMPTS).problem
    await expect(assertReviewSpawnBudget(runDir, MAX_SPAWN_ATTEMPTS)).rejects.toThrow(expected)
    expect(debugText(runDir)).toContain(expected)
  })

  it('records the problem BEFORE throwing, so a dead run still explains itself on disk', async () => {
    const runDir = freshRunDir()
    await assertReviewSpawnBudget(runDir, MAX_SPAWN_ATTEMPTS).catch(() => {})
    expect(debugText(runDir)).toContain('check absolute path and directory permissions')
  })
})
