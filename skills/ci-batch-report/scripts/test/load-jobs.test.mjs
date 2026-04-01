import { describe, it, expect } from 'vitest'
import { parseJobsConfig } from '../load-jobs.mjs'

describe('parseJobsConfig', () => {
  it('returns flat array of job entries for valid config', () => {
    const config = {
      'web-dossier': {
        url: 'http://ci:8080/',
        jobs: ['LibraryWeb_Report_CancelExecution', 'LibraryWeb_Report_Execution'],
      },
    }
    const result = parseJobsConfig(config)
    expect(result).toEqual([
      { group: 'web-dossier', jobName: 'LibraryWeb_Report_CancelExecution', ciUrl: 'http://ci:8080/' },
      { group: 'web-dossier', jobName: 'LibraryWeb_Report_Execution', ciUrl: 'http://ci:8080/' },
    ])
  })

  it('flattens multiple groups into a single array', () => {
    const config = {
      'group-a': { url: 'http://a/', jobs: ['JobA1'] },
      'group-b': { url: 'http://b/', jobs: ['JobB1', 'JobB2'] },
    }
    const result = parseJobsConfig(config)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ group: 'group-a', ciUrl: 'http://a/' })
    expect(result[2]).toMatchObject({ group: 'group-b', ciUrl: 'http://b/' })
  })

  it('throws when url field is missing', () => {
    const config = { 'bad-group': { jobs: ['SomeJob'] } }
    expect(() => parseJobsConfig(config)).toThrow(/"bad-group".*"url"/)
  })

  it('throws when jobs field is missing', () => {
    const config = { 'bad-group': { url: 'http://ci/' } }
    expect(() => parseJobsConfig(config)).toThrow(/"bad-group".*"jobs"/)
  })

  it('throws when jobs is not an array', () => {
    const config = { 'bad-group': { url: 'http://ci/', jobs: 'not-an-array' } }
    expect(() => parseJobsConfig(config)).toThrow(/"bad-group".*must be an array/)
  })

  it('throws when jobs is empty array', () => {
    const config = { 'bad-group': { url: 'http://ci/', jobs: [] } }
    expect(() => parseJobsConfig(config)).toThrow(/"bad-group".*empty/)
  })

  it('returns empty array when top-level object has no keys', () => {
    const result = parseJobsConfig({})
    expect(result).toEqual([])
  })

  it('throws when url is the example placeholder (your-jenkins-host)', () => {
    const config = { group: { url: 'http://your-jenkins-host:8080/', jobs: ['Job1'] } }
    expect(() => parseJobsConfig(config)).toThrow(/placeholder/)
  })

  it('throws when url contains example.com', () => {
    const config = { group: { url: 'http://example.com/', jobs: ['Job1'] } }
    expect(() => parseJobsConfig(config)).toThrow(/placeholder/)
  })
})
