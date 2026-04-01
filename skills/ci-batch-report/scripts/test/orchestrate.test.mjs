import { describe, it, expect } from 'vitest'
import { parseArgs, shouldStopForNotFoundJobs } from '../orchestrate.mjs'

describe('parseArgs', () => {
  it('returns skipNotFound: false by default', () => {
    expect(parseArgs(['node', 'script', '--version', '1.0']).skipNotFound).toBe(false)
  })

  it('returns skipNotFound: true with --skip-not-found', () => {
    expect(parseArgs(['node', 'script', '--version', '1.0', '--skip-not-found']).skipNotFound).toBe(true)
  })

  it('exits on unknown arg', () => {
    expect(() => parseArgs(['node', 'script', '--unknown'])).toThrow()
  })
})

describe('shouldStopForNotFoundJobs (pure guard)', () => {
  it('returns true when not-found jobs present and skipNotFound false', () => {
    const jobs = [{ status: 'not_found', group: 'g', jobName: 'J' }]
    expect(shouldStopForNotFoundJobs(jobs, false)).toBe(true)
  })

  it('returns false when skipNotFound true', () => {
    const jobs = [{ status: 'not_found', group: 'g', jobName: 'J' }]
    expect(shouldStopForNotFoundJobs(jobs, true)).toBe(false)
  })

  it('returns false when no not-found jobs', () => {
    expect(shouldStopForNotFoundJobs([{ status: 'passed' }], false)).toBe(false)
  })
})
