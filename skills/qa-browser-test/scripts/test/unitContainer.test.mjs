import { describe, it, expect } from 'vitest'
import {
  objectContainerDir, scenarioContainerDir,
  unitResultPath, unitMetaPath, unitUsagePath, unitScreenshotsDir,
  assertSafeUnitName,
} from '../lib/unitContainer.mjs'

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
