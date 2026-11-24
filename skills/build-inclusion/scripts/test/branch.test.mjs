import { describe, it, expect } from 'vitest'
import { DEFAULT_BRANCH, resolveBranch, branchFromImages, baseRefWarning } from '../lib/branch.mjs'

describe('branchFromImages', () => {
  it('reads the branch prefix of the product images, iserver first', () => {
    expect(branchFromImages({ redis: 'm2021-.-11.6.1200.00033', iserver: 'm2612-.-11.6.1200.00680' })).toBe('m2612')
    expect(branchFromImages({ 'web-dossier': 'm2612-.-11.6.1200.00878' })).toBe('m2612')
  })
  it('falls back to any image with a branch tag', () => {
    expect(branchFromImages({ redis: 'latest', kafka: 'm2603-.-11.6.0300.00031' })).toBe('m2603')
  })
  it('null when no tag names a branch', () => {
    expect(branchFromImages({ iserver: '11.6.1200.0146' })).toBeNull()
    expect(branchFromImages({})).toBeNull()
    expect(branchFromImages(null)).toBeNull()
  })
})

describe('resolveBranch', () => {
  it('--branch wins', () => {
    expect(resolveBranch('m2603', 'm2612')).toEqual({ branch: 'm2603', source: 'flag' })
  })
  it('then the branch the target runs', () => {
    expect(resolveBranch(null, 'm2612')).toEqual({ branch: 'm2612', source: 'target' })
  })
  it('then the mainline default', () => {
    expect(DEFAULT_BRANCH).toBe('m2021')
    expect(resolveBranch(null, null)).toEqual({ branch: 'm2021', source: 'default' })
  })
})

describe('baseRefWarning', () => {
  it('warns when the PR targets another branch than the one checked', () => {
    expect(baseRefWarning('m2021', { branch: 'm2612', source: 'target' }))
      .toBe('PR merged into m2021, but the target runs m2612; a fix on another branch reaches it only by a cherry-pick')
    expect(baseRefWarning('m2612', { branch: 'm2021', source: 'default' }))
      .toBe('PR merged into m2612, but the check used m2021 (default); pass --branch m2612 if the target runs m2612')
  })
  it('null when the PR merged into the base its repository always uses', () => {
    expect(baseRefWarning('next', { branch: 'm2021', source: 'target' }, 'next')).toBeNull()
    expect(baseRefWarning('m2612', { branch: 'm2021', source: 'target' }, 'next')).toMatch(/PR merged into m2612/)
  })
  it('null when they agree or the base is unknown', () => {
    expect(baseRefWarning('m2612', { branch: 'm2612', source: 'target' })).toBeNull()
    expect(baseRefWarning(null, { branch: 'm2612', source: 'target' })).toBeNull()
  })
})
