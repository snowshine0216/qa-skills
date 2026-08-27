import { describe, it, expect } from 'vitest'
import {
  declaredPathError,
  relativePathError,
  wdioPathError,
} from '../../lib/contract/validatePaths.mjs'

const BINDING_JS = 'tests/wdio/specs/regression/filters/objects.js'
const GIT_HOOK = '.git/hooks/pre-commit'

describe('declaredPathError', () => {
  it('rejects .git/hooks/pre-commit', () => {
    expect(declaredPathError(GIT_HOOK, 'declared_changes[0].path')).toBe(
      'declared_changes[0].path must stay under tests/wdio/',
    )
  })

  it('accepts a binding module under tests/wdio/', () => {
    expect(declaredPathError(BINDING_JS, 'path')).toBeNull()
  })

  it('rejects ../secrets and absolute paths', () => {
    expect(declaredPathError('../secrets', 'path')).toBe(
      'path must be a repo-relative posix path',
    )
    expect(declaredPathError('/tmp/secrets', 'path')).toBe(
      'path must be a repo-relative posix path',
    )
  })

  it('rejects anything wdioPathError rejects', () => {
    const samples = [GIT_HOOK, 'lib/foo.js', 'tests/wdio', '../secrets', '/abs/path']
    for (const path of samples) {
      expect(declaredPathError(path, 'field'), path).toBe(wdioPathError(path, 'field'))
    }
  })
})

describe('relativePathError', () => {
  it('still rejects empty, dotted, and non-posix segments', () => {
    expect(relativePathError('', 'path')).toMatch(/repo-relative posix path/)
    expect(relativePathError('./foo', 'path')).toMatch(/repo-relative posix path/)
  })
})
