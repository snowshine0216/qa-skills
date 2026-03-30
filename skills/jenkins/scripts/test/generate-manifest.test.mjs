import { describe, it, expect } from 'vitest'
import { buildManifest } from '../generate-manifest.mjs'

const RUN_DIR = '/tmp/test-run'

describe('buildManifest', () => {
  it('does not set agentName for a job with no imageComparison field', () => {
    const manifest = buildManifest(RUN_DIR, [{ job: 'MyJob', build: 1 }])
    expect('agentName' in manifest.requests[0].openclaw).toBe(false)
  })

  it('does not set agentName for a job with empty imageComparison array', () => {
    const manifest = buildManifest(RUN_DIR, [{ job: 'MyJob', build: 1, imageComparison: [] }])
    expect('agentName' in manifest.requests[0].openclaw).toBe(false)
  })

  it('sets agentName to image-comparison-reviewer for a job with image comparison failures', () => {
    const manifest = buildManifest(RUN_DIR, [
      { job: 'MyJob', build: 1, imageComparison: [{ testName: 'loginTest', verdict: 'unknown' }] },
    ])
    expect(manifest.requests[0].openclaw.agentName).toBe('image-comparison-reviewer')
  })

  it('handles a mixed batch — only image-comparison jobs get agentName', () => {
    const manifest = buildManifest(RUN_DIR, [
      { job: 'NoImgJob', build: 1 },
      { job: 'ImgJob', build: 2, imageComparison: [{ testName: 'test1', verdict: 'unknown' }] },
      { job: 'AnotherNoImg', build: 3, imageComparison: [] },
    ])
    expect('agentName' in manifest.requests[0].openclaw).toBe(false)
    expect(manifest.requests[1].openclaw.agentName).toBe('image-comparison-reviewer')
    expect('agentName' in manifest.requests[2].openclaw).toBe(false)
  })

  it('preserves args label, task, and output_file on all entries', () => {
    const manifest = buildManifest(RUN_DIR, [
      { job: 'ImgJob', build: 1, imageComparison: [{ testName: 't1', verdict: 'unknown' }] },
    ])
    const { args } = manifest.requests[0].openclaw
    expect(args.label).toBe('job1')
    expect(args.task).toContain('ImgJob')
    expect(args.output_file).toContain('ImgJob')
  })

  it('agentName key is absent (not just undefined) for non-image jobs', () => {
    const manifest = buildManifest(RUN_DIR, [{ job: 'ConsoleJob', build: 1 }])
    const entry = manifest.requests[0].openclaw
    expect(Object.prototype.hasOwnProperty.call(entry, 'agentName')).toBe(false)
  })

  it('handles job name with slashes — output_file uses underscores', () => {
    const manifest = buildManifest(RUN_DIR, [
      {
        job: 'folder/subfolder/MyJob',
        build: 1,
        imageComparison: [{ testName: 't1', verdict: 'unknown' }],
      },
    ])
    const { output_file } = manifest.requests[0].openclaw.args
    expect(output_file).toContain('folder_subfolder_MyJob')
    expect(output_file).not.toContain('folder/subfolder')
  })

  it('returns empty requests array for empty analyses', () => {
    const manifest = buildManifest(RUN_DIR, [])
    expect(manifest.requests).toEqual([])
  })
})
