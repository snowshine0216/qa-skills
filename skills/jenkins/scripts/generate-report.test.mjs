import { describe, it, expect } from 'vitest'
import { parseVerdictFile, aggregateVerdicts } from './generate-report.mjs'

describe('parseVerdictFile', () => {
  it('parses clean JSON verdict', () => {
    const result = parseVerdictFile('{"verdict":"false_alarm","reason":"5 pixels"}')
    expect(result.verdict).toBe('false_alarm')
    expect(result.reason).toBe('5 pixels')
  })

  it('parses real_failure verdict', () => {
    const result = parseVerdictFile('{"verdict":"real_failure","reason":"500 pixels differ"}')
    expect(result.verdict).toBe('real_failure')
  })

  it('strips markdown code fences', () => {
    const content = '```json\n{"verdict":"unknown","reason":"unclear"}\n```'
    const result = parseVerdictFile(content)
    expect(result.verdict).toBe('unknown')
  })

  it('falls back to keyword extraction when JSON malformed', () => {
    const result = parseVerdictFile('The build is a false_alarm based on pixel analysis.')
    expect(result.verdict).toBe('false_alarm')
  })

  it('returns unknown when verdict keyword not found in prose', () => {
    const result = parseVerdictFile('Something went completely wrong here.')
    expect(result.verdict).toBe('unknown')
  })

  it('defaults missing fields to empty string / unknown', () => {
    const result = parseVerdictFile('{"verdict":"false_alarm"}')
    expect(result.verdict).toBe('false_alarm')
    expect(result.reason).toBe('')
  })
})

describe('aggregateVerdicts', () => {
  it('separates real failures, false alarms, and unknowns', () => {
    const jobs = [
      { name: 'JobA', url: 'http://a', verdict: 'real_failure', reason: 'big diff' },
      { name: 'JobB', url: 'http://b', verdict: 'false_alarm', reason: 'small pixel' },
      { name: 'JobC', url: null, verdict: 'unknown', reason: '' },
    ]
    const { realFailures, falseAlarms, unknowns } = aggregateVerdicts(jobs)
    expect(realFailures).toHaveLength(1)
    expect(realFailures[0].name).toBe('JobA')
    expect(falseAlarms).toHaveLength(1)
    expect(falseAlarms[0].name).toBe('JobB')
    expect(unknowns).toHaveLength(1)
    expect(unknowns[0].name).toBe('JobC')
  })

  it('returns empty arrays for empty input', () => {
    const result = aggregateVerdicts([])
    expect(result.realFailures).toEqual([])
    expect(result.falseAlarms).toEqual([])
    expect(result.unknowns).toEqual([])
  })

  it('all real failures', () => {
    const jobs = [
      { name: 'A', verdict: 'real_failure', reason: 'r' },
      { name: 'B', verdict: 'real_failure', reason: 'r' },
    ]
    const { realFailures, falseAlarms, unknowns } = aggregateVerdicts(jobs)
    expect(realFailures).toHaveLength(2)
    expect(falseAlarms).toHaveLength(0)
    expect(unknowns).toHaveLength(0)
  })
})
