import { describe, it, expect } from 'vitest'
import { findImagePairs, buildJobEntry } from '../download-job-images.mjs'

// ─── findImagePairs ──────────────────────────────────────────────────────────

describe('findImagePairs', () => {
  it('pairs baseline and actual by matching suffix', () => {
    const files = ['baseline-login.png', 'actual-login.png', 'baseline-home.png', 'actual-home.png']
    const pairs = findImagePairs(files)
    expect(pairs).toHaveLength(2)
    expect(pairs.map(p => p.label)).toEqual(expect.arrayContaining(['login', 'home']))
  })

  it('includes unpaired actual-only files', () => {
    const files = ['actual-settings.png']
    const pairs = findImagePairs(files)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].label).toBe('settings')
    expect(pairs[0].baselineFile).toBeNull()
    expect(pairs[0].actualFile).toBe('actual-settings.png')
  })

  it('includes unpaired baseline-only files', () => {
    const files = ['baseline-profile.png']
    const pairs = findImagePairs(files)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].label).toBe('profile')
    expect(pairs[0].baselineFile).toBe('baseline-profile.png')
    expect(pairs[0].actualFile).toBeNull()
  })

  it('returns empty array for no PNG files', () => {
    expect(findImagePairs([])).toEqual([])
  })

  it('uses custom prefixes when provided', () => {
    const files = ['before-checkout.png', 'after-checkout.png']
    const pairs = findImagePairs(files, 'before-', 'after-')
    expect(pairs).toHaveLength(1)
    expect(pairs[0].label).toBe('checkout')
    expect(pairs[0].baselineFile).toBe('before-checkout.png')
    expect(pairs[0].actualFile).toBe('after-checkout.png')
  })

  it('ignores non-PNG files', () => {
    const files = ['baseline-login.png', 'actual-login.png', 'console.txt', 'manifest.json']
    const pairs = findImagePairs(files)
    expect(pairs).toHaveLength(1)
  })

  it('returns correct pair shape', () => {
    const files = ['baseline-login.png', 'actual-login.png']
    const [pair] = findImagePairs(files)
    expect(pair).toEqual({
      label: 'login',
      baselineFile: 'baseline-login.png',
      actualFile: 'actual-login.png',
    })
  })
})

// ─── buildJobEntry ───────────────────────────────────────────────────────────

describe('buildJobEntry', () => {
  const job = { jobName: 'MyJob', buildNumber: 42, buildUrl: 'http://ci/job/MyJob/42/' }

  it('returns correct shape with image pairs', () => {
    const imagePairs = [{ label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }]
    const entry = buildJobEntry(job, imagePairs)
    expect(entry).toEqual({
      jobName: 'MyJob',
      buildNumber: 42,
      buildUrl: 'http://ci/job/MyJob/42/',
      imagePairs,
      noImages: false,
    })
  })

  it('sets noImages true when no pairs', () => {
    const entry = buildJobEntry(job, [])
    expect(entry.noImages).toBe(true)
  })

  it('does not mutate input job', () => {
    const original = { ...job }
    buildJobEntry(job, [])
    expect(job).toEqual(original)
  })
})
