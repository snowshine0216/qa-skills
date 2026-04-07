import { describe, it, expect } from 'vitest'
import { buildManifestEntry, buildSpawnManifest } from '../build-spawn-manifest.mjs'
import { resolve } from 'node:path'

const sampleJob = {
  jobName: 'LoginTest',
  buildNumber: 42,
  buildUrl: 'http://ci/job/LoginTest/42/',
  imagePairs: [
    { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' },
  ],
  noImages: false,
}

const imagesDir = '/abs/path/to/images'

// ─── buildManifestEntry ──────────────────────────────────────────────────────

describe('buildManifestEntry', () => {
  it('returns an openclaw entry with correct agentName', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.openclaw.agentName).toBe('android-image-comparison-reviewer')
  })

  it('output_file is an absolute path', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.openclaw.args.output_file).toMatch(/^\//)
  })

  it('output_file ends with verdict-<label>.json', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.openclaw.args.output_file).toMatch(/verdict-login\.json$/)
  })

  it('label includes jobName and pair label', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.openclaw.args.label).toBe('LoginTest/login')
  })

  it('task includes jobName, baseline path, and actual path', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    const { task } = entry.openclaw.args
    expect(task).toContain('LoginTest')
    expect(task).toContain('baseline-login.png')
    expect(task).toContain('actual-login.png')
  })

  it('handles actual-only pair (no baseline)', () => {
    const pair = { label: 'splash', baselineFile: null, actualFile: 'actual-splash.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.openclaw.args.task).toContain('actual-splash.png')
    expect(entry.openclaw.args.task).not.toContain('null')
  })

  it('output_format is json', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.openclaw.args.output_format).toBe('json')
  })
})

// ─── buildSpawnManifest ──────────────────────────────────────────────────────

describe('buildSpawnManifest', () => {
  it('wraps entries with version 1', () => {
    const manifest = buildSpawnManifest([sampleJob], '/base/rundir')
    expect(manifest.version).toBe(1)
    expect(Array.isArray(manifest.requests)).toBe(true)
  })

  it('produces one request per image pair', () => {
    const jobWith2Pairs = {
      ...sampleJob,
      imagePairs: [
        { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' },
        { label: 'home', baselineFile: 'baseline-home.png', actualFile: 'actual-home.png' },
      ],
    }
    const manifest = buildSpawnManifest([jobWith2Pairs], '/base/rundir')
    expect(manifest.requests).toHaveLength(2)
  })

  it('produces zero requests for noImages job', () => {
    const noImgJob = { ...sampleJob, imagePairs: [], noImages: true }
    const manifest = buildSpawnManifest([noImgJob], '/base/rundir')
    expect(manifest.requests).toHaveLength(0)
  })

  it('all output_files are absolute paths', () => {
    const manifest = buildSpawnManifest([sampleJob], '/base/rundir')
    for (const req of manifest.requests) {
      expect(req.openclaw.args.output_file).toMatch(/^\//)
    }
  })
})
