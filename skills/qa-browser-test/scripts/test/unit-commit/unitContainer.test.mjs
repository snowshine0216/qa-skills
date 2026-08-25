import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  objectContainerDir, scenarioContainerDir,
  unitResultPath, unitMetaPath, unitUsagePath, unitScreenshotsDir,
  assertSafeUnitName,
  attemptDir, attemptResultPath, attemptScratchDir, assertGeneration,
  isAttemptResultPath, selectPromotableAttempt, unitRelativePaths,
} from '../../lib/unit-commit/unitContainer.mjs'

// The RUN-relative artifact locations recorded inside meta.json and on an objects-manifest
// entry. atomicUnitCommit.mjs spelled these strings out by hand at three call sites before
// they had one derivation; the point of the helper is that meta.result_path and the manifest
// entry's result_path cannot drift apart.
describe('unitRelativePaths', () => {
  it('builds objects/<id>/ paths for an object', () => {
    expect(unitRelativePaths('object', 'QA-Report')).toEqual({
      resultPath: 'objects/QA-Report/result.json',
      usagePath: 'objects/QA-Report/usage.json',
      screenshotsDir: 'objects/QA-Report/screenshots',
    })
  })

  it('builds scenarios/<id>/ paths for a scenario', () => {
    expect(unitRelativePaths('scenario', 'scenario-01')).toEqual({
      resultPath: 'scenarios/scenario-01/result.json',
      usagePath: 'scenarios/scenario-01/usage.json',
      screenshotsDir: 'scenarios/scenario-01/screenshots',
    })
  })

  // The screenshots dir joins this helper because the executor's result contract
  // now cites screenshots by run-relative path, and that prefix has to come from
  // the SAME derivation as result_path. Spelled out at the prompt site instead, it
  // would be a fourth hand-written copy of the layout — the exact drift this
  // helper was extracted to stop.
  it('derives the screenshots dir from the same kind branch as the result path', () => {
    for (const [kind, dir] of [['object', 'objects'], ['scenario', 'scenarios'], [undefined, 'scenarios']]) {
      const paths = unitRelativePaths(kind, 'u1')
      expect(paths.screenshotsDir).toBe(`${dir}/u1/screenshots`)
      expect(paths.resultPath.startsWith(`${paths.screenshotsDir.replace(/\/screenshots$/, '')}/`)).toBe(true)
    }
  })

  it('treats any non-object kind as a scenario, matching the commit boundary', () => {
    expect(unitRelativePaths(undefined, 'x').resultPath).toBe('scenarios/x/result.json')
  })

  it('emits forward slashes — these are JSON document values, not host paths', () => {
    const { resultPath, usagePath } = unitRelativePaths('object', '1.2')
    expect(resultPath).toBe('objects/1.2/result.json')
    expect(usagePath).toBe('objects/1.2/usage.json')
  })
})

describe('attempts/<gen>/ helpers', () => {
  it('builds the scenario attempt staging dir', () => {
    expect(attemptDir('/r', 'scenario', 'scenario-01', 2))
      .toBe('/r/scenarios/scenario-01/attempts/2')
  })

  it('builds the object attempt staging dir', () => {
    expect(attemptDir('/r', 'object', 'QA-Foo', 1))
      .toBe('/r/objects/QA-Foo/attempts/1')
  })

  it('builds the attempt result path', () => {
    expect(attemptResultPath('/r', 'scenario', 'scenario-01', 3))
      .toBe('/r/scenarios/scenario-01/attempts/3/result.json')
  })

  it('recognizes only the exact attempt result owned by one generation', () => {
    const identity = { runDir: '/r', kind: 'scenario', unitId: 'scenario-01', generation: 3 }
    expect(isAttemptResultPath('/r/scenarios/scenario-01/attempts/3/result.json', identity)).toBe(true)
    expect(isAttemptResultPath('/r/scenarios/scenario-01/attempts/2/result.json', identity)).toBe(false)
    expect(isAttemptResultPath('/r/scenarios/scenario-01/attempts/3/result.json.bak', identity)).toBe(false)
    expect(isAttemptResultPath('/tmp/attempts/3/result.json', identity)).toBe(false)
  })

  // Eighth pass: screenshots are NOT fenced per attempt, in either dispatch shape. The
  // helper that said otherwise had one caller (the manifest's parallel env) and named a
  // directory nothing created, swept, promoted or cited — see unitContainer.mjs's note.
  it('exposes no attempt screenshots directory — screenshots stay in the canonical container', async () => {
    const mod = await import('../../lib/unit-commit/unitContainer.mjs')
    expect(mod.attemptScreenshotsDir).toBeUndefined()
    expect(unitScreenshotsDir(scenarioContainerDir('/r', 'scenario-01')))
      .toBe('/r/scenarios/scenario-01/screenshots')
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
