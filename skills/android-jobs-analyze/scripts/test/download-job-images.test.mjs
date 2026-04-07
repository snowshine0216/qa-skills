import { describe, it, expect, vi, beforeEach } from 'vitest'
import { findImagePairs, buildJobEntry, buildMismatchImagePairs, downloadJobImages, sanitizeTestNameForFile } from '../download-job-images.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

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

// ─── sanitizeTestNameForFile ─────────────────────────────────────────────────

describe('sanitizeTestNameForFile', () => {
  it('passes through safe names unchanged', () => {
    expect(sanitizeTestNameForFile('testLogin')).toBe('testLogin')
    expect(sanitizeTestNameForFile('test_home.v2')).toBe('test_home.v2')
  })

  it('replaces path traversal sequences', () => {
    expect(sanitizeTestNameForFile('../etc/passwd')).toBe('.._etc_passwd')
  })

  it('replaces spaces and special chars', () => {
    expect(sanitizeTestNameForFile('test login!')).toBe('test_login_')
  })
})

// ─── buildMismatchImagePairs ─────────────────────────────────────────────────

describe('buildMismatchImagePairs', () => {
  it('maps a single mismatch image to an image pair', () => {
    const input = [{ testName: 'testLogin', imageIndex: 0, percentDiff: 0.5 }]
    const pairs = buildMismatchImagePairs(input)
    expect(pairs).toEqual([{
      label: 'testLogin_0',
      baselineFile: null,
      actualFile: 'testLogin_0.png',
    }])
  })

  it('maps multiple mismatch images to separate pairs', () => {
    const input = [
      { testName: 'testLogin', imageIndex: 0, percentDiff: 0.1 },
      { testName: 'testHome', imageIndex: 1, percentDiff: null },
    ]
    const pairs = buildMismatchImagePairs(input)
    expect(pairs).toHaveLength(2)
    expect(pairs[0]).toEqual({ label: 'testLogin_0', baselineFile: null, actualFile: 'testLogin_0.png' })
    expect(pairs[1]).toEqual({ label: 'testHome_1', baselineFile: null, actualFile: 'testHome_1.png' })
  })

  it('returns empty array for empty input', () => {
    expect(buildMismatchImagePairs([])).toEqual([])
  })

  it('ignores percentDiff — only testName and imageIndex matter', () => {
    const input = [{ testName: 'testCheckout', imageIndex: 3, percentDiff: null }]
    const [pair] = buildMismatchImagePairs(input)
    expect(pair.label).toBe('testCheckout_3')
    expect(pair.actualFile).toBe('testCheckout_3.png')
  })
})

// ─── downloadJobImages (HTML report) ─────────────────────────────────────────

describe('downloadJobImages — HTML report mode', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'android-jobs-test-'))
  })

  const job = {
    jobName: 'MyAndroidJob',
    buildNumber: 99,
    buildUrl: 'http://ci/job/MyAndroidJob/99/',
  }

  const config = {
    JENKINS_ANDROID_URL: 'http://ci',
    JENKINS_ANDROID_USER: 'user',
    JENKINS_ANDROID_TOKEN: 'token',
  }
  const ciLabel = 'android'

  // Minimal HTML with one mismatch image
  const resultHtml = `
    <html><body>
    <span>fullCompare_0=0.03</span>
    <img src="./mismatch/testLogin/0.png" />
    </body></html>
  `

  it('fetches result.html from HTML_20Report and downloads mismatch images', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/HTML_20Report/result.html')) {
        return { ok: true, text: async () => resultHtml }
      }
      if (url.includes('/HTML_20Report/mismatch/testLogin/0.png')) {
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }
      }
      if (url.endsWith('/consoleText')) {
        return { ok: true, text: async () => 'BUILD FAILED' }
      }
      return { ok: false, status: 404 }
    })

    const { entry } = await downloadJobImages(job, tmpDir, config, ciLabel, mockFetch)

    expect(entry.imagePairs).toHaveLength(1)
    expect(entry.imagePairs[0]).toEqual({
      label: 'testLogin_0',
      baselineFile: null,
      actualFile: 'testLogin_0.png',
    })
    expect(entry.noImages).toBe(false)
  })

  it('never calls Jenkins /api/json artifacts endpoint', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (url.includes('/api/json')) throw new Error('Should not call artifacts API')
      if (url.endsWith('/HTML_20Report/result.html')) {
        return { ok: true, text: async () => '<html></html>' }
      }
      if (url.endsWith('/consoleText')) {
        return { ok: true, text: async () => '' }
      }
      return { ok: false, status: 404 }
    })

    await expect(downloadJobImages(job, tmpDir, config, ciLabel, mockFetch)).resolves.toBeDefined()
  })

  it('returns noImages:true when result.html is not found (404)', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/HTML_20Report/result.html')) {
        return { ok: false, status: 404 }
      }
      if (url.endsWith('/consoleText')) {
        return { ok: true, text: async () => '' }
      }
      return { ok: false, status: 404 }
    })

    const { entry } = await downloadJobImages(job, tmpDir, config, ciLabel, mockFetch)
    expect(entry.noImages).toBe(true)
    expect(entry.imagePairs).toHaveLength(0)
  })

  it('returns noImages:true when result.html fetch throws', async () => {
    const mockFetch = vi.fn(async (url) => {
      if (url.endsWith('/HTML_20Report/result.html')) throw new Error('network error')
      if (url.endsWith('/consoleText')) return { ok: true, text: async () => '' }
      return { ok: false, status: 404 }
    })

    const { entry } = await downloadJobImages(job, tmpDir, config, ciLabel, mockFetch)
    expect(entry.noImages).toBe(true)
  })

  it('downloads image from HTML_20Report mismatch path (not /artifact/)', async () => {
    const calledUrls = []
    const mockFetch = vi.fn(async (url) => {
      calledUrls.push(url)
      if (url.endsWith('/HTML_20Report/result.html')) {
        return { ok: true, text: async () => resultHtml }
      }
      if (url.includes('HTML_20Report/mismatch')) {
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) }
      }
      if (url.endsWith('/consoleText')) return { ok: true, text: async () => '' }
      return { ok: false, status: 404 }
    })

    await downloadJobImages(job, tmpDir, config, ciLabel, mockFetch)

    const imageUrls = calledUrls.filter(u => u.includes('mismatch'))
    expect(imageUrls).toHaveLength(1)
    expect(imageUrls[0]).toBe('http://ci/job/MyAndroidJob/99/HTML_20Report/mismatch/testLogin/0.png')
    expect(calledUrls.some(u => u.includes('/artifact/'))).toBe(false)
  })

  it('still fetches consoleText (best-effort)', async () => {
    const calledUrls = []
    const mockFetch = vi.fn(async (url) => {
      calledUrls.push(url)
      if (url.endsWith('/HTML_20Report/result.html')) {
        return { ok: true, text: async () => '<html></html>' }
      }
      if (url.endsWith('/consoleText')) return { ok: true, text: async () => 'log' }
      return { ok: false, status: 404 }
    })

    await downloadJobImages(job, tmpDir, config, ciLabel, mockFetch)
    expect(calledUrls.some(u => u.endsWith('/consoleText'))).toBe(true)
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
