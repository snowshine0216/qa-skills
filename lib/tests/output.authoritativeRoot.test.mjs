import { describe, expect, it } from 'vitest'
import { buildAuthoritativeOutputRoot, resolveAuthoritativeOutputPath } from '../output.mjs'

describe('authoritative main-worktree output paths', () => {
  it('derives every mutable path beneath the main worktree output directory', () => {
    expect(buildAuthoritativeOutputRoot('/repo/main')).toBe('/repo/main/output')
    expect(resolveAuthoritativeOutputPath('/repo/main', 'knowledge-corpus', 'run-1'))
      .toBe('/repo/main/output/knowledge-corpus/run-1')
  })

  it.each([
    ['relative main root', 'repo/main', ['knowledge-corpus']],
    ['parent traversal', '/repo/main', ['..', 'linked-output']],
    ['absolute replacement', '/repo/main', ['/tmp/other-output']],
  ])('rejects %s', (_name, mainRoot, parts) => {
    expect(() => resolveAuthoritativeOutputPath(mainRoot, ...parts))
      .toThrow(/authoritative output/i)
  })
})
