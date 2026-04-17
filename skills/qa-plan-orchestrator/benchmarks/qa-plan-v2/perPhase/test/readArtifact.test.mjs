import { describe, it, expect } from 'vitest'
import { relativeTo } from '../shared/readArtifact.mjs'

describe('shared/readArtifact.relativeTo', () => {
  it('strips runDir prefix from paths inside runDir', () => {
    expect(relativeTo('/tmp/run', '/tmp/run/context/foo.md')).toBe('context/foo.md')
  })

  it('returns the original path for paths NOT inside runDir (prefix-match guard)', () => {
    // /tmp/run is a prefix of /tmp/run-2 — old startsWith check would misclassify this
    expect(relativeTo('/tmp/run', '/tmp/run-2/foo.md')).toBe('/tmp/run-2/foo.md')
  })

  it('returns the original path when absolutePath is outside runDir', () => {
    expect(relativeTo('/tmp/run', '/other/path/file.md')).toBe('/other/path/file.md')
  })

  it('handles runDir itself (zero-length relative path)', () => {
    expect(relativeTo('/tmp/run', '/tmp/run')).toBe('')
  })

  it('returns non-string input unchanged', () => {
    expect(relativeTo('/tmp/run', null)).toBe(null)
    expect(relativeTo('/tmp/run', undefined)).toBe(undefined)
    expect(relativeTo('/tmp/run', 42)).toBe(42)
  })
})
