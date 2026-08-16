import { describe, it, expect } from 'vitest'
import { buildManifestEntry, buildConsoleManifestEntry, buildSpawnManifest } from '../build-spawn-manifest.mjs'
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
    expect(entry.dispatch.agentName).toBe('android-image-comparison-reviewer')
  })

  it('output_file is an absolute path', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.dispatch.args.output_file).toMatch(/^\//)
  })

  it('output_file ends with verdict-<label>.json', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.dispatch.args.output_file).toMatch(/verdict-login\.json$/)
  })

  it('label includes jobName and pair label', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.dispatch.args.label).toBe('LoginTest/login')
  })

  it('task includes jobName, baseline path, and actual path', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    const { task } = entry.dispatch.args
    expect(task).toContain('LoginTest')
    expect(task).toContain('baseline-login.png')
    expect(task).toContain('actual-login.png')
  })

  it('handles mismatch-only pair (no baseline) with composite image description', () => {
    const pair = { label: 'splash', baselineFile: null, actualFile: 'actual-splash.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    const { task } = entry.dispatch.args
    expect(task).toContain('Mismatch image:')
    expect(task).toContain('actual-splash.png')
    expect(task).toContain('left side is the baseline')
    expect(task).toContain('right side is the actual test result')
    expect(task).not.toContain('Baseline: (none')
    expect(task).not.toContain('null')
  })

  it('mismatch-only task prompt does not use "none" or "unknown" language', () => {
    const pair = { label: 'splash', baselineFile: null, actualFile: 'actual-splash.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.dispatch.args.task).not.toContain('none')
    expect(entry.dispatch.args.task).not.toContain('unknown')
  })

  it('mismatch-only task prompt includes anti-false-observation instruction', () => {
    const pair = { label: 'splash', baselineFile: null, actualFile: 'actual-splash.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.dispatch.args.task).toContain('Do NOT report "no baseline provided."')
  })

  it('output_format is json', () => {
    const pair = { label: 'login', baselineFile: 'baseline-login.png', actualFile: 'actual-login.png' }
    const entry = buildManifestEntry(sampleJob, pair, imagesDir)
    expect(entry.dispatch.args.output_format).toBe('json')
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

  it('produces console-analyzer request for noImages job', () => {
    const noImgJob = { ...sampleJob, imagePairs: [], noImages: true }
    const manifest = buildSpawnManifest([noImgJob], '/base/rundir')
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.agentName).toBe('android-console-log-analyzer')
  })

  it('produces both image and console requests for mixed job list', () => {
    const noImgJob = { ...sampleJob, jobName: 'CrashJob', imagePairs: [], noImages: true }
    const manifest = buildSpawnManifest([sampleJob, noImgJob], '/base/rundir')
    const imageReqs = manifest.requests.filter(r => r.dispatch.agentName === 'android-image-comparison-reviewer')
    const consoleReqs = manifest.requests.filter(r => r.dispatch.agentName === 'android-console-log-analyzer')
    expect(imageReqs).toHaveLength(1)
    expect(consoleReqs).toHaveLength(1)
  })

  it('all output_files are absolute paths', () => {
    const manifest = buildSpawnManifest([sampleJob], '/base/rundir')
    for (const req of manifest.requests) {
      expect(req.dispatch.args.output_file).toMatch(/^\//)
    }
  })
})

// ─── buildConsoleManifestEntry ───────────────────────────────────────────────

describe('buildConsoleManifestEntry', () => {
  const noImgJob = { jobName: 'CrashJob', buildNumber: 10, buildUrl: 'http://ci/job/CrashJob/10/', imagePairs: [], noImages: true }
  const jobDir = '/abs/path/to/jobs/CrashJob'

  it('returns an openclaw entry with android-console-log-analyzer agentName', () => {
    const entry = buildConsoleManifestEntry(noImgJob, jobDir)
    expect(entry.dispatch.agentName).toBe('android-console-log-analyzer')
  })

  it('output_file is an absolute path ending with console-verdict.json', () => {
    const entry = buildConsoleManifestEntry(noImgJob, jobDir)
    expect(entry.dispatch.args.output_file).toMatch(/^\//)
    expect(entry.dispatch.args.output_file).toMatch(/console-verdict\.json$/)
  })

  it('task references the console log path and job name', () => {
    const entry = buildConsoleManifestEntry(noImgJob, jobDir)
    expect(entry.dispatch.args.task).toContain('console.txt')
    expect(entry.dispatch.args.task).toContain('CrashJob')
  })

  it('label is console/<jobName>', () => {
    const entry = buildConsoleManifestEntry(noImgJob, jobDir)
    expect(entry.dispatch.args.label).toBe('console/CrashJob')
  })

  it('output_format is json', () => {
    const entry = buildConsoleManifestEntry(noImgJob, jobDir)
    expect(entry.dispatch.args.output_format).toBe('json')
  })
})
