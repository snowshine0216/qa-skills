// skills/fix-tracker/scripts/test/paths.test.mjs
import { describe, it, expect } from 'vitest'
import { stateKey, outputDir, stateFilePath, registryPath, snapshotPath } from '../lib/paths.mjs'

describe('paths', () => {
  const pr = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }

  it('stateKey joins owner__repo__number', () => {
    expect(stateKey(pr)).toBe('mstr-modules__react-object-browser__457')
  })
  it('outputDir is repo-root output/fix-tracker', () => {
    expect(outputDir('/r')).toBe('/r/output/fix-tracker')
  })
  it('stateFilePath nests under state/', () => {
    expect(stateFilePath('/r', pr)).toBe('/r/output/fix-tracker/state/mstr-modules__react-object-browser__457.json')
  })
  it('registryPath and snapshotPath', () => {
    expect(registryPath('/r')).toBe('/r/output/fix-tracker/registry.json')
    expect(snapshotPath('/r')).toBe('/r/output/fix-tracker/snapshot.json')
  })
})

// B4 regression: stateKey feeds directly into a filesystem path (stateFilePath ->
// join(outputDir, 'state', ...)). Unvalidated owner/repo/number lets a crafted
// input (e.g. from a PR url regex allowing `..`) escape output/fix-tracker/state/.
describe('stateKey validation (B4 — path traversal)', () => {
  it('accepts valid owner/repo/number components', () => {
    expect(stateKey({ owner: 'mstr-modules', repo: 'react-object-browser', number: 457 })).toBe('mstr-modules__react-object-browser__457')
  })

  it('rejects a traversal owner component', () => {
    expect(() => stateKey({ owner: '../../etc', repo: 'x', number: 1 })).toThrow()
  })

  it('rejects a traversal repo component', () => {
    expect(() => stateKey({ owner: 'a', repo: '..', number: 1 })).toThrow()
  })

  it('rejects a path separator in a component', () => {
    expect(() => stateKey({ owner: 'a/b', repo: 'x', number: 1 })).toThrow()
  })

  it('rejects a non-positive-integer number', () => {
    expect(() => stateKey({ owner: 'a', repo: 'x', number: -1 })).toThrow()
    expect(() => stateKey({ owner: 'a', repo: 'x', number: 0 })).toThrow()
    expect(() => stateKey({ owner: 'a', repo: 'x', number: 1.5 })).toThrow()
    expect(() => stateKey({ owner: 'a', repo: 'x', number: 'x' })).toThrow()
  })

  it('rejects characters outside the allowed component charset', () => {
    expect(() => stateKey({ owner: 'a b', repo: 'x', number: 1 })).toThrow()
  })
})
