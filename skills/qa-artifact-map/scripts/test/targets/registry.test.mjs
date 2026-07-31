// skills/qa-artifact-map/scripts/test/targets/registry.test.mjs
import { describe, it, expect } from 'vitest'
import { detectTarget, getTarget } from '../../../targets/registry.mjs'

const targets = [
  { id: 'qa-plan-orchestrator', pathPrefix: 'output/qa-plan-orchestrator/' },
  { id: 'qa-browser-test', pathPrefix: 'output/qa-browser-test/' },
]

describe('detectTarget', () => {
  it('matches a qa-plan-orchestrator output folder by pathPrefix substring', () => {
    const found = detectTarget('/Users/x/repo/output/qa-plan-orchestrator/BCIN-8194', targets)
    expect(found.id).toBe('qa-plan-orchestrator')
  })

  it('matches a qa-browser-test output folder by pathPrefix substring', () => {
    const found = detectTarget('/Users/x/repo/output/qa-browser-test/BCIN-8324', targets)
    expect(found.id).toBe('qa-browser-test')
  })

  it('returns null when no target pathPrefix appears in the path', () => {
    const found = detectTarget('/Users/x/repo/output/some-other-skill/BCIN-1', targets)
    expect(found).toBeNull()
  })

  it('returns null for an empty targets array', () => {
    expect(detectTarget('/Users/x/repo/output/qa-plan-orchestrator/BCIN-1', [])).toBeNull()
  })
})

describe('getTarget', () => {
  it('returns the target matching the given name', () => {
    const found = getTarget('qa-browser-test', targets)
    expect(found.id).toBe('qa-browser-test')
  })

  it('throws a clear error on an unknown target name, listing known targets', () => {
    expect(() => getTarget('not-a-real-target', targets)).toThrow(/Unknown --target "not-a-real-target"/)
    expect(() => getTarget('not-a-real-target', targets)).toThrow(/qa-plan-orchestrator/)
    expect(() => getTarget('not-a-real-target', targets)).toThrow(/qa-browser-test/)
  })

  it('throws a clear error (no crash) when no targets are registered at all', () => {
    expect(() => getTarget('anything', [])).toThrow(/Unknown --target "anything"/)
  })
})
