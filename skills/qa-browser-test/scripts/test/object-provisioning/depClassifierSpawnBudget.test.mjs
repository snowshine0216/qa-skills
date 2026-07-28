/**
 * Unit tests for object-provisioning/depClassifierSpawnBudget.mjs — the
 * dependency_classification stage's spawn accounting, extracted from
 * dependencyClassificationStage.mjs's runDependencyClassification.
 *
 * Everything here is pure, so there are no mocks: real event arrays in, real
 * outcome objects out. What these pin that the 125-line function never could is the
 * BOUNDARY of the retry cap and the exact operator-facing prose selected on each
 * side of it — previously reachable only by driving the whole stage as a subprocess.
 */

import { describe, it, expect } from 'vitest'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import {
  countDepClassifierSpawns,
  missingOutputOutcome,
  droppedSeedOutcome,
} from '../../lib/object-provisioning/depClassifierSpawnBudget.mjs'

const spawnEvent = (stage, attempt) => ({ kind: 'spawn', stage, attempt })

describe('countDepClassifierSpawns', () => {
  it('counts only spawn events scoped to this stage', () => {
    expect(countDepClassifierSpawns([
      spawnEvent('dependency_classification', 1),
      spawnEvent('test_plan', 1),
      spawnEvent('dependency_classification', 2),
      { kind: 'agent_complete', stage: 'dependency_classification', attempt: 2 },
      spawnEvent('review', 1),
    ])).toBe(2)
  })

  it('is 0 for an empty log', () => {
    expect(countDepClassifierSpawns([])).toBe(0)
  })

  it('ignores a non-spawn event that merely names the stage', () => {
    expect(countDepClassifierSpawns([
      { kind: 'classifier_output_size_warning', stage: 'dependency_classification', attempt: 1 },
    ])).toBe(0)
  })
})

describe('missingOutputOutcome', () => {
  it('owes another dispatch below the cap, and names the next attempt number', () => {
    const outcome = missingOutputOutcome(1)
    expect(outcome.exhausted).toBe(false)
    expect(outcome.problem)
      .toBe('dependency_classification output missing after spawn attempt 1. Missing: objects_to_create.json')
    expect(outcome.remedy).toBe(`Re-emitting spawn manifest (attempt 2/${MAX_SPAWN_ATTEMPTS}).`)
  })

  it('is exhausted AT the cap, not one past it', () => {
    expect(missingOutputOutcome(MAX_SPAWN_ATTEMPTS - 1).exhausted).toBe(false)
    expect(missingOutputOutcome(MAX_SPAWN_ATTEMPTS).exhausted).toBe(true)
  })

  it('carries the hard-failure prose once exhausted', () => {
    const outcome = missingOutputOutcome(MAX_SPAWN_ATTEMPTS)
    expect(outcome.problem).toBe(
      `dependency_classification stage failed after ${MAX_SPAWN_ATTEMPTS} spawn attempts. Missing: objects_to_create.json`)
    expect(outcome.remedy)
      .toBe('Subagent failed to write output file — check absolute path and directory permissions.')
  })
})

describe('droppedSeedOutcome', () => {
  it('quotes the assertion message and owes another dispatch below the cap', () => {
    const outcome = droppedSeedOutcome(1, "'SeedReport' dropped from strategy_objects")
    expect(outcome.exhausted).toBe(false)
    expect(outcome.problem)
      .toBe("dependency_classification: 'SeedReport' dropped from strategy_objects on attempt 1")
    expect(outcome.remedy).toBe(`Re-emitting spawn manifest (attempt 2/${MAX_SPAWN_ATTEMPTS}).`)
  })

  it('is exhausted AT the cap, not one past it', () => {
    expect(droppedSeedOutcome(MAX_SPAWN_ATTEMPTS - 1, 'x').exhausted).toBe(false)
    expect(droppedSeedOutcome(MAX_SPAWN_ATTEMPTS, 'x').exhausted).toBe(true)
  })

  it('switches to "after N spawn attempts" phrasing once exhausted', () => {
    const outcome = droppedSeedOutcome(MAX_SPAWN_ATTEMPTS, "'S' dropped from strategy_objects")
    expect(outcome.problem).toBe(
      `dependency_classification: 'S' dropped from strategy_objects after ${MAX_SPAWN_ATTEMPTS} spawn attempts`)
    expect(outcome.remedy).toBe('Subagent dropped seed entries.')
  })

  it('never reports the objects manifest as missing — the output IS present here', () => {
    for (const attempts of [0, 1, MAX_SPAWN_ATTEMPTS]) {
      expect(droppedSeedOutcome(attempts, 'x').problem).not.toContain('Missing: objects_to_create.json')
    }
  })
})
