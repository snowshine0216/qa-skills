import { describe, it, expect } from 'vitest'
import { filterFailingJobs, parseViewResponse } from '../fetch-view-jobs.mjs'

// ─── filterFailingJobs ────────────────────────────────────────────────────────

describe('filterFailingJobs', () => {
  it('includes red (failed) jobs', () => {
    const jobs = [{ name: 'JobA', color: 'red', lastBuild: { number: 1, url: 'http://ci/job/JobA/1/', result: 'FAILURE', building: false } }]
    expect(filterFailingJobs(jobs)).toHaveLength(1)
  })

  it('includes yellow (unstable) jobs', () => {
    const jobs = [{ name: 'JobB', color: 'yellow', lastBuild: { number: 2, url: 'http://ci/job/JobB/2/', result: 'UNSTABLE', building: false } }]
    expect(filterFailingJobs(jobs)).toHaveLength(1)
  })

  it('excludes blue (passing) jobs', () => {
    const jobs = [{ name: 'JobC', color: 'blue', lastBuild: { number: 3, url: 'http://ci/job/JobC/3/', result: 'SUCCESS', building: false } }]
    expect(filterFailingJobs(jobs)).toHaveLength(0)
  })

  it('excludes red_anime (building/failing) jobs with a warning', () => {
    const jobs = [{ name: 'JobD', color: 'red_anime', lastBuild: { number: 4, url: 'http://ci/job/JobD/4/', result: null, building: true } }]
    expect(filterFailingJobs(jobs)).toHaveLength(0)
  })

  it('excludes yellow_anime (building/unstable) jobs', () => {
    const jobs = [{ name: 'JobE', color: 'yellow_anime', lastBuild: { number: 5, url: 'http://ci/job/JobE/5/', result: null, building: true } }]
    expect(filterFailingJobs(jobs)).toHaveLength(0)
  })

  it('excludes disabled jobs', () => {
    const jobs = [{ name: 'JobF', color: 'disabled', lastBuild: null }]
    expect(filterFailingJobs(jobs)).toHaveLength(0)
  })

  it('excludes jobs with no lastBuild', () => {
    const jobs = [{ name: 'JobG', color: 'red', lastBuild: null }]
    expect(filterFailingJobs(jobs)).toHaveLength(0)
  })

  it('returns correct shape for a failing job', () => {
    const jobs = [{ name: 'MyJob', color: 'red', lastBuild: { number: 42, url: 'http://ci/job/MyJob/42/', result: 'FAILURE', building: false } }]
    const result = filterFailingJobs(jobs)
    expect(result[0]).toEqual({
      jobName: 'MyJob',
      buildNumber: 42,
      buildUrl: 'http://ci/job/MyJob/42/',
      status: 'failed',
    })
  })

  it('returns empty array for empty input', () => {
    expect(filterFailingJobs([])).toEqual([])
  })

  it('filters mixed list correctly', () => {
    const jobs = [
      { name: 'Fail', color: 'red', lastBuild: { number: 1, url: 'u1', result: 'FAILURE', building: false } },
      { name: 'Pass', color: 'blue', lastBuild: { number: 2, url: 'u2', result: 'SUCCESS', building: false } },
      { name: 'Building', color: 'red_anime', lastBuild: { number: 3, url: 'u3', result: null, building: true } },
      { name: 'Unstable', color: 'yellow', lastBuild: { number: 4, url: 'u4', result: 'UNSTABLE', building: false } },
    ]
    const result = filterFailingJobs(jobs)
    expect(result).toHaveLength(2)
    expect(result.map(j => j.jobName)).toEqual(['Fail', 'Unstable'])
  })
})

// ─── parseViewResponse ────────────────────────────────────────────────────────

describe('parseViewResponse', () => {
  it('returns allGreen true when no jobs in view', () => {
    expect(parseViewResponse({ jobs: [] })).toEqual({ allGreen: true, failingJobs: [] })
  })

  it('returns allGreen true when all jobs pass', () => {
    const data = { jobs: [
      { name: 'A', color: 'blue', lastBuild: { number: 1, url: 'u', result: 'SUCCESS', building: false } },
    ] }
    expect(parseViewResponse(data)).toEqual({ allGreen: true, failingJobs: [] })
  })

  it('returns allGreen false when there are failing jobs', () => {
    const data = { jobs: [
      { name: 'A', color: 'red', lastBuild: { number: 1, url: 'u', result: 'FAILURE', building: false } },
    ] }
    const result = parseViewResponse(data)
    expect(result.allGreen).toBe(false)
    expect(result.failingJobs).toHaveLength(1)
  })

  it('handles missing jobs key gracefully', () => {
    expect(parseViewResponse({})).toEqual({ allGreen: true, failingJobs: [] })
  })
})
