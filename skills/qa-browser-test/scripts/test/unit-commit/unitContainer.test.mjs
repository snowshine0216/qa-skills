import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  objectContainerDir, scenarioContainerDir,
  unitResultPath, unitMetaPath, unitUsagePath, unitScreenshotsDir,
  assertSafeUnitName,
  attemptDir, attemptResultPath, attemptScreenshotsDir, attemptScratchDir, assertGeneration,
  selectPromotableAttempt,
} from '../../lib/unit-commit/unitContainer.mjs'

describe('attempts/<gen>/ helpers', () => {
  it('builds the scenario attempt staging dir', () => {
    expect(attemptDir('/r', 'scenario', 'scenario-01', 2))
      .toBe('/r/scenarios/scenario-01/attempts/2')
  })

  it('builds the object attempt staging dir', () => {
    expect(attemptDir('/r', 'object', 'QA-Foo', 1))
      .toBe('/r/objects/QA-Foo/attempts/1')
  })

  it('builds attempt result + screenshots paths', () => {
    expect(attemptResultPath('/r', 'scenario', 'scenario-01', 3))
      .toBe('/r/scenarios/scenario-01/attempts/3/result.json')
    expect(attemptScreenshotsDir('/r', 'scenario', 'scenario-01', 3))
      .toBe('/r/scenarios/scenario-01/attempts/3/screenshots')
  })

  it('rejects a non-positive-integer generation', () => {
    expect(() => assertGeneration(0)).toThrow(/generation/)
    expect(() => assertGeneration(-1)).toThrow(/generation/)
    expect(() => assertGeneration(1.5)).toThrow(/generation/)
    expect(() => assertGeneration('2')).toThrow(/generation/)
  })

  it('rejects unsafe unit names in attemptDir', () => {
    expect(() => attemptDir('/r', 'scenario', '../evil', 1)).toThrow(/scenarioId/)
  })

  it('nests scratch inside the owning attempt directory', () => {
    expect(attemptScratchDir('/run', 'scenario', 'scenario-03--Library-Report--consumption', 2))
      .toBe(join(attemptDir('/run', 'scenario', 'scenario-03--Library-Report--consumption', 2), 'scratch'))
  })

  it('supports object attempts identically', () => {
    expect(attemptScratchDir('/run', 'object', 'RPT_Alpha', 1))
      .toBe(join(attemptDir('/run', 'object', 'RPT_Alpha', 1), 'scratch'))
  })
})

describe('selectPromotableAttempt (pure)', () => {
  it('selects the current generation when its attempt is present', () => {
    expect(selectPromotableAttempt({ presentGenerations: [1, 2], currentGeneration: 2 }))
      .toEqual({ promote: true, generation: 2 })
  })

  it('never promotes a stale (older) generation even if newer is absent', () => {
    expect(selectPromotableAttempt({ presentGenerations: [1], currentGeneration: 2 }))
      .toEqual({ promote: false, reason: 'current_generation_absent' })
  })

  it('ignores a stale zombie from a prior generation when current is present', () => {
    // generation 1 zombie wrote late; current is 2 and present → promote 2, not 1
    expect(selectPromotableAttempt({ presentGenerations: [1, 2], currentGeneration: 2 }))
      .toEqual({ promote: true, generation: 2 })
  })

  it('signals canonical fallback when there are no attempts at all', () => {
    expect(selectPromotableAttempt({ presentGenerations: [], currentGeneration: 1 }))
      .toEqual({ promote: false, reason: 'no_attempts' })
  })
})

describe('unitContainer', () => {
  it('objectContainerDir returns objects/<name>', () => {
    expect(objectContainerDir('/run', 'QA-Foo')).toBe('/run/objects/QA-Foo')
  })
  it('scenarioContainerDir returns scenarios/<id>', () => {
    expect(scenarioContainerDir('/run', 'scenario-03')).toBe('/run/scenarios/scenario-03')
  })
  it('unitResultPath, unitMetaPath, unitUsagePath compose container + filename', () => {
    const dir = '/run/objects/QA-Foo'
    expect(unitResultPath(dir)).toBe('/run/objects/QA-Foo/result.json')
    expect(unitMetaPath(dir)).toBe('/run/objects/QA-Foo/meta.json')
    expect(unitUsagePath(dir)).toBe('/run/objects/QA-Foo/usage.json')
  })
  it('unitScreenshotsDir returns container + screenshots/', () => {
    expect(unitScreenshotsDir('/run/objects/QA-Foo')).toBe('/run/objects/QA-Foo/screenshots')
  })
  it('rejects names containing path separators or ..', () => {
    expect(() => assertSafeUnitName('foo/bar', 'objectName')).toThrow(/path separators/)
    expect(() => assertSafeUnitName('..', 'objectName')).toThrow(/\.\./)
    expect(() => assertSafeUnitName('foo\\bar', 'objectName')).toThrow(/path separators/)
  })
})
