import { describe, it, expect } from 'vitest'
import { isManagedCheckout, walkManagedSource } from '../managedCheckout.mjs'

describe('isManagedCheckout', () => {
  it('classifies Grok, Codex, and Claude worktree prefixes as managed', () => {
    expect(isManagedCheckout('/Users/me/.grok/worktrees/repo/clone')).toBe(true)
    expect(isManagedCheckout('/Users/me/.codex/worktrees/repo/clone')).toBe(true)
    expect(isManagedCheckout('/Users/me/.claude/worktrees/repo/clone')).toBe(true)
  })

  it('does not classify a normal checkout or a temp sandbox as managed', () => {
    expect(isManagedCheckout('/Users/me/Documents/Repository/app')).toBe(false)
    expect(isManagedCheckout('/var/folders/xx/T/run-trace-paths-abc/main')).toBe(false)
    expect(isManagedCheckout('/tmp/not.grok/worktrees/clone')).toBe(false)
    expect(isManagedCheckout('')).toBe(false)
  })
})

describe('walkManagedSource', () => {
  const subagent = '/Users/me/.grok/worktrees/repo/subagent'
  const parent = '/Users/me/.grok/worktrees/repo/parent'
  const primary = '/Users/me/Documents/Repository/app'

  it('walks subagent → parent Grok tree → primary', () => {
    const sources = { [subagent]: parent, [parent]: primary }
    expect(walkManagedSource(subagent, path => sources[path])).toBe(primary)
  })

  it('returns the first non-managed lookup result without further walking', () => {
    const lookup = path => {
      if (path === parent) return primary
      throw new Error(`unexpected lookup: ${path}`)
    }
    expect(walkManagedSource(parent, lookup)).toBe(primary)
  })

  it('passes through a missing lookup result', () => {
    expect(walkManagedSource(parent, () => undefined)).toBeUndefined()
    expect(walkManagedSource(parent, () => '')).toBeUndefined()
  })

  it('stops when lookup returns the current path', () => {
    expect(walkManagedSource(parent, path => path)).toBe(parent)
  })

  it('returns a non-managed start path without calling lookup', () => {
    expect(walkManagedSource(primary, () => {
      throw new Error('lookup must not run')
    })).toBe(primary)
  })

  it('stops a managed cycle and returns the repeated path', () => {
    const sources = { [subagent]: parent, [parent]: subagent }
    expect(walkManagedSource(subagent, path => sources[path])).toBe(subagent)
  })
})
